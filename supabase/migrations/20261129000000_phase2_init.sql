-- WB-Editor phase 2: schema, version trigger, Row Level Security, private storage bucket.
-- Run once per project (SQL editor, or `supabase db push`).

-- ───────────────────────── tables ─────────────────────────
create table public.asset (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  path        text not null,
  thumb_path  text,
  filename    text not null default '',
  mime        text not null default '',
  bytes       bigint not null default 0
);

create table public.entry (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  type        text not null check (type in ('note', 'image', 'file', 'board')),
  title       text not null default '',
  content     jsonb,
  tags        text[] not null default '{}',
  asset_id    uuid references public.asset (id) on delete set null,
  accent      text  -- set only on worlds (top-level boards)
);

create table public.placement (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  board_id    uuid not null constraint placement_board_fk  references public.entry (id) on delete cascade,
  entry_id    uuid not null constraint placement_entry_fk  references public.entry (id) on delete cascade,
  x           double precision not null default 0,
  y           double precision not null default 0,
  width       double precision not null default 240,
  height      double precision not null default 160,
  z           integer not null default 0
);

create index placement_board_id_idx on public.placement (board_id);
create index placement_entry_id_idx on public.placement (entry_id);
create index entry_owner_type_idx   on public.entry (owner_id, type);
create index entry_asset_id_idx     on public.entry (asset_id);

-- ───────────────────── optimistic-lock version ─────────────────────
-- The client sends the version it last saw. Updates are accepted only if it still matches
-- (`... where id = $1 and version = $2`); this trigger then increments it. The client can
-- never set the version itself.
create function public.bump_version() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
  else
    new.version := old.version + 1;
    new.owner_id := old.owner_id;
  end if;
  return new;
end;
$$;

create trigger asset_bump_version     before insert or update on public.asset     for each row execute function public.bump_version();
create trigger entry_bump_version     before insert or update on public.entry     for each row execute function public.bump_version();
create trigger placement_bump_version before insert or update on public.placement for each row execute function public.bump_version();

-- ───────────────────── Row Level Security ─────────────────────
alter table public.asset     enable row level security;
alter table public.entry     enable row level security;
alter table public.placement enable row level security;

create policy asset_owner on public.asset for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy entry_owner on public.entry for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy placement_owner on public.placement for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- ───────────────────── private storage bucket ─────────────────────
-- Paths are `{user_id}/{asset_id}` (and `{user_id}/{asset_id}.thumb`), served via signed URLs.
insert into storage.buckets (id, name, public, file_size_limit)
values ('assets', 'assets', false, 52428800)  -- 50 MB per file (free plan limit)
on conflict (id) do nothing;

create policy assets_select on storage.objects for select to authenticated
  using (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy assets_update on storage.objects for update to authenticated
  using (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'assets' and (storage.foldername(name))[1] = (select auth.uid())::text);
