begin;

-- Only request IDs and timestamps are retained. Account deletion removes its request metadata.
create table aquavoice_private.transcription_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  requested_at timestamptz not null,
  primary key (user_id, request_id)
);
create index aq_transcription_user_time on aquavoice_private.transcription_requests (user_id, requested_at desc);
create index aq_transcription_expiration on aquavoice_private.transcription_requests (requested_at);
alter table aquavoice_private.transcription_requests enable row level security;
revoke all on aquavoice_private.transcription_requests from public, anon, authenticated;

create function public.aq_claim_transcription(p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz;
  v_minute timestamptz;
  v_day timestamptz;
begin
  if v_user is null or p_request_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.farms where owner_id = v_user) then
    return jsonb_build_object('state', 'forbidden');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 102908));
  v_now := clock_timestamp();

  -- Expire a bounded batch without locking rows another instance is already cleaning up.
  delete from aquavoice_private.transcription_requests as requests
    using (select user_id, request_id from aquavoice_private.transcription_requests
           where requested_at <= v_now - interval '24 hours'
           order by requested_at limit 256 for update skip locked) as expired
    where requests.user_id = expired.user_id and requests.request_id = expired.request_id;

  if exists (select 1 from aquavoice_private.transcription_requests
             where user_id = v_user and request_id = p_request_id
             and requested_at > v_now - interval '24 hours') then
    return jsonb_build_object('state', 'duplicate');
  end if;
  select min(requested_at) into v_minute from (
    select requested_at from aquavoice_private.transcription_requests
    where user_id = v_user and requested_at > v_now - interval '1 minute'
    order by requested_at desc limit 5
  ) as recent having count(*) = 5;
  select min(requested_at) into v_day from (
    select requested_at from aquavoice_private.transcription_requests
    where user_id = v_user and requested_at > v_now - interval '24 hours'
    order by requested_at desc limit 24
  ) as recent having count(*) = 24;

  if v_minute is not null or v_day is not null then
    return jsonb_build_object('state', 'limited', 'retryAfter',
      greatest(1, ceil(extract(epoch from greatest(v_minute + interval '1 minute', v_day + interval '24 hours') - v_now))::integer));
  end if;

  -- A key outside the sliding window may be reused if it has not yet been pruned.
  insert into aquavoice_private.transcription_requests (user_id, request_id, requested_at)
    values (v_user, p_request_id, v_now)
    on conflict (user_id, request_id) do update set requested_at = excluded.requested_at;
  return jsonb_build_object('state', 'accepted');
end;
$$;

revoke all on function public.aq_claim_transcription(uuid) from public, anon, authenticated;
grant execute on function public.aq_claim_transcription(uuid) to authenticated;

commit;
