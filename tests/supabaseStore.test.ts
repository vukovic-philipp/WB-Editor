import { createClient } from '@supabase/supabase-js';
import http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newEdge, newEntry, newPlacement } from '../src/data/factory';
import { createSupabaseStore } from '../src/data/supabase/supabaseStore';
import type { Store } from '../src/data/store';

/**
 * Runs the real Supabase store against a tiny local server that speaks just enough PostgREST.
 * It cannot prove the database behaves (see tests/rls.test.ts for that), but it does check what
 * the app sends: the order of writes, and what happens when a table does not exist yet.
 */
interface Seen {
  method: string;
  path: string;
  body: unknown;
}

let server: http.Server;
let port = 0;
let seen: Seen[] = [];
let respond: (req: Seen) => { status: number; body: unknown } = () => ({ status: 200, body: [] });

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const url = new URL(req.url!, 'http://x');
      const entry: Seen = {
        method: req.method!,
        path: url.pathname.replace('/rest/v1/', ''),
        body: raw ? JSON.parse(raw) : null,
      };
      seen.push(entry);
      const { status, body } = respond(entry);
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  port = (server.address() as { port: number }).port;
});
afterAll(() => server.close());

const store = (): Store =>
  createSupabaseStore(
    createClient(`http://127.0.0.1:${port}`, 'sb_publishable_test', {
      auth: { persistSession: false },
    }),
  );

beforeEach(() => {
  seen = [];
  // POST (insert): report every row as newly inserted.
  respond = (r) =>
    r.method === 'POST'
      ? { status: 201, body: (r.body as { id: string }[]).map((x) => ({ id: x.id, version: 1 })) }
      : { status: 200, body: [] };
});

describe('Supabase store requests', () => {
  it('writes in dependency order: entries, placements, connections; then deletes the other way round', async () => {
    const world = newEntry('board', { accent: '#5b6cff' });
    const note = newEntry('note');
    const p1 = newPlacement(world.id, note.id);
    const p2 = newPlacement(world.id, note.id);
    const edge = newEdge(world.id, p1.id, p2.id, { kind: 'flow' });
    const gone = newEntry('note');
    await store().write({
      entries: { [world.id]: world, [note.id]: note, [gone.id]: null },
      placements: { [p1.id]: p1, [p2.id]: p2, old: null },
      edges: { [edge.id]: edge, oldEdge: null },
    });
    expect(seen.map((s) => `${s.method} ${s.path}`)).toEqual([
      'POST entry',
      'POST placement',
      'POST edge',
      'DELETE edge',
      'DELETE placement',
      'DELETE entry',
    ]);
    const posted = seen.find((s) => s.path === 'edge')!.body as Record<string, unknown>[];
    expect(posted[0]).toMatchObject({
      board_id: world.id,
      from_placement: p1.id,
      to_placement: p2.id,
      kind: 'flow',
    });
    expect(posted[0]).not.toHaveProperty('version');
    expect(posted[0]).not.toHaveProperty('owner_id');
  });

  it('updates an existing row only where the version still matches, and reports a conflict', async () => {
    const note = newEntry('note', { id: crypto.randomUUID(), version: 3, title: 'mine' });
    respond = (r) => {
      if (r.method === 'POST') return { status: 201, body: [] }; // already exists: nothing inserted
      if (r.method === 'PATCH') return { status: 200, body: [] }; // version no longer matches
      return {
        status: 200,
        body: [
          {
            ...JSON.parse(
              JSON.stringify({ id: note.id, type: 'note', title: 'theirs', version: 7 }),
            ),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            tags: [],
          },
        ],
      };
    };
    const result = await store().write({ entries: { [note.id]: note }, placements: {}, edges: {} });
    const patch = seen.find((s) => s.method === 'PATCH')!;
    expect(patch.path).toBe('entry');
    expect(result.versions).toEqual({});
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]).toMatchObject({ kind: 'entry', id: note.id });
    expect((result.conflicts[0]!.server as { title: string }).title).toBe('theirs');
  });

  it('opens a board even if the connections table does not exist yet', async () => {
    const world = newEntry('board', { id: crypto.randomUUID(), accent: '#5b6cff' });
    const row = {
      id: world.id,
      version: 1,
      type: 'board',
      title: 'W',
      tags: [],
      accent: '#5b6cff',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    respond = (r) => {
      if (r.path === 'edge') {
        return {
          status: 404,
          body: {
            code: 'PGRST205',
            message: "Could not find the table 'public.edge' in the schema cache",
          },
        };
      }
      return { status: 200, body: r.path === 'entry' ? row : [] };
    };
    const board = await store().loadBoard(world.id);
    expect(board?.boardId).toBe(world.id);
    expect(board?.edges).toEqual({});
  });

  it('still reports other failures instead of hiding them', async () => {
    respond = () => ({
      status: 403,
      body: { code: '42501', message: 'permission denied for table entry' },
    });
    await expect(store().listEntries()).rejects.toThrow(/permission denied/);
  });
});
