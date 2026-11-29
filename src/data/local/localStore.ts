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

const byCreated = (a: Entry, b: Entry) => a.createdAt - b.createdAt;

/** Offline store (development without Supabase, and tests). No versions, so no conflicts. */
export function createLocalStore(name = 'wb-editor'): Store {
  const db = new WbDb(name);
  const urls = new Map<string, string>();

  const livePlacementCount = async (entryId: string) =>
    (await db.placements.where('entryId').equals(entryId).toArray()).filter(
      (p) => p.deletedAt === null,
    ).length;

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
        await db.placements.bulkPut(putP);
        await db.placements.bulkDelete(delP);
        await db.entries.bulkDelete(delE);
      });
      return { versions: {}, conflicts: [] };
    },

    countPlacements: livePlacementCount,

    async putAsset(asset) {
      await db.assets.put(asset);
    },

    async getAssetUrl(id, thumb) {
      const key = `${id}:${thumb}`;
      const hit = urls.get(key);
      if (hit) return hit;
      const a = await db.assets.get(id);
      if (!a) return null;
      const url = URL.createObjectURL(thumb ? a.thumb : a.blob);
      urls.set(key, url);
      return url;
    },

    getAsset: (id) => db.assets.get(id),

    async listTrash() {
      const rows = await db.entries.toArray();
      return rows
        .filter((e) => e.deletedAt !== null)
        .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
    },

    async restoreEntry(id) {
      await db.transaction('rw', db.entries, db.placements, async () => {
        const e = await db.entries.get(id);
        if (!e) return;
        await db.entries.put({ ...e, deletedAt: null, updatedAt: Date.now() });
        const ps = await db.placements.where('entryId').equals(id).toArray();
        await db.placements.bulkPut(
          ps.filter((p) => p.deletedAt !== null).map((p) => ({ ...p, deletedAt: null })),
        );
      });
    },

    async purgeEntry(id) {
      const entry = await db.entries.get(id);
      if (!entry) return;
      const onBoard = await db.placements.where('boardId').equals(id).toArray();
      const asPlaced = await db.placements.where('entryId').equals(id).toArray();
      await db.placements.bulkDelete([...onBoard, ...asPlaced].map((p) => p.id));
      await db.entries.delete(id);
      const now = Date.now();
      for (const childId of new Set(onBoard.map((p) => p.entryId))) {
        const child = await db.entries.get(childId);
        if (child && child.deletedAt === null && (await livePlacementCount(childId)) === 0) {
          await db.entries.put({ ...child, deletedAt: now, updatedAt: now });
        }
      }
      const assetId = entry.assetId;
      if (assetId && !(await db.entries.toArray()).some((e) => e.assetId === assetId)) {
        await db.assets.delete(assetId);
        for (const k of [`${assetId}:true`, `${assetId}:false`]) {
          const u = urls.get(k);
          if (u) URL.revokeObjectURL(u);
          urls.delete(k);
        }
      }
    },

    async listAll() {
      const assets = await db.assets.toArray();
      return {
        entries: await db.entries.toArray(),
        placements: await db.placements.toArray(),
        assets: assets.map(({ id, filename, mime, bytes }) => ({ id, filename, mime, bytes })),
      };
    },

    async isEmpty() {
      return (await db.entries.count()) === 0;
    },

    async storageUsed() {
      let total = 0;
      await db.assets.each((a) => {
        total += a.bytes;
      });
      return total;
    },
  };
}
