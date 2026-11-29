import { describe, expect, it } from 'vitest';
import { newEntry, newPlacement } from '../src/data/factory';
import { freshBoard } from './helpers';

describe('local store', () => {
  it('lists only live worlds', async () => {
    const { store, world } = await freshBoard();
    const gone = newEntry('board', { title: 'Gone', accent: '#000', deletedAt: 1 });
    const plain = newEntry('board', { title: 'Sub-board' });
    await store.write({
      entries: { [gone.id]: gone, [plain.id]: plain },
      placements: {},
      edges: {},
    });
    expect((await store.listWorlds()).map((w) => w.id)).toEqual([world.id]);
  });

  it('loads a board with its placements and entries, hiding trashed ones', async () => {
    const { store, world } = await freshBoard();
    const live = newEntry('note');
    const trashed = newEntry('note', { deletedAt: 5 });
    const p1 = newPlacement(world.id, live.id);
    const p2 = newPlacement(world.id, trashed.id);
    await store.write({
      entries: { [live.id]: live, [trashed.id]: trashed },
      placements: { [p1.id]: p1, [p2.id]: p2 },
      edges: {},
    });
    const data = await store.loadBoard(world.id);
    expect(Object.keys(data!.placements)).toEqual([p1.id]);
    expect(data!.entries[trashed.id]).toBeUndefined();
  });

  it('returns undefined for a missing or trashed board', async () => {
    const { store, world } = await freshBoard();
    expect(await store.loadBoard('nope')).toBeUndefined();
    await store.write({
      entries: { [world.id]: { ...world, deletedAt: 1 } },
      placements: {},
      edges: {},
    });
    expect(await store.loadBoard(world.id)).toBeUndefined();
  });
});
