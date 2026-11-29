import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

/**
 * Row Level Security: a second user can read and write nothing of the first.
 * Runs only when two test users are configured (see supabase/README.md). Use a DEVELOPMENT
 * project if you have one; the test only touches rows owned by its own test users.
 */
const env =
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const url = env.RLS_SUPABASE_URL;
const key = env.RLS_SUPABASE_ANON_KEY;
const users = [
  [env.RLS_USER_A_EMAIL, env.RLS_USER_A_PASSWORD],
  [env.RLS_USER_B_EMAIL, env.RLS_USER_B_PASSWORD],
] as const;
const configured = Boolean(url && key && users.every(([e, p]) => e && p));

async function client(email: string, password: string) {
  const sb = createClient(url!, key!, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return { sb, id: data.user.id };
}

describe.skipIf(!configured)('row level security', () => {
  it("user B cannot read, change, delete or reference user A's rows", async () => {
    const a = await client(...(users[0] as [string, string]));
    const b = await client(...(users[1] as [string, string]));
    const entryId = crypto.randomUUID();
    const placementId = crypto.randomUUID();

    try {
      const ins = await a.sb.from('entry').insert({ id: entryId, type: 'note', title: 'secret' });
      expect(ins.error).toBeNull();
      await a.sb
        .from('placement')
        .insert({ id: placementId, board_id: entryId, entry_id: entryId });

      // Read
      expect((await b.sb.from('entry').select('*').eq('id', entryId)).data).toEqual([]);
      expect((await b.sb.from('placement').select('*').eq('id', placementId)).data).toEqual([]);

      // Update and delete match no rows
      const upd = await b.sb.from('entry').update({ title: 'hacked' }).eq('id', entryId).select();
      expect(upd.data ?? []).toEqual([]);
      await b.sb.from('entry').delete().eq('id', entryId);

      // Insert as someone else is refused
      const forged = await b.sb
        .from('entry')
        .insert({ id: crypto.randomUUID(), owner_id: a.id, type: 'note' });
      expect(forged.error).not.toBeNull();

      // Storage: B cannot sign or read A's files
      const signed = await b.sb.storage.from('assets').createSignedUrl(`${a.id}/x`, 60);
      expect(signed.error).not.toBeNull();

      // A still has an untouched row
      const mine = await a.sb.from('entry').select('title').eq('id', entryId).single();
      expect(mine.data?.title).toBe('secret');
    } finally {
      await a.sb.from('entry').delete().eq('id', entryId);
    }
  });

  it('a stale version is rejected by the optimistic lock', async () => {
    const a = await client(...(users[0] as [string, string]));
    const id = crypto.randomUUID();
    try {
      await a.sb.from('entry').insert({ id, type: 'note', title: 'v1' });
      const first = await a.sb
        .from('entry')
        .update({ title: 'v2' })
        .eq('id', id)
        .eq('version', 1)
        .select('version');
      expect(first.data?.[0]?.version).toBe(2);
      const stale = await a.sb
        .from('entry')
        .update({ title: 'v3' })
        .eq('id', id)
        .eq('version', 1)
        .select('version');
      expect(stale.data ?? []).toEqual([]);
    } finally {
      await a.sb.from('entry').delete().eq('id', id);
    }
  });
});
