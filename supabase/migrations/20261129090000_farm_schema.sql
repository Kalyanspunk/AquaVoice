begin;

create schema aquavoice_private;
revoke all on schema aquavoice_private from public, anon, authenticated;

create type public.aq_activity_type as enum ('feed', 'water_quality', 'expense', 'mortality', 'medicine', 'sale', 'note');
create type public.aq_activity_source as enum ('manual', 'voice');
create type public.aq_crop_status as enum ('planned', 'active', 'harvested', 'closed');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 1 and 80),
  phone text check (char_length(phone) <= 30),
  preferred_language text not null default 'en' check (preferred_language in ('en', 'te')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.farms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  village text not null default '' check (char_length(village) <= 100),
  district text check (char_length(district) <= 100),
  state text check (char_length(state) <= 100),
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.onboarding_drafts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 131072),
  updated_at timestamptz not null default now()
);
alter table public.onboarding_drafts enable row level security;
revoke all on public.onboarding_drafts from public, anon, authenticated;
grant select on public.onboarding_drafts to authenticated;
create policy aq_read_draft on public.onboarding_drafts for select to authenticated
  using (user_id = (select auth.uid()));

create table public.ponds (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  area_acres numeric check (area_acres > 0 and area_acres <= 100000),
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (farm_id, id)
);
create unique index aq_pond_unique_name on public.ponds (farm_id, lower(trim(name)));

create table public.crop_cycles (
  id uuid primary key default gen_random_uuid(),
  pond_id uuid not null references public.ponds(id) on delete cascade,
  species text check (species in ('vannamei','tiger','other')),
  stocking_date date,
  initial_stock_count integer check (initial_stock_count > 0),
  status public.aq_crop_status not null default 'planned',
  harvest_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pond_id, id),
  check (stocking_date is null or stocking_date between date '1900-01-01' and date '9999-12-31'),
  check (status not in ('active', 'harvested') or stocking_date is not null),
  check (harvest_date is null or (stocking_date is not null and harvest_date >= stocking_date)),
  check ((status = 'harvested') = (harvest_date is not null))
);
create unique index aq_crop_one_active on public.crop_cycles (pond_id) where status = 'active';
create unique index aq_crop_one_planned on public.crop_cycles (pond_id) where status = 'planned';

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  pond_id uuid,
  crop_cycle_id uuid,
  created_by uuid not null references auth.users(id) on delete cascade,
  activity_type public.aq_activity_type not null,
  occurred_at timestamptz not null,
  notes text not null default '' check (char_length(notes) <= 500),
  source public.aq_activity_source not null,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (farm_id, id),
  unique (id, activity_type),
  unique (farm_id, idempotency_key),
  foreign key (farm_id, created_by) references public.farms (id, owner_id) on delete cascade,
  foreign key (farm_id, pond_id) references public.ponds (farm_id, id) on delete cascade,
  foreign key (pond_id, crop_cycle_id) references public.crop_cycles (pond_id, id) on delete set null (crop_cycle_id),
  check (crop_cycle_id is null or pond_id is not null),
  check (activity_type not in ('feed','water_quality','mortality','medicine') or pond_id is not null),
  check (activity_type <> 'note' or char_length(trim(notes)) > 0)
);
create index aq_activity_farm_date on public.activities (farm_id, occurred_at desc);
create index aq_activity_pond_date on public.activities (pond_id, occurred_at desc) where pond_id is not null;
create index aq_activity_type_date on public.activities (farm_id, activity_type, occurred_at desc);
create index aq_activity_crop on public.activities (pond_id, crop_cycle_id) where crop_cycle_id is not null;

create table public.feed_entries (
  activity_id uuid primary key,
  activity_type public.aq_activity_type generated always as ('feed'::public.aq_activity_type) stored,
  quantity_kg numeric not null check (quantity_kg between 0 and 100000),
  feed_type text check (char_length(feed_type) <= 100),
  feeding_time time,
  foreign key (activity_id, activity_type) references public.activities (id, activity_type) on delete cascade
);

create table public.water_readings (
  activity_id uuid primary key,
  activity_type public.aq_activity_type generated always as ('water_quality'::public.aq_activity_type) stored,
  ph numeric check (ph between 0 and 14),
  dissolved_oxygen_mg_l numeric check (dissolved_oxygen_mg_l between 0 and 50),
  temperature_c numeric check (temperature_c between 0 and 60),
  salinity_ppt numeric check (salinity_ppt between 0 and 100),
  ammonia_mg_l numeric check (ammonia_mg_l between 0 and 50),
  check (num_nonnulls(ph, dissolved_oxygen_mg_l, temperature_c, salinity_ppt, ammonia_mg_l) > 0),
  foreign key (activity_id, activity_type) references public.activities (id, activity_type) on delete cascade
);

create table public.expenses (
  activity_id uuid primary key,
  activity_type public.aq_activity_type generated always as ('expense'::public.aq_activity_type) stored,
  amount_inr numeric not null check (amount_inr between 0 and 10000000 and scale(amount_inr) <= 2),
  category text not null check (category in ('fuel','feed','power','labour','supplies','other')),
  description text not null default '' check (char_length(description) <= 500),
  foreign key (activity_id, activity_type) references public.activities (id, activity_type) on delete cascade
);

create table public.mortality_entries (
  activity_id uuid primary key,
  activity_type public.aq_activity_type generated always as ('mortality'::public.aq_activity_type) stored,
  count integer not null check (count between 0 and 10000000),
  suspected_reason text check (char_length(suspected_reason) <= 100),
  foreign key (activity_id, activity_type) references public.activities (id, activity_type) on delete cascade
);

create table public.medicine_entries (
  activity_id uuid primary key,
  activity_type public.aq_activity_type generated always as ('medicine'::public.aq_activity_type) stored,
  product_name text not null check (char_length(trim(product_name)) between 1 and 80),
  quantity numeric not null check (quantity > 0 and quantity <= 100000),
  unit text not null check (char_length(trim(unit)) between 1 and 30),
  purpose text check (char_length(purpose) <= 100),
  foreign key (activity_id, activity_type) references public.activities (id, activity_type) on delete cascade
);

create table public.sales_entries (
  activity_id uuid primary key,
  activity_type public.aq_activity_type generated always as ('sale'::public.aq_activity_type) stored,
  quantity_kg numeric not null check (quantity_kg between 0 and 100000),
  amount_inr numeric not null check (amount_inr between 0 and 10000000 and scale(amount_inr) <= 2),
  buyer_name text check (char_length(buyer_name) <= 100),
  foreign key (activity_id, activity_type) references public.activities (id, activity_type) on delete cascade
);

create table public.voice_commands (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  transcript text check (char_length(transcript) <= 4000),
  detected_language text check (detected_language in ('en','te','mixed')),
  parsed_intent jsonb,
  status text not null check (status in ('received','needs_clarification','confirmed','failed','cancelled')),
  activity_id uuid,
  error_code text check (char_length(error_code) <= 80),
  created_at timestamptz not null default now(),
  foreign key (farm_id, user_id) references public.farms (id, owner_id) on delete cascade,
  foreign key (farm_id, activity_id) references public.activities (farm_id, id) on delete set null (activity_id)
);
create index aq_voice_farm_date on public.voice_commands (farm_id, created_at desc);

-- Retain only the request fingerprint after deletion to prevent a retry recreating a deleted record.
create table aquavoice_private.activity_requests (
  farm_id uuid not null references public.farms(id) on delete cascade,
  request_id uuid not null,
  fingerprint bytea not null,
  activity_id uuid,
  primary key (farm_id, request_id),
  foreign key (farm_id, activity_id) references public.activities (farm_id, id) on delete set null (activity_id)
);
alter table aquavoice_private.activity_requests enable row level security;

create function aquavoice_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger aq_touch_profiles before update on public.profiles
for each row execute function aquavoice_private.touch_updated_at();
create trigger aq_touch_farms before update on public.farms
for each row execute function aquavoice_private.touch_updated_at();
create trigger aq_touch_ponds before update on public.ponds
for each row execute function aquavoice_private.touch_updated_at();
create trigger aq_touch_crop_cycles before update on public.crop_cycles
for each row execute function aquavoice_private.touch_updated_at();
create trigger aq_touch_activities before update on public.activities
for each row execute function aquavoice_private.touch_updated_at();

-- Authenticated users read through RLS. The next migration grants only the narrow write RPCs.
revoke all on public.profiles, public.farms, public.ponds, public.crop_cycles, public.activities, public.feed_entries, public.water_readings, public.expenses, public.mortality_entries, public.medicine_entries, public.sales_entries, public.voice_commands from public, anon, authenticated;
grant select on public.profiles, public.farms, public.ponds, public.crop_cycles, public.activities, public.feed_entries, public.water_readings, public.expenses, public.mortality_entries, public.medicine_entries, public.sales_entries, public.voice_commands to authenticated;

alter table public.profiles enable row level security;
alter table public.farms enable row level security;
alter table public.ponds enable row level security;
alter table public.crop_cycles enable row level security;
alter table public.activities enable row level security;
alter table public.feed_entries enable row level security;
alter table public.water_readings enable row level security;
alter table public.expenses enable row level security;
alter table public.mortality_entries enable row level security;
alter table public.medicine_entries enable row level security;
alter table public.sales_entries enable row level security;
alter table public.voice_commands enable row level security;
create policy aq_read_profile on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy aq_read_farm on public.farms for select to authenticated
  using (owner_id = (select auth.uid()));
create policy aq_read_pond on public.ponds for select to authenticated
  using (exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid())));
create policy aq_read_crop on public.crop_cycles for select to authenticated
  using (exists (select 1 from public.ponds p join public.farms f on f.id = p.farm_id
                 where p.id = pond_id and f.owner_id = (select auth.uid())));
create policy aq_read_activity on public.activities for select to authenticated
  using (exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid())));
create policy aq_read_feed_entries on public.feed_entries for select to authenticated
  using (exists (select 1 from public.activities a where a.id = activity_id));
create policy aq_read_water_readings on public.water_readings for select to authenticated
  using (exists (select 1 from public.activities a where a.id = activity_id));
create policy aq_read_expenses on public.expenses for select to authenticated
  using (exists (select 1 from public.activities a where a.id = activity_id));
create policy aq_read_mortality_entries on public.mortality_entries for select to authenticated
  using (exists (select 1 from public.activities a where a.id = activity_id));
create policy aq_read_medicine_entries on public.medicine_entries for select to authenticated
  using (exists (select 1 from public.activities a where a.id = activity_id));
create policy aq_read_sales_entries on public.sales_entries for select to authenticated
  using (exists (select 1 from public.activities a where a.id = activity_id));
create policy aq_read_voice on public.voice_commands for select to authenticated
  using (user_id = (select auth.uid()) and exists
    (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid())));

commit;
