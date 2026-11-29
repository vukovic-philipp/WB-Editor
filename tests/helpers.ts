import { setStore } from '../src/data';
import { createLocalStore } from '../src/data/local/localStore';
import { newEntry } from '../src/data/factory';
import { useBoardStore, saveQueue } from '../src/store/boardStore';
import type { Store } from '../src/data/store';
import type { Entry } from '../src/data/types';

let n = 0;

/** Fresh in-memory database, a world, and the board loaded into the board store. */
export async function freshBoard(): Promise<{ store: Store; world: Entry }> {
  const store = createLocalStore(`test-${++n}-${Math.random()}`);
  setStore(store);
  const world = newEntry('board', { title: 'World', accent: '#5b6cff' });
  await store.write({ entries: { [world.id]: world }, placements: {}, edges: {} });
  await useBoardStore.getState().load(world.id);
  return { store, world };
}

export const flush = () => saveQueue.flush();
