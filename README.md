# WB-Editor

A private web app for worldbuilding: nested noteboards holding notes, images, files, mindmaps and
flowcharts, synced across PCs and an iPad. Design: _Worldbuilding Board – Software Design Document_.

Stack: Vite, React, TypeScript (strict), React Router, React Flow (`@xyflow/react`), Zustand, Tiptap,
Dexie (phase 1 storage). Supabase and Vercel arrive in phase 2.

## Status: all four phases (canvas, online, diagrams, worldbuilding)

Phase 1 (canvas, nested boards, notes, images, undo, touch) and phase 2:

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

## On the iPad

- **Notes open in a full-screen editor** (double-tap, or **Edit**): large text, title and text saved
  together as one undo step, formatting buttons right above the keyboard. The sheet is exactly as tall
  as the visible area, so the keyboard can never cover the text. On a computer notes still edit in place.
- **The keyboard comes up reliably.** Safari only shows it if a field is focused inside the tap
  itself, so every tap that starts editing first focuses a hidden input (`src/ui/keyboard.ts`) and
  hands focus on to the real field. Without that, the keyboard stayed down whenever the editor
  appeared a moment after the tap.
- **A title or caption low on the screen** is slid up above the keyboard when it opens.
- **Resizing and moving by finger** work; the page does not zoom on a double tap or when focusing a field.

## Diagrams (phase 3)

- **Connections** between any two cards, three kinds: _mindmap_ (curved, accent coloured), _flow_
  (curved with an arrowhead) and _line_ (dashed). Drag from a card's edge to another card, or use
  **Connect** (tap one card, then another, no handles needed, so it works with a finger). Select a
  connection to give it a label, change its kind or delete it. Double-click a label to edit it.
- **Mindmap by keyboard:** with a card selected, **Tab** adds a child, **Enter** a sibling. In a title
  field the same keys work while typing, so you can type a whole map without touching the mouse.
  On touch, use **Child** and **Sibling** in the selection bar.
- **Tidy** (selection bar) lays out on request, as one undo step: mindmaps as a tree
  (d3-hierarchy), other connected cards as a layered flowchart (dagre), unconnected cards on a grid.
  One selected card tidies everything it is connected to; several tidy just those.

## Worldbuilding (phase 4)

- **`[[` links:** type `[[` in a note to link to any entry. Click a link to jump to it.
- **Details** panel (selection bar): title, **tags**, **linked from** (backlinks) and **appears on**
  (every board that shows the entry).
- **Search** (`/search`, Ctrl/Cmd + K): titles, tags and text, ranked, with a snippet. A result opens
  the board that shows it and selects the card.
- **Files:** upload or drop any file up to 50 MB. They are only ever offered as a download (served as
  an attachment), never displayed in the page.
- **Add to board…** shows the same entry on another board. Edit it once, see it everywhere.

Limits worth knowing: a `[[link]]` keeps the title it had when it was inserted (renaming the target
does not rewrite old links; the link still works). Search runs in the browser over all entries, which
is fine for a personal archive of thousands of entries. Backlinks are computed from the notes, so
there is no separate `entry_link` table.

## Set up Supabase and Vercel

1. Run every file in `supabase/migrations/` once, in order (see `supabase/README.md`), disable
   sign-ups, add your user. The last two add the `color` column and the `edge` table. Until they are
   run, boards still open and everything else works; colouring a card or connecting two cards shows
   a save error that names the missing piece.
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
  canvas/     React Flow wrapper, toolbar, selection bar, connections, inspector, dialogs
  cards/      note, image, board
  store/      Zustand board store, actions (undo commands), patch, save queue
  data/       Store interface; local/ (Dexie) and supabase/
  features/   images, export/import, backup reminder, auto-layout, search and links, files
  ui/         styles, hooks
supabase/migrations/   SQL schema, RLS, storage bucket
tests/
```

All data access goes through the `Store` interface in `src/data/store.ts`. Every change is a `Patch`
(puts and deletes of entries and placements). The same patch drives the UI, undo, the save queue and
storage, so the local and Supabase stores are interchangeable.
