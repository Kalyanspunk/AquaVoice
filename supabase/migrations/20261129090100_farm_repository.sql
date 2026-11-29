begin;

-- Private helpers are used only by the narrowly granted, authenticated write RPCs.
create function aquavoice_private.owned_farm() returns uuid
language plpgsql stable set search_path = '' as $$
declare v_id uuid;
begin
  select f.id into v_id from public.farms f where f.owner_id = auth.uid();
  if v_id is null then raise exception 'Farm access denied' using errcode = '42501'; end if;
  return v_id;
end;
$$;

create function aquavoice_private.save_crop(v_pond uuid, p jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_date date := (p->>'stockedOn')::date;
  v_harvest date := (p->>'harvestedOn')::date;
  v_status public.aq_crop_status := coalesce(p->>'status', case when v_date is null then 'planned' else 'active' end)::public.aq_crop_status;
begin
  -- Serialize implicit edits to the current cycle on the pond row.
  perform 1 from public.ponds where id = v_pond for update;
  if not found then raise exception 'Pond access denied' using errcode = '42501'; end if;
  if p ? 'id' then
    select id into v_id from public.crop_cycles where pond_id = v_pond and id = (p->>'id')::uuid;
    if v_id is null then raise exception 'Crop access denied' using errcode = '42501'; end if;
  else
    select id into v_id from public.crop_cycles where pond_id = v_pond and status in ('active','planned')
      order by (status = 'active') desc limit 1;
  end if;
  if v_date > (now() at time zone 'Asia/Kolkata')::date or v_harvest > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Invalid crop date' using errcode = '22023';
  end if;
  if not (p ?| array['species','stockedOn','initialStock','status','harvestedOn']) then
    if v_id is not null then update public.crop_cycles set status = 'closed' where id = v_id; end if;
    return v_id;
  end if;
  if v_id is null then
    insert into public.crop_cycles (pond_id, species, stocking_date, initial_stock_count, status, harvest_date)
      values (v_pond, p->>'species', v_date, (p->>'initialStock')::integer, v_status, v_harvest)
      returning id into v_id;
  else
    update public.crop_cycles set species = p->>'species', stocking_date = v_date,
      initial_stock_count = (p->>'initialStock')::integer, status = v_status, harvest_date = v_harvest where id = v_id;
  end if;
  return v_id;
end;
$$;

create function aquavoice_private.save_pond(v_farm uuid, p jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.ponds as existing (id, farm_id, name, area_acres, status)
    values ((p->>'id')::uuid, v_farm, btrim(p->>'name'), (p->>'acres')::numeric, coalesce(p->>'status', 'open'))
    on conflict (id) do update set name = excluded.name, area_acres = excluded.area_acres,
      status = coalesce(p->>'status', existing.status) where existing.farm_id = v_farm
    returning id into v_id;
  if v_id is null then raise exception 'Pond access denied' using errcode = '42501'; end if;
  if p ? 'crop' then perform aquavoice_private.save_crop(v_id, p->'crop'); end if;
  return v_id;
end;
$$;

create function public.aq_onboard(p jsonb, p_language text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_farm uuid; v_pond jsonb;
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 102907));
  select id into v_farm from public.farms where owner_id = v_user;
  if v_farm is not null then return v_farm; end if;
  if jsonb_typeof(p->'ponds') is distinct from 'array' or jsonb_array_length(p->'ponds') > 200 then
    raise exception 'Invalid pond list' using errcode = '22023';
  end if;
  insert into public.profiles (id, full_name, phone, preferred_language)
    values (v_user, btrim(p->'profile'->>'name'), p->'profile'->>'phone', p_language)
    on conflict (id) do update set full_name = excluded.full_name, phone = excluded.phone,
      preferred_language = excluded.preferred_language;
  insert into public.farms (owner_id, name, village, district, state)
    values (v_user, btrim(p->'farm'->>'name'), coalesce(p->'farm'->>'location', ''),
      p->'farm'->>'district', p->'farm'->>'state')
    returning id into v_farm;
  for v_pond in select value from jsonb_array_elements(p->'ponds') loop
    perform aquavoice_private.save_pond(v_farm, v_pond);
  end loop;
  delete from public.onboarding_drafts where user_id = v_user;
  return v_farm;
end;
$$;

create function public.aq_save_draft(p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 102907));
  if exists (select 1 from public.farms where owner_id = v_user) then return false; end if;
  insert into public.onboarding_drafts (user_id, payload)
    values (v_user, p) on conflict (user_id) do update set payload = excluded.payload, updated_at = now();
  return true;
end;
$$;

create function public.aq_save_profile(p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_farm uuid := aquavoice_private.owned_farm(); v_user uuid := auth.uid();
begin
  update public.profiles set full_name = coalesce(btrim(p->'profile'->>'name'), full_name),
    phone = case when p->'profile' ? 'phone' then p->'profile'->>'phone' else phone end,
    preferred_language = coalesce(p->>'language', preferred_language)
    where id = v_user;
  if p ? 'farm' then
    update public.farms set name = btrim(p->'farm'->>'name'), village = coalesce(p->'farm'->>'location', ''),
      district = coalesce(p->'farm'->>'district', district), state = coalesce(p->'farm'->>'state', state)
      where id = v_farm and owner_id = v_user;
  end if;
  return true;
end;
$$;

create function public.aq_save_pond(p jsonb) returns uuid
language sql security definer set search_path = '' as $$
  select aquavoice_private.save_pond(aquavoice_private.owned_farm(), p);
$$;

create function public.aq_save_crop(p_pond uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_farm uuid := aquavoice_private.owned_farm();
begin
  if not exists (select 1 from public.ponds where id = p_pond and farm_id = v_farm) then
    raise exception 'Pond access denied' using errcode = '42501';
  end if;
  return aquavoice_private.save_crop(p_pond, p);
end;
$$;

-- The parent, subtype, and idempotency ledger commit or roll back together.
create function public.aq_write_activity(p jsonb, p_mode text, p_source text, p_key uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_farm uuid := aquavoice_private.owned_farm();
  v_pond uuid := (p->>'pondId')::uuid;
  v_cycle uuid := (p->>'cropCycleId')::uuid;
  v_id uuid;
  v_date date := (p->>'date')::date;
  v_kind public.aq_activity_type := (case p->>'type' when 'water' then 'water_quality' when 'sales' then 'sale' else p->>'type' end)::public.aq_activity_type;
  v_source public.aq_activity_source := p_source::public.aq_activity_source;
  v_fingerprint bytea := sha256(convert_to(p_source || ':' || (p - 'createdAt' - 'id')::text, 'UTF8'));
  v_original aquavoice_private.activity_requests%rowtype;
begin
  if v_date is null or v_date < date '1900-01-01' or v_date > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Invalid activity date' using errcode = '22023';
  end if;
  if v_cycle is null and v_pond is not null then
    select c.id into v_cycle from public.crop_cycles c join public.ponds pond on pond.id = c.pond_id
      where pond.id = v_pond and pond.farm_id = v_farm and c.status in ('active','harvested')
        and c.stocking_date <= v_date and (c.harvest_date is null or c.harvest_date >= v_date)
      order by c.stocking_date desc limit 1;
  end if;
  case p_mode
    when 'add' then
      if p_key is null then raise exception 'Idempotency key required' using errcode = '22023'; end if;
      insert into aquavoice_private.activity_requests (farm_id, request_id, fingerprint)
        values (v_farm, p_key, v_fingerprint) on conflict do nothing;
      if not found then
        select * into v_original from aquavoice_private.activity_requests
          where farm_id = v_farm and request_id = p_key;
        if v_original.activity_id is null or v_original.fingerprint <> v_fingerprint then
          raise exception 'Idempotency key already used' using errcode = '22023';
        end if;
        return v_original.activity_id;
      end if;
      insert into public.activities (farm_id, pond_id, crop_cycle_id, created_by, activity_type, occurred_at, notes, source, idempotency_key)
        values (v_farm, v_pond, v_cycle, auth.uid(), v_kind, v_date::timestamp at time zone 'Asia/Kolkata',
          coalesce(p->>'notes',''), v_source, p_key)
        returning id into v_id;
      update aquavoice_private.activity_requests set activity_id = v_id where farm_id = v_farm and request_id = p_key;
    when 'edit' then
      update public.activities set pond_id = v_pond, crop_cycle_id = v_cycle,
        occurred_at = case when (occurred_at at time zone 'Asia/Kolkata')::date = v_date then occurred_at
          else v_date::timestamp at time zone 'Asia/Kolkata' end,
        notes = coalesce(p->>'notes','')
        where id = (p->>'id')::uuid and farm_id = v_farm and activity_type = v_kind
        returning id into v_id;
      if v_id is null then raise exception 'Activity access denied' using errcode = '42501'; end if;
    else raise exception 'Unsupported activity operation' using errcode = '22023';
  end case;
  case v_kind
    when 'feed' then
      insert into public.feed_entries (activity_id, quantity_kg, feed_type, feeding_time)
        values (v_id, (p->>'kg')::numeric, p->>'feedType', (p->>'feedingTime')::time)
        on conflict (activity_id) do update set quantity_kg = excluded.quantity_kg, feed_type = excluded.feed_type, feeding_time = excluded.feeding_time;
    when 'water_quality' then
      insert into public.water_readings (activity_id, ph, dissolved_oxygen_mg_l, temperature_c, salinity_ppt, ammonia_mg_l)
        values (v_id, (p->>'ph')::numeric, (p->>'oxygen')::numeric, (p->>'temperature')::numeric, (p->>'salinity')::numeric, (p->>'ammonia')::numeric)
        on conflict (activity_id) do update set ph = excluded.ph, dissolved_oxygen_mg_l = excluded.dissolved_oxygen_mg_l, temperature_c = excluded.temperature_c, salinity_ppt = excluded.salinity_ppt, ammonia_mg_l = excluded.ammonia_mg_l;
    when 'expense' then
      insert into public.expenses (activity_id, amount_inr, category, description)
        values (v_id, (p->>'inr')::numeric, p->>'category', coalesce(p->>'description', p->>'notes', ''))
        on conflict (activity_id) do update set amount_inr = excluded.amount_inr, category = excluded.category, description = excluded.description;
    when 'mortality' then
      insert into public.mortality_entries (activity_id, count, suspected_reason)
        values (v_id, (p->>'count')::integer, p->>'suspectedReason')
        on conflict (activity_id) do update set count = excluded.count, suspected_reason = excluded.suspected_reason;
    when 'medicine' then
      insert into public.medicine_entries (activity_id, product_name, quantity, unit, purpose)
        values (v_id, p->>'product', (p->>'quantity')::numeric, p->>'unit', p->>'purpose')
        on conflict (activity_id) do update set product_name = excluded.product_name, quantity = excluded.quantity, unit = excluded.unit, purpose = excluded.purpose;
    when 'sale' then
      insert into public.sales_entries (activity_id, quantity_kg, amount_inr, buyer_name)
        values (v_id, (p->>'kg')::numeric, (p->>'inr')::numeric, p->>'buyer')
        on conflict (activity_id) do update set quantity_kg = excluded.quantity_kg, amount_inr = excluded.amount_inr, buyer_name = excluded.buyer_name;
    when 'note' then null;
  end case;
  return v_id;
end;
$$;

create function public.aq_delete_activity(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_farm uuid := aquavoice_private.owned_farm();
begin
  delete from public.activities where farm_id = v_farm and id = p_id;
  return found;
end;
$$;

-- The invoker reads the same RLS-protected tables as any authenticated API request.
create function public.aq_workspace() returns jsonb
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
        'activities', coalesce((select jsonb_agg(jsonb_build_object(
          'id', a.id, 'pondId', a.pond_id, 'date', (a.occurred_at at time zone f.timezone)::date,
          'createdAt', to_char(a.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
          'notes', a.notes, 'source', a.source,
          'type', case a.activity_type when 'water_quality' then 'water' when 'sale' then 'sales' else a.activity_type::text end
        ) || jsonb_strip_nulls(jsonb_build_object('cropCycleId', a.crop_cycle_id)) ||
        jsonb_strip_nulls(case a.activity_type
          when 'feed' then jsonb_build_object('kg', fe.quantity_kg, 'feedType', fe.feed_type, 'feedingTime', fe.feeding_time)
          when 'water_quality' then jsonb_build_object('ph', w.ph, 'oxygen', w.dissolved_oxygen_mg_l,
            'temperature', w.temperature_c, 'salinity', w.salinity_ppt, 'ammonia', w.ammonia_mg_l)
          when 'expense' then jsonb_build_object('inr', ex.amount_inr, 'category', ex.category, 'description', ex.description)
          when 'mortality' then jsonb_build_object('count', mo.count, 'suspectedReason', mo.suspected_reason)
          when 'medicine' then jsonb_build_object('product', me.product_name, 'dose', concat(me.quantity, ' ', me.unit),
            'quantity', me.quantity, 'unit', me.unit, 'purpose', me.purpose)
          when 'sale' then jsonb_build_object('kg', sa.quantity_kg, 'inr', sa.amount_inr, 'buyer', sa.buyer_name)
          else '{}'::jsonb end) order by a.occurred_at desc, a.created_at desc)
          from public.activities a
          left join public.feed_entries fe on fe.activity_id = a.id
          left join public.water_readings w on w.activity_id = a.id
          left join public.expenses ex on ex.activity_id = a.id
          left join public.mortality_entries mo on mo.activity_id = a.id
          left join public.medicine_entries me on me.activity_id = a.id
          left join public.sales_entries sa on sa.activity_id = a.id
          where a.farm_id = f.id), '[]'::jsonb)
      ) from public.farms f join public.profiles pr on pr.id = f.owner_id where f.owner_id = auth.uid()
    )
  );
$$;

revoke all on all functions in schema aquavoice_private from public, anon, authenticated;
revoke all on function public.aq_onboard(jsonb, text) from public, anon, authenticated;
grant execute on function public.aq_onboard(jsonb, text) to authenticated;
revoke all on function public.aq_save_draft(jsonb) from public, anon, authenticated;
grant execute on function public.aq_save_draft(jsonb) to authenticated;
revoke all on function public.aq_save_profile(jsonb) from public, anon, authenticated;
grant execute on function public.aq_save_profile(jsonb) to authenticated;
revoke all on function public.aq_save_pond(jsonb) from public, anon, authenticated;
grant execute on function public.aq_save_pond(jsonb) to authenticated;
revoke all on function public.aq_save_crop(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.aq_save_crop(uuid, jsonb) to authenticated;
revoke all on function public.aq_write_activity(jsonb, text, text, uuid) from public, anon, authenticated;
grant execute on function public.aq_write_activity(jsonb, text, text, uuid) to authenticated;
revoke all on function public.aq_delete_activity(uuid) from public, anon, authenticated;
grant execute on function public.aq_delete_activity(uuid) to authenticated;
revoke all on function public.aq_workspace() from public, anon, authenticated;
grant execute on function public.aq_workspace() to authenticated;

commit;
