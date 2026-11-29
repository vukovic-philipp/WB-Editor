import { describe, expect, it } from 'vitest';
import { newEntry, newPlacement } from '../src/data/factory';
import { daysLeft } from '../src/app/TrashPage';
import { freshBoard } from './helpers';

describe('trash', () => {
  it('purging a board sends entries that only lived on it to the trash', async () => {
    const { store, world } = await freshBoard();
    const sub = newEntry('board', { title: 'Sub' });
    const onlyHere = newEntry('note', { title: 'only here' });
    const shared = newEntry('note', { title: 'shared' });
    await store.write({
      entries: { [sub.id]: sub, [onlyHere.id]: onlyHere, [shared.id]: shared },
      placements: Object.fromEntries(
        [
          newPlacement(world.id, sub.id),
          newPlacement(sub.id, onlyHere.id),
          newPlacement(sub.id, shared.id),
          newPlacement(world.id, shared.id), // also on the world
        ].map((p) => [p.id, p]),
      ),
      edges: {},
    });
    await store.write({
      entries: { [sub.id]: { ...sub, deletedAt: Date.now() } },
      placements: {},
      edges: {},
    });
    await store.purgeEntry(sub.id);

    expect(await store.getEntry(sub.id)).toBeUndefined();
    expect((await store.getEntry(onlyHere.id))?.deletedAt).not.toBeNull();
    expect((await store.getEntry(shared.id))?.deletedAt).toBeNull();
    const data = await store.loadBoard(world.id);
    expect(Object.values(data!.entries).map((e) => e.title)).toContain('shared');
  });

  it('purging an image removes its file only when nothing else uses it', async () => {
    const { store, world } = await freshBoard();
    const blob = new Blob(['x'], { type: 'image/png' });
    await store.putAsset({
      id: 'a1',
      filename: 'a.png',
      mime: 'image/png',
      bytes: 1,
      blob,
      thumb: blob,
    });
    const one = newEntry('image', { assetId: 'a1', deletedAt: 1 });
    const two = newEntry('image', { assetId: 'a1', deletedAt: 1 });
    await store.write({
      entries: { [one.id]: one, [two.id]: two },
      placements: {
        p1: newPlacement(world.id, one.id, { id: 'p1' }),
        p2: newPlacement(world.id, two.id, { id: 'p2' }),
      },
      edges: {},
    });
    await store.purgeEntry(one.id);
    expect(await store.getAsset('a1')).toBeDefined();
    expect(await store.storageUsed()).toBe(1);
    await store.purgeEntry(two.id);
    expect(await store.getAsset('a1')).toBeUndefined();
    expect(await store.storageUsed()).toBe(0);
  });

  it('counts the 30-day restore window', () => {
    const day = 86_400_000;
    const e = newEntry('note', { deletedAt: 1_000_000 });
    expect(daysLeft(e, 1_000_000)).toBe(30);
    expect(daysLeft(e, 1_000_000 + 10 * day)).toBe(20);
    expect(daysLeft(e, 1_000_000 + 31 * day)).toBeLessThanOrEqual(0);
  });
});
