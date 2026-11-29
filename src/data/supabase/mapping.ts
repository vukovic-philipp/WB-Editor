import { colorOf } from '../color';
import type { Edge, EdgeKind, Entry, EntryType, Placement } from '../types';

export type Row = Record<string, unknown>;

const iso = (ms: number): string => new Date(ms).toISOString();
const ms = (s: unknown): number => new Date(s as string).getTime();
const msOrNull = (s: unknown): number | null => (s ? ms(s) : null);

/**
 * The `color` column arrives with a later migration. Until a row read from the server shows that
 * the column exists, a null colour is simply left out, so older databases keep working.
 */
let colorColumn = false;

/** Rows sent to the server never carry `owner_id` (set by the database) or `version` (trigger). */
export function entryToRow(e: Entry): Row {
  const color = colorOf(e.color);
  return {
    ...(color !== null || colorColumn ? { color } : {}),
    id: e.id,
    created_at: iso(e.createdAt),
    updated_at: iso(e.updatedAt),
    deleted_at: e.deletedAt === null ? null : iso(e.deletedAt),
    type: e.type,
    title: e.title,
    content: e.content,
    tags: e.tags,
    asset_id: e.assetId,
    accent: e.accent,
  };
}

export function entryFromRow(r: Row): Entry {
  if ('color' in r) colorColumn = true;
  return {
    id: r.id as string,
    ownerId: (r.owner_id as string | null) ?? null,
    version: r.version as number,
    createdAt: ms(r.created_at),
    updatedAt: ms(r.updated_at),
    deletedAt: msOrNull(r.deleted_at),
    type: r.type as EntryType,
    title: (r.title as string) ?? '',
    content: (r.content as Entry['content']) ?? null,
    tags: (r.tags as string[]) ?? [],
    assetId: (r.asset_id as string | null) ?? null,
    accent: (r.accent as string | null) ?? null,
    color: colorOf(r.color),
  };
}

export function placementToRow(p: Placement): Row {
  return {
    id: p.id,
    created_at: iso(p.createdAt),
    updated_at: iso(p.updatedAt),
    deleted_at: p.deletedAt === null ? null : iso(p.deletedAt),
    board_id: p.boardId,
    entry_id: p.entryId,
    x: p.x,
    y: p.y,
    width: p.width,
    height: p.height,
    z: p.z,
  };
}

export function placementFromRow(r: Row): Placement {
  return {
    id: r.id as string,
    ownerId: (r.owner_id as string | null) ?? null,
    version: r.version as number,
    createdAt: ms(r.created_at),
    updatedAt: ms(r.updated_at),
    deletedAt: msOrNull(r.deleted_at),
    boardId: r.board_id as string,
    entryId: r.entry_id as string,
    x: r.x as number,
    y: r.y as number,
    width: r.width as number,
    height: r.height as number,
    z: r.z as number,
  };
}

export function edgeToRow(e: Edge): Row {
  return {
    id: e.id,
    created_at: iso(e.createdAt),
    updated_at: iso(e.updatedAt),
    deleted_at: e.deletedAt === null ? null : iso(e.deletedAt),
    board_id: e.boardId,
    from_placement: e.fromPlacement,
    to_placement: e.toPlacement,
    label: e.label,
    kind: e.kind,
  };
}

export function edgeFromRow(r: Row): Edge {
  return {
    id: r.id as string,
    ownerId: (r.owner_id as string | null) ?? null,
    version: r.version as number,
    createdAt: ms(r.created_at),
    updatedAt: ms(r.updated_at),
    deletedAt: msOrNull(r.deleted_at),
    boardId: r.board_id as string,
    fromPlacement: r.from_placement as string,
    toPlacement: r.to_placement as string,
    label: (r.label as string) ?? '',
    kind: r.kind as EdgeKind,
  };
}
