import { describe, expect, it } from 'vitest';
import { setStore } from '../src/data';
import { createNote, updateEntry } from '../src/store/actions';
import { useBoardStore } from '../src/store/boardStore';
import type { Entry, WriteResult } from '../src/data/types';
import { flush, freshBoard } from './helpers';

const st = () => useBoardStore.getState();

describe('sync results', () => {
  it('applies server versions to the open board', async () => {
    const { store } = await freshBoard();
    setStore({
      ...store,
      write: async (p) => ({
        versions: Object.fromEntries(Object.keys(p.entries).map((id) => [id, 5])),
        conflicts: [],
      }),
    });
    const pid = createNote(0, 0);
    const eid = st().state.placements[pid]!.entryId;
    await flush();
    expect(st().state.entries[eid]?.version).toBe(5);
  });

  it('keeps unsent note text as a conflict copy and adopts the server row', async () => {
    const { store } = await freshBoard();
    const pid = createNote(10, 10);
    const eid = st().state.placements[pid]!.entryId;
    await flush();

    const content = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'my words' }] }],
    };
    updateEntry(eid, { title: 'Mine', content });

    let conflictOnce = true;
    setStore({
      ...store,
      write: async (patch) => {
        const local = patch.entries[eid] as Entry | undefined;
        if (conflictOnce && local) {
          conflictOnce = false;
          const server: Entry = { ...local, title: 'Theirs', content: null, version: 9 };
          const r: WriteResult = {
            versions: {},
            conflicts: [{ kind: 'entry', id: eid, local, server }],
          };
          return r;
        }
        return store.write(patch);
      },
    });
    await flush();

    expect(st().state.entries[eid]).toMatchObject({ title: 'Theirs', version: 9 });
    const copies = Object.values(st().state.entries).filter((e) =>
      e.title.endsWith('(conflict copy)'),
    );
    expect(copies).toHaveLength(1);
    expect(copies[0]?.title).toBe('Mine (conflict copy)');
    expect(copies[0]?.content).toEqual(content);
    // The copy is on the board, next to the original, and the fix is queued for saving.
    const copyPlacement = Object.values(st().state.placements).find(
      (p) => p.entryId === copies[0]!.id,
    );
    expect(copyPlacement).toMatchObject({ x: 50, y: 50 });
    expect(st().conflictNotice).toMatch(/conflict copy/);
    await flush();
    expect((await store.getEntry(copies[0]!.id))?.content).toEqual(content);
  });

  it('adopts the server copy of a placement that moved elsewhere', async () => {
    const { store } = await freshBoard();
    const pid = createNote(0, 0);
    await flush();
    const mine = { ...st().state.placements[pid]!, x: 100 };
    const server = { ...mine, x: 555, version: 4 };
    st().commit({
      label: 'x',
      before: {
        entries: {},
        placements: { [pid]: st().state.placements[pid]! },
        edges: {},
      },
      after: { entries: {}, placements: { [pid]: mine }, edges: {} },
    });
    let once = true;
    setStore({
      ...store,
      write: async (p) =>
        once && p.placements[pid]
          ? ((once = false),
            { versions: {}, conflicts: [{ kind: 'placement', id: pid, local: mine, server }] })
          : store.write(p),
    });
    await flush();
    expect(st().state.placements[pid]).toMatchObject({ x: 555, version: 4 });
    expect(st().conflictNotice).toMatch(/reloaded/);
  });
});

describe('failures are reported, not swallowed', () => {
  it('a failed board load sets loadError instead of hanging', async () => {
    const { store } = await freshBoard();
    setStore({
      ...store,
      loadBoard: async () => Promise.reject(new Error('permission denied for table entry')),
    });
    await st().load('any');
    expect(st().loadError).toBe('permission denied for table entry');
    expect(st().loaded).toBe(false);
    // and a retry that works clears it
    setStore(store);
    await st().load('any');
    expect(st().loadError).toBeNull();
    expect(st().missing).toBe(true);
  });

  it('a failed save keeps the message for the header', async () => {
    const { store } = await freshBoard();
    setStore({
      ...store,
      write: async () => Promise.reject(new Error('permission denied for table entry')),
    });
    createNote(0, 0);
    await flush();
    expect(st().status).toBe('error');
    expect(st().saveError).toBe('permission denied for table entry');
    setStore(store);
    await flush(); // retry succeeds
    expect(st().status).toBe('saved');
    expect(st().saveError).toBeNull();
  });
});
