import { allLevelViews, nodeMap, wallLength, wallPieces, type PlanContent, type Vec2 } from '@wts/core';
import type { BorderKind } from '@wts/maps';
import { Rng } from './rng';

/**
 * Natural edge of a map: a wavy bank of earth or rock that goes all around it, with boulders at its
 * foot. It's worked out from the plan, so every map is closed, also those made in the editor, and the
 * server and every client get the same one. Coordinates are those of the world (x, z).
 */
export interface BorderPoint {
  x: number;
  z: number;
  /** Direction away from the map. */
  nx: number;
  nz: number;
  /** Height of the bank here. */
  h: number;
}
export interface Boulder {
  x: number;
  z: number;
  r: number;
  h: number;
  turn: number;
}
export interface Border {
  kind: BorderKind;
  /** Foot of the bank, closed. */
  ring: BorderPoint[];
  rocks: Boulder[];
  seed: number;
}

/** Free ground between the map and the bank, at least. */
const GAP = 2.6;
const STEP = 1.4;
const LOOK: Record<Exclude<BorderKind, 'none'>, { height: [number, number]; rocks: number }> = {
  hills: { height: [2.7, 1.3], rocks: 6 },
  cliffs: { height: [4.6, 2], rocks: 4.5 },
  forest: { height: [2.3, 0.7], rocks: 11 },
  crater: { height: [3.2, 1.8], rocks: 5 },
  sea: { height: [0, 0], rocks: Infinity },
};

function outline(plan: PlanContent): Vec2[] {
  const pts: Vec2[] = [];
  for (const { content: c } of allLevelViews(plan)) {
    const pos = nodeMap(c.walls);
    for (const e of c.walls.edges) {
      const a = pos.get(e.a);
      const b = pos.get(e.b);
      if (!a || !b || wallLength(a, b, e.sagitta) < 1e-4) continue;
      for (const [p, q] of wallPieces(a, b, e.sagitta)) pts.push(p, q);
    }
    for (const f of c.furniture) {
      const [u, v] = [Math.cos(f.rotationY), Math.sin(f.rotationY)];
      for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
        const [a, b] = [(i * f.size.w) / 2, (j * f.size.d) / 2];
        pts.push([f.position[0] + a * u - b * v, f.position[1] + a * v + b * u]);
      }
    }
  }
  for (const poly of plan.footprint) pts.push(...(poly[0] ?? []));
  return pts.map((p) => [p[0], -p[1]]);
}

/** Convex hull (Andrew), in order. */
function hull(points: Vec2[]): Vec2[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Vec2[]) => {
    const out: Vec2[] = [];
    for (const q of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 1e-9) break;
        out.pop();
      }
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half(p.reverse())];
}

/** `beyond`: more points of the plan that have to stay inside. */
export function buildBorder(plan: PlanContent, kind: BorderKind = 'hills', beyond: readonly Vec2[] = []): Border | null {
  if (kind === 'none') return null;
  const shape = hull([...outline(plan), ...beyond.map((p): Vec2 => [p[0], -p[1]])]);
  if (shape.length < 3) return null;
  // The hull moved outwards: its sides, joined by arcs.
  const raw: { x: number; z: number; nx: number; nz: number }[] = [];
  const n = shape.length;
  const normal = (i: number): Vec2 => {
    const [a, b] = [shape[i % n]!, shape[(i + 1) % n]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  };
  for (let i = 0; i < n; i++) {
    const [n0, n1] = [normal(i + n - 1), normal(i)];
    const [a, b] = [shape[i]!, shape[(i + 1) % n]!];
    const a0 = Math.atan2(n0[1], n0[0]);
    let turn = Math.atan2(n1[1], n1[0]) - a0;
    if (turn < -1e-6) turn += Math.PI * 2;
    turn = Math.max(0, turn);
    const arc = Math.max(1, Math.round((turn * GAP) / 0.7));
    for (let k = 0; k <= arc; k++) {
      const [nx, nz] = [Math.cos(a0 + (turn * k) / arc), Math.sin(a0 + (turn * k) / arc)];
      raw.push({ x: a[0] + nx * GAP, z: a[1] + nz * GAP, nx, nz });
    }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const cuts = Math.floor(len / STEP);
    for (let k = 1; k < cuts; k++) raw.push({ x: a[0] + ((b[0] - a[0]) * k) / cuts + n1[0] * GAP, z: a[1] + ((b[1] - a[1]) * k) / cuts + n1[1] * GAP, nx: n1[0], nz: n1[1] });
  }
  // Even spacing.
  const at = [0];
  for (let i = 0; i < raw.length; i++) {
    const [p, q] = [raw[i]!, raw[(i + 1) % raw.length]!];
    at.push(at[i]! + Math.hypot(q.x - p.x, q.z - p.z));
  }
  const total = at[raw.length]!;
  const count = Math.max(12, Math.round(total / STEP));
  const seed = Math.round(total * 100) + n * 7919;
  const rng = new Rng(seed);
  // Waves that close on themselves.
  const wave = (long: number) => {
    const parts = [1, 2, 4].map((k) => ({ f: Math.max(1, Math.round((total * k) / long)), p: rng.next() * Math.PI * 2, a: 1 / k }));
    return (t: number) => parts.reduce((s, w) => s + Math.sin(t * w.f * Math.PI * 2 + w.p) * w.a, 0) / 1.75;
  };
  const bulge = wave(15);
  const rise = wave(19);
  const [base, extra] = LOOK[kind].height;
  const ring: BorderPoint[] = [];
  for (let i = 0, j = 0; i < count; i++) {
    const s = (total * i) / count;
    while (at[j + 1]! < s) j++;
    const [p, q] = [raw[j]!, raw[(j + 1) % raw.length]!];
    const k = (s - at[j]!) / Math.max(1e-9, at[j + 1]! - at[j]!);
    const [nx, nz] = [p.nx + (q.nx - p.nx) * k, p.nz + (q.nz - p.nz) * k];
    const l = Math.hypot(nx, nz) || 1;
    const out = (bulge(i / count) + 1) * 0.9;
    ring.push({ x: p.x + (q.x - p.x) * k + (nx / l) * out, z: p.z + (q.z - p.z) * k + (nz / l) * out, nx: nx / l, nz: nz / l, h: base + (rise(i / count) + 1) * 0.5 * extra });
  }
  const rocks: Boulder[] = [];
  if (kind !== 'sea') for (let s = rng.next() * 3; s < total - 1.5; s += LOOK[kind].rocks * (0.5 + rng.next())) {
    const p = ring[Math.floor((s / total) * count) % count]!;
    const r = 0.45 + rng.next() * 0.65;
    rocks.push({ x: p.x + p.nx * 0.25, z: p.z + p.nz * 0.25, r, h: r * (0.9 + rng.next() * 0.6), turn: rng.next() * Math.PI });
  }
  return { kind, ring, rocks, seed };
}
