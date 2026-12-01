# WB-Editor

See README.md for status and layout. All four phases of the design document are implemented; new
work should fit what the README describes or be asked for.

- Run `npm run lint && npm run build && npm test` before committing.
- Data access only through `Store` (`src/data/store.ts`). UI changes go through `src/store/actions.ts`
  so they are undoable and saved.
- `@xyflow/react` is v13: node changes use `useNodesState`; `NodeChangeset` has no `applyNodeChanges`.
- Never ship a Supabase service role key to the browser.
- `version` on a row is the last server version we saw. Only the database trigger increments it;
  never bump it in the client. The undo stack is rebased onto known versions before re-applying.
- Removing a card soft-deletes the placement (`deletedAt`), so the trash can restore it. `applyPatch`
  drops rows with `deletedAt` from the board state.
- No custom server. The service role key and database password never go in the app or in Git.
- Colours are `#rrggbb` only. Always read them through `colorOf` (storage, backups and the server are
  not trusted). The `color` column is optional on older databases: see `mapping.ts`.
- Anything that reads `localStorage` must do so inside a try/catch, including the lookup of
  `localStorage` itself (it can throw when storage is blocked).
- The save queue is kept in IndexedDB in every mode and flushes at most 5 s after the first unsent edit.
- A patch and the board state hold `entries`, `placements` and `edges`. Removing a card also
  soft-deletes its connections in the same patch. Deleting a connection itself is a hard delete.
- Connections attach to cards, not to handles: `WbEdge` draws between card borders, and
  `Handles` only exist so you can start and drop a drag. Never store handle ids.
- Search, `[[` autocomplete and backlinks run in the browser over `Store.listEntries()` (cached,
  merged with the open board). Links are stored as `entryLink` nodes (`id`, `label`) in the note.
- Files are only ever served as attachments (`getAssetUrl(..., download)`), never inline.
- Optional migrations (`color` column, `edge` table) must not stop older databases from working:
  see `mapping.ts` and `isMissingTable` in `supabaseStore.ts`.
- Layout functions in `features/layout.ts` are pure; keep them free of store and React imports.
- Props handed to `NodeResizer` (and any React Flow control that binds a drag handler) must keep the
  same identity between renders (`useCallback`). A new function each render makes React Flow re-bind
  the handler mid-gesture; on touch that silently kills the drag after its first move. Mouse hides it.
- Anything that should raise the iPad keyboard must call `primeKeyboard()` synchronously inside the
  tap/click handler. Focusing a field later (after a render, in an effect or a timeout) is ignored by Safari.
- While `useUi.interacting` is set (drag or resize in progress) the canvas must not rebuild nodes from
  the store. Set it on start and clear it before committing on end.
- Layout follows the visible area, not the window: use `--app-height` and `--vv-top` (see
  `useViewportHeight`), never `100vh`, for anything that must stay above the keyboard.
- There is no WebKit in the dev container. Touch can be emulated in Chromium (`hasTouch` plus CDP
  `Input.dispatchTouchEvent`); Safari's keyboard rules cannot, so say so when they matter.
