# WB-Editor

See README.md for status and layout. The design document defines scope and phases; do not add
features outside the current phase.

- Run `npm run lint && npm run build && npm test` before committing.
- Data access only through `Store` (`src/data/store.ts`). UI changes go through `src/store/actions.ts`
  so they are undoable and saved.
- `@xyflow/react` is v13: node changes use `useNodesState`; `NodeChangeset` has no `applyNodeChanges`.
- Never ship a Supabase service role key to the browser.
