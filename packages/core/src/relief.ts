import { pointInRing, projectOnSegment } from './geometry';
import type { FurnitureItem, PlanContent, Relief, Ring, Vec2 } from './schema';
import { catalogById } from './catalog';

/**
 * Hollows and mounds of the ground floor. The height of the ground is worked out once on a fine
 * grid of triangles; whoever walks, shoots or draws uses those same triangles, so what one sees is
 * exactly what one steps on.
 */
export const GROUND_CELL = 0.25;
/** How steep a bank may be, in metres of width per metre of height: anybody can walk up it. */
export const GENTLE = 1.2;
export const bankOf = (r: Pick<Relief, 'height' | 'bank'>) => Math.max(r.bank, Math.abs(r.height) * GENTLE);

const smooth = (t: number) => t * t * (3 - 2 * t);
const toEdge = (p: Vec2, ring: Ring) => {
  let d = Infinity;
  for (let i = 0; i < ring.length; i++) d = Math.min(d, projectOnSegment(p, ring[i]!, ring[(i + 1) % ring.length]!).d);
  return d;
};

export class Ground {
  readonly x0: number;
  readonly y0: number;
  /** Cells of the grid each way. */
  readonly nx: number;
  readonly ny: number;
  readonly low: number;
  readonly high: number;
  private readonly h: Float32Array;

  constructor(readonly list: readonly Relief[]) {
    const all = list.flatMap((r) => r.ring);
    const lo = (k: 0 | 1) => Math.floor(all.reduce((m, p) => Math.min(m, p[k]), Infinity) / GROUND_CELL) * GROUND_CELL;
    const n = (k: 0 | 1, from: number) => Math.max(1, Math.ceil((all.reduce((m, p) => Math.max(m, p[k]), -Infinity) - from) / GROUND_CELL + 1e-6));
    this.x0 = lo(0);
    this.y0 = lo(1);
    this.nx = n(0, this.x0);
    this.ny = n(1, this.y0);
    this.h = new Float32Array((this.nx + 1) * (this.ny + 1));
    let [low, high] = [0, 0];
    for (let j = 0; j <= this.ny; j++)
      for (let i = 0; i <= this.nx; i++) {
        const p: Vec2 = [this.x0 + i * GROUND_CELL, this.y0 + j * GROUND_CELL];
        let [down, up] = [0, 0];
        for (const r of list) {
          if (!pointInRing(p, r.ring)) continue;
          const v = r.height * smooth(Math.min(1, toEdge(p, r.ring) / bankOf(r)));
          down = Math.min(down, v);
          up = Math.max(up, v);
        }
        const v = (this.h[j * (this.nx + 1) + i] = down + up);
        low = Math.min(low, v);
        high = Math.max(high, v);
      }
    this.low = low;
    this.high = high;
  }

  /** Height of a corner of the grid. */
  corner(i: number, j: number): number {
    return this.h[j * (this.nx + 1) + i]!;
  }

  /** Height of the ground at a point of the plan. */
  at(x: number, y: number): number {
    const [u, v] = [(x - this.x0) / GROUND_CELL, (y - this.y0) / GROUND_CELL];
    if (!(u >= 0 && v >= 0 && u < this.nx && v < this.ny)) return 0;
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - i, v - j];
    const [a, b, c, d] = [this.corner(i, j), this.corner(i + 1, j), this.corner(i, j + 1), this.corner(i + 1, j + 1)];
    // Two triangles per cell, split from (0, 0) to (1, 1).
    return s >= t ? a + (b - a) * s + (d - b) * t : a + (d - c) * s + (c - a) * t;
  }

  /** Height of the water at a point, if the ground is under it. */
  water(x: number, y: number): number | null {
    let best: number | null = null;
    for (const r of this.list) {
      const s = surfaceOf(r);
      if (s !== null && (best === null || s > best) && pointInRing([x, y], r.ring) && this.at(x, y) < s) best = s;
    }
    return best;
  }
}

/** Height of the surface of its water, or null when it's dry. Never up to the brim. */
export const surfaceOf = (r: Relief): number | null => (r.water && r.height < 0 ? Math.min(-0.06, r.height + r.water) : null);

const made = new WeakMap<object, Ground>();
/** The ground of a plan, or null when it's flat. */
export function groundOf(plan: Pick<PlanContent, 'relief'>): Ground | null {
  const list = plan.relief;
  if (!list?.length) return null;
  let g = made.get(list);
  if (!g) made.set(list, (g = new Ground(list)));
  return g;
}

/** Things stand on the ground wherever it is; what goes over it, or leads up from it, stays as it was. */
export function settle(f: FurnitureItem, ground: Ground | null): FurnitureItem {
  if (!ground) return f;
  const c = catalogById(f.catalogId);
  if (c?.slope || c?.ladder || c?.toNextFloor || c?.fullHeight) return f;
  const h = ground.at(f.position[0], f.position[1]);
  return h ? { ...f, position: [f.position[0], f.position[1], f.position[2] + h] } : f;
}

/** Outline of a river along a line, as wide as it's told at each point. */
export function riverRing(line: readonly Vec2[], width: number | readonly number[]): Ring {
  const w = (i: number) => (typeof width === 'number' ? width : width[i] ?? width[width.length - 1]!) / 2;
  const sides: [Vec2[], Vec2[]] = [[], []];
  line.forEach((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n: Vec2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    sides[0].push([p[0] - n[0] * w(i), p[1] - n[1] * w(i)]);
    sides[1].push([p[0] + n[0] * w(i), p[1] + n[1] * w(i)]);
  });
  return [...sides[0], ...sides[1].reverse()];
}
