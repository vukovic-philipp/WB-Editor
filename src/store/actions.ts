import { getStore } from '../data';
import { colorOf } from '../data/color';
import { newEdge, newEntry, newId, newPlacement } from '../data/factory';
import type { AssetRecord, Edge, EdgeKind, Entry, Patch, Placement } from '../data/types';
import { processImage } from '../features/images';
import { tidy as tidyLayout, connectedComponent } from '../features/layout';
import { useBoardStore, saveQueue } from './boardStore';
import { emptyPatch, makeCommand } from './patch';

const DEFAULTS = {
  note: { width: 260, height: 180 },
  board: { width: 220, height: 130 },
  file: { width: 240, height: 84 },
  /** Mindmap branches are small: the title is the content. */
  mindmap: { width: 200, height: 84 },
};

export const MAX_FILE_BYTES = 50 * 1024 * 1024; // free plan limit per file

const maxZ = (ps: Record<string, Placement>) =>
  Object.values(ps).reduce((m, p) => Math.max(m, p.z), 0);

function ctx() {
  const s = useBoardStore.getState();
  if (!s.boardId) throw new Error('No board loaded');
  return { boardId: s.boardId, state: s.state, commit: s.commit };
}

/** `version` is the last server version we saw; only the database increments it. */
function touch<T extends { updatedAt: number }>(v: T): T {
  return { ...v, updatedAt: Date.now() };
}

/** Returns the id of the new placement. */
export function createNote(x: number, y: number): string {
  const { boardId, state, commit } = ctx();
  const entry = newEntry('note');
  const placement = newPlacement(boardId, entry.id, {
    x,
    y,
    ...DEFAULTS.note,
    z: maxZ(state.placements) + 1,
  });
  commit(
    makeCommand('Add note', state, {
      ...emptyPatch(),
      entries: { [entry.id]: entry },
      placements: { [placement.id]: placement },
    }),
  );
  return placement.id;
}

export function createBoardCard(x: number, y: number, title = 'Untitled board'): string {
  const { boardId, state, commit } = ctx();
  const entry = newEntry('board', { title });
  const placement = newPlacement(boardId, entry.id, {
    x,
    y,
    ...DEFAULTS.board,
    z: maxZ(state.placements) + 1,
  });
  commit(
    makeCommand('Add board', state, {
      ...emptyPatch(),
      entries: { [entry.id]: entry },
      placements: { [placement.id]: placement },
    }),
  );
  return placement.id;
}

export async function addImage(file: File, x: number, y: number): Promise<string> {
  const img = await processImage(file);
  const asset: AssetRecord = {
    id: newId(),
    filename: file.name,
    mime: img.mime,
    bytes: img.blob.size,
    blob: img.blob,
    thumb: img.thumb,
  };
  await getStore().putAsset(asset);
  const { boardId, state, commit } = ctx();
  const width = Math.min(320, img.width);
  const height = Math.round((width * img.height) / img.width);
  const entry = newEntry('image', {
    title: file.name.replace(/\.[^.]+$/, ''),
    assetId: asset.id,
  });
  const placement = newPlacement(boardId, entry.id, {
    x,
    y,
    width,
    height,
    z: maxZ(state.placements) + 1,
  });
  commit(
    makeCommand('Add image', state, {
      ...emptyPatch(),
      entries: { [entry.id]: entry },
      placements: { [placement.id]: placement },
    }),
  );
  return placement.id;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One undo step for any number of moved cards. Also brings them to the front. */
export function movePlacements(moves: Record<string, { x: number; y: number }>): void {
  const { state, commit } = ctx();
  const after = emptyPatch();
  let z = maxZ(state.placements);
  for (const [id, pos] of Object.entries(moves)) {
    const p = state.placements[id];
    if (!p) continue;
    if (p.x === pos.x && p.y === pos.y) continue;
    after.placements[id] = touch({ ...p, x: pos.x, y: pos.y, z: ++z });
  }
  if (Object.keys(after.placements).length) commit(makeCommand('Move', state, after));
}

export function resizePlacement(id: string, box: Box): void {
  const { state, commit } = ctx();
  const p = state.placements[id];
  if (!p) return;
  commit(
    makeCommand('Resize', state, {
      ...emptyPatch(),
      placements: { [id]: touch({ ...p, ...box }) },
    }),
  );
}

export type EntryChanges = Partial<Pick<Entry, 'title' | 'content' | 'tags' | 'accent' | 'color'>>;

export function updateEntry(id: string, changes: EntryChanges): void {
  const { state, commit } = ctx();
  const e = state.entries[id];
  if (!e) return;
  const next: EntryChanges = { ...changes };
  if ('color' in next) next.color = colorOf(next.color);
  // Only a world has an accent, and it must stay a real colour.
  if ('accent' in next) {
    const accent = colorOf(next.accent);
    if (e.accent === null || accent === null) delete next.accent;
    else next.accent = accent;
  }
  commit(
    makeCommand('Edit', state, { ...emptyPatch(), entries: { [id]: touch({ ...e, ...next }) } }),
  );
}

/** Tints the entries behind the given cards. One undo step. `null` clears the tint. */
export function setColor(placementIds: string[], color: string | null): void {
  const { state, commit } = ctx();
  const next = colorOf(color);
  const after = emptyPatch();
  for (const id of placementIds) {
    const e = state.entries[state.placements[id]?.entryId ?? ''];
    if (e && colorOf(e.color) !== next) after.entries[e.id] = touch({ ...e, color: next });
  }
  if (Object.keys(after.entries).length) commit(makeCommand('Colour', state, after));
}

/**
 * Removing a card removes that placement. An entry left with no placements goes to the trash.
 */
export async function deletePlacements(ids: string[]): Promise<void> {
  await saveQueue.flush();
  const { state, commit } = ctx();
  const after = emptyPatch();
  const removedPerEntry = new Map<string, number>();
  for (const id of ids) {
    const p = state.placements[id];
    if (!p) continue;
    // Soft delete: the placement comes back if the entry is restored from the trash.
    after.placements[id] = { ...touch(p), deletedAt: Date.now() };
    removedPerEntry.set(p.entryId, (removedPerEntry.get(p.entryId) ?? 0) + 1);
  }
  const now = Date.now();
  // Connections to a removed card go with it (and come back with it).
  for (const edge of Object.values(state.edges)) {
    if (after.placements[edge.fromPlacement] || after.placements[edge.toPlacement]) {
      after.edges[edge.id] = { ...touch(edge), deletedAt: now };
    }
  }
  for (const [entryId, removed] of removedPerEntry) {
    const entry = state.entries[entryId];
    if (!entry) continue;
    const total = await getStore().countPlacements(entryId);
    if (total - removed <= 0) after.entries[entryId] = { ...touch(entry), deletedAt: now };
  }
  if (Object.keys(after.placements).length) commit(makeCommand('Delete', state, after));
}

/** Notes and images are copied. A board gets a second appearance of the same board. */
export function duplicatePlacements(ids: string[]): string[] {
  const { state, commit } = ctx();
  const after: Patch = emptyPatch();
  const created: string[] = [];
  const copyOf = new Map<string, string>();
  let z = maxZ(state.placements);
  for (const id of ids) {
    const p = state.placements[id];
    const e = p && state.entries[p.entryId];
    if (!p || !e) continue;
    let entryId = e.id;
    if (e.type !== 'board') {
      const copy = newEntry(e.type, {
        title: e.title,
        content: e.content,
        tags: [...e.tags],
        assetId: e.assetId,
      });
      after.entries[copy.id] = copy;
      entryId = copy.id;
    }
    const np = newPlacement(p.boardId, entryId, {
      x: p.x + 28,
      y: p.y + 28,
      width: p.width,
      height: p.height,
      z: ++z,
    });
    after.placements[np.id] = np;
    copyOf.set(id, np.id);
    created.push(np.id);
  }
  // Connections between two duplicated cards are duplicated too.
  for (const edge of Object.values(state.edges)) {
    const from = copyOf.get(edge.fromPlacement);
    const to = copyOf.get(edge.toPlacement);
    if (from && to) {
      const copy = newEdge(edge.boardId, from, to, { label: edge.label, kind: edge.kind });
      after.edges[copy.id] = copy;
    }
  }
  if (created.length) commit(makeCommand('Duplicate', state, after));
  return created;
}

// ───────────────────────── connections, mindmaps, layout ─────────────────────────

/** Connects two cards. Returns the edge id, or null if it is not allowed (same card, duplicate). */
export function connect(
  fromPlacement: string,
  toPlacement: string,
  kind: EdgeKind = 'free',
): string | null {
  const { boardId, state, commit } = ctx();
  if (fromPlacement === toPlacement) return null;
  if (!state.placements[fromPlacement] || !state.placements[toPlacement]) return null;
  const exists = Object.values(state.edges).some(
    (e) => e.fromPlacement === fromPlacement && e.toPlacement === toPlacement,
  );
  if (exists) return null;
  const edge = newEdge(boardId, fromPlacement, toPlacement, { kind });
  commit(makeCommand('Connect', state, { ...emptyPatch(), edges: { [edge.id]: edge } }));
  return edge.id;
}

export function updateEdge(id: string, changes: Partial<Pick<Edge, 'label' | 'kind'>>): void {
  const { state, commit } = ctx();
  const e = state.edges[id];
  if (!e) return;
  const next = { ...e, ...changes };
  if (next.label === e.label && next.kind === e.kind) return;
  commit(makeCommand('Edit connection', state, { ...emptyPatch(), edges: { [id]: touch(next) } }));
}

/** Removes connections for good (undo brings them back). */
export function deleteEdges(ids: string[]): void {
  const { state, commit } = ctx();
  const after = emptyPatch();
  for (const id of ids) if (state.edges[id]) after.edges[id] = null;
  if (Object.keys(after.edges).length) commit(makeCommand('Delete connection', state, after));
}

function childrenOf(state: ReturnType<typeof ctx>['state'], pid: string): Placement[] {
  return Object.values(state.edges)
    .filter((e) => e.kind === 'mindmap' && e.fromPlacement === pid)
    .map((e) => state.placements[e.toPlacement])
    .filter((p): p is Placement => !!p);
}

function parentOf(state: ReturnType<typeof ctx>['state'], pid: string): string | null {
  const edge = Object.values(state.edges).find(
    (e) => e.kind === 'mindmap' && e.toPlacement === pid,
  );
  return edge ? edge.fromPlacement : null;
}

/** New branch card under `parent`, connected to it. One undo step. */
function addBranch(parentId: string, x: number, y: number): string {
  const { boardId, state, commit } = ctx();
  const entry = newEntry('note');
  const placement = newPlacement(boardId, entry.id, {
    x,
    y,
    ...DEFAULTS.mindmap,
    z: maxZ(state.placements) + 1,
  });
  const edge = newEdge(boardId, parentId, placement.id, { kind: 'mindmap' });
  commit(
    makeCommand('Add branch', state, {
      entries: { [entry.id]: entry },
      placements: { [placement.id]: placement },
      edges: { [edge.id]: edge },
    }),
  );
  return placement.id;
}

/** Tab: a new child to the right of the card, below its other children. */
export function addMindmapChild(parentPlacementId: string): string | null {
  const { state } = ctx();
  const parent = state.placements[parentPlacementId];
  if (!parent) return null;
  const kids = childrenOf(state, parent.id);
  const x = kids.length ? Math.min(...kids.map((k) => k.x)) : parent.x + parent.width + 80;
  const y = kids.length
    ? Math.max(...kids.map((k) => k.y + k.height)) + 20
    : parent.y + (parent.height - DEFAULTS.mindmap.height) / 2;
  return addBranch(parent.id, x, y);
}

/** Enter: a new card next to this one with the same parent. A root has no siblings: it gets a child. */
export function addMindmapSibling(placementId: string): string | null {
  const { state } = ctx();
  const card = state.placements[placementId];
  if (!card) return null;
  const parentId = parentOf(state, card.id);
  if (!parentId) return addMindmapChild(card.id);
  const siblings = childrenOf(state, parentId);
  const y = Math.max(...siblings.map((k) => k.y + k.height)) + 20;
  return addBranch(parentId, card.x, y);
}

export function isMindmapCard(placementId: string): boolean {
  const { state } = ctx();
  return Object.values(state.edges).some(
    (e) =>
      e.kind === 'mindmap' && (e.fromPlacement === placementId || e.toPlacement === placementId),
  );
}

export type TidyResult = 'mindmap' | 'flow' | 'grid' | null;

/**
 * Auto-layout on request. One selected card tidies everything it is connected to; several cards
 * tidy just those. Mindmaps use a tree layout, other connections a layered flowchart layout,
 * unconnected cards a grid. One undo step.
 */
export function tidySelection(placementIds: string[]): TidyResult {
  const { state, commit } = ctx();
  const edges = Object.values(state.edges).map((e) => ({
    from: e.fromPlacement,
    to: e.toPlacement,
    kind: e.kind,
  }));
  const ids = placementIds.filter((id) => state.placements[id]);
  if (!ids.length) return null;
  const group = ids.length === 1 ? [...connectedComponent(ids, edges)] : ids;
  const nodes = group.flatMap((id) => {
    const p = state.placements[id];
    return p ? [{ id, x: p.x, y: p.y, width: p.width, height: p.height }] : [];
  });
  if (nodes.length < 2) return null;
  const { kind, positions } = tidyLayout(nodes, edges);
  const after = emptyPatch();
  for (const [id, pos] of Object.entries(positions)) {
    const p = state.placements[id];
    if (p && (Math.round(p.x) !== Math.round(pos.x) || Math.round(p.y) !== Math.round(pos.y))) {
      after.placements[id] = touch({ ...p, x: Math.round(pos.x), y: Math.round(pos.y) });
    }
  }
  if (Object.keys(after.placements).length) commit(makeCommand('Tidy', state, after));
  return kind;
}

// ───────────────────────── files and sharing ─────────────────────────

/** A file card. The file is only ever offered as a download, never shown inline. */
export async function addFile(file: File, x: number, y: number): Promise<string> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`“${file.name}” is larger than 50 MB, the limit per file.`);
  }
  const asset: AssetRecord = {
    id: newId(),
    filename: file.name,
    mime: file.type || 'application/octet-stream',
    bytes: file.size,
    blob: file,
  };
  await getStore().putAsset(asset);
  const { boardId, state, commit } = ctx();
  const entry = newEntry('file', { title: file.name, assetId: asset.id });
  const placement = newPlacement(boardId, entry.id, {
    x,
    y,
    ...DEFAULTS.file,
    z: maxZ(state.placements) + 1,
  });
  commit(
    makeCommand('Add file', state, {
      ...emptyPatch(),
      entries: { [entry.id]: entry },
      placements: { [placement.id]: placement },
    }),
  );
  return placement.id;
}

/**
 * Shows the entries behind the given cards on another board as well. They are the same entries:
 * edit one and every board shows the change. Entries already on that board are skipped.
 * This writes to the other board directly, so it is not part of this board's undo history.
 */
export async function addToBoard(
  placementIds: string[],
  targetBoardId: string,
): Promise<{ added: number; skipped: number }> {
  const { boardId, state } = ctx();
  if (targetBoardId === boardId) return { added: 0, skipped: placementIds.length };
  const target = await getStore().loadBoard(targetBoardId);
  if (!target) throw new Error('That board no longer exists.');

  const onTarget = new Set(Object.values(target.placements).map((p) => p.entryId));
  const targetCards = Object.values(target.placements);
  // New cards go in a row under what is already there.
  const left = targetCards.length ? Math.min(...targetCards.map((p) => p.x)) : 0;
  const below = targetCards.length ? Math.max(...targetCards.map((p) => p.y + p.height)) + 40 : 0;
  let z = targetCards.reduce((m, p) => Math.max(m, p.z), 0);
  let cursor = left;

  const patch = emptyPatch();
  let skipped = 0;
  const seen = new Set<string>();
  for (const id of placementIds) {
    const p = state.placements[id];
    if (!p || p.entryId === targetBoardId || onTarget.has(p.entryId) || seen.has(p.entryId)) {
      skipped++;
      continue;
    }
    seen.add(p.entryId);
    const np = newPlacement(targetBoardId, p.entryId, {
      x: cursor,
      y: below,
      width: p.width,
      height: p.height,
      z: ++z,
    });
    cursor += p.width + 40;
    patch.placements[np.id] = np;
  }
  const added = Object.keys(patch.placements).length;
  if (added) {
    saveQueue.enqueue(patch);
    await saveQueue.flush();
  }
  return { added, skipped };
}
