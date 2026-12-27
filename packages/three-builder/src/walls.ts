import {
  cross,
  dist,
  dot,
  normalize,
  perp,
  roomAt,
  scale,
  sub,
  add,
  exteriorPaintable,
  isOutdoor,
  wallKindInfo,
  wallLength,
  wallPoint,
  wallSamples,
  wallTangent,
  wallFinishById,
  type Opening,
  type PlanContent,
  type Vec2,
  type WallEdge,
} from '@wts/core';
import {
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  ShapeUtils,
  Vector2,
  Vector3,
} from 'three';
import { finishMaterial, finishTile, isHighDetail, metricUVs, type Finish } from './finish';
import { buildBarrierMesh, isBarrier } from './barriers';
import { wallFinishMaterial } from './wallFinish';

export const WALL_COLOR = '#f1eee8';
export const WALL_CAP_COLOR = '#d9d4cc';
/** Neutral facade colour for exterior faces that the owner can't paint (apartments). */
export const FACADE_COLOR = '#d8d3ca';
const FRAME_COLOR = '#ece7de';
const LEAF_COLOR = '#f4f1ea';
/** Entrance door: dark armoured leaf with a metal handle, so it reads as the front door. */
export const ENTRANCE_LEAF_COLOR = '#5b4a3a';
const HANDLE_COLOR = '#c9c3b6';
const GLASS_COLOR = '#9ec9e8';

/** Material group indices of a wall mesh. */
export const WALL_LEFT = 0;
export const WALL_RIGHT = 1;
export const WALL_CAP = 2;

interface Corners {
  /** Corner on the left of the edge's outgoing direction from the node. */
  left: Vec2;
  right: Vec2;
}

function lineIntersect(p: Vec2, d: Vec2, q: Vec2, e: Vec2): Vec2 | null {
  const denom = cross(d, e);
  if (Math.abs(denom) < 1e-9) return null;
  const t = cross(sub(q, p), e) / denom;
  return add(p, scale(d, t));
}

const wallTop = (c: PlanContent, e: WallEdge) => e.height ?? wallKindInfo(e.kind).height ?? c.settings.wallHeight;

/**
 * Mitred wall corners at every node. At each node the incident walls are sorted by angle;
 * the left face of a wall meets the right face of the next wall counter-clockwise, and vice versa.
 * A solid wall that goes on in another at least as tall ignores the lower ones and the barriers that
 * meet them: cut to fit a fence, both would leave a slot to see through above it.
 * Key: `${nodeId}|${edgeId}`, corners expressed relative to the edge leaving that node.
 */
export function computeCorners(content: PlanContent): Map<string, Corners> {
  const pos = new Map(content.walls.nodes.map((n) => [n.id, n.p]));
  const incident = new Map<string, { id: string; dir: Vec2; ang: number; h: number; top: number }[]>();
  const push = (node: string, e: WallEdge, dir: Vec2) => {
    const list = incident.get(node) ?? [];
    list.push({ id: e.id, dir, ang: Math.atan2(dir[1], dir[0]), h: e.thickness / 2, top: isBarrier(e.kind) ? 0 : wallTop(content, e) });
    incident.set(node, list);
  };
  for (const e of content.walls.edges) {
    const pa = pos.get(e.a);
    const pb = pos.get(e.b);
    if (!pa || !pb || dist(pa, pb) < 1e-6) continue;
    // Direction leaving each node: the tangent there (curved walls).
    push(e.a, e, wallTangent(pa, pb, e.sagitta, 0));
    push(e.b, e, scale(wallTangent(pa, pb, e.sagitta, wallLength(pa, pb, e.sagitta)), -1));
  }
  const out = new Map<string, Corners>();
  for (const [node, all] of incident) {
    const p = pos.get(node)!;
    all.sort((x, y) => x.ang - y.ang);
    all.forEach((cur) => {
      const tall = cur.top ? all.filter((x) => x.top >= cur.top - 1e-6) : all;
      const list = tall.length > 1 ? tall : all;
      const n = list.length;
      const i = list.indexOf(cur);
      const nl = perp(cur.dir);
      const leftP = add(p, scale(nl, cur.h));
      const rightP = sub(p, scale(nl, cur.h));
      if (n === 1) {
        out.set(`${node}|${cur.id}`, { left: leftP, right: rightP });
        return;
      }
      const next = list[(i + 1) % n]!;
      const prev = list[(i - 1 + n) % n]!;
      const maxMiter = 4 * Math.max(cur.h, next.h, prev.h);
      let left = lineIntersect(leftP, cur.dir, sub(p, scale(perp(next.dir), next.h)), next.dir);
      let right = lineIntersect(rightP, cur.dir, add(p, scale(perp(prev.dir), prev.h)), prev.dir);
      if (!left || dist(left, p) > maxMiter) left = leftP;
      if (!right || dist(right, p) > maxMiter) right = rightP;
      out.set(`${node}|${cur.id}`, { left, right });
    });
  }
  return out;
}

export interface WallDescriptor {
  edge: WallEdge;
  a: Vec2;
  b: Vec2;
  /** Plan outline of the wall (CCW): right face a→b, b, left face b→a, a (see wallOutline). */
  ring: Vec2[];
  /** Mitred corners: on the left / right of the direction a→b, at each end. */
  corners: { aLeft: Vec2; aRight: Vec2; bLeft: Vec2; bRight: Vec2 };
  /** Length along the centre line (the arc, for curved walls). */
  length: number;
  /** Point halfway along the wall. */
  mid: Vec2;
  height: number;
  colors: [string, string, string];
  /**
   * Finish (WALL_FINISHES id) on the left / right face, and on the top, ends and reveals (the
   * finish of an exterior face, so a brick facade wraps round its window reveals).
   */
  finishes: [string | undefined, string | undefined, string | undefined];
  roomIds: [string | undefined, string | undefined, undefined];
  /** Whether the left / right face is an exterior face (no room on that side). */
  exterior: [boolean, boolean];
  /** Whether the face can be painted (false for exterior faces of apartments). */
  paintable: [boolean, boolean];
  openings: Opening[];
  /** Id of the entrance door if it is on this wall. */
  entranceId?: string;
  /** Bottom of the wall (negative on upper floors: walls cover the slab edge below them). */
  base: number;
  /**
   * Up to which height the end at `a` / `b` is covered by other solid walls meeting there. Ends
   * are only drawn above it: a covered end face lies edge-on in the plane of the neighbour's
   * face, and its edge would show through as a hairline of another colour.
   */
  endCover: [number, number];
}

export function wallDescriptors(content: PlanContent, base = 0): WallDescriptor[] {
  const pos = new Map(content.walls.nodes.map((n) => [n.id, n.p]));
  const corners = computeCorners(content);
  const paintExterior = exteriorPaintable(content.propertyType ?? 'apartment');
  const heightOf = (e: WallEdge) => wallTop(content, e);
  // Solid walls (not see-through barriers) meeting at each node, with their heights.
  const atNode = new Map<string, { id: string; h: number }[]>();
  for (const e of content.walls.edges) {
    if (isBarrier(e.kind)) continue;
    for (const nid of [e.a, e.b]) atNode.set(nid, [...(atNode.get(nid) ?? []), { id: e.id, h: heightOf(e) }]);
  }
  const cover = (nid: string, self: string) =>
    Math.max(base, ...(atNode.get(nid) ?? []).filter((x) => x.id !== self).map((x) => x.h));
  const out: WallDescriptor[] = [];
  for (const edge of content.walls.edges) {
    const a = pos.get(edge.a);
    const b = pos.get(edge.b);
    const cA = corners.get(`${edge.a}|${edge.id}`);
    const cB = corners.get(`${edge.b}|${edge.id}`);
    if (!a || !b || !cA || !cB) continue;
    const length = wallLength(a, b, edge.sagitta);
    const mid = wallPoint(a, b, edge.sagitta, length / 2);
    const probe = edge.thickness / 2 + 0.05;
    const leftRoom = roomAt(content.rooms, wallPoint(a, b, edge.sagitta, length / 2, probe));
    const rightRoom = roomAt(content.rooms, wallPoint(a, b, edge.sagitta, length / 2, -probe));
    const cn = { aLeft: cA.left, aRight: cA.right, bLeft: cB.right, bRight: cB.left };
    // Terraces and patios are outside: the faces looking onto them are facade.
    const exterior: [boolean, boolean] = [!leftRoom || isOutdoor(leftRoom), !rightRoom || isOutdoor(rightRoom)];
    const paintable: [boolean, boolean] = [!exterior[0] || paintExterior, !exterior[1] || paintExterior];
    // A finish describes what the face is made of (brick, stone…): allowed on every face, also the
    // facade of an apartment (which can't be painted, but may well be brick). Its colour is the
    // face's own colour, else the finish's.
    const finishOf = (m: WallEdge['materialLeft']) => wallFinishById(m?.id)?.id;
    const finishes: WallDescriptor['finishes'] = [finishOf(edge.materialLeft), finishOf(edge.materialRight), undefined];
    const capSide = exterior[0] && finishes[0] ? 0 : exterior[1] && finishes[1] ? 1 : -1;
    if (capSide !== -1) finishes[2] = finishes[capSide as 0 | 1];
    const faceColor = (override: string | undefined, roomColor: string | undefined, i: 0 | 1) =>
      finishes[i]
        ? override ?? wallFinishById(finishes[i])!.color
        : paintable[i]
          ? override ?? roomColor ?? WALL_COLOR
          : FACADE_COLOR;
    out.push({
      edge,
      a,
      b,
      ring: wallOutline(a, b, edge.sagitta, edge.thickness / 2, cn),
      corners: cn,
      length,
      mid,
      height: heightOf(edge),
      endCover: [cover(edge.a, edge.id), cover(edge.b, edge.id)],
      colors: [
        faceColor(edge.materialLeft?.color, leftRoom?.wallMaterial?.color, 0),
        faceColor(edge.materialRight?.color, rightRoom?.wallMaterial?.color, 1),
        capSide >= 0 ? (capSide ? edge.materialRight : edge.materialLeft)?.color ?? wallFinishById(finishes[2])!.color : WALL_CAP_COLOR,
      ],
      finishes,
      roomIds: [leftRoom?.id, rightRoom?.id, undefined],
      exterior,
      paintable,
      openings: content.openings.filter((o) => o.edgeId === edge.id).sort((x, y) => x.offset - y.offset),
      base,
      entranceId:
        content.entrance?.kind === 'opening' && content.openings.some((o) => o.id === content.entrance!.id && o.edgeId === edge.id)
          ? content.entrance.id
          : undefined,
    });
  }
  return out;
}

/**
 * One side face of a wall as a function of the distance along the wall: from the mitred corner at
 * a to the one at b. Between 0 and the length it follows the wall (the offset arc, for curved
 * walls); beyond, it runs straight along the end tangent to the corner. `range`: distances of the
 * two corners.
 */
export interface WallSide {
  range: [number, number];
  at: (t: number) => Vec2;
}

export function wallSide(a: Vec2, b: Vec2, sagitta: number | undefined, off: number, c0: Vec2, c1: Vec2): WallSide {
  const len = wallLength(a, b, sagitta);
  const p0 = wallPoint(a, b, sagitta, 0, off);
  const p1 = wallPoint(a, b, sagitta, len, off);
  const t0 = wallTangent(a, b, sagitta, 0);
  const t1 = wallTangent(a, b, sagitta, len);
  const r0 = dot(sub(c0, p0), t0);
  const r1 = len + dot(sub(c1, p1), t1);
  return {
    range: [r0, r1],
    at: (t) => {
      if (Math.abs(t - r0) < 1e-9) return c0;
      if (Math.abs(t - r1) < 1e-9) return c1;
      if (t < 0) return add(p0, scale(t0, t));
      if (t > len) return add(p1, scale(t1, t - len));
      return wallPoint(a, b, sagitta, t, off);
    },
  };
}

/** Distances along the wall where its faces have vertices inside [lo, hi] (samples + extras). */
export function wallStations(a: Vec2, b: Vec2, sagitta: number | undefined, lo: number, hi: number, extra: number[] = []): number[] {
  const all = [lo, hi, ...wallSamples(a, b, sagitta), ...extra].filter((t) => t >= lo - 1e-9 && t <= hi + 1e-9).sort((x, y) => x - y);
  return all.filter((t, i) => i === 0 || t - all[i - 1]! > 1e-6);
}

/** Plan outline of a wall (CCW): its right face a→b, node b, its left face b→a, node a. */
export function wallOutline(
  a: Vec2,
  b: Vec2,
  sagitta: number | undefined,
  h: number,
  c: { aLeft: Vec2; aRight: Vec2; bLeft: Vec2; bRight: Vec2 },
  extra: number[] = [],
): Vec2[] {
  const right = wallSide(a, b, sagitta, -h, c.aRight, c.bRight);
  const left = wallSide(a, b, sagitta, h, c.aLeft, c.bLeft);
  const pts = (side: WallSide) => wallStations(a, b, sagitta, side.range[0], side.range[1], extra).map(side.at);
  return [...pts(right), b, ...pts(left).reverse(), a];
}

/** Clip a polygon to the half-plane f(p) >= 0 (Sutherland–Hodgman). */
function clipHalf(ring: Vec2[], f: (p: Vec2) => number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    const fp = f(p);
    const fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/** Plan (x, y) at height h → three.js (x, h, -y). */
const v3 = (p: Vec2, h: number): [number, number, number] => [p[0], h, -p[1]];

/**
 * Builds the wall as one watertight shell: each side face is a single polygon with the openings
 * cut out as holes, plus the reveals of every door/window, the top and the ends. Building it from
 * separate stacked pieces (spans, sills, lintels) left T-junctions where the pieces met, and the
 * GPU rasterises those with hairline cracks that sparkle as the camera moves.
 */
export function buildWallMesh(w: WallDescriptor): Mesh {
  if (isBarrier(w.edge.kind)) return buildBarrierMesh(w);
  const sag = w.edge.sagitta;
  const h = w.edge.thickness / 2;
  const len = w.length;
  const H = w.height;
  const base = w.base;
  const EPS = 1e-4;
  const P = (t: number, off = 0) => wallPoint(w.a, w.b, sag, t, off);
  const T = (t: number) => wallTangent(w.a, w.b, sag, t);

  const tris: number[][] = [[], [], []];
  // Texture coordinates in metres: on the faces u runs along the wall (the arc, on curved walls)
  // and v up, so brick courses and boards follow the wall; elsewhere a box projection.
  const uvs: number[][] = [[], [], []];
  type P3 = [number, number, number];
  type UV = [number, number];
  const project = (p: P3, out: P3): UV => {
    const [ax, ay, az] = [Math.abs(out[0]), Math.abs(out[1]), Math.abs(out[2])];
    return ay >= ax && ay >= az ? [p[0], p[2]] : ax >= az ? [p[2], p[1]] : [p[0], p[1]];
  };
  /** Triangle wound so that its normal faces `out` (three.js coordinates). */
  const tri = (g: number, A: P3, B: P3, C: P3, out: P3, uv?: [UV, UV, UV]) => {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) < 1e-12) return;
    const [ua, ub, uc] = uv ?? [project(A, out), project(B, out), project(C, out)];
    if (nx * out[0] + ny * out[1] + nz * out[2] < 0) {
      tris[g]!.push(...A, ...C, ...B);
      uvs[g]!.push(...ua, ...uc, ...ub);
    } else {
      tris[g]!.push(...A, ...B, ...C);
      uvs[g]!.push(...ua, ...ub, ...uc);
    }
  };
  const quad = (g: number, A: P3, B: P3, C: P3, D: P3, out: P3, uv?: [UV, UV, UV, UV]) => {
    tri(g, A, B, C, out, uv && [uv[0], uv[1], uv[2]]);
    tri(g, A, C, D, out, uv && [uv[0], uv[2], uv[3]]);
  };
  const dir3 = (v: Vec2): P3 => [v[0], 0, -v[1]];

  const holes = w.openings
    .map((op) => ({
      s0: Math.max(0, op.offset - op.width / 2),
      s1: Math.min(len, op.offset + op.width / 2),
      // Upstairs the wall goes on under its doors: a hair lower than the floor, which covers it.
      y0: Math.max(base, op.kind === 'door' && base < 0 && op.sillHeight < 1e-3 ? -0.004 : op.sillHeight),
      y1: Math.min(H, op.sillHeight + op.height),
    }))
    .filter((r) => r.s1 - r.s0 >= 1e-3 && r.y1 - r.y0 > EPS);
  const holeEdges = holes.flatMap((r) => [r.s0, r.s1]);
  const inHole = (t: number, y: number) => holes.some((r) => t > r.s0 && t < r.s1 && y > r.y0 && y < r.y1);

  // Both faces, the top and the reveals share the same vertices: columns at the samples of the
  // wall (curved walls) and the edges of the openings, rows at every sill and head height. A grid
  // has no T-junctions, which the GPU would rasterise as hairline cracks between pieces.
  const rows = [base, H, ...holes.flatMap((r) => [r.y0, r.y1])]
    .filter((y) => y >= base - 1e-9 && y <= H + 1e-9)
    .sort((x, y) => x - y)
    .filter((y, i, all) => i === 0 || y - all[i - 1]! > 1e-6);
  const sides = {
    left: wallSide(w.a, w.b, sag, h, w.corners.aLeft, w.corners.bLeft),
    right: wallSide(w.a, w.b, sag, -h, w.corners.aRight, w.corners.bRight),
  };
  for (const [g, side, sign] of [
    [WALL_LEFT, sides.left, 1],
    [WALL_RIGHT, sides.right, -1],
  ] as const) {
    const cols = wallStations(w.a, w.b, sag, side.range[0], side.range[1], holeEdges);
    for (let i = 0; i + 1 < cols.length; i++) {
      const t0 = cols[i]!;
      const t1 = cols[i + 1]!;
      const p0 = side.at(t0);
      const p1 = side.at(t1);
      // Outwards: to the left of the travel direction for the left face, right for the right one.
      const out = dir3(scale(perp(normalize(sub(p1, p0))), sign));
      for (let j = 0; j + 1 < rows.length; j++) {
        const y0 = rows[j]!;
        const y1 = rows[j + 1]!;
        if (inHole((t0 + t1) / 2, (y0 + y1) / 2)) continue;
        // u = distance along the wall, mirrored on the left face so the texture reads left to
        // right from outside either face.
        const [u0, u1] = [t0 * sign * -1, t1 * sign * -1];
        quad(g, v3(p0, y0), v3(p1, y0), v3(p1, y1), v3(p0, y1), out, [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]);
      }
    }
  }

  // Reveals: the cut faces of the wall thickness around each opening (sill and head follow the
  // columns, so a curved opening's reveal meets both faces vertex to vertex).
  for (const r of holes) {
    const band = (t: number, y0: number, y1: number, out: P3) =>
      quad(WALL_CAP, v3(sides.right.at(t), y0), v3(sides.left.at(t), y0), v3(sides.left.at(t), y1), v3(sides.right.at(t), y1), out);
    if (r.s0 > EPS) band(r.s0, r.y0, r.y1, dir3(T(r.s0)));
    if (r.s1 < len - EPS) band(r.s1, r.y0, r.y1, dir3(scale(T(r.s1), -1)));
    const cols = wallStations(w.a, w.b, sag, r.s0, r.s1, holeEdges);
    for (let i = 0; i + 1 < cols.length; i++) {
      const [t0, t1] = [cols[i]!, cols[i + 1]!];
      const flat = (y: number, out: P3) =>
        quad(WALL_CAP, v3(sides.right.at(t0), y), v3(sides.right.at(t1), y), v3(sides.left.at(t1), y), v3(sides.left.at(t0), y), out);
      if (r.y0 > base + EPS) flat(r.y0, [0, 1, 0]);
      if (r.y1 < H - EPS) flat(r.y1, [0, -1, 0]);
    }
  }

  // Ends: from the node to each mitred corner, only above what the walls meeting there cover,
  // minus any opening running into the end.
  for (const [atStart, node, ca, cb] of [
    [true, w.a, w.corners.aLeft, w.corners.aRight],
    [false, w.b, w.corners.bLeft, w.corners.bRight],
  ] as const) {
    const outward = atStart ? scale(T(0), -1) : T(len);
    const cut = holes.filter((r) => (atStart ? r.s0 <= EPS : r.s1 >= len - EPS));
    let bands: [number, number][] = [[Math.max(base, w.endCover[atStart ? 0 : 1]), H]];
    for (const r of cut) bands = bands.flatMap(([y0, y1]) => [[y0, Math.min(y1, r.y0)], [Math.max(y0, r.y1), y1]] as [number, number][]);
    for (const [p, q] of [
      [ca, node],
      [node, cb],
    ] as const) {
      if (dist(p, q) < 1e-7) continue;
      let nv = normalize(perp(sub(q, p)));
      if (dot(nv, outward) < 0) nv = scale(nv, -1);
      for (const [y0, y1] of bands) if (y1 - y0 > EPS) quad(WALL_CAP, v3(p, y0), v3(q, y0), v3(q, y1), v3(p, y1), dir3(nv));
    }
  }

  // Top: the outline at full height (with the same vertices as the faces), interrupted where an
  // opening reaches the top of the wall. No underside: at the base the wall sits on the floor or,
  // upstairs, at the height of the ceiling below, where a face would flicker through it.
  const outline = wallOutline(w.a, w.b, sag, h, w.corners, holeEdges);
  // Signed distance past the cross-section at t (a straight line across the wall there).
  const past = (t: number) => {
    const c = P(t);
    const d = T(t);
    return (p: Vec2) => dot(sub(p, c), d);
  };
  const BIG = 1e6;
  let from = -BIG;
  const tops: Vec2[][] = [];
  const span = (t0: number, t1: number) => {
    let ring = outline;
    if (t0 > -BIG) ring = clipHalf(ring, past(t0));
    if (t1 < BIG) {
      const f = past(t1);
      ring = clipHalf(ring, (p) => -f(p));
    }
    return ring;
  };
  for (const r of holes) {
    if (r.y1 < H - EPS) continue;
    tops.push(span(from, r.s0));
    from = r.s1;
  }
  tops.push(span(from, BIG));
  for (const ring of tops) {
    if (ring.length < 3) continue;
    for (const [i, j, k] of ShapeUtils.triangulateShape(ring.map((p) => new Vector2(p[0], p[1])), [])) {
      tri(WALL_CAP, v3(ring[i!]!, H), v3(ring[j!]!, H), v3(ring[k!]!, H), [0, 1, 0]);
    }
  }

  const extras: Mesh[] = [];
  const rotAt = (t: number) => {
    const d = T(t);
    return Math.atan2(d[1], d[0]);
  };
  /** Box aligned with the wall: `along` = position along the wall, `off` = offset to the left side. */
  const wallBox = (along: number, off: number, y0: number, y1: number, sx: number, sz: number, mat: MeshStandardMaterial | MeshBasicMaterial) => {
    const geo = new BoxGeometry(sx, y1 - y0, sz);
    // HD finishes need UVs in their tile size (vertical grain on a door leaf: y is its longest side).
    const f = mat.userData.finish as Finish | undefined;
    if (f) metricUVs(geo, finishTile(f), [1, 1, 1], 1);
    const m = new Mesh(geo, mat);
    const c = P(along, off);
    m.position.set(c[0], (y0 + y1) / 2, -c[1]);
    m.rotation.y = rotAt(along);
    return m;
  };
  for (const op of w.openings) {
    const s0 = Math.max(0, op.offset - op.width / 2);
    const s1 = Math.min(len, op.offset + op.width / 2);
    if (s1 - s0 < 1e-3) continue;
    const top = Math.min(H, op.sillHeight + op.height);
    const ow = s1 - s0;
    const ud = { kind: 'opening', id: op.id, roomIds: [undefined, undefined, undefined] };
    const label = op.kind === 'door' ? 'Puerta' : 'Ventana';
    // A gap in a low wall is just that: nothing to frame, and no lintel to walk into.
    const gap = op.kind === 'door' && H < 1.7;
    if (top > op.sillHeight && !gap) {
      const frameMat = isHighDetail() ? finishMaterial('lacquer', FRAME_COLOR) : new MeshStandardMaterial({ color: FRAME_COLOR, roughness: 0.6 });
      const depth = w.edge.thickness + 0.02;
      const jamb = 0.05;
      const parts = [
        wallBox(s0 + jamb / 2, 0, op.sillHeight, top, jamb, depth, frameMat),
        wallBox(s1 - jamb / 2, 0, op.sillHeight, top, jamb, depth, frameMat.clone()),
        wallBox((s0 + s1) / 2, 0, top - jamb, top, ow, depth, frameMat.clone()),
      ];
      if (op.kind === 'window') {
        parts.push(wallBox((s0 + s1) / 2, 0, op.sillHeight, op.sillHeight + jamb, ow, depth, frameMat.clone()));
        const g = new Mesh(
          new PlaneGeometry(ow - 2 * jamb, Math.max(0.01, top - op.sillHeight - 2 * jamb)),
          new MeshStandardMaterial({ color: GLASS_COLOR, transparent: true, opacity: 0.35, side: DoubleSide, depthWrite: false }),
        );
        const c = P((s0 + s1) / 2);
        g.position.set(c[0], (op.sillHeight + top) / 2, -c[1]);
        g.rotation.y = rotAt((s0 + s1) / 2);
        g.userData = { ...ud, glass: true };
        g.name = `${label} - vidrio`;
        extras.push(g);
      } else {
        // Door leaf, open 90° against the left face, hinged at the start of the opening.
        const leafW = Math.max(0.1, ow - 2 * jamb);
        const entrance = op.id === w.entranceId;
        const leafMat = isHighDetail()
          ? finishMaterial(entrance ? 'lacquer' : 'wood', entrance ? ENTRANCE_LEAF_COLOR : LEAF_COLOR)
          : entrance
            ? new MeshStandardMaterial({ color: ENTRANCE_LEAF_COLOR, roughness: 0.45, metalness: 0.15 })
            : new MeshStandardMaterial({ color: LEAF_COLOR, roughness: 0.7 });
        const leafT = entrance ? 0.06 : 0.04;
        const leaf = wallBox(s0 + jamb + 0.02, 0, 0.01, top - jamb, leafT, leafW, leafMat);
        const hinge = P(s0 + jamb + 0.02, h + leafW / 2);
        leaf.position.x = hinge[0];
        leaf.position.z = -hinge[1];
        leaf.name = entrance ? 'Puerta de entrada - hoja' : `${label} - hoja`;
        leaf.userData = { ...ud, entrance, doorLeaf: true };
        leaf.castShadow = true;
        extras.push(leaf);
        if (entrance) {
          // Handle on both faces of the leaf, near its free edge.
          const hp = P(s0 + jamb + 0.02, h + leafW - 0.08);
          const handle = wallBox(0, 0, 1.0, 1.06, leafT + 0.08, 0.04,
            isHighDetail() ? finishMaterial('chrome', HANDLE_COLOR) : new MeshStandardMaterial({ color: HANDLE_COLOR, roughness: 0.3, metalness: 0.8 }));
          handle.position.x = hp[0];
          handle.position.z = -hp[1];
          handle.name = 'Puerta de entrada - manilla';
          handle.userData = { ...ud, doorLeaf: true };
          extras.push(handle);
        }
      }
      for (const p of parts) {
        p.name = `${label} - marco`;
        p.userData = { ...ud };
        p.castShadow = true;
        extras.push(p);
      }
      // Invisible box filling the opening, so a click on the hole selects the door/window.
      const pick = wallBox((s0 + s1) / 2, 0, op.sillHeight, top, ow, w.edge.thickness + 0.04,
        new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
      pick.name = `${label} - selección`;
      pick.userData = { ...ud, pick: true };
      extras.push(pick);
    }
  }

  const geom = new BufferGeometry();
  const all: number[] = [];
  const allUv: number[] = [];
  let start = 0;
  tris.forEach((t, g) => {
    all.push(...t);
    allUv.push(...uvs[g]!);
    geom.addGroup(start, t.length / 3, g);
    start += t.length / 3;
  });
  geom.setAttribute('position', new Float32BufferAttribute(all, 3));
  geom.setAttribute('uv', new Float32BufferAttribute(allUv, 2));
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();

  // UVs are already in metres, the plaster tile's size (1 m).
  const hd = isHighDetail();
  const mats = w.colors.map((color, i) => {
    const f = w.finishes[i];
    if (f) return wallFinishMaterial(f, color);
    return hd ? finishMaterial('plaster', color) : new MeshStandardMaterial({ color, roughness: 0.92 });
  });
  const mesh = new Mesh(geom, mats);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const mid = w.mid;
  mesh.userData = {
    kind: 'wall',
    id: w.edge.id,
    roomIds: w.roomIds,
    exterior: w.exterior,
    paintable: w.paintable,
    mid: new Vector3(mid[0], H / 2, -mid[1]),
  };
  mesh.name = `Pared ${w.edge.id}`;
  // Children are in world coordinates like the wall itself (the wall mesh has an identity transform).
  for (const e of extras) mesh.add(e);
  return mesh;
}

export function buildWalls(content: PlanContent): Mesh[] {
  return wallDescriptors(content).map(buildWallMesh);
}
