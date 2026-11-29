import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createLocalStore } from '../src/data/local/localStore';
import { newEdge, newEntry, newPlacement } from '../src/data/factory';
import type { Store } from '../src/data/store';
import { exportZip, importZip } from '../src/features/exportImport';
import { freshBoard } from './helpers';

const bytes = (b: Blob) => b.arrayBuffer().then((a) => Array.from(new Uint8Array(a)));

async function populate(store: Store, worldId: string) {
  const note = newEntry('note', {
    title: 'Lore',
    color: '#8e4ec6',
    tags: ['a', 'b'],
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
  });
  const sub = newEntry('board', { title: 'Kingdom' });
  const inner = newEntry('note', { title: 'Inside' });
  const gone = newEntry('note', { title: 'Trashed', deletedAt: 123 });
  const img = newEntry('image', { title: 'Map', assetId: 'asset-1' });
  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/png' });
  const thumb = new Blob([new Uint8Array([9, 8])], { type: 'image/png' });
  await store.putAsset({
    id: 'asset-1',
    filename: 'map.png',
    mime: 'image/png',
    bytes: 4,
    blob,
    thumb,
  });
  const placements = [
    newPlacement(worldId, note.id, { x: 1, y: 2 }),
    newPlacement(worldId, sub.id),
    newPlacement(sub.id, inner.id),
    newPlacement(worldId, img.id),
    newPlacement(worldId, gone.id, { deletedAt: 123 }),
  ];
  const pdf = newEntry('file', { title: 'rules.pdf', assetId: 'asset-2' });
  const pdfBlob = new Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' });
  await store.putAsset({
    id: 'asset-2',
    filename: 'rules.pdf',
    mime: 'application/pdf',
    bytes: 4,
    blob: pdfBlob,
  });
  placements.push(newPlacement(worldId, pdf.id));
  const edges = [
    newEdge(worldId, placements[0]!.id, placements[1]!.id, { label: 'rules', kind: 'flow' }),
    newEdge(worldId, placements[1]!.id, placements[3]!.id, { kind: 'mindmap' }),
    newEdge(worldId, placements[0]!.id, placements[4]!.id, { deletedAt: 5 }),
  ];
  await store.write({
    entries: Object.fromEntries([note, sub, inner, gone, img, pdf].map((e) => [e.id, e])),
    placements: Object.fromEntries(placements.map((p) => [p.id, p])),
    edges: Object.fromEntries(edges.map((e) => [e.id, e])),
  });
}

/** Rows as the data model sees them, minus fields the database owns. */
const normalise = async (store: Store) => {
  const all = await store.listAll();
  const byId = <T extends { id: string }>(a: T, b: T) => a.id.localeCompare(b.id);
  return {
    entries: all.entries.map((e) => ({ ...e, version: 0, ownerId: null })).sort(byId),
    placements: all.placements.map((p) => ({ ...p, version: 0, ownerId: null })).sort(byId),
    edges: all.edges.map((e) => ({ ...e, version: 0, ownerId: null })).sort(byId),
    assets: [...all.assets].sort(byId),
  };
};

describe('export and import', () => {
  it('round-trips everything, trash and images included', async () => {
    const { store, world } = await freshBoard();
    await populate(store, world.id);
    const zip = await exportZip(store);

    const fresh = createLocalStore(`import-${Math.random()}`);
    const summary = await importZip(fresh, zip);
    expect(summary).toEqual({ entries: 7, placements: 6, edges: 3, assets: 2 });
    expect(await normalise(fresh)).toEqual(await normalise(store));

    const a = (await store.getAsset('asset-1'))!;
    const b = (await fresh.getAsset('asset-1'))!;
    expect(await bytes(b.blob)).toEqual(await bytes(a.blob));
    expect(await bytes(b.thumb!)).toEqual(await bytes(a.thumb!));
    // And the restored account behaves: the board loads with its card.
    const board = (await fresh.loadBoard(world.id))!;
    expect(Object.keys(board.placements)).toHaveLength(4);
    expect(
      Object.values(board.edges)
        .map((e) => e.label || e.kind)
        .sort(),
    ).toEqual(['mindmap', 'rules']);
    // A file keeps no thumbnail.
    const pdf = (await fresh.getAsset('asset-2'))!;
    expect(pdf.thumb).toBeUndefined();
    expect(await bytes(pdf.blob)).toEqual([37, 80, 68, 70]);
  });

  it('keeps colours, and drops anything that is not a plain hex colour', async () => {
    const { store, world } = await freshBoard();
    await populate(store, world.id);
    const zip = await JSZip.loadAsync(await exportZip(store));
    const data = JSON.parse(await zip.file('data.json')!.async('string'));
    for (const e of data.entries) {
      if (e.title === 'Lore') expect(e.color).toBe('#8e4ec6');
      if (e.title === 'Inside') e.color = 'red; background: url(//evil)';
    }
    zip.file('data.json', JSON.stringify(data));
    const fresh = createLocalStore(`color-${Math.random()}`);
    await importZip(fresh, await zip.generateAsync({ type: 'blob' }));
    const titles = Object.fromEntries(
      (await fresh.listAll()).entries.map((e) => [e.title, e.color]),
    );
    expect(titles.Lore).toBe('#8e4ec6');
    expect(titles.Inside).toBeNull();
  });

  it('writes a schema-versioned data.json', async () => {
    const { store, world } = await freshBoard();
    await populate(store, world.id);
    const zip = await JSZip.loadAsync(await exportZip(store));
    const data = JSON.parse(await zip.file('data.json')!.async('string'));
    expect(data.schemaVersion).toBe(2);
    expect(data.edges).toHaveLength(3);
    expect(Object.keys(zip.files)).toContain('assets/asset-1.png');
    expect(Object.keys(zip.files)).toContain('assets/asset-2.bin');
    expect(Object.keys(zip.files)).not.toContain('assets/asset-2.thumb.bin');
  });

  it('refuses to import into an account that already has data', async () => {
    const { store, world } = await freshBoard();
    await populate(store, world.id);
    const zip = await exportZip(store);
    await expect(importZip(store, zip)).rejects.toThrow(/empty account/);
  });

  it('rejects files that are not valid backups, without writing anything', async () => {
    const fresh = createLocalStore(`bad-${Math.random()}`);
    await expect(importZip(fresh, new Blob(['nope']))).rejects.toThrow(/not a valid/);

    const wrongVersion = new JSZip().file('data.json', JSON.stringify({ schemaVersion: 99 }));
    await expect(
      importZip(fresh, await wrongVersion.generateAsync({ type: 'blob' })),
    ).rejects.toThrow(/schema version 99/);

    const broken = new JSZip().file(
      'data.json',
      JSON.stringify({ schemaVersion: 1, entries: [{ id: 5 }], placements: [], assets: [] }),
    );
    await expect(importZip(fresh, await broken.generateAsync({ type: 'blob' }))).rejects.toThrow(
      /not a valid/,
    );
    expect(await fresh.isEmpty()).toBe(true);
  });

  it('still reads a version 1 backup (no connections)', async () => {
    const e = newEntry('note', { title: 'Old note' });
    const world = newEntry('board', { title: 'Old world', accent: '#5b6cff' });
    const p = newPlacement(world.id, e.id);
    const v1 = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      entries: [world, e],
      placements: [p],
      assets: [],
    };
    const zip = new JSZip().file('data.json', JSON.stringify(v1));
    const fresh = createLocalStore(`v1-${Math.random()}`);
    const r = await importZip(fresh, await zip.generateAsync({ type: 'blob' }));
    expect(r).toMatchObject({ entries: 2, placements: 1, edges: 0 });
    expect(Object.keys((await fresh.loadBoard(world.id))!.placements)).toEqual([p.id]);
  });

  it('drops connections whose cards are not in the backup', async () => {
    const world = newEntry('board', { title: 'W', accent: '#5b6cff' });
    const n = newEntry('note');
    const p = newPlacement(world.id, n.id);
    const dangling = newEdge(world.id, p.id, 'missing-placement');
    const ok = newEdge(world.id, p.id, p.id);
    const data = {
      schemaVersion: 2,
      exportedAt: '',
      entries: [world, n],
      placements: [p],
      edges: [dangling, ok],
      assets: [],
    };
    const zip = new JSZip().file('data.json', JSON.stringify(data));
    const fresh = createLocalStore(`dangling-${Math.random()}`);
    const r = await importZip(fresh, await zip.generateAsync({ type: 'blob' }));
    expect(r.edges).toBe(1);
  });
});
