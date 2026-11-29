import { Graph, layout } from '@dagrejs/dagre';
import { hierarchy, tree } from 'd3-hierarchy';
import type { EdgeKind } from '../data/types';

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
  kind: EdgeKind;
}

export type Positions = Record<string, { x: number; y: number }>;

const GAP_X = 80;
const GAP_Y = 24;

/** Cards reachable from `start` through any connection, ignoring direction. */
export function connectedComponent(start: string[], edges: LayoutEdge[]): Set<string> {
  const near = new Map<string, string[]>();
  for (const e of edges) {
    near.set(e.from, [...(near.get(e.from) ?? []), e.to]);
    near.set(e.to, [...(near.get(e.to) ?? []), e.from]);
  }
  const seen = new Set(start);
  const queue = [...start];
  while (queue.length) {
    for (const n of near.get(queue.pop()!) ?? []) {
      if (!seen.has(n)) {
        seen.add(n);
        queue.push(n);
      }
    }
  }
  return seen;
}

/** True if the mindmap edges give every card at most one parent and contain no loop. */
export function isForest(ids: Set<string>, edges: LayoutEdge[]): boolean {
  const parent = new Map<string, string>();
  for (const e of edges) {
    if (e.kind !== 'mindmap' || !ids.has(e.from) || !ids.has(e.to) || e.from === e.to) continue;
    if (parent.has(e.to)) return false;
    parent.set(e.to, e.from);
  }
  for (const start of ids) {
    const walked = new Set<string>();
    for (let n: string | undefined = start; n; n = parent.get(n)) {
      if (walked.has(n)) return false;
      walked.add(n);
    }
  }
  return true;
}

const bounds = (nodes: LayoutNode[]) => ({
  x: Math.min(...nodes.map((n) => n.x)),
  y: Math.min(...nodes.map((n) => n.y)),
});

/**
 * Mindmap: each tree grows to the right from its root, children stacked top to bottom
 * (d3-hierarchy). Roots keep their place; several trees are stacked under each other.
 */
export function layoutMindmap(nodes: LayoutNode[], edges: LayoutEdge[]): Positions {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map<string, string[]>();
  const hasParent = new Set<string>();
  for (const e of edges) {
    if (e.kind !== 'mindmap' || !byId.has(e.from) || !byId.has(e.to) || e.from === e.to) continue;
    children.set(e.from, [...(children.get(e.from) ?? []), e.to]);
    hasParent.add(e.to);
  }
  // Keep siblings in their current top-to-bottom order.
  for (const list of children.values()) {
    list.sort((a, b) => byId.get(a)!.y - byId.get(b)!.y || byId.get(a)!.x - byId.get(b)!.x);
  }
  const roots = nodes.filter((n) => !hasParent.has(n.id)).sort((a, b) => a.y - b.y || a.x - b.x);

  const origin = bounds(nodes);
  const out: Positions = {};
  let cursorY = origin.y;
  for (const [i, root] of roots.entries()) {
    const h = hierarchy(root.id, (id) => children.get(id));
    const members = h.descendants().map((d) => byId.get(d.data)!);
    const maxW = Math.max(...members.map((m) => m.width));
    const maxH = Math.max(...members.map((m) => m.height));
    const placed = tree<string>()
      .nodeSize([maxH + GAP_Y, maxW + GAP_X])
      .separation(() => 1)(h);

    const all = placed.descendants();
    const top = Math.min(...all.map((d) => d.x)) - maxH / 2;
    const bottom = Math.max(...all.map((d) => d.x)) + maxH / 2;
    // The first tree keeps its root where it was; later trees go below.
    const rootX = i === 0 ? root.x : origin.x;
    const centreY = i === 0 ? root.y + root.height / 2 : cursorY - top;
    for (const d of all) {
      const n = byId.get(d.data)!;
      out[n.id] = { x: rootX + d.y, y: centreY + d.x - n.height / 2 };
    }
    cursorY = centreY + bottom + GAP_Y * 2;
  }
  return out;
}

/** Flowchart: layered layout with dagre. The result keeps the group's top-left corner. */
export function layoutFlow(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  direction: 'TB' | 'LR' = 'TB',
): Positions {
  const g = new Graph();
  g.setGraph({ rankdir: direction, nodesep: 40, ranksep: 70, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: n.width, height: n.height });
  const ids = new Set(nodes.map((n) => n.id));
  for (const e of edges)
    if (ids.has(e.from) && ids.has(e.to) && e.from !== e.to) g.setEdge(e.from, e.to);
  layout(g);

  const raw = nodes.map((n) => {
    const p = g.node(n.id);
    return { id: n.id, x: p.x - n.width / 2, y: p.y - n.height / 2 };
  });
  const origin = bounds(nodes);
  const shift = {
    x: origin.x - Math.min(...raw.map((r) => r.x)),
    y: origin.y - Math.min(...raw.map((r) => r.y)),
  };
  return Object.fromEntries(raw.map((r) => [r.id, { x: r.x + shift.x, y: r.y + shift.y }]));
}

/** Cards without connections: a tidy grid, reading order kept. */
export function layoutGrid(nodes: LayoutNode[]): Positions {
  const sorted = [...nodes].sort((a, b) => a.y - b.y || a.x - b.x);
  const cols = Math.max(1, Math.ceil(Math.sqrt(sorted.length)));
  const cellW = Math.max(...sorted.map((n) => n.width)) + GAP_X / 2;
  const cellH = Math.max(...sorted.map((n) => n.height)) + GAP_Y;
  const origin = bounds(nodes);
  return Object.fromEntries(
    sorted.map((n, i) => [
      n.id,
      { x: origin.x + (i % cols) * cellW, y: origin.y + Math.floor(i / cols) * cellH },
    ]),
  );
}

export type TidyKind = 'mindmap' | 'flow' | 'grid';

/** Picks the right layout for a group of cards from the connections between them. */
export function tidy(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
): { kind: TidyKind; positions: Positions } {
  const ids = new Set(nodes.map((n) => n.id));
  const inside = edges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  if (inside.length === 0) return { kind: 'grid', positions: layoutGrid(nodes) };
  if (inside.every((e) => e.kind === 'mindmap') && isForest(ids, inside)) {
    return { kind: 'mindmap', positions: layoutMindmap(nodes, inside) };
  }
  return { kind: 'flow', positions: layoutFlow(nodes, inside) };
}
