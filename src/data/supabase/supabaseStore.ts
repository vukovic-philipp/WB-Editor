import type { SupabaseClient } from '@supabase/supabase-js';
import type { BoardData, Store } from '../store';
import type { AssetMeta, AssetRecord, Conflict, Entry, Placement, WriteResult } from '../types';
import { entryFromRow, entryToRow, placementFromRow, placementToRow, type Row } from './mapping';

const BUCKET = 'assets';
const PAGE = 1000;
const SIGNED_URL_SECONDS = 3600;
const URL_REUSE_MS = 45 * 60 * 1000;

function fail(error: unknown): never {
  const msg = (error as { message?: string } | null)?.message ?? 'Request failed';
  throw new Error(msg);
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
  async function writeRows<T extends Entry | Placement>(
    table: 'entry' | 'placement',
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

  async function deleteIds(table: 'entry' | 'placement', ids: string[]): Promise<void> {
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
      return { boardId: id, entries, placements };
    },

    async write(patch) {
      const result: WriteResult = { versions: {}, conflicts: [] };
      const put = <T>(rec: Record<string, T | null>) =>
        Object.values(rec).filter((v): v is T => v !== null);
      const del = <T>(rec: Record<string, T | null>) =>
        Object.keys(rec).filter((k) => rec[k] === null);

      // Entries first (placements reference them), deletes last, placements before entries.
      await writeRows('entry', put<Entry>(patch.entries), entryToRow, entryFromRow, result);
      await writeRows(
        'placement',
        put<Placement>(patch.placements),
        placementToRow,
        placementFromRow,
        result,
      );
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

    async putAsset(a: AssetRecord) {
      const { path, thumb } = await paths(a.id);
      const store = sb.storage.from(BUCKET);
      for (const [p, blob] of [
        [path, a.blob],
        [thumb, a.thumb],
      ] as const) {
        const { error } = await store.upload(p, blob, { contentType: a.mime, upsert: true });
        if (error) fail(error);
      }
      const { error } = await sb.from('asset').upsert(
        {
          id: a.id,
          path,
          thumb_path: thumb,
          filename: a.filename,
          mime: a.mime,
          bytes: a.bytes,
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (error) fail(error);
    },

    async getAssetUrl(id, thumb) {
      const key = `${id}:${thumb}`;
      const hit = signed.get(key);
      if (hit && Date.now() - hit.at < URL_REUSE_MS) return hit.url;
      const p = await paths(id);
      const { data, error } = await sb.storage
        .from(BUCKET)
        .createSignedUrl(thumb ? p.thumb : p.path, SIGNED_URL_SECONDS);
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
      const [main, thumb] = await Promise.all([
        store.download(row.path as string),
        store.download((row.thumb_path ?? row.path) as string),
      ]);
      if (main.error || !main.data) fail(main.error);
      if (thumb.error || !thumb.data) fail(thumb.error);
      return {
        id,
        filename: row.filename as string,
        mime: row.mime as string,
        bytes: Number(row.bytes),
        blob: main.data,
        thumb: thumb.data,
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
      const [entries, placements, assets] = await Promise.all([
        fetchAll((from, to) => sb.from('entry').select('*').order('id').range(from, to)),
        fetchAll((from, to) => sb.from('placement').select('*').order('id').range(from, to)),
        fetchAll((from, to) => sb.from('asset').select('*').order('id').range(from, to)),
      ]);
      return {
        entries: entries.map(entryFromRow),
        placements: placements.map(placementFromRow),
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
