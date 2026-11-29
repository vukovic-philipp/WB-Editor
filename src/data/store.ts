import type {
  AllData,
  AssetRecord,
  BoardState,
  Entry,
  Patch,
  Placement,
  WriteResult,
} from './types';

export interface BoardData extends BoardState {
  boardId: string;
}

/** All data access goes through this interface. Local: IndexedDB. Online: Supabase. */
export interface Store {
  listWorlds(): Promise<Entry[]>;
  getEntry(id: string): Promise<Entry | undefined>;
  /** Undefined if the board does not exist or is in the trash. */
  loadBoard(id: string): Promise<BoardData | undefined>;

  /**
   * Writes a patch. An update is accepted only if the row's `version` still matches the one in
   * the patch; otherwise the row is reported as a conflict and left untouched.
   */
  write(patch: Patch): Promise<WriteResult>;
  /** Live placements of an entry (trashed placements do not count). */
  countPlacements(entryId: string): Promise<number>;
  /** Where an entry appears. Used by the inspector, links and search results. */
  listPlacementsOfEntry(entryId: string): Promise<Placement[]>;
  /** Every live entry, for search and `[[` links. */
  listEntries(): Promise<Entry[]>;

  putAsset(asset: AssetRecord): Promise<void>;
  /**
   * Short-lived URL. With `download`, the file is served as an attachment under that name and is
   * never shown inline, so uploaded HTML or SVG cannot run.
   */
  getAssetUrl(id: string, thumb: boolean, download?: string): Promise<string | null>;
  /** Full download, used by export. */
  getAsset(id: string): Promise<AssetRecord | undefined>;

  listTrash(): Promise<Entry[]>;
  /** Brings an entry back together with the placements that were removed with it. */
  restoreEntry(id: string): Promise<void>;
  /**
   * Deletes an entry for good. Entries that only appeared on a purged board go to the trash.
   * Image files are deleted when nothing else uses them.
   */
  purgeEntry(id: string): Promise<void>;

  listAll(): Promise<AllData>;
  isEmpty(): Promise<boolean>;
  /** Bytes used by image files. */
  storageUsed(): Promise<number>;
}
