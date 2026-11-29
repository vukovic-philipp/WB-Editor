# WB-Editor

A private web app for worldbuilding: nested noteboards holding notes, images, files, mindmaps and
flowcharts, synced across PCs and an iPad. Design: _Worldbuilding Board – Software Design Document_.

Stack: Vite, React, TypeScript (strict), React Router, React Flow (`@xyflow/react`), Zustand, Tiptap,
Dexie (phase 1 storage). Supabase and Vercel arrive in phase 2.

## Status: phase 2 (online)

Phase 1 (canvas, nested boards, notes, images, undo, touch) plus:

- **Auth:** one email and password account, sign-ups disabled. Nothing renders without a session.
- **Supabase `Store`:** Postgres with Row Level Security on every table, a private storage bucket,
  signed image URLs. Without `VITE_SUPABASE_*` the app falls back to a browser-only store (local mode).
- **Sync:** edits show instantly and are saved about 1 second after you pause. The queue is kept in
  IndexedDB, so unsent changes survive a reload, and it is flushed when the page is hidden. The board
  is refetched when the app regains focus.
- **Conflicts:** an update must match the row's `version` (a database trigger increments it). If a
  note was changed on another device, the server copy wins and your unsent text is kept as a
  "(conflict copy)" note next to it.
- **Trash:** removing a card removes that placement; an entry with none left goes to the trash
  (`/trash`), restorable for 30 days back onto its board. Purging is a manual button.
- **Export / import:** `/settings` exports a ZIP (`data.json` with a schema version, plus all image
  files). Import restores it into an empty account. A reminder shows after 14 days without an export.
- **Colours:** a world's accent can be any colour (pick one when creating it, change it later in the
  header). Cards, including boards, can be tinted from the selection bar. Every board has a
  background tint (header, _Background_). Light, dark or match-system theme in Settings. Tints are
  mixed with the surface colour, so each colour works in light and dark.
- **Storage display:** image bytes used out of the 1 GB free plan.

Not yet: file cards, edges and diagrams (phase 3), links, backlinks, tags, search (phase 4).

## Set up Supabase and Vercel

1. Run every file in `supabase/migrations/` once, in order (see `supabase/README.md`), disable
   sign-ups, add your user. The last one adds the `color` column; until it is run, colouring a card
   shows a save error, everything else works.
2. Put the project URL and the **publishable (anon) key** in `.env.local` (see `.env.example`) and in
   Vercel under _Settings → Environment Variables_. Never the `service_role` key.
3. Push to `main`; Vercel builds with `npm run build` and serves `dist` (`vercel.json` rewrites all
   routes to `index.html`, so board links survive a reload).

Only one Supabase project exists, so preview deployments and local development also talk to the
production data. Sign-in is still required, but treat unmerged code with care, and export first.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest (the RLS test is skipped unless RLS_* variables are set)
npm run lint
npm run build      # type check + production build
```

## Layout

```
src/
  app/        routes, pages, breadcrumb path
  canvas/     React Flow wrapper, toolbar, selection bar
  cards/      note, image, board
  store/      Zustand board store, actions (undo commands), patch, save queue
  data/       Store interface; local/ (Dexie) and supabase/
  features/   image processing, export/import, backup reminder; later search, links, layout
  ui/         styles, hooks
supabase/migrations/   SQL schema, RLS, storage bucket
tests/
```

All data access goes through the `Store` interface in `src/data/store.ts`. Every change is a `Patch`
(puts and deletes of entries and placements). The same patch drives the UI, undo, the save queue and
storage, so the local and Supabase stores are interchangeable.
