begin;

create table aquavoice_private.command_conversations (
  user_id uuid not null,
  farm_id uuid not null,
  conversation_id uuid not null,
  revision integer not null default 0 check (revision >= 0),
  snapshot text check (octet_length(snapshot) <= 24576),
  expires_at timestamptz not null,
  lease_id uuid,
  lease_until timestamptz,
  primary key (user_id, conversation_id),
  foreign key (farm_id, user_id) references public.farms (id, owner_id) on delete cascade
);
create index aq_command_conversation_expiration on aquavoice_private.command_conversations (expires_at);
alter table aquavoice_private.command_conversations enable row level security;
revoke all on aquavoice_private.command_conversations from public, anon, authenticated;

create table aquavoice_private.command_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  requested_at timestamptz not null,
  primary key (user_id, request_id)
);
create index aq_command_request_user_time on aquavoice_private.command_requests (user_id, requested_at desc);
create index aq_command_request_expiration on aquavoice_private.command_requests (requested_at);
alter table aquavoice_private.command_requests enable row level security;
revoke all on aquavoice_private.command_requests from public, anon, authenticated;

create function public.aq_begin_command(p_farm uuid, p_conversation uuid, p_request uuid, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz;
  v_row aquavoice_private.command_conversations%rowtype;
  v_minute timestamptz;
  v_day timestamptz;
begin
  if v_user is null or p_farm is null or p_conversation is null or p_request is null or p_revision is null or p_revision < 0
     or not exists (select 1 from public.farms where id = p_farm and owner_id = v_user) then
    raise exception 'Farm access required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 290903));
  v_now := clock_timestamp();
  delete from aquavoice_private.command_conversations c
    using (select user_id, conversation_id from aquavoice_private.command_conversations
           where expires_at <= v_now order by expires_at limit 128 for update skip locked) as old
    where c.user_id = old.user_id and c.conversation_id = old.conversation_id;
  delete from aquavoice_private.command_requests r
    using (select user_id, request_id from aquavoice_private.command_requests
           where requested_at <= v_now - interval '24 hours'
           order by requested_at limit 256 for update skip locked) as old
    where r.user_id = old.user_id and r.request_id = old.request_id;

  select * into v_row from aquavoice_private.command_conversations
    where user_id = v_user and farm_id = p_farm and conversation_id = p_conversation for update;
  if not found and p_revision <> 0 then return jsonb_build_object('state', 'expired'); end if;
  if v_row.expires_at <= v_now then return jsonb_build_object('state', 'expired'); end if;
  if coalesce(v_row.revision, 0) <> p_revision then
    return jsonb_build_object('state', 'stale', 'snapshot', v_row.snapshot);
  end if;
  if v_row.lease_until > v_now then
    return jsonb_build_object('state', 'busy', 'retryAfter', greatest(1, ceil(extract(epoch from v_row.lease_until - v_now))::integer));
  end if;
  if exists (select 1 from aquavoice_private.command_requests where user_id = v_user and request_id = p_request
             and requested_at > v_now - interval '24 hours') then return jsonb_build_object('state', 'duplicate'); end if;

  select min(requested_at) into v_minute from (
    select requested_at from aquavoice_private.command_requests
    where user_id = v_user and requested_at > v_now - interval '1 minute' order by requested_at desc limit 12
  ) as recent having count(*) = 12;
  select min(requested_at) into v_day from (
    select requested_at from aquavoice_private.command_requests
    where user_id = v_user and requested_at > v_now - interval '24 hours' order by requested_at desc limit 100
  ) as recent having count(*) = 100;
  if v_minute is not null or v_day is not null then
    return jsonb_build_object('state', 'limited', 'retryAfter',
      greatest(1, ceil(extract(epoch from greatest(v_minute + interval '1 minute', v_day + interval '24 hours') - v_now))::integer));
  end if;
  insert into aquavoice_private.command_requests (user_id, request_id, requested_at) values (v_user, p_request, v_now)
    on conflict (user_id, request_id) do update set requested_at = excluded.requested_at;
  insert into aquavoice_private.command_conversations (user_id, farm_id, conversation_id, expires_at, lease_id, lease_until)
    values (v_user, p_farm, p_conversation, v_now + interval '45 seconds', p_request, v_now + interval '45 seconds')
    on conflict (user_id, conversation_id) do update
      set lease_id = excluded.lease_id, lease_until = excluded.lease_until,
          expires_at = greatest(command_conversations.expires_at, excluded.expires_at);
  return jsonb_build_object('state', 'accepted', 'snapshot', v_row.snapshot);
end;
$$;

create function public.aq_end_command(p_farm uuid, p_conversation uuid, p_request uuid, p_revision integer,
  p_ttl integer, p_snapshot text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_updated boolean;
begin
  if v_user is null or p_ttl is null or p_ttl < 5 or p_ttl > 30
     or not exists (select 1 from public.farms where id = p_farm and owner_id = v_user) then
    raise exception 'Farm access required' using errcode = '42501';
  end if;
  update aquavoice_private.command_conversations set
    snapshot = case when p_snapshot is null then snapshot else p_snapshot end,
    revision = revision + case when p_snapshot is null then 0 else 1 end,
    expires_at = case when p_snapshot is null then expires_at else v_now + make_interval(mins => p_ttl) end,
    lease_id = null, lease_until = null
  where user_id = v_user and farm_id = p_farm and conversation_id = p_conversation and revision = p_revision
    and lease_id = p_request and lease_until > v_now
  returning true into v_updated;
  return coalesce(v_updated, false);
end;
$$;

revoke all on function public.aq_begin_command(uuid, uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.aq_end_command(uuid, uuid, uuid, integer, integer, text) from public, anon, authenticated;
grant execute on function public.aq_begin_command(uuid, uuid, uuid, integer) to authenticated;
grant execute on function public.aq_end_command(uuid, uuid, uuid, integer, integer, text) to authenticated;

commit;
