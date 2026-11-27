# WB-Editor

A private web app for worldbuilding: nested noteboards holding notes, images, files, mindmaps and
flowcharts, synced across PCs and an iPad. Design: *Worldbuilding Board – Software Design Document*.

Stack: Vite, React, TypeScript (strict), React Router, React Flow (`@xyflow/react`), Zustand, Tiptap,
Dexie (phase 1 storage). Supabase and Vercel arrive in phase 2.

## Status: phase 1 (canvas, local storage)

Done:

- Worlds (top-level boards) on a home screen, with one accent colour each.
- Boards at `/b/:boardId`, nested to any depth, with breadcrumbs that follow the path you navigated.
- Cards: notes (Tiptap rich text), images (resized to 2560 px, 400 px thumbnail, JPEG or PNG if
  transparent), boards. Create, move, resize, duplicate, multi-select, delete. Paste or drop images.
- Undo and redo per board session (one step per drag or edit).
- Save queue with a Saving / Saved / Not saved indicator, retry on failure, warning before closing
  with unsent changes.
- Removing a card removes that placement; an entry with no placements left goes to the trash
  (hidden for now, there is no trash screen yet).
- Touch: pinch zoom, one-finger pan, double-tap, a Select mode for box selection, an action bar with
  Edit / Open / Duplicate / Delete, 44 px targets, viewport tracking so the keyboard does not cover
  the page, web app manifest.

Not yet: trash screen, file cards, edges and diagrams (phase 3), links, backlinks, tags, search
(phase 4), auth, Supabase, export and import (phase 2).

Phase 1 data lives only in this browser. Treat it as test data (Safari can evict it).

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest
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
  data/       Store interface, local/ (Dexie), later supabase/
  features/   image processing; later search, links, export, layout
  ui/         styles, hooks
tests/
```

All data access goes through the `Store` interface in `src/data/store.ts`. Every change is a `Patch`
(puts and deletes of entries and placements). The same patch drives the UI, undo, the save queue and
storage, so phase 2 only needs a Supabase implementation of `Store`.
