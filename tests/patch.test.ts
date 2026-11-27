import { describe, expect, it } from 'vitest';
import { newEntry, newPlacement } from '../src/data/factory';
import { applyPatch, emptyPatch, makeCommand, mergePatches } from '../src/store/patch';

describe('patch', () => {
  const e = newEntry('note', { title: 'a' });
  const p = newPlacement('b', e.id);
  const base = { entries: { [e.id]: e }, placements: { [p.id]: p } };

  it('applies puts and deletes without mutating the input', () => {
    const e2 = { ...e, title: 'b' };
    const out = applyPatch(base, { entries: { [e.id]: e2 }, placements: { [p.id]: null } });
    expect(out.entries[e.id]?.title).toBe('b');
    expect(out.placements[p.id]).toBeUndefined();
    expect(base.entries[e.id]?.title).toBe('a');
    expect(base.placements[p.id]).toBe(p);
  });

  it('makeCommand captures the previous values, null for new ids', () => {
    const fresh = newEntry('note');
    const after = { entries: { [e.id]: { ...e, title: 'z' }, [fresh.id]: fresh }, placements: {} };
    const cmd = makeCommand('x', base, after);
    expect(cmd.before.entries[e.id]).toBe(e);
    expect(cmd.before.entries[fresh.id]).toBeNull();
    expect(applyPatch(applyPatch(base, cmd.after), cmd.before)).toEqual(base);
  });

  it('merge: later wins', () => {
    const a = { ...emptyPatch(), entries: { x: null } };
    const b = { ...emptyPatch(), entries: { x: e } };
    expect(mergePatches(a, b).entries.x).toBe(e);
  });
});
