import Dexie, { type Table } from 'dexie';
import type { BoardData, Store } from '../store';
import type { AssetRecord, Entry, Placement } from '../types';
import { isWorld } from '../types';

class WbDb extends Dexie {
  entries!: Table<Entry, string>;
  placements!: Table<Placement, string>;
  assets!: Table<AssetRecord, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      entries: 'id, type',
      placements: 'id, boardId, entryId',
      assets: 'id',
    });
  }
}

export function createLocalStore(name = 'wb-editor'): Store {
  const db = new WbDb(name);

  return {
    async listWorlds() {
      const boards = await db.entries.where('type').equals('board').toArray();
      return boards.filter((e) => isWorld(e) && e.deletedAt === null).sort(byCreated);
    },

    getEntry: (id) => db.entries.get(id),

    async loadBoard(id): Promise<BoardData | undefined> {
      const board = await db.entries.get(id);
      if (!board || board.deletedAt !== null) return undefined;
      const placementRows = (await db.placements.where('boardId').equals(id).toArray()).filter(
        (p) => p.deletedAt === null,
      );
      const ids = [...new Set(placementRows.map((p) => p.entryId))];
      const rows = await db.entries.bulkGet(ids);
      const entries: Record<string, Entry> = { [board.id]: board };
      for (const e of rows) if (e && e.deletedAt === null) entries[e.id] = e;
      const placements: Record<string, Placement> = {};
      for (const p of placementRows) if (entries[p.entryId]) placements[p.id] = p;
      return { boardId: id, entries, placements };
    },

    async write(patch) {
      await db.transaction('rw', db.entries, db.placements, async () => {
        const putE: Entry[] = [];
        const delE: string[] = [];
        for (const [id, v] of Object.entries(patch.entries)) {
          if (v) putE.push(v);
          else delE.push(id);
        }
        const putP: Placement[] = [];
        const delP: string[] = [];
        for (const [id, v] of Object.entries(patch.placements)) {
          if (v) putP.push(v);
          else delP.push(id);
        }
        await db.entries.bulkPut(putE);
        await db.entries.bulkDelete(delE);
        await db.placements.bulkPut(putP);
        await db.placements.bulkDelete(delP);
      });
    },

    countPlacements: (entryId) => db.placements.where('entryId').equals(entryId).count(),

    async putAsset(asset) {
      await db.assets.put(asset);
    },
    getAsset: (id) => db.assets.get(id),
  };
}

const byCreated = (a: Entry, b: Entry) => a.createdAt - b.createdAt;
