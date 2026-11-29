import { describe, expect, it, vi } from 'vitest';
import { colorOf, isHex } from '../src/data/color';
import { createBoardCard, createNote, setColor, updateEntry } from '../src/store/actions';
import { useBoardStore } from '../src/store/boardStore';
import { applyTheme, readTheme } from '../src/ui/theme';
import { PALETTE } from '../src/ui/palette';
import { flush, freshBoard } from './helpers';

const st = () => useBoardStore.getState();

describe('colour validation', () => {
  it('accepts only #rrggbb and normalises case', () => {
    expect(colorOf('#3E63DD')).toBe('#3e63dd');
    for (const bad of [
      'red',
      '#fff',
      '#12345',
      '#1234567',
      'url(x)',
      '#zzzzzz',
      null,
      undefined,
      5,
    ]) {
      expect(colorOf(bad)).toBeNull();
    }
    expect(isHex('#abcdef')).toBe(true);
  });

  it('every palette colour is valid', () => {
    for (const c of PALETTE) expect(isHex(c.value)).toBe(true);
  });
});

describe('colour actions', () => {
  it('colours several cards in one undo step and clears them again', async () => {
    await freshBoard();
    const a = createNote(0, 0);
    const b = createBoardCard(50, 0);
    const steps = st().undoStack.length;
    setColor([a, b], '#E5484D');
    expect(st().undoStack.length).toBe(steps + 1);
    const entry = (pid: string) => st().state.entries[st().state.placements[pid]!.entryId]!;
    expect(entry(a).color).toBe('#e5484d');
    expect(entry(b).color).toBe('#e5484d');

    setColor([a, b], '#e5484d'); // unchanged: no new undo step
    expect(st().undoStack.length).toBe(steps + 1);

    st().undo();
    expect(entry(a).color).toBeNull();
    st().redo();
    setColor([a], null);
    expect(entry(a).color).toBeNull();
    expect(entry(b).color).toBe('#e5484d');
  });

  it('refuses invalid colours', async () => {
    await freshBoard();
    const a = createNote(0, 0);
    const eid = st().state.placements[a]!.entryId;
    setColor([a], 'javascript:alert(1)');
    updateEntry(eid, { color: 'red' });
    expect(st().state.entries[eid]?.color).toBeNull();
  });

  it('tints the open board itself, and persists it', async () => {
    const { store, world } = await freshBoard();
    updateEntry(world.id, { color: '#12a594' });
    await flush();
    expect(st().state.entries[world.id]?.color).toBe('#12a594');
    expect((await store.getEntry(world.id))?.color).toBe('#12a594');
  });

  it('changes a world accent, but never gives a plain board one or removes a world accent', async () => {
    const { world } = await freshBoard();
    updateEntry(world.id, { accent: '#d6409f' });
    expect(st().state.entries[world.id]?.accent).toBe('#d6409f');
    updateEntry(world.id, { accent: 'nope' });
    updateEntry(world.id, { accent: null });
    expect(st().state.entries[world.id]?.accent).toBe('#d6409f');

    const pid = createBoardCard(0, 0);
    const sub = st().state.placements[pid]!.entryId;
    updateEntry(sub, { accent: '#d6409f' });
    expect(st().state.entries[sub]?.accent).toBeNull();
  });
});

describe('theme', () => {
  it('reads only valid choices and falls back to auto', () => {
    expect(readTheme({ getItem: () => 'dark' })).toBe('dark');
    expect(readTheme({ getItem: () => 'light' })).toBe('light');
    expect(readTheme({ getItem: () => 'neon' })).toBe('auto');
    expect(readTheme({ getItem: () => null })).toBe('auto');
    expect(
      readTheme({
        getItem: () => {
          throw new Error('blocked');
        },
      }),
    ).toBe('auto');
  });

  it('auto removes the attribute so the system preference applies', () => {
    const root = { dataset: {} as Record<string, string | undefined> } as unknown as HTMLElement;
    applyTheme('dark', root);
    expect(root.dataset.theme).toBe('dark');
    applyTheme('auto', root);
    expect(root.dataset.theme).toBeUndefined();
    vi.fn();
  });
});
