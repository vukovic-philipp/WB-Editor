import { describe, expect, it } from 'vitest';
import {
  connectedComponent,
  isForest,
  layoutFlow,
  layoutGrid,
  layoutMindmap,
  tidy,
  type LayoutEdge,
  type LayoutNode,
} from '../src/features/layout';

const node = (id: string, x = 0, y = 0, width = 200, height = 80): LayoutNode => ({
  id,
  x,
  y,
  width,
  height,
});
const mm = (from: string, to: string): LayoutEdge => ({ from, to, kind: 'mindmap' });
const flow = (from: string, to: string): LayoutEdge => ({ from, to, kind: 'flow' });

const overlap = (a: LayoutNode, b: LayoutNode) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function apply(nodes: LayoutNode[], pos: Record<string, { x: number; y: number }>) {
  return nodes.map((n) => ({ ...n, ...(pos[n.id] ?? {}) }));
}
function noOverlaps(nodes: LayoutNode[]) {
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) expect(overlap(nodes[i]!, nodes[j]!)).toBe(false);
}

describe('connectedComponent / isForest', () => {
  const edges = [mm('a', 'b'), mm('b', 'c'), flow('x', 'y')];
  it('follows connections in both directions and stays inside its group', () => {
    expect([...connectedComponent(['c'], edges)].sort()).toEqual(['a', 'b', 'c']);
    expect([...connectedComponent(['x'], edges)].sort()).toEqual(['x', 'y']);
  });
  it('accepts trees and rejects two parents or loops', () => {
    const ids = new Set(['a', 'b', 'c']);
    expect(isForest(ids, [mm('a', 'b'), mm('a', 'c')])).toBe(true);
    expect(isForest(ids, [mm('a', 'c'), mm('b', 'c')])).toBe(false);
    expect(isForest(ids, [mm('a', 'b'), mm('b', 'c'), mm('c', 'a')])).toBe(false);
  });
});

describe('mindmap layout', () => {
  // Deliberately jumbled start positions.
  const nodes = [
    node('root', 500, 300),
    node('a', 10, 10),
    node('b', 900, 700),
    node('c', 0, 900),
    node('a1', 300, 50),
    node('a2', 5, 5),
  ];
  const edges = [mm('root', 'a'), mm('root', 'b'), mm('root', 'c'), mm('a', 'a1'), mm('a', 'a2')];

  it('keeps the root in place and grows to the right without overlaps', () => {
    const laid = apply(nodes, layoutMindmap(nodes, edges));
    const get = (id: string) => laid.find((n) => n.id === id)!;
    expect(get('root')).toMatchObject({ x: 500, y: 300 });
    for (const child of ['a', 'b', 'c']) expect(get(child).x).toBeGreaterThan(get('root').x + 200);
    expect(get('a1').x).toBeGreaterThan(get('a').x + 200);
    expect(get('a1').x).toBe(get('a2').x);
    noOverlaps(laid);
  });

  it('keeps siblings in their current top-to-bottom order', () => {
    const laid = apply(nodes, layoutMindmap(nodes, edges));
    const y = (id: string) => laid.find((n) => n.id === id)!.y;
    // a started highest, then b... by original y: a(10) < root-children order a, b, c => a, b(700), c(900)
    expect(y('a')).toBeLessThan(y('b'));
    expect(y('b')).toBeLessThan(y('c'));
  });

  it('is stable: laying out a tidy map again changes nothing', () => {
    const once = apply(nodes, layoutMindmap(nodes, edges));
    const twice = apply(once, layoutMindmap(once, edges));
    expect(twice).toEqual(once);
  });

  it('stacks separate trees instead of overlapping them', () => {
    const two = [
      node('r1', 0, 0),
      node('k1', 0, 0),
      node('r2', 400, 0),
      node('k2', 0, 0),
      node('k3', 0, 0),
    ];
    const laid = apply(two, layoutMindmap(two, [mm('r1', 'k1'), mm('r2', 'k2'), mm('r2', 'k3')]));
    noOverlaps(laid);
  });

  it('handles different card sizes', () => {
    const sized = [node('r', 0, 0, 300, 200), node('x', 0, 0, 120, 40), node('y', 0, 0, 400, 300)];
    noOverlaps(apply(sized, layoutMindmap(sized, [mm('r', 'x'), mm('r', 'y')])));
  });
});

describe('flowchart layout', () => {
  const nodes = [node('start', 700, 500), node('a', 0, 0), node('b', 50, 50), node('end', 9, 9)];
  const edges = [flow('start', 'a'), flow('start', 'b'), flow('a', 'end'), flow('b', 'end')];

  it('layers cards top to bottom along the arrows, keeps the top-left corner, no overlaps', () => {
    const laid = apply(nodes, layoutFlow(nodes, edges));
    const get = (id: string) => laid.find((n) => n.id === id)!;
    expect(get('start').y).toBeLessThan(get('a').y);
    expect(get('a').y).toBeLessThan(get('end').y);
    expect(get('a').y).toBe(get('b').y);
    expect(Math.min(...laid.map((n) => n.x))).toBe(0);
    expect(Math.min(...laid.map((n) => n.y))).toBe(0);
    noOverlaps(laid);
  });

  it('supports left-to-right and survives loops', () => {
    const loop = [flow('start', 'a'), flow('a', 'start')];
    const laid = apply(nodes.slice(0, 2), layoutFlow(nodes.slice(0, 2), loop, 'LR'));
    expect(laid[1]!.x).not.toBe(laid[0]!.x);
  });
});

describe('grid and tidy', () => {
  it('puts unconnected cards on a grid without overlaps', () => {
    const many = Array.from({ length: 7 }, (_, i) => node(`n${i}`, i * 3, (i * 7) % 5));
    noOverlaps(apply(many, layoutGrid(many)));
  });

  it('chooses the layout from the connections', () => {
    const n = [node('a'), node('b'), node('c')];
    expect(tidy(n, []).kind).toBe('grid');
    expect(tidy(n, [mm('a', 'b'), mm('a', 'c')]).kind).toBe('mindmap');
    expect(tidy(n, [mm('a', 'b'), flow('b', 'c')]).kind).toBe('flow');
    expect(tidy(n, [mm('a', 'c'), mm('b', 'c')]).kind).toBe('flow'); // two parents is not a tree
    expect(tidy(n, [mm('a', 'z')]).kind).toBe('grid'); // edges leaving the group are ignored
  });
});
