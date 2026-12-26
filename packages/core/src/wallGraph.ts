import { nanoid } from 'nanoid';
import { clampSagitta, crossWall, projectOnWall, splitSagitta, wallArc, wallPieces } from './curves';
import { dist, EPS, projectOnSegment } from './geometry';
import type { MultiPolygon, Vec2, WallEdge, WallGraph } from './schema';

/**
 * Walls form a planar graph: nodes are junctions, edges are wall centre lines.
 * `addWall` keeps the graph planar by splitting at every crossing / T-junction,
 * which is what lets `detectRooms` find enclosed rooms as graph faces.
 */

export const newId = (prefix = '') => prefix + nanoid(10);

export interface AddWallOptions {
  thickness: number;
  height?: number;
  /** Barrier type (default: a full wall). */
  kind?: WallEdge['kind'];
  /** Distance under which points are considered the same node (metres). */
  tol?: number;
}

export function nodeMap(g: WallGraph): Map<string, Vec2> {
  return new Map(g.nodes.map((n) => [n.id, n.p]));
}

class GraphBuilder {
  nodes: WallGraph['nodes'];
  edges: WallGraph['edges'];
  constructor(
    g: WallGraph,
    private tol: number,
  ) {
    this.nodes = g.nodes.map((n) => ({ ...n }));
    this.edges = g.edges.map((e) => ({ ...e }));
  }

  pos(id: string): Vec2 {
    return this.nodes.find((n) => n.id === id)!.p;
  }

  findNode(p: Vec2): string | undefined {
    let best: string | undefined;
    let bestD = this.tol;
    for (const n of this.nodes) {
      const d = dist(n.p, p);
      if (d <= bestD) {
        bestD = d;
        best = n.id;
      }
    }
    return best;
  }

  /** An edge joining a and b with the same shape (bulge seen from a→b); two arcs may share ends. */
  hasEdge(a: string, b: string, sagitta = 0): boolean {
    return this.edges.some(
      (e) => (e.a === a && e.b === b && Math.abs((e.sagitta ?? 0) - sagitta) < 1e-3) || (e.a === b && e.b === a && Math.abs(-(e.sagitta ?? 0) - sagitta) < 1e-3),
    );
  }

  /** Split edge at point p (which must lie on it). Returns the node id at p. */
  splitEdge(edgeId: string, p: Vec2): string {
    const existing = this.findNode(p);
    const e = this.edges.find((x) => x.id === edgeId)!;
    if (existing && (existing === e.a || existing === e.b)) return existing;
    const nid = existing ?? newId('n_');
    if (!existing) this.nodes.push({ id: nid, p });
    const first: WallEdge = { ...e, b: nid };
    const second: WallEdge = { ...e, id: newId('w_'), a: nid };
    if (e.sagitta) {
      // A curved wall splits into two arcs of the same circle.
      const pa = this.pos(e.a);
      const pb = this.pos(e.b);
      const [s1, s2] = splitSagitta(pa, pb, e.sagitta, projectOnWall(p, pa, pb, e.sagitta).t);
      first.sagitta = s1;
      second.sagitta = s2;
    }
    this.edges = this.edges.flatMap((x) => (x.id === edgeId ? [first, second] : [x]));
    return nid;
  }

  /** Find or create a node at p, splitting an edge if p lies on its interior (T-junction). */
  nodeAt(p: Vec2): string {
    const found = this.findNode(p);
    if (found) return found;
    for (const e of this.edges) {
      const pr = projectOnWall(p, this.pos(e.a), this.pos(e.b), e.sagitta);
      if (pr.d <= this.tol && pr.u > EPS && pr.u < 1 - EPS) return this.splitEdge(e.id, pr.point);
    }
    const id = newId('n_');
    this.nodes.push({ id, p });
    return id;
  }

  graph(): WallGraph {
    return { nodes: this.nodes, edges: this.edges };
  }
}

export function addWall(g: WallGraph, a: Vec2, b: Vec2, opts: AddWallOptions): { graph: WallGraph; edgeIds: string[] } {
  const tol = opts.tol ?? 1e-3;
  if (dist(a, b) <= tol) return { graph: g, edgeIds: [] };
  const gb = new GraphBuilder(g, tol);
  const na = gb.nodeAt(a);
  const nb = gb.nodeAt(b);
  if (na === nb) return { graph: g, edgeIds: [] };
  const pa = gb.pos(na);
  const pb = gb.pos(nb);

  // Split existing edges where the new wall crosses them (an arc may be crossed twice: repeat
  // until nothing is left to split).
  for (let guard = 0; guard < 1000; guard++) {
    let split = false;
    for (const e of gb.edges) {
      if (e.a === na || e.a === nb || e.b === na || e.b === nb) continue;
      const hit = crossWall(pa, pb, gb.pos(e.a), gb.pos(e.b), e.sagitta, EPS)[0];
      if (!hit) continue;
      gb.splitEdge(e.id, hit.point);
      split = true;
      break;
    }
    if (!split) break;
  }

  // Every node lying on the new segment becomes a break point (crossings, collinear overlaps).
  const stops = gb.nodes
    .map((n) => ({ id: n.id, ...projectOnSegment(n.p, pa, pb) }))
    .filter((s) => s.d <= tol && s.id !== na && s.id !== nb && s.t > 0 && s.t < 1)
    .sort((x, y) => x.t - y.t)
    .map((s) => s.id);
  const chain = [na, ...stops, nb];

  const edgeIds: string[] = [];
  for (let i = 0; i + 1 < chain.length; i++) {
    const u = chain[i]!;
    const v = chain[i + 1]!;
    if (u === v || gb.hasEdge(u, v)) continue;
    const id = newId('w_');
    gb.edges.push({ id, a: u, b: v, thickness: opts.thickness, ...(opts.height ? { height: opts.height } : {}), ...(opts.kind && opts.kind !== 'wall' ? { kind: opts.kind } : {}) });
    edgeIds.push(id);
  }
  return { graph: gb.graph(), edgeIds };
}

/**
 * Add a curved wall from a to b bulging `sagitta` metres to the left of a→b (see curves.ts). Like
 * addWall, it splits the walls it crosses and is itself split at every node on its arc, so rooms
 * are still the faces of the graph. Straight when the bulge is negligible.
 */
export function addArcWall(g: WallGraph, a: Vec2, b: Vec2, sagitta: number, opts: AddWallOptions): { graph: WallGraph; edgeIds: string[] } {
  const k = clampSagitta(a, b, sagitta);
  if (!k) return addWall(g, a, b, opts);
  const tol = opts.tol ?? 1e-3;
  const gb = new GraphBuilder(g, tol);
  const na = gb.nodeAt(a);
  const nb = gb.nodeAt(b);
  if (na === nb) return { graph: g, edgeIds: [] };
  const pa = gb.pos(na);
  const pb = gb.pos(nb);
  const arc = wallArc(pa, pb, k)!;

  // Split the existing walls the arc crosses (straight ones exactly; curved ones at the crossing
  // of their chords, projected back onto both arcs).
  for (let guard = 0; guard < 1000; guard++) {
    let split = false;
    for (const e of gb.edges) {
      if (e.a === na || e.a === nb || e.b === na || e.b === nb) continue;
      const ea = gb.pos(e.a);
      const eb = gb.pos(e.b);
      for (const [q0, q1] of wallPieces(ea, eb, e.sagitta)) {
        const hit = crossWall(q0, q1, pa, pb, k, EPS)[0];
        if (!hit) continue;
        const on = projectOnWall(hit.point, ea, eb, e.sagitta);
        if (on.u <= EPS || on.u >= 1 - EPS) continue;
        gb.splitEdge(e.id, on.point);
        split = true;
        break;
      }
      if (split) break;
    }
    if (!split) break;
  }

  // Every node on the arc becomes a break point.
  const stops = gb.nodes
    .map((n) => ({ id: n.id, ...projectOnWall(n.p, pa, pb, k) }))
    .filter((x) => x.d <= tol && x.id !== na && x.id !== nb && x.u > 0 && x.u < 1)
    .sort((x, y) => x.t - y.t);
  const chain = [{ id: na, t: 0 }, ...stops.map((x) => ({ id: x.id, t: x.t })), { id: nb, t: arc.len }];
  const edgeIds: string[] = [];
  for (let i = 0; i + 1 < chain.length; i++) {
    const u = chain[i]!;
    const v = chain[i + 1]!;
    // Bulge of the piece of the same circle between the two stops.
    const piece = Math.sign(k) * arc.r * (1 - Math.cos((v.t - u.t) / arc.r / 2));
    if (u.id === v.id || gb.hasEdge(u.id, v.id, Math.abs(piece) >= 1e-4 ? piece : 0)) continue;
    const id = newId('w_');
    gb.edges.push({
      id,
      a: u.id,
      b: v.id,
      thickness: opts.thickness,
      ...(Math.abs(piece) >= 1e-4 ? { sagitta: piece } : {}),
      ...(opts.height ? { height: opts.height } : {}),
      ...(opts.kind && opts.kind !== 'wall' ? { kind: opts.kind } : {}),
    });
    edgeIds.push(id);
  }
  return { graph: gb.graph(), edgeIds };
}

/** Remove an edge and any nodes left without edges. */
export function removeWall(g: WallGraph, edgeId: string): WallGraph {
  const edges = g.edges.filter((e) => e.id !== edgeId);
  return pruneNodes({ nodes: g.nodes, edges });
}

export function pruneNodes(g: WallGraph): WallGraph {
  const used = new Set(g.edges.flatMap((e) => [e.a, e.b]));
  return { nodes: g.nodes.filter((n) => used.has(n.id)), edges: g.edges };
}

export function moveNode(g: WallGraph, nodeId: string, p: Vec2): WallGraph {
  return { nodes: g.nodes.map((n) => (n.id === nodeId ? { ...n, p } : n)), edges: g.edges };
}

export function updateWall(g: WallGraph, edgeId: string, patch: Partial<Omit<WallEdge, 'id' | 'a' | 'b'>>): WallGraph {
  return { nodes: g.nodes, edges: g.edges.map((e) => (e.id === edgeId ? { ...e, ...patch } : e)) };
}

/** "Raise walls": add a wall along every edge of the footprint outline (outer rings and holes). */
export function footprintToWalls(fp: MultiPolygon, g: WallGraph, opts: AddWallOptions): WallGraph {
  let graph = g;
  for (const poly of fp) {
    for (const ring of poly) {
      for (let i = 0; i < ring.length; i++) {
        graph = addWall(graph, ring[i]!, ring[(i + 1) % ring.length]!, opts).graph;
      }
    }
  }
  return graph;
}

/** Snap a point to the nearest wall node or wall line within `radius`. */
export function snapToWalls(g: WallGraph, p: Vec2, radius: number): { p: Vec2; nodeId?: string; edgeId?: string } | null {
  let best: { p: Vec2; nodeId?: string; edgeId?: string; d: number } | null = null;
  for (const n of g.nodes) {
    const d = dist(n.p, p);
    if (d <= radius && (!best || d < best.d)) best = { p: n.p, nodeId: n.id, d };
  }
  if (best) return best;
  const pos = nodeMap(g);
  for (const e of g.edges) {
    const pr = projectOnWall(p, pos.get(e.a)!, pos.get(e.b)!, e.sagitta);
    if (pr.d <= radius && (!best || pr.d < best.d)) best = { p: pr.point, edgeId: e.id, d: pr.d };
  }
  return best;
}
