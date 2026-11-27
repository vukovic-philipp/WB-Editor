export type EntryType = 'note' | 'image' | 'file' | 'board';

export interface Common {
  id: string;
  ownerId: string | null;
  version: number;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

/** Rich text is stored as Tiptap JSON; the data layer treats it as opaque. */
export type RichText = Record<string, unknown>;

export interface Entry extends Common {
  type: EntryType;
  title: string;
  content: RichText | null;
  tags: string[];
  assetId: string | null;
  /** Set only on worlds (top-level boards). */
  accent: string | null;
}

export interface Placement extends Common {
  boardId: string;
  entryId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  z: number;
}

export interface AssetRecord {
  id: string;
  filename: string;
  mime: string;
  bytes: number;
  width: number;
  height: number;
  blob: Blob;
  thumb: Blob;
}

export interface BoardState {
  entries: Record<string, Entry>;
  placements: Record<string, Placement>;
}

/** A set of writes. `null` means delete. Used for storage, undo and the save queue. */
export interface Patch {
  entries: Record<string, Entry | null>;
  placements: Record<string, Placement | null>;
}

export const isWorld = (e: Entry): boolean => e.type === 'board' && e.accent !== null;
