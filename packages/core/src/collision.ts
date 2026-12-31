import { wallLength, wallPieces } from './curves';
import { add, dist, dot, normalize, projectOnSegment, scale, sub } from './geometry';
import { catalogById } from './catalog';
import type { FurnitureItem, Opening, PlanContent, Vec2 } from './schema';
import { nodeMap } from './wallGraph';

/**
 * Collision geometry shared by the editors (objects can't go through walls or windows) and the
 * walk mode (the walker can't go through walls, windows or furniture).
 *
 * Walls are thick segments; furniture footprints are oriented rectangles (OBBs) in plan space.
 * Overlaps are resolved by pushing along the minimum translation vector (separating axis test).
 */

/** A wall piece: centre-line segment and half thickness. */
export interface WallCollider {
  a: Vec2;
  b: Vec2;
  half: number;
}

/** Oriented rectangle: centre, half extents along its local axes, rotation (CCW radians). */
export interface Obb {
  c: Vec2;
  hw: number;
  hd: number;
  rot: number;
}

/** Contact tolerance: touching (e.g. a radiator flush against a wall) is not a collision. */
export const CONTACT_EPS = 2e-3;

/** Doors with a low sill and enough headroom can be walked/moved through; windows can't. */
export const isPassable = (o: Pick<Opening, 'kind' | 'sillHeight' | 'height'>) =>
  o.kind === 'door' && o.sillHeight < 0.3 && o.height > 1.4;

/** Longest pane of a glass wall. */
const PANE = 1.5;
/** A pane of a glass wall: where it is along the wall and up it. */
export interface GlassPanel {
  id: string;
  from: number;
  to: number;
  y0: number;
  y1: number;
}
/** The panes a glass wall is made of: side by side, and one over each door. */
export function glassPanels(edge: string, length: number, height: number, openings: readonly Opening[]): GlassPanel[] {
  const out: GlassPanel[] = [];
  const add = (from: number, to: number, y0: number) => {
    if (to - from > 0.02 && height - y0 > 0.05) out.push({ id: `${edge}:${out.length}`, from, to, y0, y1: height });
  };
  const stretch = (from: number, to: number) => {
    const n = Math.max(1, Math.ceil((to - from) / PANE - 0.05));
    for (let i = 0; i < n; i++) add(from + ((to - from) * i) / n, from + ((to - from) * (i + 1)) / n, 0);
  };
  let cursor = 0;
  for (const o of openings.filter((x) => x.edgeId === edge && isPassable(x)).sort((a, b) => a.offset - b.offset)) {
    const [s0, s1] = [Math.max(cursor, o.offset - o.width / 2), Math.min(length, o.offset + o.width / 2)];
    if (s1 <= s0) continue;
    stretch(cursor, s0);
    add(s0, s1, o.sillHeight + o.height);
    cursor = s1;
  }
  stretch(cursor, length);
  return out;
}

/** Wall segments minus passable door openings (curved walls: one segment per chord). */
export function wallColliders(content: PlanContent): WallCollider[] {
  const pos = new Map(content.walls.nodes.map((n) => [n.id, n.p]));
  const out: WallCollider[] = [];
  for (const e of content.walls.edges) {
    const a = pos.get(e.a);
    const b = pos.get(e.b);
    if (!a || !b) continue;
    const len = wallLength(a, b, e.sagitta);
    if (len < 1e-6) continue;
    const half = e.thickness / 2;
    const gaps = content.openings
      .filter((o) => o.edgeId === e.id && isPassable(o))
      .map((o) => [Math.max(0, o.offset - o.width / 2), Math.min(len, o.offset + o.width / 2)] as const)
      .sort((x, y) => x[0] - y[0]);
    const push = (t0: number, t1: number) => {
      for (const [p, q] of wallPieces(a, b, e.sagitta, t0, t1)) out.push({ a: p, b: q, half });
    };
    let cursor = 0;
    for (const [s0, s1] of gaps) {
      if (s0 > cursor) push(cursor, s0);
      cursor = Math.max(cursor, s1);
    }
    if (cursor < len) push(cursor, len);
  }
  return out;
}

export function wallObb(w: WallCollider): Obb {
  const d = sub(w.b, w.a);
  return { c: scale(add(w.a, w.b), 0.5), hw: Math.hypot(d[0], d[1]) / 2, hd: w.half, rot: Math.atan2(d[1], d[0]) };
}

export function furnitureObb(f: Pick<FurnitureItem, 'position' | 'size' | 'rotationY'>): Obb {
  return { c: [f.position[0], f.position[1]], hw: f.size.w / 2, hd: f.size.d / 2, rot: f.rotationY };
}

const axes = (o: Obb): [Vec2, Vec2] => {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  return [
    [c, s],
    [-s, c],
  ];
};

/** Projection radius of an OBB onto a unit axis. */
const radius = (o: Obb, ax: Vec2) => {
  const [u, v] = axes(o);
  return o.hw * Math.abs(dot(u, ax)) + o.hd * Math.abs(dot(v, ax));
};

/**
 * Minimum translation vector that moves `a` out of `b`, or null if they don't overlap
 * by more than CONTACT_EPS.
 */
export function obbPenetration(a: Obb, b: Obb): Vec2 | null {
  const t = sub(a.c, b.c);
  let best: Vec2 | null = null;
  let bestDepth = Infinity;
  for (const ax of [...axes(a), ...axes(b)]) {
    const overlap = radius(a, ax) + radius(b, ax) - Math.abs(dot(t, ax));
    if (overlap <= CONTACT_EPS) return null; // separating axis found
    if (overlap < bestDepth) {
      bestDepth = overlap;
      best = dot(t, ax) >= 0 ? ax : scale(ax, -1);
    }
  }
  return best ? scale(best, bestDepth) : null;
}

/**
 * Push an oriented rectangle out of every obstacle. Returns the resolved centre and whether it
 * ended up free (it may not be if it's wedged between walls closer than its size).
 */
export function resolveObb(o: Obb, obstacles: Obb[], maxIter = 8): { c: Vec2; ok: boolean } {
  let c = o.c;
  for (let i = 0; i < maxIter; i++) {
    let moved = false;
    for (const ob of obstacles) {
      const mtv = obbPenetration({ ...o, c }, ob);
      if (mtv) {
        c = add(c, scale(mtv, 1 + 1e-3));
        moved = true;
      }
    }
    if (!moved) return { c, ok: true };
  }
  return { c, ok: !obstacles.some((ob) => obbPenetration({ ...o, c }, ob)) };
}

// ---------- walk mode ----------

/** Body radius of the walker, metres. */
export const WALK_RADIUS = 0.2;

/** Furniture the walker bumps into: not floor-level (rugs, shower trays) nor above head height. */
export function furnitureColliders(content: PlanContent, eyeHeight = 1.65): Obb[] {
  return content.furniture
    .filter((f) => f.size.h + f.position[2] > 0.25 && f.position[2] < eyeHeight)
    .map((f) => {
      // Parasols, trees…: only the pole/trunk blocks the way, not the canopy footprint.
      const k = catalogById(f.catalogId)?.solidFrac ?? 1;
      const o = furnitureObb(f);
      return k === 1 ? o : { ...o, hw: o.hw * k, hd: o.hd * k };
    });
}

/** Closest point of an OBB to p (p itself if inside). */
function closestOnObb(p: Vec2, o: Obb): { q: Vec2; inside: boolean } {
  const [u, v] = axes(o);
  const d = sub(p, o.c);
  const x = dot(d, u);
  const y = dot(d, v);
  const cx = Math.max(-o.hw, Math.min(o.hw, x));
  const cy = Math.max(-o.hd, Math.min(o.hd, y));
  return { q: add(o.c, add(scale(u, cx), scale(v, cy))), inside: Math.abs(x) <= o.hw && Math.abs(y) <= o.hd };
}

/**
 * Move a circle from `from` to `to` without entering walls or boxes. Penetrations are pushed out
 * along the contact normal, which makes the walker slide along obstacles.
 */
export function collideCircle(from: Vec2, to: Vec2, walls: WallCollider[], boxes: Obb[] = [], r = WALK_RADIUS): Vec2 {
  const steps = Math.max(1, Math.ceil(dist(from, to) / (r * 0.5)));
  let p = from;
  const delta = scale(sub(to, from), 1 / steps);
  for (let s = 0; s < steps; s++) {
    p = add(p, delta);
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const c of walls) {
        const pr = projectOnSegment(p, c.a, c.b);
        const min = c.half + r;
        if (pr.d >= min) continue;
        let n: Vec2;
        if (pr.d > 1e-6) n = scale(sub(p, pr.point), 1 / pr.d);
        else {
          const dir = normalize(sub(c.b, c.a));
          const left: Vec2 = [-dir[1], dir[0]];
          n = dot(sub(from, c.a), left) >= 0 ? left : scale(left, -1);
        }
        p = add(pr.point, scale(n, min + 1e-4));
        moved = true;
      }
      for (const b of boxes) {
        const { q, inside } = closestOnObb(p, b);
        const d = dist(p, q);
        if (!inside && d >= r) continue;
        if (!inside) {
          p = add(q, scale(sub(p, q), (r + 1e-4) / d));
        } else {
          // Centre inside the box: leave through the nearest side.
          const mtv = obbPenetration({ c: p, hw: r, hd: r, rot: b.rot }, b);
          if (mtv) p = add(p, mtv);
        }
        moved = true;
      }
      if (!moved) break;
    }
  }
  return p;
}

// ---------- editor constraints ----------

/** Footprint used for collisions of a placed light (lamp base / fixture). */
const LIGHT_HALF = 0.15;

/**
 * Keep changed furniture and lights out of walls and windows. Only items that changed between
 * `prev` and `next` (by identity) are adjusted, so editing walls never moves existing furniture.
 * Items that can't be freed (wedged) keep their previous state when there is one.
 */
export function constrainObjects(prev: PlanContent | null, next: PlanContent): PlanContent {
  const prevF = new Map(prev?.furniture.map((f) => [f.id, f]) ?? []);
  const prevL = new Map(prev?.lights.map((l) => [l.id, l]) ?? []);
  const changedF = next.furniture.filter((f) => prevF.get(f.id) !== f);
  const changedL = next.lights.filter((l) => prevL.get(l.id) !== l);
  if (!changedF.length && !changedL.length) return next;
  const walls = wallColliders(next).map(wallObb);
  let furniture = next.furniture;
  if (changedF.length) {
    const ids = new Set(changedF.map((f) => f.id));
    furniture = next.furniture.map((f) => {
      if (!ids.has(f.id)) return f;
      const r = resolveObb(furnitureObb(f), walls);
      if (r.ok) return r.c[0] === f.position[0] && r.c[1] === f.position[1] ? f : { ...f, position: [r.c[0], r.c[1], f.position[2]] };
      return prevF.get(f.id) ?? f;
    });
  }
  let lights = next.lights;
  if (changedL.length) {
    const ids = new Set(changedL.map((l) => l.id));
    lights = next.lights.map((l) => {
      if (!ids.has(l.id)) return l;
      const r = resolveObb({ c: [l.position[0], l.position[1]], hw: LIGHT_HALF, hd: LIGHT_HALF, rot: 0 }, walls);
      if (r.ok) return r.c[0] === l.position[0] && r.c[1] === l.position[1] ? l : { ...l, position: [r.c[0], r.c[1], l.position[2]] };
      return prevL.get(l.id) ?? l;
    });
  }
  return { ...next, furniture, lights };
}

/**
 * Keep changed openings inside their wall and off other openings on the same wall.
 * An opening that doesn't fit is reverted to its previous state (or dropped if it's new).
 */
export function constrainOpenings(prev: PlanContent | null, next: PlanContent): PlanContent {
  const prevO = new Map(prev?.openings.map((o) => [o.id, o]) ?? []);
  const changed = next.openings.filter((o) => prevO.get(o.id) !== o);
  if (!changed.length) return next;
  const pos = new Map(next.walls.nodes.map((n) => [n.id, n.p]));
  const lenOf = (edgeId: string) => {
    const e = next.walls.edges.find((x) => x.id === edgeId);
    const a = e && pos.get(e.a);
    const b = e && pos.get(e.b);
    return a && b ? wallLength(a, b, e.sagitta) : 0;
  };
  let openings = [...next.openings];
  for (const o of changed) {
    const len = lenOf(o.edgeId);
    const others = openings.filter((x) => x.edgeId === o.edgeId && x.id !== o.id);
    const fixed = fitOnWall(o, len, others);
    openings = fixed
      ? openings.map((x) => (x.id === o.id ? fixed : x))
      : prevO.has(o.id)
        ? openings.map((x) => (x.id === o.id ? prevO.get(o.id)! : x))
        : openings.filter((x) => x.id !== o.id);
  }
  return { ...next, openings };
}

/** Place `o` on a wall of length `len` avoiding `others`; nearest free offset, or null. */
export function fitOnWall(o: Opening, len: number, others: Opening[], gap = 0.05): Opening | null {
  const hw = o.width / 2;
  if (o.width > len + 1e-9) return null;
  const busy = others.map((x) => [x.offset - x.width / 2 - gap, x.offset + x.width / 2 + gap] as const);
  const free = (c: number) => c - hw >= -1e-9 && c + hw <= len + 1e-9 && busy.every(([s0, s1]) => c + hw <= s0 + 1e-9 || c - hw >= s1 - 1e-9);
  const clamp = (c: number) => Math.min(len - hw, Math.max(hw, c));
  const want = clamp(o.offset);
  if (free(want)) return want === o.offset ? o : { ...o, offset: want };
  // Candidate positions: flush against each busy interval, nearest first.
  const candidates = busy.flatMap(([s0, s1]) => [s0 - hw, s1 + hw]).map(clamp).filter(free);
  if (!candidates.length) return null;
  candidates.sort((x, y) => Math.abs(x - want) - Math.abs(y - want));
  return { ...o, offset: candidates[0]! };
}

/** How far (m) from a wall a wall-mounted item still snaps to it. */
export const WALL_SNAP_RADIUS = 1.2;

/**
 * Position and rotation for a wall-mounted item of depth `d` placed near `at`:
 * flush against the inner face of the nearest wall, back (+y local) towards the wall.
 * Returns null when no wall is within `radius` (WALL_SNAP_RADIUS by default).
 */
export function snapToNearestWall(c: PlanContent, at: Vec2, d: number, radius = WALL_SNAP_RADIUS): { p: Vec2; rotationY: number } | null {
  const pos = nodeMap(c.walls);
  let best: { point: Vec2; dist: number; a: Vec2; b: Vec2; half: number } | null = null;
  for (const e of c.walls.edges) {
    const a = pos.get(e.a);
    const b = pos.get(e.b);
    if (!a || !b) continue;
    for (const [p, q] of wallPieces(a, b, e.sagitta)) {
      const pr = projectOnSegment(at, p, q);
      if (pr.d <= radius && (!best || pr.d < best.dist)) best = { point: pr.point, dist: pr.d, a: p, b: q, half: e.thickness / 2 };
    }
  }
  if (!best) return null;
  const L = Math.hypot(best.b[0] - best.a[0], best.b[1] - best.a[1]) || 1;
  // Normal pointing to the side of the wall where the user clicked.
  let n: Vec2 = [-(best.b[1] - best.a[1]) / L, (best.b[0] - best.a[0]) / L];
  if ((at[0] - best.point[0]) * n[0] + (at[1] - best.point[1]) * n[1] < 0) n = [-n[0], -n[1]];
  const off = best.half + d / 2 + 0.005;
  // Local +y in plan = (-sin θ, cos θ); we want it equal to -n.
  return { p: [best.point[0] + n[0] * off, best.point[1] + n[1] * off], rotationY: Math.atan2(n[0], -n[1]) };
}
