import { describe, expect, it, vi } from 'vitest';
import type { Patch } from '../src/data/types';
import type { Store } from '../src/data/store';
import { newEntry } from '../src/data/factory';
import { SaveQueue, type SaveStatus } from '../src/store/saveQueue';

const patchOf = (title: string) => {
  const e = newEntry('note', { id: 'same', title });
  return { entries: { [e.id]: e }, placements: {} };
};

function setup(write: Store['write']) {
  const statuses: SaveStatus[] = [];
  const q = new SaveQueue(
    () => ({ write }) as Store,
    (s) => statuses.push(s),
    20,
    20,
  );
  return { q, statuses };
}

describe('SaveQueue', () => {
  it('batches writes after editing pauses and reports saved', async () => {
    const write = vi.fn(async (...args: [Patch]) => void args);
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
    const write = vi.fn(async (...args: [Patch]) => {
      void args;
      if (fail) throw new Error('offline');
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
});
