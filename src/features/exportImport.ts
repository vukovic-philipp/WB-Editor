import JSZip from 'jszip';
import type { Store } from '../data/store';
import { colorOf } from '../data/color';
import type { AssetMeta, Entry, EntryType, Placement } from '../data/types';

export const SCHEMA_VERSION = 1;

interface AssetFile extends AssetMeta {
  file: string;
  thumb: string;
}

interface BackupFile {
  schemaVersion: number;
  exportedAt: string;
  entries: Entry[];
  placements: Placement[];
  assets: AssetFile[];
}

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const extFor = (mime: string) => EXT[mime] ?? 'bin';

/** A ZIP with `data.json` (schema versioned, trashed rows included) and every asset file. */
export async function exportZip(
  store: Store,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const all = await store.listAll();
  const zip = new JSZip();
  const assets: AssetFile[] = [];
  let done = 0;
  for (const meta of all.assets) {
    const rec = await store.getAsset(meta.id);
    onProgress?.(++done, all.assets.length);
    if (!rec) continue;
    const ext = extFor(rec.mime);
    const file = `assets/${meta.id}.${ext}`;
    const thumb = `assets/${meta.id}.thumb.${ext}`;
    zip.file(file, rec.blob);
    zip.file(thumb, rec.thumb);
    assets.push({ ...meta, file, thumb });
  }
  const data: BackupFile = {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    entries: all.entries.map((e) => ({ ...e, ownerId: null })),
    placements: all.placements.map((p) => ({ ...p, ownerId: null })),
    assets,
  };
  zip.file('data.json', JSON.stringify(data));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

const bad = (why: string): never => {
  throw new Error(`This is not a valid WB-Editor backup (${why}).`);
};

const TYPES: EntryType[] = ['note', 'image', 'file', 'board'];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const num = (v: unknown, what: string): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : bad(what);
const str = (v: unknown, what: string): string => (typeof v === 'string' ? v : bad(what));

function parseEntry(v: unknown): Entry {
  if (!isObj(v)) return bad('entry');
  const type = v.type as EntryType;
  if (!TYPES.includes(type)) bad('entry type');
  return {
    id: str(v.id, 'entry id'),
    ownerId: null,
    version: 1,
    createdAt: num(v.createdAt, 'entry date'),
    updatedAt: num(v.updatedAt, 'entry date'),
    deletedAt: v.deletedAt === null ? null : num(v.deletedAt, 'entry date'),
    type,
    title: typeof v.title === 'string' ? v.title : '',
    content: isObj(v.content) ? v.content : null,
    tags: Array.isArray(v.tags) ? v.tags.filter((t): t is string => typeof t === 'string') : [],
    assetId: typeof v.assetId === 'string' ? v.assetId : null,
    accent: typeof v.accent === 'string' ? (colorOf(v.accent) ?? v.accent) : null,
    color: colorOf(v.color),
  };
}

function parsePlacement(v: unknown): Placement {
  if (!isObj(v)) return bad('placement');
  return {
    id: str(v.id, 'placement id'),
    ownerId: null,
    version: 1,
    createdAt: num(v.createdAt, 'placement date'),
    updatedAt: num(v.updatedAt, 'placement date'),
    deletedAt: v.deletedAt === null ? null : num(v.deletedAt, 'placement date'),
    boardId: str(v.boardId, 'placement board'),
    entryId: str(v.entryId, 'placement entry'),
    x: num(v.x, 'placement x'),
    y: num(v.y, 'placement y'),
    width: num(v.width, 'placement width'),
    height: num(v.height, 'placement height'),
    z: num(v.z, 'placement z'),
  };
}

export interface ImportSummary {
  entries: number;
  placements: number;
  assets: number;
}

/** Restores a backup ZIP. Only into an empty account, so ids can never collide. */
export async function importZip(
  store: Store,
  file: Blob,
  onProgress?: (done: number, total: number) => void,
): Promise<ImportSummary> {
  if (!(await store.isEmpty())) {
    throw new Error('Import needs an empty account. This one already has data.');
  }
  const zip = await JSZip.loadAsync(file).catch(() => bad('not a ZIP file'));
  const json = zip.file('data.json');
  if (!json) bad('data.json is missing');
  let raw: unknown;
  try {
    raw = JSON.parse(await json!.async('string'));
  } catch {
    return bad('data.json is not readable');
  }
  if (!isObj(raw)) return bad('data.json');
  if (raw.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(
      `Backup schema version ${String(raw.schemaVersion)} is not supported (expected ${SCHEMA_VERSION}).`,
    );
  }
  if (!Array.isArray(raw.entries) || !Array.isArray(raw.placements) || !Array.isArray(raw.assets)) {
    return bad('lists are missing');
  }

  const entries = raw.entries.map(parseEntry);
  const ids = new Set(entries.map((e) => e.id));
  // A placement whose board or entry is missing could never be shown; skip it.
  const placements = raw.placements
    .map(parsePlacement)
    .filter((p) => ids.has(p.boardId) && ids.has(p.entryId));

  const total = raw.assets.length;
  let done = 0;
  for (const a of raw.assets) {
    if (!isObj(a)) return bad('asset');
    const id = str(a.id, 'asset id');
    const mime = str(a.mime, 'asset type');
    const main = zip.file(str(a.file, 'asset file'));
    const thumb = zip.file(str(a.thumb, 'asset thumbnail'));
    if (!main || !thumb) return bad(`file for asset ${id} is missing`);
    const [blob, thumbBlob] = await Promise.all([
      main.async('arraybuffer').then((b) => new Blob([b], { type: mime })),
      thumb.async('arraybuffer').then((b) => new Blob([b], { type: mime })),
    ]);
    await store.putAsset({
      id,
      filename: typeof a.filename === 'string' ? a.filename : '',
      mime,
      bytes: blob.size,
      blob,
      thumb: thumbBlob,
    });
    onProgress?.(++done, total);
  }

  await store.write({
    entries: Object.fromEntries(entries.map((e) => [e.id, e])),
    placements: Object.fromEntries(placements.map((p) => [p.id, p])),
  });
  return { entries: entries.length, placements: placements.length, assets: total };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
