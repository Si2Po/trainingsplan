-- Trainingsplan: Grundtabellen (SPEC 4.1).
-- Zugriff: Web-App mit Login direkt über RLS (nur eigene Zeilen).
-- Uhr und Kurzbefehl gehen über die Edge Function `api` (Service-Rolle + Geräte-Schlüssel).

-- ---------- profiles ----------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- sessions ----------
create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('A', 'B', 'BO')),
  day date not null,
  started_at timestamptz,
  finished_at timestamptz,
  mode text check (mode in ('kurz', 'normal', 'lang')),
  rpe smallint check (rpe between 1 and 5),
  note text,
  items jsonb not null default '[]'::jsonb,   -- Ergebnisse pro Übung inkl. Steigerung
  hr jsonb,                                   -- { avg, max }
  kcal integer,
  minutes integer,                            -- Dauer (bei Bouldern eingetragen)
  ups jsonb not null default '[]'::jsonb,     -- Änderungen fürs nächste Mal (Texte)
  health_synced_at timestamptz,
  deleted boolean not null default false,
  client_id text,                             -- macht Uploads idempotent
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);
create index sessions_user_day on public.sessions (user_id, day desc);

-- ---------- active_session ----------
create table public.active_session (
  user_id uuid primary key references auth.users (id) on delete cascade,
  session jsonb not null,                     -- { pid, type, preload, mode?, started_at? }
  events jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- device_tokens ----------
create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('watch', 'shortcut')),
  token_hash text not null unique,            -- SHA-256 (hex), der Schlüssel selbst wird nie gespeichert
  name text,
  created_at timestamptz not null default now(),
  last_seen timestamptz
);
create index device_tokens_user on public.device_tokens (user_id);

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.active_session enable row level security;
alter table public.device_tokens enable row level security;

create policy "eigenes Profil" on public.profiles
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "eigene Einheiten" on public.sessions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "eigene laufende Einheit lesen" on public.active_session
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Geräte-Schlüssel: nur ansehen und löschen; anlegen nur über die Edge Function.
create policy "eigene Geräte lesen" on public.device_tokens
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "eigene Geräte löschen" on public.device_tokens
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- updated_at automatisch
create function public.touch_updated_at() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger active_session_touch before update on public.active_session
  for each row execute function public.touch_updated_at();
