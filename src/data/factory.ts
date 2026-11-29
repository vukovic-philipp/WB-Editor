import type { Edge, Entry, EntryType, Placement } from './types';

export const newId = (): string => crypto.randomUUID();

export function newEntry(type: EntryType, init: Partial<Entry> = {}): Entry {
  const now = Date.now();
  return {
    id: newId(),
    ownerId: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    type,
    title: '',
    content: null,
    tags: [],
    assetId: null,
    accent: null,
    color: null,
    ...init,
  };
}

export function newPlacement(
  boardId: string,
  entryId: string,
  init: Partial<Placement> = {},
): Placement {
  const now = Date.now();
  return {
    id: newId(),
    ownerId: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    boardId,
    entryId,
    x: 0,
    y: 0,
    width: 240,
    height: 160,
    z: 0,
    ...init,
  };
}

export function newEdge(
  boardId: string,
  fromPlacement: string,
  toPlacement: string,
  init: Partial<Edge> = {},
): Edge {
  const now = Date.now();
  return {
    id: newId(),
    ownerId: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    boardId,
    fromPlacement,
    toPlacement,
    label: '',
    kind: 'free',
    ...init,
  };
}
