-- Slide & Go — Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Apply this file in the Supabase SQL Editor before enabling VITE_BACKEND_PROVIDER=supabase.

-- 1. User Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Racer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Generated Custom Racer Personas
create table if not exists public.custom_personas (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  persona_id text not null,
  race_name text not null,
  intro_sentence text not null,
  start_announcement text not null,
  voice_style text not null,
  voice_name text not null,
  obstacle_sequence jsonb not null default '[]'::jsonb,
  npc_personas jsonb not null default '[]'::jsonb,
  event_quips jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (owner_id, persona_id)
);

create index if not exists idx_custom_personas_owner_created
  on public.custom_personas (owner_id, created_at desc);

alter table public.custom_personas enable row level security;

drop policy if exists "Users manage own personas" on public.custom_personas;
create policy "Users manage own personas"
  on public.custom_personas for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 3. Generated Custom Race Tracks
create table if not exists public.custom_tracks (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  track_id text not null,
  name text not null,
  theme_summary text not null,
  environment_style text not null,
  palette jsonb not null default '{}'::jsonb,
  segment_elevations jsonb not null default '[]'::jsonb,
  narrow_segment_indices jsonb not null default '[]'::jsonb,
  hazard_density double precision not null default 0.85,
  created_at timestamptz not null default now(),
  unique (owner_id, track_id)
);

create index if not exists idx_custom_tracks_owner_created
  on public.custom_tracks (owner_id, created_at desc);

alter table public.custom_tracks enable row level security;

drop policy if exists "Users manage own tracks" on public.custom_tracks;
create policy "Users manage own tracks"
  on public.custom_tracks for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

-- 4. Race History
create table if not exists public.race_history (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  entry_id text not null,
  track_name text not null,
  persona_name text not null,
  character_id text not null,
  kart_id text not null,
  rank integer not null check (rank between 1 and 4),
  finish_time_sec double precision not null,
  top_speed_kmh integer not null,
  powerups_used integer not null default 0,
  hits_taken integer not null default 0,
  created_at timestamptz not null default now(),
  unique (owner_id, entry_id)
);

create index if not exists idx_race_history_owner_created
  on public.race_history (owner_id, created_at desc);

alter table public.race_history enable row level security;

drop policy if exists "Users manage own race history" on public.race_history;
create policy "Users manage own race history"
  on public.race_history for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);
