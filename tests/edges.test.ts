import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_BYTES,
  addFile,
  addMindmapChild,
  addMindmapSibling,
  addToBoard,
  connect,
  createBoardCard,
  createNote,
  deleteEdges,
  deletePlacements,
  duplicatePlacements,
  isMindmapCard,
  movePlacements,
  tidySelection,
  updateEdge,
} from '../src/store/actions';
import { useBoardStore } from '../src/store/boardStore';
import { flush, freshBoard } from './helpers';

const st = () => useBoardStore.getState();
const edges = () => Object.values(st().state.edges);
const place = (pid: string) => st().state.placements[pid]!;

describe('connections', () => {
  it('connects two cards, saves it, and undo/redo round-trips', async () => {
    const { store, world } = await freshBoard();
    const a = createNote(0, 0);
    const b = createNote(400, 0);
    const id = connect(a, b, 'flow')!;
    expect(edges()).toHaveLength(1);
    await flush();
    expect((await store.loadBoard(world.id))!.edges[id]).toMatchObject({
      kind: 'flow',
      fromPlacement: a,
      toPlacement: b,
    });

    st().undo();
    expect(edges()).toHaveLength(0);
    st().redo();
    expect(edges()).toHaveLength(1);
  });

  it('refuses a card to itself, unknown cards and a duplicate', async () => {
    await freshBoard();
    const a = createNote(0, 0);
    const b = createNote(400, 0);
    expect(connect(a, a)).toBeNull();
    expect(connect(a, 'nope')).toBeNull();
    expect(connect(a, b)).not.toBeNull();
    expect(connect(a, b)).toBeNull();
    expect(connect(b, a)).not.toBeNull(); // the other direction is a different arrow
    expect(edges()).toHaveLength(2);
  });

  it('edits label and kind, and deleting a connection can be undone', async () => {
    await freshBoard();
    const a = createNote(0, 0);
    const b = createNote(400, 0);
    const id = connect(a, b)!;
    updateEdge(id, { label: 'betrays', kind: 'flow' });
    expect(st().state.edges[id]).toMatchObject({ label: 'betrays', kind: 'flow' });
    const steps = st().undoStack.length;
    updateEdge(id, { label: 'betrays' }); // unchanged: no new step
    expect(st().undoStack.length).toBe(steps);

    deleteEdges([id]);
    expect(edges()).toHaveLength(0);
    st().undo();
    expect(st().state.edges[id]).toMatchObject({ label: 'betrays' });
  });

  it('removing a card removes its connections; undo and trash restore bring them back', async () => {
    const { store, world } = await freshBoard();
    const a = createNote(0, 0);
    const b = createNote(400, 0);
    const c = createNote(800, 0);
    connect(a, b);
    connect(b, c);
    await deletePlacements([b]);
    expect(edges()).toHaveLength(0);
    await flush();
    expect(Object.keys((await store.loadBoard(world.id))!.edges)).toHaveLength(0);

    st().undo();
    expect(edges()).toHaveLength(2);

    // Same through the trash: delete, then restore the entry from there.
    await deletePlacements([b]);
    await flush();
    const entryId = (await store.listTrash())[0]!.id;
    await store.restoreEntry(entryId);
    const back = (await store.loadBoard(world.id))!;
    expect(Object.keys(back.edges)).toHaveLength(2);
  });

  it('duplicating connected cards duplicates the connection between them', async () => {
    await freshBoard();
    const a = createNote(0, 0);
    const b = createNote(400, 0);
    const c = createNote(800, 0);
    connect(a, b, 'flow');
    connect(b, c);
    const [a2, b2] = duplicatePlacements([a, b]);
    expect(edges()).toHaveLength(3);
    expect(edges().find((e) => e.fromPlacement === a2 && e.toPlacement === b2)).toMatchObject({
      kind: 'flow',
    });
  });
});

describe('mindmap shortcuts', () => {
  it('Tab adds a child to the right; further children stack below it', async () => {
    await freshBoard();
    const root = createNote(100, 100);
    const c1 = addMindmapChild(root)!;
    const c2 = addMindmapChild(root)!;
    expect(place(c1).x).toBeGreaterThan(place(root).x + place(root).width);
    expect(place(c2).x).toBe(place(c1).x);
    expect(place(c2).y).toBeGreaterThan(place(c1).y + place(c1).height - 1);
    expect(edges().filter((e) => e.kind === 'mindmap')).toHaveLength(2);
    expect(isMindmapCard(c1)).toBe(true);
  });

  it('a branch is one undo step: card and connection go together', async () => {
    await freshBoard();
    const root = createNote(0, 0);
    const steps = st().undoStack.length;
    const child = addMindmapChild(root)!;
    expect(st().undoStack.length).toBe(steps + 1);
    st().undo();
    expect(st().state.placements[child]).toBeUndefined();
    expect(edges()).toHaveLength(0);
  });

  it('Enter adds a sibling with the same parent; a root gets a child instead', async () => {
    await freshBoard();
    const root = createNote(0, 0);
    const first = addMindmapChild(root)!;
    const sibling = addMindmapSibling(first)!;
    const parentOf = (pid: string) => edges().find((e) => e.toPlacement === pid)?.fromPlacement;
    expect(parentOf(sibling)).toBe(root);
    expect(place(sibling).x).toBe(place(first).x);
    expect(place(sibling).y).toBeGreaterThan(place(first).y);

    const fromRoot = addMindmapSibling(root)!;
    expect(parentOf(fromRoot)).toBe(root);
  });
});

describe('tidy', () => {
  it('lays out a whole mindmap from one selected card, in one undo step', async () => {
    await freshBoard();
    const root = createNote(300, 300);
    const kids = [addMindmapChild(root)!, addMindmapChild(root)!, addMindmapChild(root)!];
    const grand = addMindmapChild(kids[0]!)!;
    // Throw everything around.
    movePlacements({
      [kids[0]!]: { x: 5, y: 900 },
      [kids[1]!]: { x: 900, y: 5 },
      [grand]: { x: 0, y: 0 },
    });
    const steps = st().undoStack.length;
    expect(tidySelection([kids[2]!])).toBe('mindmap'); // any card of the map selects the whole map
    expect(st().undoStack.length).toBe(steps + 1);
    expect(place(root)).toMatchObject({ x: 300, y: 300 });
    for (const k of kids) expect(place(k).x).toBeGreaterThan(300 + place(root).width);
    expect(place(grand).x).toBeGreaterThan(place(kids[0]!).x);

    st().undo();
    expect(place(kids[0]!)).toMatchObject({ x: 5, y: 900 });
  });

  it('lays out several selected cards as a flowchart or a grid', async () => {
    await freshBoard();
    const a = createNote(0, 0);
    const b = createNote(10, 10);
    const c = createNote(20, 20);
    expect(tidySelection([a, b, c])).toBe('grid');
    connect(a, b, 'flow');
    connect(b, c, 'flow');
    expect(tidySelection([a, b, c])).toBe('flow');
    expect(place(a).y).toBeLessThan(place(b).y);
    expect(place(b).y).toBeLessThan(place(c).y);
  });

  it('does nothing for a lone unconnected card', async () => {
    await freshBoard();
    const a = createNote(0, 0);
    expect(tidySelection([a])).toBeNull();
  });
});

describe('files', () => {
  it('adds a file card with the file stored and no thumbnail', async () => {
    const { store } = await freshBoard();
    const file = new File([new Uint8Array([1, 2, 3])], 'lore.pdf', { type: 'application/pdf' });
    const pid = await addFile(file, 5, 6);
    const entry = st().state.entries[place(pid).entryId]!;
    expect(entry).toMatchObject({ type: 'file', title: 'lore.pdf' });
    const asset = (await store.getAsset(entry.assetId!))!;
    expect(asset).toMatchObject({ filename: 'lore.pdf', mime: 'application/pdf', bytes: 3 });
    expect(asset.thumb).toBeUndefined();
  });

  it('rejects files over 50 MB without storing anything', async () => {
    await freshBoard();
    const big = new File(['x'], 'huge.bin');
    Object.defineProperty(big, 'size', { value: MAX_FILE_BYTES + 1 });
    await expect(addFile(big, 0, 0)).rejects.toThrow(/50 MB/);
    expect(Object.keys(st().state.placements)).toHaveLength(0);
  });
});

describe('add to another board', () => {
  it('shows the same entry on another board, once', async () => {
    const { store } = await freshBoard();
    const note = createNote(0, 0);
    const boardCard = createBoardCard(500, 0, 'Elsewhere');
    const target = place(boardCard).entryId;
    await flush();

    expect(await addToBoard([note], target)).toEqual({ added: 1, skipped: 0 });
    expect(await addToBoard([note], target)).toEqual({ added: 0, skipped: 1 }); // already there

    const other = (await store.loadBoard(target))!;
    const entryId = place(note).entryId;
    expect(Object.values(other.placements).map((p) => p.entryId)).toEqual([entryId]);
    expect(await store.countPlacements(entryId)).toBe(2);
    // Same entry: editing it is visible from both boards.
    expect(other.entries[entryId]).toBeDefined();
  });

  it('refuses a board onto itself, and a missing board', async () => {
    await freshBoard();
    const note = createNote(0, 0);
    const here = st().boardId!;
    expect(await addToBoard([note], here)).toEqual({ added: 0, skipped: 1 });
    await expect(addToBoard([note], 'gone')).rejects.toThrow(/no longer exists/);
  });

  it('never puts a board inside itself', async () => {
    await freshBoard();
    const boardCard = createBoardCard(0, 0, 'Self');
    const id = place(boardCard).entryId;
    await flush();
    expect(await addToBoard([boardCard], id)).toEqual({ added: 0, skipped: 1 });
  });
});
