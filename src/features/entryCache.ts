import { getStore } from '../data';
import type { Entry } from '../data/types';

const TTL_MS = 30_000;

let cache: { entries: Entry[]; at: number } | null = null;
let inflight: Promise<Entry[]> | null = null;

/** Call after anything that changed entries, so the next search sees it. */
export function invalidateEntries(): void {
  cache = null;
}

/** Every live entry. Kept for 30 s so typing in a search box or a `[[` link does not refetch. */
export async function loadEntries(): Promise<Entry[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.entries;
  inflight ??= getStore()
    .listEntries()
    .then((entries) => {
      cache = { entries, at: Date.now() };
      return entries;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
