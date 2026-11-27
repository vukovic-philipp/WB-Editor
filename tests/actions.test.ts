import { describe, expect, it } from 'vitest';
import {
  createBoardCard,
  createNote,
  deletePlacements,
  duplicatePlacements,
  movePlacements,
  resizePlacement,
  updateEntry,
} from '../src/store/actions';
import { useBoardStore } from '../src/store/boardStore';
import { flush, freshBoard } from './helpers';

const st = () => useBoardStore.getState();

describe('board actions, undo and persistence', () => {
  it('creates a note, persists it, and undo/redo round-trips through the database', async () => {
    const { store, world } = await freshBoard();
    const pid = createNote(10, 20);
    await flush();
    expect((await store.loadBoard(world.id))!.placements[pid]).toMatchObject({ x: 10, y: 20 });

    st().undo();
    await flush();
    expect(st().state.placements[pid]).toBeUndefined();
    expect(Object.keys((await store.loadBoard(world.id))!.placements)).toHaveLength(0);

    st().redo();
    await flush();
    expect(Object.keys((await store.loadBoard(world.id))!.placements)).toEqual([pid]);
  });

  it('a new action clears the redo stack', async () => {
    await freshBoard();
    createNote(0, 0);
    st().undo();
    expect(st().redoStack).toHaveLength(1);
    createNote(1, 1);
    expect(st().redoStack).toHaveLength(0);
  });

  it('moving several cards is one undo step and ignores unchanged positions', async () => {
    await freshBoard();
    const a = createNote(0, 0);
    const b = createNote(100, 0);
    const steps = st().undoStack.length;
    movePlacements({ [a]: { x: 5, y: 5 }, [b]: { x: 100, y: 0 } });
    expect(st().undoStack.length).toBe(steps + 1);
    expect(st().state.placements[a]).toMatchObject({ x: 5, y: 5 });
    movePlacements({ [b]: { x: 100, y: 0 } });
    expect(st().undoStack.length).toBe(steps + 1);
    st().undo();
    expect(st().state.placements[a]).toMatchObject({ x: 0, y: 0 });
  });

  it('resizes and edits, bumping the version', async () => {
    await freshBoard();
    const pid = createNote(0, 0);
    resizePlacement(pid, { x: 1, y: 2, width: 300, height: 200 });
    expect(st().state.placements[pid]).toMatchObject({
      x: 1,
      y: 2,
      width: 300,
      height: 200,
      version: 2,
    });
    const eid = st().state.placements[pid]!.entryId;
    updateEntry(eid, { title: 'Hello' });
    expect(st().state.entries[eid]).toMatchObject({ title: 'Hello', version: 2 });
  });

  it('deleting the last placement trashes the entry; undo restores both', async () => {
    const { store, world } = await freshBoard();
    const pid = createNote(0, 0);
    const eid = st().state.placements[pid]!.entryId;
    await deletePlacements([pid]);
    expect(st().state.placements[pid]).toBeUndefined();
    expect(st().state.entries[eid]?.deletedAt).not.toBeNull();
    await flush();
    expect((await store.getEntry(eid))?.deletedAt).not.toBeNull();

    st().undo();
    await flush();
    expect(st().state.entries[eid]?.deletedAt).toBeNull();
    expect((await store.loadBoard(world.id))!.placements[pid]).toBeDefined();
  });

  it('keeps an entry that still appears elsewhere', async () => {
    await freshBoard();
    const pid = createBoardCard(0, 0);
    const [copy] = duplicatePlacements([pid]);
    const eid = st().state.placements[pid]!.entryId;
    expect(st().state.placements[copy!]!.entryId).toBe(eid); // boards are shared, not copied
    await deletePlacements([pid]);
    expect(st().state.entries[eid]?.deletedAt).toBeNull();
    await deletePlacements([copy!]);
    expect(st().state.entries[eid]?.deletedAt).not.toBeNull();
  });

  it('duplicating a note copies the entry', async () => {
    await freshBoard();
    const pid = createNote(0, 0);
    const eid = st().state.placements[pid]!.entryId;
    updateEntry(eid, { title: 'Original' });
    const [copy] = duplicatePlacements([pid]);
    const copyEntry = st().state.entries[st().state.placements[copy!]!.entryId]!;
    expect(copyEntry.id).not.toBe(eid);
    expect(copyEntry.title).toBe('Original');
    updateEntry(copyEntry.id, { title: 'Changed' });
    expect(st().state.entries[eid]?.title).toBe('Original');
  });

  it('a board can be nested and loaded on its own', async () => {
    const { store } = await freshBoard();
    const pid = createBoardCard(0, 0, 'Kingdom');
    const childId = st().state.placements[pid]!.entryId;
    await flush();
    await st().load(childId);
    expect(st().missing).toBe(false);
    expect(st().state.entries[childId]?.title).toBe('Kingdom');
    expect((await store.listWorlds()).map((w) => w.id)).not.toContain(childId);
  });
});
