import Dexie, { type Table } from 'dexie';
import type { BoardData, Store } from '../store';
import type { AssetRecord, Edge, Entry, Placement } from '../types';
import { isWorld } from '../types';

class WbDb extends Dexie {
  entries!: Table<Entry, string>;
  placements!: Table<Placement, string>;
  assets!: Table<AssetRecord, string>;
  edges!: Table<Edge, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      entries: 'id, type',
      placements: 'id, boardId, entryId',
      assets: 'id',
    });
    this.version(2).stores({
      entries: 'id, type',
      placements: 'id, boardId, entryId',
      assets: 'id',
      edges: 'id, boardId, fromPlacement, toPlacement',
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
      const edges: Record<string, Edge> = {};
      for (const e of await db.edges.where('boardId').equals(id).toArray()) {
        if (e.deletedAt === null && placements[e.fromPlacement] && placements[e.toPlacement]) {
          edges[e.id] = e;
        }
      }
      return { boardId: id, entries, placements, edges };
    },

    async write(patch) {
      await db.transaction('rw', db.entries, db.placements, db.edges, async () => {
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
        const putD: Edge[] = [];
        const delD: string[] = [];
        for (const [id, v] of Object.entries(patch.edges)) {
          if (v) putD.push(v);
          else delD.push(id);
        }
        await db.entries.bulkPut(putE);
        await db.placements.bulkPut(putP);
        await db.edges.bulkPut(putD);
        await db.edges.bulkDelete(delD);
        await db.placements.bulkDelete(delP);
        await db.entries.bulkDelete(delE);
      });
      return { versions: {}, conflicts: [] };
    },

    countPlacements: livePlacementCount,

    async listPlacementsOfEntry(entryId) {
      return (await db.placements.where('entryId').equals(entryId).toArray()).filter(
        (p) => p.deletedAt === null,
      );
    },

    async listEntries() {
      return (await db.entries.toArray()).filter((e) => e.deletedAt === null);
    },

    async putAsset(asset) {
      await db.assets.put(asset);
    },

    async getAssetUrl(id, thumb) {
      // The local store hands out blob URLs, which the caller downloads with a filename itself.
      const key = `${id}:${thumb}`;
      const hit = urls.get(key);
      if (hit) return hit;
      const a = await db.assets.get(id);
      if (!a) return null;
      const url = URL.createObjectURL(thumb ? (a.thumb ?? a.blob) : a.blob);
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
      await db.transaction('rw', db.entries, db.placements, db.edges, async () => {
        const e = await db.entries.get(id);
        if (!e) return;
        await db.entries.put({ ...e, deletedAt: null, updatedAt: Date.now() });
        const ps = await db.placements.where('entryId').equals(id).toArray();
        const revived = ps.filter((p) => p.deletedAt !== null);
        await db.placements.bulkPut(revived.map((p) => ({ ...p, deletedAt: null })));
        // Connections come back once both ends are on the board again.
        for (const p of revived) {
          const touching = [
            ...(await db.edges.where('fromPlacement').equals(p.id).toArray()),
            ...(await db.edges.where('toPlacement').equals(p.id).toArray()),
          ];
          for (const edge of touching) {
            if (edge.deletedAt === null) continue;
            const [a, b] = await db.placements.bulkGet([edge.fromPlacement, edge.toPlacement]);
            if (a && b && a.deletedAt === null && b.deletedAt === null) {
              await db.edges.put({ ...edge, deletedAt: null });
            }
          }
        }
      });
    },

    async purgeEntry(id) {
      const entry = await db.entries.get(id);
      if (!entry) return;
      const onBoard = await db.placements.where('boardId').equals(id).toArray();
      const asPlaced = await db.placements.where('entryId').equals(id).toArray();
      const gone = [...onBoard, ...asPlaced].map((p) => p.id);
      for (const pid of gone) {
        await db.edges.where('fromPlacement').equals(pid).delete();
        await db.edges.where('toPlacement').equals(pid).delete();
      }
      await db.edges.where('boardId').equals(id).delete();
      await db.placements.bulkDelete(gone);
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
        edges: await db.edges.toArray(),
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
