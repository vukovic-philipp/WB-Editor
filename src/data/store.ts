import type { AssetRecord, BoardState, Entry, Patch } from './types';

export interface BoardData extends BoardState {
  boardId: string;
}

/** All data access goes through this interface. Phase 1: IndexedDB. Phase 2: Supabase. */
export interface Store {
  listWorlds(): Promise<Entry[]>;
  getEntry(id: string): Promise<Entry | undefined>;
  /** Undefined if the board does not exist or is in the trash. */
  loadBoard(id: string): Promise<BoardData | undefined>;
  write(patch: Patch): Promise<void>;
  countPlacements(entryId: string): Promise<number>;
  putAsset(asset: AssetRecord): Promise<void>;
  getAsset(id: string): Promise<AssetRecord | undefined>;
}
