import { describe, expect, it, vi } from 'vitest';
import { newEntry, newPlacement } from '../src/data/factory';
import {
  entryFromRow,
  entryToRow,
  placementFromRow,
  placementToRow,
} from '../src/data/supabase/mapping';

describe('Supabase row mapping', () => {
  it('round-trips an entry; owner and version belong to the database', () => {
    const e = newEntry('note', {
      title: 'T',
      tags: ['x'],
      content: { type: 'doc' },
      deletedAt: 1_700_000_000_000,
    });
    const row = entryToRow(e);
    expect(row).not.toHaveProperty('owner_id');
    expect(row).not.toHaveProperty('version');
    expect(row.deleted_at).toBe('2023-11-14T22:13:20.000Z');
    expect(entryFromRow({ ...row, owner_id: 'u', version: 7 })).toEqual({
      ...e,
      ownerId: 'u',
      version: 7,
    });
  });

  it('round-trips a placement', () => {
    const p = newPlacement('b', 'e', { x: 1.5, y: -2, width: 300, height: 100, z: 4 });
    const row = placementToRow(p);
    expect(row).toMatchObject({ board_id: 'b', entry_id: 'e', deleted_at: null });
    expect(placementFromRow({ ...row, owner_id: null, version: 1 })).toEqual(p);
  });
});

describe('colour column compatibility', () => {
  it('leaves a null colour out until the server has shown it has the column', async () => {
    vi.resetModules();
    const m = await import('../src/data/supabase/mapping');
    const f = await import('../src/data/factory');
    const plain = f.newEntry('note');
    expect(m.entryToRow(plain)).not.toHaveProperty('color');
    expect(m.entryToRow({ ...plain, color: '#3e63dd' })).toMatchObject({ color: '#3e63dd' });

    m.entryFromRow({ ...m.entryToRow(plain), version: 1, color: null }); // a row from a migrated DB
    expect(m.entryToRow(plain)).toHaveProperty('color', null); // so clearing a colour works
  });

  it('ignores an invalid colour coming from the server', async () => {
    const m = await import('../src/data/supabase/mapping');
    const f = await import('../src/data/factory');
    const row = { ...m.entryToRow(f.newEntry('note')), version: 1, color: 'url(evil)' };
    expect(m.entryFromRow(row).color).toBeNull();
  });
});
