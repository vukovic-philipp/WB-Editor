-- Connections between cards on a board (mindmap branches, flowchart arrows, free lines).
create table public.edge (
  id             uuid primary key,
  owner_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version        integer not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  board_id       uuid not null constraint edge_board_fk references public.entry (id) on delete cascade,
  from_placement uuid not null constraint edge_from_fk  references public.placement (id) on delete cascade,
  to_placement   uuid not null constraint edge_to_fk    references public.placement (id) on delete cascade,
  label          text not null default '',
  kind           text not null default 'free' check (kind in ('mindmap', 'flow', 'free'))
);

create index edge_board_id_idx on public.edge (board_id);
create index edge_from_idx     on public.edge (from_placement);
create index edge_to_idx       on public.edge (to_placement);

create trigger edge_bump_version before insert or update on public.edge
  for each row execute function public.bump_version();

alter table public.edge enable row level security;
create policy edge_owner on public.edge for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

grant select, insert, update, delete on public.edge to authenticated;
revoke all on public.edge from anon;
