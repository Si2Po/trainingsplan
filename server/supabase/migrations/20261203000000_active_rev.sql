-- Versionsnummer für active_session: Uhr und Handy schreiben während einer gemeinsamen Einheit
-- gleichzeitig. Die Edge Function speichert nur, wenn rev noch stimmt, sonst rechnet sie neu.
alter table public.active_session add column if not exists rev integer not null default 0;
