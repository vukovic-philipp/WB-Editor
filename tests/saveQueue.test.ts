import { describe, expect, it, vi } from 'vitest';
import { newEntry } from '../src/data/factory';
import type { Store } from '../src/data/store';
import type { Patch, WriteResult } from '../src/data/types';
import type { QueuePersist } from '../src/store/queuePersist';
import { SaveQueue, type SaveStatus } from '../src/store/saveQueue';

const ok: WriteResult = { versions: {}, conflicts: [] };

const patchOf = (title: string, version = 1) => {
  const e = newEntry('note', { id: 'same', title, version });
  return { entries: { [e.id]: e }, placements: {}, edges: {} } satisfies Patch;
};

function setup(write: (p: Patch) => Promise<WriteResult>, extra = {}) {
  const statuses: SaveStatus[] = [];
  const q = new SaveQueue(
    () => ({ write }) as Store,
    (s) => statuses.push(s),
    {
      delayMs: 20,
      retryMs: 20,
      ...extra,
    },
  );
  return { q, statuses };
}

describe('SaveQueue', () => {
  it('batches writes after editing pauses and reports saved', async () => {
    const write = vi.fn(async (p: Patch) => (void p, ok));
    const { q, statuses } = setup(write);
    q.enqueue(patchOf('1'));
    q.enqueue(patchOf('2'));
    expect(q.hasPending).toBe(true);
    await new Promise((r) => setTimeout(r, 60));
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]?.[0].entries.same?.title).toBe('2');
    expect(statuses.at(-1)).toBe('saved');
    expect(q.hasPending).toBe(false);
  });

  it('keeps data and retries after a failure', async () => {
    let fail = true;
    const write = vi.fn(async (p: Patch) => {
      void p;
      if (fail) throw new Error('offline');
      return ok;
    });
    const { q, statuses } = setup(write);
    q.enqueue(patchOf('x'));
    await q.flush();
    expect(statuses.at(-1)).toBe('error');
    expect(q.hasPending).toBe(true);
    fail = false;
    await new Promise((r) => setTimeout(r, 60));
    expect(statuses.at(-1)).toBe('saved');
    expect(q.hasPending).toBe(false);
  });

  it('gives edits made during a write the new server version, so they are not conflicts', async () => {
    const seen: number[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let first = true;
    const write = async (p: Patch): Promise<WriteResult> => {
      seen.push(p.entries.same!.version);
      if (first) {
        first = false;
        await gate;
        return { versions: { same: 2 }, conflicts: [] };
      }
      return { versions: { same: 3 }, conflicts: [] };
    };
    const onResult = vi.fn();
    const { q } = setup(write, { onResult });
    q.enqueue(patchOf('one', 1));
    const flushing = q.flush();
    await new Promise((r) => setTimeout(r, 5));
    q.enqueue(patchOf('two', 1)); // built before version 2 was known
    release();
    await flushing;
    await q.flush();
    expect(seen).toEqual([1, 2]);
    expect(onResult).toHaveBeenCalledTimes(2);
  });

  it('persists unsent changes, clears them once saved, and restores them later', async () => {
    let stored: Patch | null = null;
    const persist: QueuePersist = {
      load: async () => stored,
      save: async (p) => void (stored = p),
    };
    let offline = true;
    const write = vi.fn(async (p: Patch) => {
      void p;
      if (offline) throw new Error('offline');
      return ok;
    });
    const a = setup(write, { persist, retryMs: 10_000 });
    a.q.enqueue(patchOf('survives'));
    await a.q.flush();
    expect(stored).not.toBeNull(); // still on disk after a failed write

    // "Reload": a new queue picks it up.
    offline = false;
    const b = setup(write, { persist });
    await b.q.restore();
    expect(write.mock.calls.at(-1)?.[0].entries.same?.title).toBe('survives');
    await new Promise((r) => setTimeout(r, 10));
    expect(stored).toBeNull();
  });

  it('saves during nonstop editing instead of waiting for a pause that never comes', async () => {
    const write = vi.fn(async (p: Patch) => (void p, ok));
    const { q } = setup(write, { delayMs: 40, maxWaitMs: 100 });
    // An edit every 20 ms: the 40 ms pause is never reached.
    for (let i = 0; i < 12; i++) {
      q.enqueue(patchOf(String(i)));
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(write).toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 80));
    expect(write.mock.calls.at(-1)?.[0].entries.same?.title).toBe('11');
  });
});
