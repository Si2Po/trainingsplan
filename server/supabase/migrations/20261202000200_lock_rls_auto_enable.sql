-- Supabase legt beim Projektstart public.rls_auto_enable() (SECURITY DEFINER) an.
-- Über die REST-API soll sie niemand aufrufen können; der Event-Trigger läuft weiter.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
