-- Explicit table privileges for the Data API.
-- Newer Supabase projects no longer grant new tables to the API roles automatically, in which
-- case every request fails with "permission denied for table ...". Row Level Security still
-- decides which rows each user can see; these grants only let the signed-in role reach the tables.
-- Safe to run more than once, and safe on projects that already had the default grants.

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.asset, public.entry, public.placement to authenticated;

-- The anon role (not signed in) must never touch these tables.
revoke all on public.asset, public.entry, public.placement from anon;
