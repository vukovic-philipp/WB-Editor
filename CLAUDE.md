# WB-Editor

See README.md for status and layout. The design document defines scope and phases; do not add
features outside the current phase.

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
