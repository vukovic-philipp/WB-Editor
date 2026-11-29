import type { SupabaseClient } from '@supabase/supabase-js';
import type { BoardData, Store } from '../store';
import type {
  AssetMeta,
  AssetRecord,
  Conflict,
  Edge,
  Entry,
  Placement,
  WriteResult,
} from '../types';
import {
  edgeFromRow,
  edgeToRow,
  entryFromRow,
  entryToRow,
  placementFromRow,
  placementToRow,
  type Row,
} from './mapping';

const BUCKET = 'assets';
const PAGE = 1000;
const SIGNED_URL_SECONDS = 3600;
const URL_REUSE_MS = 45 * 60 * 1000;

function fail(error: unknown): never {
  const e = error as { message?: string; code?: string } | null;
  throw Object.assign(new Error(e?.message ?? 'Request failed'), { code: e?.code });
}

/**
 * The `edge` table comes with a later migration. Until it exists, boards still open (without
 * connections) instead of failing to load.
 */
function isMissingTable(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  return (
    e?.code === 'PGRST205' ||
    e?.code === '42P01' ||
    (/\bedge\b/.test(e?.message ?? '') && /(does not exist|schema cache)/.test(e?.message ?? ''))
  );
}

/** Reads rows of a table that may not exist yet. Missing table: no rows. */
async function fetchAllOptional(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Row[]> {
  try {
    return await fetchAll(page);
  } catch (e) {
    if (isMissingTable(e)) return [];
    throw e;
  }
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** PostgREST returns at most 1000 rows per request; this reads all pages. */
async function fetchAll(
  page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) fail(error);
    const rows = (data as Row[] | null) ?? [];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export function createSupabaseStore(sb: SupabaseClient): Store {
  const signed = new Map<string, { url: string; at: number }>();
  let cachedUser: string | null = null;

  async function userId(): Promise<string> {
    if (cachedUser) return cachedUser;
    const { data } = await sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new Error('Not signed in');
    cachedUser = id;
    return id;
  }
  sb.auth.onAuthStateChange((_event, session) => {
    cachedUser = session?.user.id ?? null;
    signed.clear();
  });

  async function count(q: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> {
    const { count: n, error } = await q;
    if (error) fail(error);
    return n ?? 0;
  }

  /**
   * Inserts rows that are new, then updates the rest only where the server version still matches.
   * Rows that no longer match are reported as conflicts and left alone.
   */
  async function writeRows<T extends Entry | Placement | Edge>(
    table: 'entry' | 'placement' | 'edge',
    rows: T[],
    toRow: (r: T) => Row,
    fromRow: (r: Row) => T,
    result: WriteResult,
  ): Promise<void> {
    if (!rows.length) return;

    const existing: T[] = [];
    for (const chunk of chunks(rows, 200)) {
      const { data, error } = await sb
        .from(table)
        .upsert(chunk.map(toRow), { onConflict: 'id', ignoreDuplicates: true })
        .select('id, version');
      if (error) fail(error);
      const inserted = new Map((data as Row[]).map((r) => [r.id as string, r.version as number]));
      for (const r of chunk) {
        const v = inserted.get(r.id);
        if (v === undefined) existing.push(r);
        else result.versions[r.id] = v;
      }
    }

    const stale: T[] = [];
    for (const chunk of chunks(existing, 10)) {
      await Promise.all(
        chunk.map(async (r) => {
          const { id: _id, ...fields } = toRow(r);
          void _id;
          const { data, error } = await sb
            .from(table)
            .update(fields)
            .eq('id', r.id)
            .eq('version', r.version)
            .select('id, version');
          if (error) fail(error);
          const row = (data as Row[])[0];
          if (row) result.versions[r.id] = row.version as number;
          else stale.push(r);
        }),
      );
    }
    if (!stale.length) return;

    const server = new Map<string, T>();
    for (const chunk of chunks(stale, 100)) {
      const { data, error } = await sb
        .from(table)
        .select('*')
        .in(
          'id',
          chunk.map((r) => r.id),
        );
      if (error) fail(error);
      for (const row of data as Row[]) server.set(row.id as string, fromRow(row));
    }
    for (const r of stale) {
      const s = server.get(r.id);
      if (s) {
        result.conflicts.push({ kind: table, id: r.id, local: r, server: s } as Conflict);
      } else {
        // Removed on the server in the meantime: put it back.
        const { data, error } = await sb.from(table).insert(toRow(r)).select('id, version');
        if (error) fail(error);
        result.versions[r.id] = (data as Row[])[0]!.version as number;
      }
    }
  }

  async function deleteIds(table: 'entry' | 'placement' | 'edge', ids: string[]): Promise<void> {
    for (const chunk of chunks(ids, 100)) {
      const { error } = await sb.from(table).delete().in('id', chunk);
      if (error) fail(error);
    }
  }

  const paths = async (id: string) => {
    const base = `${await userId()}/${id}`;
    return { path: base, thumb: `${base}.thumb` };
  };

  return {
    async listWorlds() {
      const { data, error } = await sb
        .from('entry')
        .select('*')
        .eq('type', 'board')
        .not('accent', 'is', null)
        .is('deleted_at', null)
        .order('created_at');
      if (error) fail(error);
      return (data as Row[]).map(entryFromRow);
    },

    async getEntry(id) {
      const { data, error } = await sb.from('entry').select('*').eq('id', id).maybeSingle();
      if (error) fail(error);
      return data ? entryFromRow(data as Row) : undefined;
    },

    async loadBoard(id): Promise<BoardData | undefined> {
      const { data: b, error } = await sb
        .from('entry')
        .select('*')
        .eq('id', id)
        .is('deleted_at', null)
        .maybeSingle();
      if (error) fail(error);
      if (!b) return undefined;
      const board = entryFromRow(b as Row);

      const rows = await fetchAll((from, to) =>
        sb
          .from('placement')
          .select('*, entry:entry!placement_entry_fk(*)')
          .eq('board_id', id)
          .is('deleted_at', null)
          .order('id')
          .range(from, to),
      );
      const entries: Record<string, Entry> = { [board.id]: board };
      const placements: Record<string, Placement> = {};
      for (const row of rows) {
        const { entry: e, ...p } = row as Row & { entry: Row | null };
        if (!e || e.deleted_at) continue;
        const entry = entryFromRow(e);
        entries[entry.id] = entry;
        const placement = placementFromRow(p);
        placements[placement.id] = placement;
      }

      const edgeRows = await fetchAllOptional((from, to) =>
        sb
          .from('edge')
          .select('*')
          .eq('board_id', id)
          .is('deleted_at', null)
          .order('id')
          .range(from, to),
      );
      const edges: Record<string, Edge> = {};
      for (const row of edgeRows) {
        const edge = edgeFromRow(row);
        if (placements[edge.fromPlacement] && placements[edge.toPlacement]) edges[edge.id] = edge;
      }
      return { boardId: id, entries, placements, edges };
    },

    async write(patch) {
      const result: WriteResult = { versions: {}, conflicts: [] };
      const put = <T>(rec: Record<string, T | null>) =>
        Object.values(rec).filter((v): v is T => v !== null);
      const del = <T>(rec: Record<string, T | null>) =>
        Object.keys(rec).filter((k) => rec[k] === null);

      // Inserts and updates in dependency order: entries, placements, edges.
      await writeRows('entry', put<Entry>(patch.entries), entryToRow, entryFromRow, result);
      await writeRows(
        'placement',
        put<Placement>(patch.placements),
        placementToRow,
        placementFromRow,
        result,
      );
      await writeRows('edge', put<Edge>(patch.edges), edgeToRow, edgeFromRow, result);
      // Deletes last, and in dependency order: edges, then placements, then entries.
      await deleteIds('edge', del(patch.edges));
      await deleteIds('placement', del(patch.placements));
      await deleteIds('entry', del(patch.entries));
      return result;
    },

    countPlacements: (entryId) =>
      count(
        sb
          .from('placement')
          .select('id', { count: 'exact', head: true })
          .eq('entry_id', entryId)
          .is('deleted_at', null),
      ),

    async listPlacementsOfEntry(entryId) {
      const rows = await fetchAll((from, to) =>
        sb
          .from('placement')
          .select('*')
          .eq('entry_id', entryId)
          .is('deleted_at', null)
          .order('id')
          .range(from, to),
      );
      return rows.map(placementFromRow);
    },

    async listEntries() {
      const rows = await fetchAll((from, to) =>
        sb.from('entry').select('*').is('deleted_at', null).order('id').range(from, to),
      );
      return rows.map(entryFromRow);
    },

    async putAsset(a: AssetRecord) {
      const { path, thumb } = await paths(a.id);
      const store = sb.storage.from(BUCKET);
      const files: [string, Blob][] = [[path, a.blob]];
      if (a.thumb) files.push([thumb, a.thumb]);
      for (const [p, blob] of files) {
        const { error } = await store.upload(p, blob, { contentType: a.mime, upsert: true });
        if (error) fail(error);
      }
      const { error } = await sb.from('asset').upsert(
        {
          id: a.id,
          path,
          thumb_path: a.thumb ? thumb : null,
          filename: a.filename,
          mime: a.mime,
          bytes: a.bytes,
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (error) fail(error);
    },

    async getAssetUrl(id, thumb, download) {
      const key = `${id}:${thumb}:${download ?? ''}`;
      const hit = signed.get(key);
      if (hit && Date.now() - hit.at < URL_REUSE_MS) return hit.url;
      const p = await paths(id);
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(
        thumb ? p.thumb : p.path,
        SIGNED_URL_SECONDS,
        // `download` makes the server send Content-Disposition: attachment
        download ? { download } : undefined,
      );
      if (error || !data) return null;
      signed.set(key, { url: data.signedUrl, at: Date.now() });
      return data.signedUrl;
    },

    async getAsset(id) {
      const { data, error } = await sb.from('asset').select('*').eq('id', id).maybeSingle();
      if (error) fail(error);
      if (!data) return undefined;
      const row = data as Row;
      const store = sb.storage.from(BUCKET);
      const thumbPath = row.thumb_path as string | null;
      const [main, thumb] = await Promise.all([
        store.download(row.path as string),
        thumbPath ? store.download(thumbPath) : Promise.resolve(null),
      ]);
      if (main.error || !main.data) fail(main.error);
      if (thumb && (thumb.error || !thumb.data)) fail(thumb.error);
      return {
        id,
        filename: row.filename as string,
        mime: row.mime as string,
        bytes: Number(row.bytes),
        blob: main.data!,
        ...(thumb?.data ? { thumb: thumb.data } : {}),
      };
    },

    async listTrash() {
      const rows = await fetchAll((from, to) =>
        sb
          .from('entry')
          .select('*')
          .not('deleted_at', 'is', null)
          .order('deleted_at', { ascending: false })
          .order('id')
          .range(from, to),
      );
      return rows.map(entryFromRow);
    },

    async restoreEntry(id) {
      const now = new Date().toISOString();
      const a = await sb.from('entry').update({ deleted_at: null, updated_at: now }).eq('id', id);
      if (a.error) fail(a.error);
      const b = await sb
        .from('placement')
        .update({ deleted_at: null, updated_at: now })
        .eq('entry_id', id)
        .not('deleted_at', 'is', null);
      if (b.error) fail(b.error);
      try {
        // Connections come back once both ends are on the board again.
        const revived = await fetchAll((from, to) =>
          sb
            .from('placement')
            .select('id')
            .eq('entry_id', id)
            .is('deleted_at', null)
            .order('id')
            .range(from, to),
        );
        const ids = revived.map((r) => r.id as string);
        if (!ids.length) return;
        const touching = new Map<string, Row>();
        for (const col of ['from_placement', 'to_placement']) {
          for (const chunk of chunks(ids, 100)) {
            const { data, error } = await sb
              .from('edge')
              .select('*')
              .in(col, chunk)
              .not('deleted_at', 'is', null);
            if (error) fail(error);
            for (const row of data as Row[]) touching.set(row.id as string, row);
          }
        }
        for (const row of touching.values()) {
          const { data, error } = await sb
            .from('placement')
            .select('id')
            .in('id', [row.from_placement as string, row.to_placement as string])
            .is('deleted_at', null);
          if (error) fail(error);
          if ((data as Row[]).length === 2 || row.from_placement === row.to_placement) {
            const r = await sb
              .from('edge')
              .update({ deleted_at: null, updated_at: now })
              .eq('id', row.id as string);
            if (r.error) fail(r.error);
          }
        }
      } catch (e) {
        // No connections table yet (older database): nothing to bring back.
        if (!isMissingTable(e)) throw e;
      }
    },

    async purgeEntry(id) {
      const found = await sb.from('entry').select('*').eq('id', id).maybeSingle();
      if (found.error) fail(found.error);
      if (!found.data) return;
      const entry = entryFromRow(found.data as Row);

      const kids = await fetchAll((from, to) =>
        sb.from('placement').select('entry_id').eq('board_id', id).order('id').range(from, to),
      );
      const childIds = [...new Set(kids.map((k) => k.entry_id as string))];

      // Placements of this entry, and placements on this board, go with it (ON DELETE CASCADE).
      await deleteIds('entry', [id]);

      const now = new Date().toISOString();
      for (const childId of childIds) {
        const live = await count(
          sb
            .from('placement')
            .select('id', { count: 'exact', head: true })
            .eq('entry_id', childId)
            .is('deleted_at', null),
        );
        if (live === 0) {
          const { error } = await sb
            .from('entry')
            .update({ deleted_at: now, updated_at: now })
            .eq('id', childId)
            .is('deleted_at', null);
          if (error) fail(error);
        }
      }

      if (entry.assetId) {
        const users = await count(
          sb
            .from('entry')
            .select('id', { count: 'exact', head: true })
            .eq('asset_id', entry.assetId),
        );
        if (users === 0) {
          const p = await paths(entry.assetId);
          await sb.storage.from(BUCKET).remove([p.path, p.thumb]);
          await sb.from('asset').delete().eq('id', entry.assetId);
        }
      }
    },

    async listAll() {
      const [entries, placements, edges, assets] = await Promise.all([
        fetchAll((from, to) => sb.from('entry').select('*').order('id').range(from, to)),
        fetchAll((from, to) => sb.from('placement').select('*').order('id').range(from, to)),
        fetchAllOptional((from, to) => sb.from('edge').select('*').order('id').range(from, to)),
        fetchAll((from, to) => sb.from('asset').select('*').order('id').range(from, to)),
      ]);
      return {
        entries: entries.map(entryFromRow),
        placements: placements.map(placementFromRow),
        edges: edges.map(edgeFromRow),
        assets: assets.map((r): AssetMeta => ({
          id: r.id as string,
          filename: r.filename as string,
          mime: r.mime as string,
          bytes: Number(r.bytes),
        })),
      };
    },

    async isEmpty() {
      return (await count(sb.from('entry').select('id', { count: 'exact', head: true }))) === 0;
    },

    async storageUsed() {
      const rows = await fetchAll((from, to) =>
        sb.from('asset').select('id, bytes').order('id').range(from, to),
      );
      return rows.reduce((sum, r) => sum + Number(r.bytes), 0);
    },
  };
}
