-- Rechte ausdrücklich vergeben (neue Supabase-Projekte geben neuen Tabellen keine Standardrechte).
-- anon: nichts. authenticated: nur was die RLS-Regeln erlauben. service_role: Edge Function.

revoke all on public.profiles, public.sessions, public.active_session, public.device_tokens from anon, authenticated;

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.sessions to authenticated;
grant select on public.active_session to authenticated;
grant select, delete on public.device_tokens to authenticated;

grant select, insert, update, delete on public.profiles, public.sessions, public.active_session, public.device_tokens
  to service_role;
