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
  /** Set only on worlds (top-level boards): the colour of the whole world. */
  accent: string | null;
  /** Optional tint of the card. On a board it also tints the board's own background. */
  color: string | null;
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

export type EdgeKind = 'mindmap' | 'flow' | 'free';

/** A connection between two cards (placements) on the same board. */
export interface Edge extends Common {
  boardId: string;
  fromPlacement: string;
  toPlacement: string;
  label: string;
  kind: EdgeKind;
}

export interface AssetMeta {
  id: string;
  filename: string;
  mime: string;
  bytes: number;
}

export interface AssetRecord extends AssetMeta {
  blob: Blob;
  /** Images only. Other files have no thumbnail. */
  thumb?: Blob;
}

export interface BoardState {
  entries: Record<string, Entry>;
  placements: Record<string, Placement>;
  edges: Record<string, Edge>;
}

/** A set of writes. `null` means delete. Used for storage, undo and the save queue. */
export interface Patch {
  entries: Record<string, Entry | null>;
  placements: Record<string, Placement | null>;
  edges: Record<string, Edge | null>;
}

export const isWorld = (e: Entry): boolean => e.type === 'board' && e.accent !== null;

/** A row changed on the server since this client last saw it. */
export interface Conflict {
  kind: 'entry' | 'placement' | 'edge';
  id: string;
  local: Entry | Placement | Edge;
  server: Entry | Placement | Edge;
}

export interface WriteResult {
  /** New server versions of rows that were written. */
  versions: Record<string, number>;
  /** Rows that were NOT written because the server copy is newer. */
  conflicts: Conflict[];
}

/** Everything in the account, trashed rows included. */
export interface AllData {
  entries: Entry[];
  placements: Placement[];
  edges: Edge[];
  assets: AssetMeta[];
}
