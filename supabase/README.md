# Supabase

Schema changes are SQL migrations in `migrations/`, applied in filename order.

**Apply (either way):**

- Dashboard: open _SQL Editor_, paste the migration file, run it.
- CLI: `supabase login`, `supabase link --project-ref <ref>`, `supabase db push`.

Run **all four** files, in order (init, grants, colour column, connections): the second one grants the signed-in role access to the tables. Newer
Supabase projects do not do that automatically, and without it every request fails with
"permission denied for table ...".

**One-time setup after the first migration:**

1. _Authentication → Sign In / Providers_: turn off **Allow new users to sign up**.
2. _Authentication → Users_: **Add user** with your email and password (tick auto-confirm).

The browser only ever gets the project URL and the publishable (anon) key. Never put the
`service_role` key or the database password in the app, in `.env` files used by Vite, or in Git.

**Row Level Security test** (`tests/rls.test.ts`, skipped by default): create two test users, then run

```bash
RLS_SUPABASE_URL=... RLS_SUPABASE_ANON_KEY=... \
RLS_USER_A_EMAIL=... RLS_USER_A_PASSWORD=... \
RLS_USER_B_EMAIL=... RLS_USER_B_PASSWORD=... npm test
```

It only touches rows owned by its own test users and deletes them again. Prefer a development
project; delete the test users afterwards.
