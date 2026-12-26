import { wallPolyline, wallTangent, wallLength } from './curves';
import { angle, interiorPoint, pointInRing, signedArea } from './geometry';
import { GARDEN_KINDS, isLowWall, type Ring, type Room, type RoomKind, type Vec2, type WallGraph } from './schema';
import { newId } from './wallGraph';

/**
 * Rooms are the bounded faces of the planar wall graph.
 * Faces are walked keeping the face on the left; bounded faces come out counter-clockwise
 * (positive area) and the unbounded outer face comes out clockwise and is discarded.
 */

export interface DetectRoomsOptions {
  /** Faces smaller than this (m²) are ignored (e.g. slivers between double walls). */
  minArea?: number;
}

/** Edges whose removal does not change any face: dangling walls (iteratively pruned). */
function enclosingEdges(g: WallGraph): WallGraph['edges'] {
  let edges = g.edges.filter((e) => e.a !== e.b);
  for (;;) {
    const deg = new Map<string, number>();
    for (const e of edges) {
      deg.set(e.a, (deg.get(e.a) ?? 0) + 1);
      deg.set(e.b, (deg.get(e.b) ?? 0) + 1);
    }
    const next = edges.filter((e) => deg.get(e.a)! > 1 && deg.get(e.b)! > 1);
    if (next.length === edges.length) return edges;
    edges = next;
  }
}

export function findFaces(g: WallGraph, minArea = 0.05): Ring[] {
  const pos = new Map(g.nodes.map((n) => [n.id, n.p]));
  const edges = enclosingEdges(g);
  // Half-edges (an edge in one direction), sorted at each node by the direction they leave it
  // (the tangent, for curved walls). Identified by edge id, not by their nodes: two different
  // arcs may join the same pair of nodes (a round room). `via`: the points of a curved wall
  // between its nodes, in the direction of travel.
  interface Half {
    key: string;
    twin: string;
    from: string;
    to: string;
    ang: number;
    via: Vec2[];
  }
  const halves = new Map<string, Half>();
  const out = new Map<string, Half[]>();
  for (const e of edges) {
    const pa = pos.get(e.a)!;
    const pb = pos.get(e.b)!;
    const line = wallPolyline(pa, pb, e.sagitta).slice(1, -1);
    const len = wallLength(pa, pb, e.sagitta);
    const ta = wallTangent(pa, pb, e.sagitta, 0);
    const tb = wallTangent(pa, pb, e.sagitta, len);
    const fwd: Half = { key: `${e.id}>`, twin: `${e.id}<`, from: e.a, to: e.b, ang: angle(ta), via: line };
    const back: Half = { key: `${e.id}<`, twin: `${e.id}>`, from: e.b, to: e.a, ang: angle([-tb[0], -tb[1]]), via: [...line].reverse() };
    for (const h of [fwd, back]) {
      halves.set(h.key, h);
      (out.get(h.from) ?? out.set(h.from, []).get(h.from)!).push(h);
    }
  }
  for (const list of out.values()) list.sort((x, y) => x.ang - y.ang);

  const visited = new Set<string>();
  const faces: Ring[] = [];
  for (const start of halves.values()) {
    if (visited.has(start.key)) continue;
    const ring: Ring = [];
    let h = start;
    let guard = 0;
    while (!visited.has(h.key) && guard++ < 100000) {
      visited.add(h.key);
      ring.push(pos.get(h.from)!, ...h.via);
      // Next: the half-edge leaving h.to just clockwise of the way back (face on the left).
      const list = out.get(h.to)!;
      const idx = list.findIndex((x) => x.key === h.twin);
      h = list[(idx - 1 + list.length) % list.length]!;
    }
    if (signedArea(ring) > minArea) faces.push(ring);
  }
  return faces;
}

/**
 * Recompute rooms from the wall graph, keeping id, name and materials of previous rooms
 * whose interior point still falls inside a new face (so edits don't reset room settings).
 */
export function detectRooms(g: WallGraph, previous: Room[] = [], opts: DetectRoomsOptions = {}): Room[] {
  const faces = findFaces(g, opts.minArea);
  const unused = [...previous];
  let counter = previous.length;
  return faces.map((polygon) => {
    const ip = interiorPoint(polygon);
    let idx = unused.findIndex((r) => pointInRing(interiorPoint(r.polygon), polygon) && pointInRing(ip, r.polygon));
    if (idx < 0) idx = unused.findIndex((r) => pointInRing(interiorPoint(r.polygon), polygon));
    if (idx < 0) idx = unused.findIndex((r) => pointInRing(ip, r.polygon));
    if (idx >= 0) {
      const [prev] = unused.splice(idx, 1);
      return { ...prev!, polygon };
    }
    counter += 1;
    const kind = inferRoomKind(g, polygon);
    const name = kind === 'terrace' ? 'Terraza' : kind === 'patio' ? 'Patio' : `Estancia ${counter}`;
    return { id: newId('r_'), name, polygon, ...(kind !== 'interior' ? { kind } : {}) };
  });
}

const pkey = (p: [number, number]) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;

/**
 * Kind of a newly enclosed room from its boundary: closed (partly) by railings, glass or parapets
 * it's a terrace/balcony; closed only by garden kinds (fences, hedges, garden walls…) besides walls
 * it's a patio/garden.
 */
export function inferRoomKind(g: WallGraph, polygon: Ring): RoomKind {
  const byEnds = segmentIndex(g);
  const low = polygon
    .map((p, i) => byEnds.get(`${pkey(p)}|${pkey(polygon[(i + 1) % polygon.length]!)}`))
    .filter((e) => e && isLowWall(e.kind))
    .map((e) => e!.kind!);
  if (!low.length) return 'interior';
  return low.every((k) => GARDEN_KINDS.includes(k)) ? 'patio' : 'terrace';
}

/**
 * Edge of the wall graph by the plan points of each straight piece of it ("x,y|x,y", both ways):
 * room outlines are made of these pieces (one per wall, or several along a curved wall).
 */
export function segmentIndex(g: WallGraph): Map<string, WallGraph['edges'][number]> {
  const pos = new Map(g.nodes.map((n) => [n.id, n.p]));
  const out = new Map<string, WallGraph['edges'][number]>();
  for (const e of g.edges) {
    const a = pos.get(e.a);
    const b = pos.get(e.b);
    if (!a || !b) continue;
    const line = wallPolyline(a, b, e.sagitta);
    for (let i = 0; i + 1 < line.length; i++) {
      const p = pkey(line[i]!);
      const q = pkey(line[i + 1]!);
      out.set(`${p}|${q}`, e);
      out.set(`${q}|${p}`, e);
    }
  }
  return out;
}

/**
 * Which room contains a point (for selecting rooms by click and assigning furniture). A room built
 * inside another one (a booth in a hall) lies in both outlines: the smallest wins.
 */
export function roomAt(rooms: Room[], p: [number, number]): Room | undefined {
  let best: Room | undefined;
  for (const r of rooms) if (pointInRing(p, r.polygon) && (!best || Math.abs(signedArea(r.polygon)) < Math.abs(signedArea(best.polygon)))) best = r;
  return best;
}
