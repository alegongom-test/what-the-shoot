import { allLevelViews, catalogById, type FurnitureItem, type PlanContent } from '@wts/core';
import { STEP, type BoxCollider, type Vec3, type World } from './world';

/**
 * The objects of a map as bodies: which ones somebody can turn into (see props.ts), the room they
 * take up when they move, and where bullets hit them. Local axes: x along the width, z along the
 * depth with the front towards +z, turned by `yaw`, which is a player's too.
 */
export interface Thing extends Vec3 {
  /** Position in the list of the world: what travels online. */
  index: number;
  /** Id of the furniture it comes from. */
  id: string;
  kind: string;
  name: string;
  yaw: number;
  w: number;
  d: number;
  h: number;
  /** People bump into it. */
  solid: boolean;
  /** Somebody can take its shape. */
  hides: boolean;
  /** Holds the building up or leads somewhere: never breaks. */
  structure?: boolean;
  /** Boxes that stop bullets, in local metres: x0, x1, y0, y1, z0, z1. */
  parts: Part[];
}
export type Part = [number, number, number, number, number, number];

/** What gets through a door, one way or another, and isn't too small to be aimed at. */
const SIZE = { short: 1, long: 2.4, high: 2.1, low: 0.12, least: 0.2, thin: 0.1 };
/** Widest half of a body on the move, so that everything fits through the doors, and once it's still. */
const HALF = { moving: 0.36, still: 0.47 };
/** Highest a moving body counts: the door frame. */
const LINTEL = 1.95;
/** Hung from the wall, although the catalog has it by its height alone. */
const HUNG = 1.3;

export function canHide(f: Pick<FurnitureItem, 'catalogId' | 'size'>): boolean {
  const c = catalogById(f.catalogId);
  if (!c || c.wallMounted || c.fullHeight || c.toNextFloor || (c.elevation ?? 0) > HUNG || c.solidFrac === 0) return false;
  const { w, d, h } = f.size;
  const [short, long] = [Math.min(w, d), Math.max(w, d)];
  return short <= SIZE.short && long <= SIZE.long && h <= SIZE.high && h >= SIZE.low && short >= SIZE.thin && Math.max(long, h) >= SIZE.least;
}

/** Objects of a map one can turn into, and how many people can play among them. */
export const hidingPlaces = (plan: PlanContent) => allLevelViews(plan).reduce((n, { content }) => n + content.furniture.filter(canHide).length, 0);
export const hidersFit = (plan: PlanContent) => Math.min(16, Math.max(3, Math.floor(hidingPlaces(plan) / 2)));
/** Under this many, there's little to hide among. */
export const FEW_PLACES = 24;

/** Health by size: the small ones hide better and stand less. */
export const thingHealth = (t: Thing) => Math.min(120, Math.max(25, Math.round((25 + 95 * Math.sqrt(t.w * t.d * t.h)) / 5) * 5));

/** Direction of the local axes in the world. */
const axes = (yaw: number) => ({ ux: Math.cos(yaw), uz: -Math.sin(yaw) });
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- room it takes ----------
/** Circles that cover a body, from its centre: a long one is a row of them, so it doesn't stick out of a wall. */
interface Row {
  r: number;
  /** Along the long side. */
  at: number[];
  /** The long side is the width. */
  wide: boolean;
}
const rows = new WeakMap<Thing, { moving: Row; still: Row }>();
function rowOf(t: Thing, how: 'moving' | 'still'): Row {
  let r = rows.get(t);
  if (!r) {
    const make = (cap: number): Row => {
      const [short, long] = [Math.min(t.w, t.d) / 2, Math.max(t.w, t.d) / 2];
      const r = Math.min(short, cap);
      const reach = long - r;
      const n = reach < 0.02 ? 1 : Math.ceil((2 * reach) / (r * 1.2)) + 1;
      return { r, wide: t.w >= t.d, at: Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -reach + (2 * reach * i) / (n - 1))) };
    };
    rows.set(t, (r = { moving: make(HALF.moving), still: make(HALF.still) }));
  }
  return r[how];
}
/** Half the short side of a body on the move. */
export const thingRadius = (t: Thing) => rowOf(t, 'moving').r;

/** Pushes a body out of whatever it's in. `free`: false when there's no way. */
export function slideThing(w: World, t: Thing, x: number, z: number, y: number, yaw: number, step = STEP, how: 'moving' | 'still' = 'moving'): { x: number; z: number; free: boolean } {
  const row = rowOf(t, how);
  const { ux, uz } = axes(yaw);
  const [dx, dz] = row.wide ? [ux, uz] : [-uz, ux];
  const top = y + Math.min(t.h, LINTEL) - 0.02;
  for (let k = 0; k < 4; k++) {
    let hit = false;
    for (const a of row.at) {
      const q = w.resolve(x + dx * a, z + dz * a, y + step, top, row.r, true);
      const [mx, mz] = [q.x - x - dx * a, q.z - z - dz * a];
      if (Math.hypot(mx, mz) < 1e-3) continue;
      hit = true;
      x += mx;
      z += mz;
    }
    if (!hit) return { x, z, free: true };
  }
  return { x, z, free: false };
}

/** Whether it fits there, turned like that. */
export function thingFits(w: World, t: Thing, x: number, z: number, y: number, yaw: number): boolean {
  const q = slideThing(w, t, x, z, y, yaw, STEP, 'still');
  return q.free && Math.hypot(q.x - x, q.z - z) < 0.03 && w.ceilingHeight(x, z, y + Math.min(t.h, 0.3) * 0.5, Math.min(0.17, rowOf(t, 'still').r), true) >= y + Math.min(t.h, LINTEL);
}

/** The body others bump into once it stays put. */
export function thingBox(t: Thing, p: Vec3, yaw: number): Omit<BoxCollider, 'r'> {
  return { cx: p.x, cz: p.z, hx: t.w / 2, hz: t.d / 2, ...axes(yaw), y0: p.y, y1: p.y + t.h, move: true, shot: false, see: false, surface: 'wood' };
}

// ---------- where one leaves it ----------
/** How somebody tidy would leave it: with its back to the closest wall or, away from them, straight. */
export function tidySpot(w: World, t: Thing, p: Vec3, yaw: number): { x: number; z: number; yaw: number } {
  let best: { gap: number; nx: number; nz: number; box: BoxCollider } | null = null;
  for (const b of w.boxes) {
    if (b.gone || !b.move || b.item !== undefined || b.surface !== 'wall' || b.pane || b.y0 > p.y + 0.3 || b.y1 < p.y + 0.5) continue;
    const [dx, dz] = [p.x - b.cx, p.z - b.cz];
    const [lx, lz] = [dx * b.ux + dz * b.uz, -dx * b.uz + dz * b.ux];
    const [ox, oz] = [Math.abs(lx) - b.hx, Math.abs(lz) - b.hz];
    // Only in front of one of its faces, not past a corner.
    if (ox > 0 === oz > 0) continue;
    const gap = Math.max(ox, oz);
    if (gap >= (best?.gap ?? 2)) continue;
    const s = Math.sign(ox > 0 ? lx : lz);
    best = ox > 0 ? { gap, nx: b.ux * s, nz: b.uz * s, box: b } : { gap, nx: -b.uz * s, nz: b.ux * s, box: b };
  }
  const tries: { x: number; z: number; yaw: number }[] = [];
  let square = yaw;
  if (best) {
    const back = Math.atan2(best.nx, best.nz);
    const move = best.gap - t.d / 2 - 0.015;
    if (Math.abs(move) < 0.5) tries.push({ x: p.x - best.nx * move, z: p.z - best.nz * move, yaw: back });
    if (best.gap < 1.3) tries.push({ x: p.x, z: p.z, yaw: back });
    square = back;
  } else square = 0;
  tries.push({ x: p.x, z: p.z, yaw: square + Math.round((yaw - square) / (Math.PI / 2)) * (Math.PI / 2) });
  return tries.find((s) => thingFits(w, t, s.x, s.z, p.y, s.yaw)) ?? { x: p.x, z: p.z, yaw };
}

/** Room for a body here or within a metre, without going through anything. Null: there isn't. */
export function roomFor(w: World, t: Thing, p: Vec3, yaw: number): (Vec3 & { yaw: number }) | null {
  for (const r of [0, 0.25, 0.5, 0.75, 1])
    for (let k = 0; k < (r ? 12 : 1); k++) {
      const a = (k * Math.PI) / 6;
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      if (r && w.raycast({ x: p.x, y: p.y + 0.5, z: p.z }, { x: dx, y: 0, z: dz }, r, 'shot', (b) => !!b.loose)) continue;
      const [x, z] = [p.x + dx * r, p.z + dz * r];
      const y = w.groundHeight(x, z, p.y + STEP, 0.1, true);
      if (Math.abs(y - p.y) > 0.6) continue;
      for (const turn of [0, Math.PI / 2]) if (thingFits(w, t, x, z, y, yaw + turn)) return { x, y, z, yaw: yaw + turn };
    }
  return null;
}

// ---------- bullets ----------
/** Ray against a body. Null: it goes by. */
export function rayThing(o: Vec3, d: Vec3, t: Thing, p: Vec3, yaw: number, max: number): number | null {
  const [wx, wz] = [o.x - p.x, o.z - p.z];
  const reach = Math.hypot(t.w, t.d) / 2;
  const dl2 = d.x * d.x + d.z * d.z;
  const a = -(wx * d.x + wz * d.z);
  if (wx * wx + wz * wz - (dl2 > 1e-9 ? (a * a) / dl2 : 0) > reach * reach + 1e-6) return null;
  const { ux, uz } = axes(yaw);
  const at = [wx * ux + wz * uz, o.y - p.y, -wx * uz + wz * ux];
  const to = [d.x * ux + d.z * uz, d.y, -d.x * uz + d.z * ux];
  let best = max;
  let hit = false;
  for (const b of t.parts) {
    let [t0, t1] = [1e-6, best];
    for (let k = 0; k < 3 && t0 <= t1; k++) {
      const [lo, hi] = [b[k * 2]!, b[k * 2 + 1]!];
      if (Math.abs(to[k]!) < 1e-9) {
        if (at[k]! < lo || at[k]! > hi) t1 = -1;
        continue;
      }
      const [n, f] = [(lo - at[k]!) / to[k]!, (hi - at[k]!) / to[k]!];
      t0 = Math.max(t0, Math.min(n, f));
      t1 = Math.min(t1, Math.max(n, f));
    }
    if (t0 > t1 || t0 >= best) continue;
    best = t0;
    hit = true;
  }
  return hit ? best : null;
}
