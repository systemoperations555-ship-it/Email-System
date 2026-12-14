-- Lock the shared app store to signed-in team members.
--
-- Before: the anon key (which ships inside the frontend) could read, change and delete every row of
-- public.app_store. After: only a signed-in Supabase Auth user whose email is in public.app_members can.
-- The backend connects with DATABASE_URL as the table owner and is not affected.
--
-- Run once in the Supabase SQL editor. Safe to run again.
-- Then: Authentication -> Users -> Add user (with "Auto Confirm User") for each person, and add their
-- email below. Also turn off public sign-ups: Authentication -> Sign In / Providers -> "Allow new users
-- to sign up" off.

BEGIN;

CREATE TABLE IF NOT EXISTS public.app_members (
    email text PRIMARY KEY CHECK (email = lower(email)),
    added_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_members FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.app_members FROM authenticated;
-- Explicit grants: newer Supabase projects do not grant table access to `authenticated` by default.
GRANT SELECT ON public.app_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_store TO authenticated;
DROP POLICY IF EXISTS "members can see themselves" ON public.app_members;
CREATE POLICY "members can see themselves" ON public.app_members
    FOR SELECT TO authenticated
    USING (email = lower(coalesce(auth.jwt() ->> 'email', '')));

CREATE OR REPLACE FUNCTION public.is_app_member() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.app_members m
        WHERE m.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
$$;
REVOKE EXECUTE ON FUNCTION public.is_app_member() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_app_member() TO authenticated;

DROP POLICY IF EXISTS "app can read" ON public.app_store;
DROP POLICY IF EXISTS "app can insert" ON public.app_store;
DROP POLICY IF EXISTS "app can update" ON public.app_store;
DROP POLICY IF EXISTS "app can delete" ON public.app_store;
DROP POLICY IF EXISTS "members can read" ON public.app_store;
DROP POLICY IF EXISTS "members can insert" ON public.app_store;
DROP POLICY IF EXISTS "members can update" ON public.app_store;
DROP POLICY IF EXISTS "members can delete" ON public.app_store;
REVOKE ALL ON public.app_store FROM anon;

CREATE POLICY "members can read" ON public.app_store
    FOR SELECT TO authenticated USING ((SELECT public.is_app_member()));
CREATE POLICY "members can insert" ON public.app_store
    FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members can update" ON public.app_store
    FOR UPDATE TO authenticated USING ((SELECT public.is_app_member())) WITH CHECK ((SELECT public.is_app_member()));
CREATE POLICY "members can delete" ON public.app_store
    FOR DELETE TO authenticated USING ((SELECT public.is_app_member()));

-- Team members (lowercase emails). Add one line per person:
-- INSERT INTO public.app_members (email) VALUES ('person@example.com') ON CONFLICT DO NOTHING;

COMMIT;
