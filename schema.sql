-- Ruta360 shared database (Supabase / Postgres). Paste into Supabase → SQL Editor → Run.
-- Only signed-in team members can read or write. Turn off public sign-ups and invite each rep.

create extension if not exists pgcrypto;

create table if not exists public.ruta_visits (
  id uuid primary key default gen_random_uuid(),
  store_id text not null,
  outcome text not null check (outcome in ('order','noorder','followup','closed')),
  cases numeric,
  note text,
  rep_name text,
  rep_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists ruta_visits_store_idx on public.ruta_visits (store_id, created_at desc);

create table if not exists public.ruta_geo (
  store_id text primary key,
  lat double precision,
  lng double precision,
  quality text,            -- exact | street | manual | failed
  source text,             -- nominatim | photon | manual | none
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.ruta_store_meta (
  store_id text primary key,
  data jsonb not null default '{}'::jsonb,   -- buyer, phone, day, note; added stores: added, n, a, c, t
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.ruta_settings (
  key text primary key,     -- prices, cycle
  value jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);

alter table public.ruta_visits enable row level security;
alter table public.ruta_geo enable row level security;
alter table public.ruta_store_meta enable row level security;
alter table public.ruta_settings enable row level security;

-- Team members (any signed-in user) share everything. Visits: anyone reads, you can only delete your own.
drop policy if exists "team read visits" on public.ruta_visits;
create policy "team read visits" on public.ruta_visits for select to authenticated using (true);
drop policy if exists "team add visits" on public.ruta_visits;
create policy "team add visits" on public.ruta_visits for insert to authenticated with check (rep_id = auth.uid());
drop policy if exists "own delete visits" on public.ruta_visits;
create policy "own delete visits" on public.ruta_visits for delete to authenticated using (rep_id = auth.uid());

do $$ declare t text; begin
  foreach t in array array['ruta_geo','ruta_store_meta','ruta_settings'] loop
    execute format('drop policy if exists "team all %1$s" on public.%1$s', t);
    execute format('create policy "team all %1$s" on public.%1$s for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- Live updates
do $$ declare t text; begin
  foreach t in array array['ruta_visits','ruta_geo','ruta_store_meta','ruta_settings'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null; end;
  end loop;
end $$;

-- API access for signed-in users (needed if "Grant API access to new tables automatically" was left off)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.ruta_visits, public.ruta_geo, public.ruta_store_meta, public.ruta_settings to authenticated;
