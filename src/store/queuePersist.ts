import Dexie, { type Table } from 'dexie';
import type { Patch } from '../data/types';

export interface QueuePersist {
  load(): Promise<Patch | null>;
  save(patch: Patch | null): Promise<void>;
}

interface Row {
  key: string;
  patch: Patch;
}

/** Keeps unsent changes in IndexedDB, so a closed tab or a crash does not lose them. */
export function createQueuePersist(dbName = 'wb-editor-queue'): QueuePersist {
  const db = new Dexie(dbName) as Dexie & { queue: Table<Row, string> };
  db.version(1).stores({ queue: 'key' });
  return {
    async load() {
      return (await db.queue.get('pending'))?.patch ?? null;
    },
    async save(patch) {
      if (patch) await db.queue.put({ key: 'pending', patch });
      else await db.queue.delete('pending');
    },
  };
}
