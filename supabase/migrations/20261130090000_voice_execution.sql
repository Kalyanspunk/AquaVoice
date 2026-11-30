begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table aquavoice_private.voice_execution_key (
  singleton boolean primary key default true check (singleton),
  secret text not null check (secret ~ '^[0-9a-f]{64}$')
);
alter table aquavoice_private.voice_execution_key enable row level security;
revoke all on aquavoice_private.voice_execution_key from public, anon, authenticated;

create table aquavoice_private.voice_executions (
  farm_id uuid not null,
  user_id uuid not null,
  command_id uuid not null,
  conversation_id uuid not null,
  revision integer not null check (revision > 0),
  activity_id uuid not null,
  activity_version bigint not null,
  execution_order bigint generated always as identity,
  saved_at timestamptz not null default clock_timestamp(),
  undone_at timestamptz,
  primary key (farm_id, command_id),
  foreign key (farm_id, user_id) references public.farms (id, owner_id) on delete cascade
);
create index aq_voice_execution_latest on aquavoice_private.voice_executions (farm_id, execution_order desc);
alter table aquavoice_private.voice_executions enable row level security;
revoke all on aquavoice_private.voice_executions from public, anon, authenticated;

create table aquavoice_private.voice_execution_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  command_id uuid not null,
  operation text not null,
  requested_at timestamptz not null,
  primary key (user_id, request_id)
);
create index aq_voice_exec_requests_user_time on aquavoice_private.voice_execution_requests (user_id, requested_at desc);
create index aq_voice_exec_requests_expiry on aquavoice_private.voice_execution_requests (requested_at);
alter table aquavoice_private.voice_execution_requests enable row level security;
revoke all on aquavoice_private.voice_execution_requests from public, anon, authenticated;

alter table public.activities
  add column activity_version bigint not null default 0,
  add column time_specified boolean not null default false;
create function aquavoice_private.version_activity() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.activity_version := old.activity_version + 1;
  return new;
end;
$$;
revoke all on function aquavoice_private.version_activity() from public, anon, authenticated;
create trigger aq_activity_version before update on public.activities
for each row execute function aquavoice_private.version_activity();

-- Keep one implementation of parent, detail and activity-request writes.
alter function public.aq_write_activity(jsonb, text, text, uuid) set schema aquavoice_private;
revoke all on function aquavoice_private.aq_write_activity(jsonb, text, text, uuid) from public, anon, authenticated;

create function public.aq_write_activity(p jsonb, p_mode text, p_source text, p_key uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_previous_time time;
  v_date date := (p->>'date')::date;
  v_time time;
begin
  if p_source is distinct from 'manual' then
    raise exception 'Voice activity requires a confirmed command' using errcode = '42501';
  end if;
  if p_mode = 'edit' then
    select case when time_specified then (occurred_at at time zone 'Asia/Kolkata')::time end into v_previous_time
    from public.activities where id = (p->>'id')::uuid and farm_id = aquavoice_private.owned_farm() for update;
  end if;
  v_id := aquavoice_private.aq_write_activity(p, p_mode, p_source, p_key);
  v_time := case when p->>'type' = 'feed' then (p->>'feedingTime')::time else v_previous_time end;
  if v_time = '24:00'::time then raise exception 'Invalid activity time' using errcode = '22023'; end if;
  update public.activities set occurred_at = (v_date + coalesce(v_time, '00:00'::time)) at time zone 'Asia/Kolkata',
    time_specified = v_time is not null
  where id = v_id and (occurred_at <> ((v_date + coalesce(v_time, '00:00'::time)) at time zone 'Asia/Kolkata')
    or time_specified is distinct from (v_time is not null));
  return v_id;
end;
$$;
revoke all on function public.aq_write_activity(jsonb, text, text, uuid) from public, anon, authenticated;
grant execute on function public.aq_write_activity(jsonb, text, text, uuid) to authenticated;

-- One RLS-aware read model for workspace refreshes and the actual saved receipt.
create view public.aq_activity_records with (security_invoker = true) as
select a.id, a.farm_id, a.occurred_at, a.created_at,
  jsonb_build_object(
    'id', a.id, 'pondId', a.pond_id, 'date', (a.occurred_at at time zone 'Asia/Kolkata')::date,
    'occurredAt', to_char(a.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'createdAt', to_char(a.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'notes', a.notes, 'source', a.source, 'timeSpecified', a.time_specified,
    'type', case a.activity_type when 'water_quality' then 'water' when 'sale' then 'sales' else a.activity_type::text end
  ) || jsonb_strip_nulls(jsonb_build_object('cropCycleId', a.crop_cycle_id)) ||
  jsonb_strip_nulls(case a.activity_type
    when 'feed' then jsonb_build_object('kg', fe.quantity_kg, 'feedType', fe.feed_type, 'feedingTime', fe.feeding_time)
    when 'water_quality' then jsonb_build_object('ph', w.ph, 'oxygen', w.dissolved_oxygen_mg_l, 'temperature', w.temperature_c,
      'salinity', w.salinity_ppt, 'ammonia', w.ammonia_mg_l)
    when 'expense' then jsonb_build_object('inr', ex.amount_inr, 'category', ex.category, 'description', ex.description)
    when 'mortality' then jsonb_build_object('count', mo.count, 'suspectedReason', mo.suspected_reason)
    when 'medicine' then jsonb_build_object('product', me.product_name, 'dose', concat(me.quantity, ' ', me.unit),
      'quantity', me.quantity, 'unit', me.unit, 'purpose', me.purpose)
    when 'sale' then jsonb_build_object('kg', sa.quantity_kg, 'inr', sa.amount_inr, 'buyer', sa.buyer_name)
    else '{}'::jsonb end) as payload
from public.activities a
left join public.feed_entries fe on fe.activity_id = a.id
left join public.water_readings w on w.activity_id = a.id
left join public.expenses ex on ex.activity_id = a.id
left join public.mortality_entries mo on mo.activity_id = a.id
left join public.medicine_entries me on me.activity_id = a.id
left join public.sales_entries sa on sa.activity_id = a.id;
revoke all on public.aq_activity_records from public, anon, authenticated;
grant select on public.aq_activity_records to authenticated;

create or replace function public.aq_workspace() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'language', coalesce((select preferred_language from public.profiles where id = auth.uid()), 'en'),
    'draft', (select payload from public.onboarding_drafts where user_id = auth.uid()),
    'workspace', (
      select jsonb_build_object(
        'profile', jsonb_strip_nulls(jsonb_build_object('name', pr.full_name, 'phone', pr.phone)),
        'farm', jsonb_strip_nulls(jsonb_build_object('name', f.name, 'location', f.village, 'district', f.district, 'state', f.state)),
        'ponds', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', po.id, 'name', po.name, 'acres', po.area_acres, 'status', po.status,
          'crop', coalesce((select jsonb_strip_nulls(jsonb_build_object('id', c.id, 'species', c.species,
            'stockedOn', c.stocking_date, 'initialStock', c.initial_stock_count, 'status', c.status, 'harvestedOn', c.harvest_date))
            from public.crop_cycles c where c.pond_id = po.id and c.status in ('active','planned')
            order by (c.status = 'active') desc limit 1), '{}'::jsonb))) order by po.created_at, po.id)
          from public.ponds po where po.farm_id = f.id), '[]'::jsonb),
        'activities', coalesce((select jsonb_agg(a.payload order by a.occurred_at desc, a.created_at desc, a.id)
          from public.aq_activity_records a where a.farm_id = f.id), '[]'::jsonb)
      ) from public.farms f join public.profiles pr on pr.id = f.owner_id where f.owner_id = auth.uid()
    )
  );
$$;

-- Never retire a revision before the signed snapshot's original validity window.
create or replace function public.aq_end_command(p_farm uuid, p_conversation uuid, p_request uuid, p_revision integer,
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
    expires_at = case when p_snapshot is null then expires_at else greatest(expires_at, v_now + make_interval(mins => p_ttl)) end,
    lease_id = null, lease_until = null
  where user_id = v_user and farm_id = p_farm and conversation_id = p_conversation and revision = p_revision
    and lease_id = p_request and lease_until > v_now
  returning true into v_updated;
  return coalesce(v_updated, false);
end;
$$;

create function aquavoice_private.check_voice_request(p_user uuid, p_command uuid, p_request uuid, p_operation text, p_now timestamptz)
returns text language plpgsql set search_path = '' as $$
declare v_prior aquavoice_private.voice_execution_requests%rowtype;
begin
  delete from aquavoice_private.voice_execution_requests r using (
    select user_id, request_id from aquavoice_private.voice_execution_requests
    where requested_at <= p_now - interval '1 day' order by requested_at limit 128 for update skip locked
  ) old where r.user_id = old.user_id and r.request_id = old.request_id;
  select * into v_prior from aquavoice_private.voice_execution_requests where user_id = p_user and request_id = p_request;
  if v_prior.requested_at > p_now - interval '1 day' then
    return case when v_prior.command_id = p_command and v_prior.operation = p_operation then null else 'invalid' end;
  end if;
  if (select count(*) from (select 1 from aquavoice_private.voice_execution_requests
    where user_id = p_user and requested_at > p_now - interval '1 minute' limit 30) recent) >= 30
    or (select count(*) from (select 1 from aquavoice_private.voice_execution_requests
      where user_id = p_user and requested_at > p_now - interval '1 day' limit 300) recent) >= 300 then
    return 'rate_limited';
  end if;
  insert into aquavoice_private.voice_execution_requests values (p_user, p_request, p_command, p_operation, p_now)
    on conflict (user_id, request_id) do update set requested_at = excluded.requested_at,
      command_id = excluded.command_id, operation = excluded.operation;
  return null;
end;
$$;
revoke all on function aquavoice_private.check_voice_request(uuid, uuid, uuid, text, timestamptz) from public, anon, authenticated;

create function public.aq_voice_execution(p_conversation uuid, p_command uuid, p_revision integer, p_request uuid, p_operation text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_farm uuid := aquavoice_private.owned_farm();
  v_now timestamptz;
  v_problem text;
  v_receipt aquavoice_private.voice_executions%rowtype;
  v_session aquavoice_private.command_conversations%rowtype;
  v_secret text;
  v_mac bytea;
  v_claimed_mac bytea;
  v_mac_difference integer := 0;
  v_json text;
  v_confirmed jsonb;
  v_activity jsonb;
  v_pond uuid;
  v_crop uuid;
  v_id uuid;
  v_version bigint;
  v_date date;
  v_time time;
  v_until timestamptz;
begin
  if v_user is null or p_conversation is null or p_command is null or p_revision is null or p_revision <= 0 or
     p_request is null or p_operation is null or p_operation not in ('execute','status','undo') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 300900));
  v_now := clock_timestamp();
  v_problem := aquavoice_private.check_voice_request(v_user, p_command, p_request, p_operation, v_now);
  if v_problem is not null then return jsonb_build_object('ok', false, 'code', v_problem); end if;

  select * into v_receipt from aquavoice_private.voice_executions where farm_id = v_farm and user_id = v_user and command_id = p_command;
  if found then
    if v_receipt.conversation_id <> p_conversation or v_receipt.revision <> p_revision then
      return jsonb_build_object('ok', false, 'code', 'stale');
    end if;
    if v_receipt.undone_at is not null then
      return jsonb_build_object('ok', true, 'state', 'undone', 'activityId', v_receipt.activity_id);
    end if;
    select activity_version into v_version from public.activities
      where farm_id = v_farm and id = v_receipt.activity_id and source = 'voice' for update;
    if not found then return jsonb_build_object('ok', true, 'state', 'removed', 'activityId', v_receipt.activity_id); end if;
    v_now := clock_timestamp();
    if v_version = v_receipt.activity_version and not exists (
      select 1 from aquavoice_private.voice_executions where farm_id = v_farm and execution_order > v_receipt.execution_order
    ) then v_until := v_receipt.saved_at + interval '5 minutes'; end if;
    if p_operation = 'undo' then
      if v_until is null or v_until <= v_now then return jsonb_build_object('ok', false, 'code', 'undo_unavailable'); end if;
      if not public.aq_delete_activity(v_receipt.activity_id) then
        return jsonb_build_object('ok', false, 'code', 'undo_unavailable');
      end if;
      update aquavoice_private.voice_executions set undone_at = v_now where farm_id = v_farm and command_id = p_command;
      return jsonb_build_object('ok', true, 'state', 'undone', 'activityId', v_receipt.activity_id);
    end if;
    select payload into strict v_activity from public.aq_activity_records where farm_id = v_farm and id = v_receipt.activity_id;
    return jsonb_build_object('ok', true, 'state', 'already_saved', 'activity', v_activity, 'undoUntil', v_until);
  end if;
  if p_operation = 'undo' then return jsonb_build_object('ok', false, 'code', 'undo_unavailable'); end if;

  select * into v_session from aquavoice_private.command_conversations
    where farm_id = v_farm and user_id = v_user and conversation_id = p_conversation for update;
  if not found or v_session.expires_at <= v_now then return jsonb_build_object('ok', false, 'code', 'expired'); end if;
  v_now := clock_timestamp();
  if v_session.revision <> p_revision then return jsonb_build_object('ok', false, 'code', 'stale'); end if;
  if v_session.lease_until > v_now then return jsonb_build_object('ok', false, 'code', 'busy'); end if;
  if to_regclass('vault.decrypted_secrets') is not null then
    select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'aquavoice_execution_secret';
  else
    -- Standalone PostgreSQL integration environments can provide the same secret privately.
    select secret into v_secret from aquavoice_private.voice_execution_key where singleton;
  end if;
  if v_secret is null or v_secret !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'configuration');
  end if;
  if v_session.snapshot is null or left(v_session.snapshot, 44) !~ '^[A-Za-z0-9_-]{43}[.]$' then
    return jsonb_build_object('ok', false, 'code', 'unconfirmed');
  end if;
  v_json := substr(v_session.snapshot, 45);
  v_mac := extensions.hmac(convert_to(concat_ws(chr(10), 'aquavoice-command-v1', v_user, v_farm, p_conversation, v_json), 'UTF8'),
    convert_to(v_secret, 'UTF8'), 'sha256');
  v_claimed_mac := decode(translate(left(v_session.snapshot, 43), '-_', '+/') || '=', 'base64');
  for i in 0..31 loop
    v_mac_difference := v_mac_difference | (get_byte(v_mac, i) # get_byte(v_claimed_mac, i));
  end loop;
  if v_mac_difference <> 0 then
    return jsonb_build_object('ok', false, 'code', 'unconfirmed');
  end if;
  v_confirmed := v_json::jsonb;
  if (v_confirmed->>'revision')::integer is distinct from p_revision then return jsonb_build_object('ok', false, 'code', 'stale'); end if;
  if v_confirmed->>'expiresAt' is null or (v_confirmed->>'expiresAt')::timestamptz <= v_now then
    return jsonb_build_object('ok', false, 'code', 'expired');
  end if;
  v_activity := v_confirmed #> '{preview,activity}';
  if v_confirmed->>'status' is distinct from 'confirmed' or v_activity->>'id' is distinct from p_command::text or
     v_activity->>'source' is distinct from 'voice' then
    return jsonb_build_object('ok', false, 'code', 'unconfirmed');
  end if;
  if p_operation = 'status' then
    return jsonb_build_object('ok', true, 'state', 'ready', 'preview', v_confirmed->'preview');
  end if;

  v_pond := (v_activity->>'pondId')::uuid;
  v_crop := (v_activity->>'cropCycleId')::uuid;
  v_date := (v_activity->>'date')::date;
  v_time := coalesce((v_confirmed #>> '{preview,time}')::time, (v_activity->>'feedingTime')::time);
  if v_pond is not null and not exists (select 1 from public.ponds where id = v_pond and farm_id = v_farm) then
    return jsonb_build_object('ok', false, 'code', 'invalid_activity');
  end if;
  if v_crop is not null and not exists (
    select 1 from public.crop_cycles c where c.id = v_crop and c.pond_id = v_pond
      and c.status in ('active','harvested') and c.stocking_date <= v_date and (c.harvest_date is null or c.harvest_date >= v_date)
  ) then return jsonb_build_object('ok', false, 'code', 'invalid_activity'); end if;
  if v_time = '24:00'::time or
    (v_activity->>'type' = 'feed' and (v_activity->>'kg')::numeric <= 0) or
    (v_activity->>'type' = 'sales' and ((v_activity->>'kg')::numeric <= 0 or (v_activity->>'inr')::numeric <= 0)) or
    (v_activity->>'type' = 'expense' and (v_activity->>'inr')::numeric <= 0) then
    return jsonb_build_object('ok', false, 'code', 'invalid_activity');
  end if;

  begin
    v_id := aquavoice_private.aq_write_activity(v_activity, 'add', 'voice', p_command);
    if v_time is not null then
      update public.activities set occurred_at = (v_date + v_time) at time zone 'Asia/Kolkata', time_specified = true
      where farm_id = v_farm and id = v_id;
    end if;
    select activity_version into strict v_version from public.activities where farm_id = v_farm and id = v_id;
    insert into aquavoice_private.voice_executions (farm_id,user_id,command_id,conversation_id,revision,activity_id,activity_version,saved_at)
      values (v_farm,v_user,p_command,p_conversation,p_revision,v_id,v_version,v_now);
    select payload into strict v_activity from public.aq_activity_records where farm_id = v_farm and id = v_id;
    return jsonb_build_object('ok', true, 'state', 'saved', 'activity', v_activity, 'undoUntil', v_now + interval '5 minutes');
  exception when data_exception or integrity_constraint_violation then
    return jsonb_build_object('ok', false, 'code', 'invalid_activity');
  end;
end;
$$;
revoke all on function public.aq_voice_execution(uuid, uuid, integer, uuid, text) from public, anon, authenticated;
grant execute on function public.aq_voice_execution(uuid, uuid, integer, uuid, text) to authenticated;

commit;
