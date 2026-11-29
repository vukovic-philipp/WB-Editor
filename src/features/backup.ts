const LAST_EXPORT = 'wb.lastExportAt';
const FIRST_SEEN = 'wb.firstSeenAt';
export const REMINDER_DAYS = 14;
const DAY = 86_400_000;

type KV = Pick<Storage, 'getItem' | 'setItem'>;

/** Looked up lazily: even touching `localStorage` can throw when storage is blocked. */
const defaultKv = (): KV => localStorage;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback; // storage can be blocked (private mode)
  }
}

const read = (kv: KV | undefined, key: string): number | null =>
  safe(() => {
    const v = (kv ?? defaultKv()).getItem(key);
    return v ? Number(v) : null;
  }, null);

export function markExported(now = Date.now(), kv?: KV): void {
  safe(() => (kv ?? defaultKv()).setItem(LAST_EXPORT, String(now)), undefined);
}

export function lastExportAt(kv?: KV): number | null {
  return read(kv, LAST_EXPORT);
}

/** Remembers when this browser first saw the app, so a never-exported account is also reminded. */
export function recordFirstSeen(now = Date.now(), kv?: KV): void {
  if (read(kv, FIRST_SEEN) === null)
    safe(() => (kv ?? defaultKv()).setItem(FIRST_SEEN, String(now)), undefined);
}

/** Days since the last export (or since first use), once it reaches 14 days. */
export function backupReminderDays(now = Date.now(), kv?: KV): number | null {
  const base = read(kv, LAST_EXPORT) ?? read(kv, FIRST_SEEN);
  if (base === null) return null;
  const days = Math.floor((now - base) / DAY);
  return days >= REMINDER_DAYS ? days : null;
}
