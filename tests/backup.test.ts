import { describe, expect, it } from 'vitest';
import {
  backupReminderDays,
  lastExportAt,
  markExported,
  recordFirstSeen,
} from '../src/features/backup';

const DAY = 86_400_000;
const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

describe('backup reminder', () => {
  it('asks after 14 days without an export, counted from first use', () => {
    const kv = memory();
    recordFirstSeen(0, kv);
    recordFirstSeen(5 * DAY, kv); // only the first visit counts
    expect(backupReminderDays(13 * DAY, kv)).toBeNull();
    expect(backupReminderDays(14 * DAY, kv)).toBe(14);
  });

  it('is reset by an export', () => {
    const kv = memory();
    recordFirstSeen(0, kv);
    markExported(20 * DAY, kv);
    expect(lastExportAt(kv)).toBe(20 * DAY);
    expect(backupReminderDays(33 * DAY, kv)).toBeNull();
    expect(backupReminderDays(34 * DAY, kv)).toBe(14);
  });

  it('stays quiet when storage is unavailable', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => recordFirstSeen(0, broken)).not.toThrow();
    expect(backupReminderDays(99 * DAY, broken)).toBeNull();
  });
});
