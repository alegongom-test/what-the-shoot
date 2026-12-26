import { add, dist, dot, normalize, perp, projectOnSegment, scale, segmentIntersection, sub } from './geometry';
import type { Vec2, WallEdge, WallGraph } from './schema';

/**
 * Curved walls. A wall edge with a `sagitta` is a circular arc from node a to node b whose middle
 * point lies `sagitta` metres off the chord, to the left of a→b (negative: to the right). Moving a
 * node keeps the bulge, so the arc follows the nodes.
 *
 * Every consumer (rooms, 2D drawing, 3D walls, ceilings, collisions) samples the arc with
 * `wallSamples`, which depends only on (a, b, sagitta): the same points everywhere, so room
 * outlines, ceilings and wall faces line up exactly.
 *
 * Distances along a wall (opening offsets) are measured along the arc of the centre line.
 */

/** Below this bulge (m) a wall is straight. */
export const MIN_SAGITTA = 0.01;

export interface WallArc {
  /** Centre and radius of the centre line. */
  c: Vec2;
  r: number;
  /** Angle of node a around the centre. */
  a0: number;
  /** +1: counter-clockwise from a to b; -1: clockwise. */
  dir: 1 | -1;
  /** Central angle (radians, 0..π). */
  sweep: number;
  /** Length of the centre line. */
  len: number;
}

/** Largest bulge allowed: a half circle. */
export const maxSagitta = (a: Vec2, b: Vec2) => dist(a, b) / 2;

export function clampSagitta(a: Vec2, b: Vec2, s: number | undefined): number {
  if (!s || Math.abs(s) < MIN_SAGITTA) return 0;
  const m = maxSagitta(a, b);
  return Math.max(-m, Math.min(m, s));
}

export function wallArc(a: Vec2, b: Vec2, sagitta: number | undefined): WallArc | null {
  const k = clampSagitta(a, b, sagitta);
  const chord = dist(a, b);
  if (!k || chord < 1e-6) return null;
  const half = chord / 2;
  const r = (half * half + k * k) / (2 * Math.abs(k));
  const d = normalize(sub(b, a));
  const nl = perp(d);
  const mid = scale(add(a, b), 0.5);
  // The centre is on the line through the arc's middle point, r away from it.
  const c = add(mid, scale(nl, k - Math.sign(k) * r));
  const sweep = 4 * Math.atan(Math.abs(k) / half);
  // Bulging to the left of a→b means going clockwise around the centre.
  const dir: 1 | -1 = k > 0 ? -1 : 1;
  return { c, r, a0: Math.atan2(a[1] - c[1], a[0] - c[0]), dir, sweep, len: r * sweep };
}

/** Length of the wall's centre line. */
export function wallLength(a: Vec2, b: Vec2, sagitta?: number): number {
  return wallArc(a, b, sagitta)?.len ?? dist(a, b);
}

/** Unit tangent (direction of travel a→b) at distance t along the wall. */
export function wallTangent(a: Vec2, b: Vec2, sagitta: number | undefined, t: number): Vec2 {
  const arc = wallArc(a, b, sagitta);
  if (!arc) return normalize(sub(b, a));
  const th = arc.a0 + (arc.dir * t) / arc.r;
  return [-Math.sin(th) * arc.dir, Math.cos(th) * arc.dir];
}

/**
 * Point at distance t along the wall (may be < 0 or > length: the circle / line continues),
 * shifted `off` metres to the left of the direction of travel.
 */
export function wallPoint(a: Vec2, b: Vec2, sagitta: number | undefined, t: number, off = 0): Vec2 {
  const arc = wallArc(a, b, sagitta);
  if (!arc) {
    const d = normalize(sub(b, a));
    return add(add(a, scale(d, t)), scale(perp(d), off));
  }
  const th = arc.a0 + (arc.dir * t) / arc.r;
  // Left of travel is outwards when going clockwise, inwards when counter-clockwise.
  const rr = arc.r - arc.dir * off;
  return [arc.c[0] + rr * Math.cos(th), arc.c[1] + rr * Math.sin(th)];
}

/**
 * Distances along the wall where it is sampled (0 and its length included). Straight walls: the
 * two ends. Arcs: one segment every ~7.5° (at least every 0.5 m), at most 64.
 */
export function wallSamples(a: Vec2, b: Vec2, sagitta?: number): number[] {
  const arc = wallArc(a, b, sagitta);
  if (!arc) return [0, dist(a, b)];
  const n = Math.min(64, Math.max(2, Math.ceil(arc.sweep / (Math.PI / 24)), Math.ceil(arc.len / 0.5)));
  return Array.from({ length: n + 1 }, (_, i) => (arc.len * i) / n);
}

/** The wall's centre line (or a line `off` to its left) as a polyline through its samples. */
export function wallPolyline(a: Vec2, b: Vec2, sagitta?: number, off = 0): Vec2[] {
  const ts = wallSamples(a, b, sagitta);
  // Exact end points on the centre line (no rounding drift between walls sharing a node).
  return ts.map((t, i) => (off === 0 && i === 0 ? a : off === 0 && i === ts.length - 1 ? b : wallPoint(a, b, sagitta, t, off)));
}

/** Closest point of the wall's centre line to p: the point, its distance along the wall, the gap. */
export function projectOnWall(p: Vec2, a: Vec2, b: Vec2, sagitta?: number): { point: Vec2; t: number; d: number; u: number } {
  const arc = wallArc(a, b, sagitta);
  if (!arc) {
    const pr = projectOnSegment(p, a, b);
    const len = dist(a, b);
    return { point: pr.point, t: pr.t * len, d: pr.d, u: pr.t };
  }
  // Angle of p measured from a in the direction of travel, wrapped to [0, 2π).
  const ang = Math.atan2(p[1] - arc.c[1], p[0] - arc.c[0]);
  let rel = (arc.dir * (ang - arc.a0)) % (2 * Math.PI);
  if (rel < 0) rel += 2 * Math.PI;
  let t: number;
  if (rel <= arc.sweep) t = rel * arc.r;
  else t = rel - arc.sweep < 2 * Math.PI - rel ? arc.len : 0; // outside the arc: nearest end
  const point = t === 0 ? a : t === arc.len ? b : wallPoint(a, b, sagitta, t);
  return { point, t, d: dist(p, point), u: t / arc.len };
}

/** Bulges of the two arcs left when a curved wall is split at distance t along it. */
export function splitSagitta(a: Vec2, b: Vec2, sagitta: number | undefined, t: number): [number, number] {
  const arc = wallArc(a, b, sagitta);
  if (!arc) return [0, 0];
  const s = Math.sign(clampSagitta(a, b, sagitta));
  const part = (l: number) => s * arc.r * (1 - Math.cos(l / arc.r / 2));
  return [part(t), part(arc.len - t)];
}

/** Bulge of the arc from a to b passing through point m (0 if the three points are aligned). */
export function sagittaThrough(a: Vec2, b: Vec2, m: Vec2): number {
  const chord = dist(a, b);
  if (chord < 1e-6) return 0;
  const d = normalize(sub(b, a));
  const off = dot(sub(m, a), perp(d));
  const x = dot(sub(m, a), d) - chord / 2;
  // Circle through a, b, m: centre on the bisector at height h0, |m - centre| = r.
  // Solve for the sagitta k with r = (half² + k²) / 2k and centre y = k - r.
  const half = chord / 2;
  if (Math.abs(off) < 1e-6) return 0;
  // Centre height on the bisector (left = +): from |a - c| = |m - c|.
  const h0 = (x * x + off * off - half * half) / (2 * off);
  const r = Math.hypot(half, h0);
  const k = off > 0 ? r + h0 : h0 - r;
  return clampSagitta(a, b, k);
}

/** Positions of an edge's ends. */
export function edgeEnds(g: WallGraph, e: WallEdge): [Vec2, Vec2] | null {
  const a = g.nodes.find((n) => n.id === e.a)?.p;
  const b = g.nodes.find((n) => n.id === e.b)?.p;
  return a && b ? [a, b] : null;
}

/** Straight pieces of a wall between two distances along it (chords through its samples). */
export function wallPieces(a: Vec2, b: Vec2, sagitta: number | undefined, t0 = 0, t1 = Infinity): [Vec2, Vec2][] {
  const ts = wallSamples(a, b, sagitta);
  const len = ts[ts.length - 1]!;
  const lo = Math.max(0, t0);
  const hi = Math.min(len, t1);
  if (hi - lo < 1e-9) return [];
  const cuts = [lo, ...ts.filter((t) => t > lo + 1e-9 && t < hi - 1e-9), hi];
  const at = (t: number) => (t === 0 ? a : t === len ? b : wallPoint(a, b, sagitta, t));
  const out: [Vec2, Vec2][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) out.push([at(cuts[i]!), at(cuts[i + 1]!)]);
  return out;
}

/**
 * Points where segment p→q crosses a wall's centre line strictly inside the wall (not at its
 * ends), with `t` the position along p→q (0..1). Exact for arcs (line–circle intersection).
 */
export function crossWall(p: Vec2, q: Vec2, a: Vec2, b: Vec2, sagitta?: number, eps = 1e-6): { point: Vec2; t: number }[] {
  const arc = wallArc(a, b, sagitta);
  if (!arc) {
    const hit = segmentIntersection(p, q, a, b);
    return hit && hit.u > eps && hit.u < 1 - eps ? [{ point: hit.point, t: hit.t }] : [];
  }
  const d = sub(q, p);
  const f = sub(p, arc.c);
  const A = dot(d, d);
  if (A < 1e-12) return [];
  const B = 2 * dot(f, d);
  const C = dot(f, f) - arc.r * arc.r;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return [];
  const out: { point: Vec2; t: number }[] = [];
  for (const sgn of disc === 0 ? [1] : [-1, 1]) {
    const t = (-B + sgn * Math.sqrt(disc)) / (2 * A);
    if (t < -eps || t > 1 + eps) continue;
    const point = add(p, scale(d, t));
    const on = projectOnWall(point, a, b, sagitta);
    if (on.d < 1e-6 && on.u > eps && on.u < 1 - eps) out.push({ point, t });
  }
  return out;
}
