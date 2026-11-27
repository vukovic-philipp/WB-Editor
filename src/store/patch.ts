import type { BoardState, Patch } from '../data/types';

export const emptyPatch = (): Patch => ({ entries: {}, placements: {} });

export function applyPatch(state: BoardState, patch: Patch): BoardState {
  const entries = { ...state.entries };
  for (const [id, v] of Object.entries(patch.entries)) {
    if (v) entries[id] = v;
    else delete entries[id];
  }
  const placements = { ...state.placements };
  for (const [id, v] of Object.entries(patch.placements)) {
    if (v) placements[id] = v;
    else delete placements[id];
  }
  return { entries, placements };
}

/** Later writes win. */
export function mergePatches(a: Patch, b: Patch): Patch {
  return {
    entries: { ...a.entries, ...b.entries },
    placements: { ...a.placements, ...b.placements },
  };
}

export interface Command {
  label: string;
  before: Patch;
  after: Patch;
}

/** Builds an undoable command; `before` is read from the current state. */
export function makeCommand(label: string, state: BoardState, after: Patch): Command {
  const before = emptyPatch();
  for (const id of Object.keys(after.entries)) before.entries[id] = state.entries[id] ?? null;
  for (const id of Object.keys(after.placements))
    before.placements[id] = state.placements[id] ?? null;
  return { label, before, after };
}

export function isEmptyPatch(p: Patch): boolean {
  return Object.keys(p.entries).length === 0 && Object.keys(p.placements).length === 0;
}
