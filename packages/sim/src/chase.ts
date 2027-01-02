import { chestAt, type Match, type Player } from './match';
import { Rng } from './rng';
import { toss } from './havoc';
import { WADE, type Vec3, type World } from './world';
import type { Nav } from './nav';
import type { ProjectileSpec } from './weapons';

/**
 * The hunt of the humans: one in a helicopter and another in a 4x4, each with a rifle of a single round, after
 * everybody else, who go on foot with a few missiles. One life each, and the place to be changes every so often.
 * The hunters are team `a` and the rest `b`, though it isn't told as teams.
 */
export const CHASE = {
  /** With fewer people than this there's only one hunter. */
  crowd: 5,
  /** Seconds to hide before it starts, and of the hunt itself. */
  ready: 12, time: 600,
  /** Health of a hunter, and what hitting and killing somebody gives back to them and to what they drive. */
  health: 150, fed: { hit: 25, kill: 50 },
  /** What those on foot get back on their own. */
  regen: 60,
  /** The place to be: how wide, seconds in each, and of those, how many the next one is told before. */
  zone: { r: 20, every: 90, warn: 20 },
  /** Out of it: seconds until the hunters see where one is, until it hurts, and how much per second. */
  out: { seen: 5, hurt: 10, cost: 5 },
  /** What a missile takes from what it's made for, and from the other. And how long it takes to fix on the helicopter. */
  missile: { right: 100, wrong: 25, lock: 1.5 },
  run: { from: 3.5, damage: 45, every: 1.2 },
  smoke: 14,
} as const;

/** What the hunters drive. `seat`: where they stand, from the middle of its floor: ahead, to the right, up. */
export const HULLS = {
  heli: {
    seat: [0.3, 1.22, 0.55], speed: 11, climb: 5, turn: 1.5,
    boxes: [[-1.7, 2.4, -1, 1, 0, 2], [-5.8, -1.7, -0.28, 0.28, 0.95, 1.7]],
  },
  jeep: {
    seat: [-0.75, 0, 0.95], speed: 10.5, climb: 0, turn: 1.9,
    boxes: [[-2.1, 2.1, -0.95, 0.95, 0.3, 1.15]],
  },
} as const;
export type HullKind = keyof typeof HULLS;
export type ChaseRole = HullKind | 'ground';
export const isHull = (kind: string | undefined): kind is HullKind => kind === 'heli' || kind === 'jeep';
export const SMOKE = 'smoke';
export const SMOKE_SPEC: ProjectileSpec = { speed: 13, gravity: 13, radius: 5, damage: 0, life: 1, bounce: 0.3, smoke: true };
/** What each one carries. */
export const CHASE_KIT = { hunter: ['montero'], ground: ['alcion', 'ariete', 'pistol'] } as const;

export interface ChaseState {
  phase: 'ready' | 'open';
  /** Seconds left of it. */
  left: number;
  /** Those on foot still standing, and how many there were. */
  alive: number;
  total: number;
  zone: { x: number; z: number; r: number };
  /** Where it's going next, once it's told, and seconds until then. */
  next: { x: number; z: number; r: number } | null;
  timer: number;
  /** Seconds each of those out of it have been there. */
  out: Record<string, number>;
  hulls: { id: string; kind: HullKind; health: number; body: number }[];
  /** Who in the air is being aimed at (1), or has a missile after them (2). */
  warned: Record<string, number>;
  fallen: string[];
  won: 'hunters' | 'ground' | null;
}
export const freshChase = (): ChaseState => ({ phase: 'ready', left: CHASE.ready, alive: 0, total: 0, zone: { x: 0, z: 0, r: 1e3 }, next: null, timer: CHASE.zone.every, out: {}, hulls: [], warned: {}, fallen: [], won: null });

// ---------- what they drive, also foreseen by a client ----------
/** Forward and right of something turned that way. */
const axes = (yaw: number) => ({ f: { x: -Math.sin(yaw), z: -Math.cos(yaw) }, r: { x: Math.cos(yaw), z: -Math.sin(yaw) } });
/** Middle of the floor of what somebody drives: their own place is the seat. */
export function hullAt(p: Player): Vec3 {
  const { f, r } = axes(p.ride!.yaw);
  const [a, b, up] = HULLS[p.ride!.kind as HullKind].seat;
  return { x: p.x - f.x * a - r.x * b, y: p.y - up, z: p.z - f.z * a - r.z * b };
}
function sit(p: Player, c: Vec3) {
  const { f, r } = axes(p.ride!.yaw);
  const [a, b, up] = HULLS[p.ride!.kind as HullKind].seat;
  Object.assign(p, { x: c.x + f.x * a + r.x * b, y: c.y + up, z: c.z + f.z * a + r.z * b });
}

/** The piece of sky there is: nobody leaves it once in, and nothing on the ground gets that high. */
export interface Sky {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  low: number;
  high: number;
}
const skies = new WeakMap<Nav, Sky>();
export function skyOf(nav: Nav, world: World): Sky {
  let s = skies.get(nav);
  if (s) return s;
  const [x0, x1, z0, z1] = nav.mainNodes.reduce(([a, b, c, d], i) => { const p = nav.nodes[i]!; return [Math.min(a!, p.x), Math.max(b!, p.x), Math.min(c!, p.z), Math.max(d!, p.z)]; }, [Infinity, -Infinity, Infinity, -Infinity]) as [number, number, number, number];
  const tops = world.boxes.filter((b) => b.cx > x0 && b.cx < x1 && b.cz > z0 && b.cz < z1 && b.y1 < 30).map((b) => b.y1);
  const low = Math.max(8, Math.min(18, tops.reduce((a, b) => Math.max(a, b), 0) + 1));
  skies.set(nav, (s = { x0: x0 + 6, x1: x1 - 6, z0: z0 + 6, z1: z1 - 6, low, high: low + 12 }));
  return s;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** One step at the controls. A client plays it ahead of the server too. */
export function steer(m: Match, p: Player, dt: number) {
  p.input = { ...p.input, sprint: false, knife: false, grenade: false, power: false };
  p.yaw = p.input.yaw;
  p.pitch = Math.max(-1.5, Math.min(1.5, p.input.pitch));
  p.crouch = 0;
  p.grounded = true;
  if (p.ride!.kind === 'heli') fly(m, p, dt);
  else roll(m, p, dt);
  p.prevJump = p.input.jump;
}

/** Towards where the stick says, as seen by whoever drives. */
function wanted(p: Player) {
  const i = p.input;
  const l = Math.max(1, Math.hypot(i.forward, i.right));
  const { f, r } = axes(p.yaw);
  return { x: (f.x * i.forward + r.x * i.right) / l, z: (f.z * i.forward + r.z * i.right) / l };
}

function fly(m: Match, p: Player, dt: number) {
  const ride = p.ride!;
  const def = HULLS.heli;
  const sky = skyOf(m.prepared.nav, m.world);
  const c = hullAt(p);
  const to = { x: Math.max(sky.x0, Math.min(sky.x1, c.x)), z: Math.max(sky.z0, Math.min(sky.z1, c.z)) };
  const far = Math.hypot(to.x - c.x, to.z - c.z);
  // Aiming it slows down little by little, until it hangs still.
  const go = 1 - p.ads;
  let w = wanted(p);
  w = { x: w.x * def.speed * go, z: w.z * def.speed * go };
  let up = ((p.input.jump ? 1 : 0) - (p.input.crouch ? 1 : 0)) * def.climb * (0.35 + 0.65 * go);
  // It comes from somewhere else, and from then on it stays.
  if (far > 1) {
    w = { x: ((to.x - c.x) / far) * def.speed, z: ((to.z - c.z) / far) * def.speed };
    up = Math.max(-def.climb, Math.min(def.climb, sky.low + 7 - c.y));
  }
  const k = 1 - Math.exp(-dt * 1.5);
  p.vx += (w.x - p.vx) * k;
  p.vz += (w.z - p.vz) * k;
  p.vy += (up - p.vy) * (1 - Math.exp(-dt * 3));
  c.x += p.vx * dt;
  c.z += p.vz * dt;
  if (far <= 1) {
    const [x, z] = [Math.max(sky.x0, Math.min(sky.x1, c.x)), Math.max(sky.z0, Math.min(sky.z1, c.z))];
    if (x !== c.x) p.vx = 0;
    if (z !== c.z) p.vz = 0;
    [c.x, c.z] = [x, z];
  }
  const y = Math.max(sky.low, Math.min(sky.high, c.y + p.vy * dt));
  if (y !== c.y + p.vy * dt) p.vy = 0;
  c.y = y;
  // The side where the hunter stands follows their eyes: that's how they see, and how they can be seen.
  const turn = wrap(p.yaw + Math.PI / 2 - ride.yaw);
  ride.yaw = wrap(ride.yaw + Math.max(-def.turn * dt, Math.min(def.turn * dt, turn * Math.min(1, dt * 4))));
  sit(p, c);
}

function roll(m: Match, p: Player, dt: number) {
  const ride = p.ride!;
  const def = HULLS.jeep;
  const { world: w } = m;
  const c = hullAt(p);
  const still = m.chase?.phase === 'ready' && !m.calm;
  const to = wanted(p);
  const want = still ? 0 : Math.hypot(to.x, to.z);
  let { f } = axes(ride.yaw);
  let v = p.vx * f.x + p.vz * f.z;
  let go = 0;
  if (want > 0.1) {
    // Where to, from where it's heading. Right behind, it reverses.
    const off = wrap(Math.atan2(-to.x, -to.z) - ride.yaw);
    const back = Math.abs(off) > (v < -0.5 ? 1.5 : 2.3);
    const turn = back ? -wrap(off + Math.PI) : off;
    go = want * (back ? -0.5 : Math.max(0.45, Math.cos(off)));
    const grip = Math.max(0.3, Math.min(1, Math.abs(v) / 3.5));
    ride.yaw = wrap(ride.yaw + Math.sign(v || go) * Math.sign(back ? -turn : turn) * Math.min(Math.abs(turn), def.turn * grip * dt) * (back ? -1 : 1));
    f = axes(ride.yaw).f;
  }
  // Turning on the spot it can end up touching something: out of it, little by little.
  const into = jam(w, c.x, c.z, c.y, f);
  if (into >= 0.03) {
    const q = { ...c };
    for (const e of ENDS) {
      const [a, b] = [q.x + f.x * e, q.z + f.z * e];
      const r = w.resolve(a, b, c.y + 0.55, c.y + 1.7, WIDE);
      q.x += Math.max(-0.1, Math.min(0.1, r.x - a));
      q.z += Math.max(-0.1, Math.min(0.1, r.z - b));
    }
    if (jam(w, q.x, q.z, c.y, f) < into) Object.assign(c, q);
  }
  const wading = w.depth(c) > WADE.from;
  const top = go * def.speed * (wading ? 0.55 : 1) * (1 - 0.35 * p.ads);
  v += (top - v) * (1 - Math.exp(-dt * (Math.abs(top) < Math.abs(v) ? 2.4 : 1.3)));
  if (Math.abs(v) < 0.05 && !go) v = 0;
  const n = Math.max(1, Math.ceil((Math.abs(v) * dt) / 0.12));
  for (let s = 0; s < n && v; s++) {
    const q = { x: c.x + (f.x * v * dt) / n, z: c.z + (f.z * v * dt) / n };
    const into = jam(w, q.x, q.z, c.y, f);
    // (Turning it can end up touching something: from there, any way out will do.)
    if (into >= 0.03 && into >= jam(w, c.x, c.z, c.y, f) - 1e-4) {
      // Sliding along whatever it is, if it's only brushing it.
      const a = nudge(w, q, c.y, f);
      if (!a) {
        v = Math.abs(v) > 4 ? -v * 0.25 : 0;
        break;
      }
      [q.x, q.z] = [a.x, a.z];
      v *= 0.97;
    }
    const y = w.groundHeight(q.x, q.z, c.y + 0.5);
    if (y < c.y - 0.7) {
      v = 0;
      break;
    }
    Object.assign(c, q, { y });
  }
  p.vx = f.x * v;
  p.vz = f.z * v;
  p.vy = 0;
  sit(p, c);
}
/** Room for it at a place: two circles, ahead and behind. */
const ENDS = [1.15, -1.15];
const WIDE = 1;
export const clears = (w: World, x: number, z: number, y: number, f: { x: number; z: number }) => jam(w, x, z, y, f) < 0.03;
/** How far into something it would be there. */
function jam(w: World, x: number, z: number, y: number, f: { x: number; z: number }): number {
  return ENDS.reduce((n, e) => {
    const [a, b] = [x + f.x * e, z + f.z * e];
    const g = w.groundHeight(a, b, y + 0.55);
    const q = w.resolve(a, b, g + 0.5, g + 1.7, WIDE);
    return n + Math.hypot(q.x - a, q.z - b) + Math.max(0, Math.abs(g - y) - 0.75);
  }, 0);
}
function nudge(w: World, at: { x: number; z: number }, y: number, f: { x: number; z: number }) {
  let [dx, dz] = [0, 0];
  for (const e of ENDS) {
    const [a, b] = [at.x + f.x * e, at.z + f.z * e];
    const q = w.resolve(a, b, y + 0.55, y + 1.7, WIDE);
    dx += q.x - a;
    dz += q.z - b;
  }
  if (Math.hypot(dx, dz) > 0.2) return null;
  const q = { x: at.x + dx * 1.05, z: at.z + dz * 1.05 };
  return clears(w, q.x, q.z, y, f) ? q : null;
}

/** What somebody is driving, in the way of a ray. */
export function hullAhead(m: Match, not: Player | null, o: Vec3, d: Vec3, max: number, more = 0): { t: number; player: Player } | null {
  let best: { t: number; player: Player } | null = null;
  for (const q of m.players) {
    if (!q.alive || q === not || !isHull(q.ride?.kind)) continue;
    const c = hullAt(q);
    if (Math.hypot(c.x - o.x, c.y - o.y, c.z - o.z) > max + 8) continue;
    const { f, r } = axes(q.ride!.yaw);
    const rel = { x: o.x - c.x, y: o.y - c.y, z: o.z - c.z };
    const from = [rel.x * f.x + rel.z * f.z, rel.x * r.x + rel.z * r.z, rel.y];
    const dir = [d.x * f.x + d.z * f.z, d.x * r.x + d.z * r.z, d.y];
    for (const b of HULLS[q.ride!.kind as HullKind].boxes) {
      let t0 = 0;
      let t1: number = best ? best.t : max;
      for (let k = 0; k < 3; k++) {
        const [lo, hi] = [b[k * 2]! - more, b[k * 2 + 1]! + more];
        if (Math.abs(dir[k]!) < 1e-9) {
          if (from[k]! < lo || from[k]! > hi) t1 = -1;
          continue;
        }
        const [u, v] = [(lo - from[k]!) / dir[k]!, (hi - from[k]!) / dir[k]!];
        t0 = Math.max(t0, Math.min(u, v));
        t1 = Math.min(t1, Math.max(u, v));
      }
      if (t0 <= t1) best = { t: t0, player: q };
    }
  }
  return best;
}
/** Whether there's smoke between two places. */
export function veiled(m: Match, a: Vec3, b: Vec3): boolean {
  for (const g of m.gadgets) {
    if (g.kind !== 'smoke') continue;
    const r = (g.spec?.radius ?? SMOKE_SPEC.radius) * 0.85;
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const t = Math.max(0, Math.min(1, ((g.x - a.x) * d.x + (g.y - a.y) * d.y + (g.z - a.z) * d.z) / (d.x * d.x + d.y * d.y + d.z * d.z || 1)));
    if (Math.hypot(a.x + d.x * t - g.x, a.y + d.y * t - g.y, a.z + d.z * t - g.z) < r) return true;
  }
  return false;
}

// ---------- where a 4x4 goes ----------
const CELL = 1.5;
/** Where there's room for it, in large squares, and how to get from one place to another. */
export class Roads {
  private nx: number;
  private nz: number;
  private h: Float32Array;
  /** Part of the map each square belongs to (-1: no room); `main` is the largest. */
  private part: Int32Array;
  private main = 0;
  constructor(private w: World, private sky: Sky) {
    this.nx = Math.ceil((sky.x1 - sky.x0 + 8) / CELL);
    this.nz = Math.ceil((sky.z1 - sky.z0 + 8) / CELL);
    const n = this.nx * this.nz;
    this.h = new Float32Array(n).fill(NaN);
    for (let i = 0; i < n; i++) {
      const p = this.at(i);
      const y = w.groundHeight(p.x, p.z, 1.6);
      const q = w.resolve(p.x, p.z, y + 0.5, y + 1.7, 1.35);
      if (y > -3 && Math.hypot(q.x - p.x, q.z - p.z) < 0.02 && w.ceilingHeight(p.x, p.z, y + 0.6) > y + 3) this.h[i] = y;
    }
    this.part = new Int32Array(n).fill(-1);
    let most = 0;
    for (let s = 0; s < n; s++) {
      if (this.part[s] !== -1 || Number.isNaN(this.h[s]!)) continue;
      const list = [s];
      this.part[s] = s;
      for (let k = 0; k < list.length; k++) for (const b of this.next(list[k]!)) if (this.part[b] === -1) { this.part[b] = s; list.push(b); }
      if (list.length > most) [most, this.main] = [list.length, s];
    }
  }
  get size() {
    return this.part.reduce((n, p) => n + +(p === this.main), 0);
  }
  private at(i: number): Vec3 {
    return { x: this.sky.x0 - 4 + ((i % this.nx) + 0.5) * CELL, y: this.h[i]!, z: this.sky.z0 - 4 + (Math.floor(i / this.nx) + 0.5) * CELL };
  }
  private next(i: number): number[] {
    const [x, z] = [i % this.nx, Math.floor(i / this.nx)];
    const out: number[] = [];
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const [a, b] = [x + dx, z + dz];
        if ((!dx && !dz) || a < 0 || b < 0 || a >= this.nx || b >= this.nz) continue;
        const j = b * this.nx + a;
        if (!(Math.abs(this.h[j]! - this.h[i]!) < 0.6)) continue;
        // (Not cutting corners.)
        if (dx && dz && (Number.isNaN(this.h[z * this.nx + a]!) || Number.isNaN(this.h[b * this.nx + x]!))) continue;
        out.push(j);
      }
    return out;
  }
  /** The closest place with room to one. */
  near(p: { x: number; z: number }): Vec3 | null {
    const i = this.index(p);
    return i < 0 ? null : this.at(i);
  }
  private index(p: { x: number; z: number }): number {
    const [x, z] = [Math.floor((p.x - this.sky.x0 + 4) / CELL), Math.floor((p.z - this.sky.z0 + 4) / CELL)];
    for (let r = 0; r < Math.max(this.nx, this.nz); r++) {
      let [best, low] = [-1, Infinity];
      for (let b = z - r; b <= z + r; b++)
        for (let a = x - r; a <= x + r; a++) {
          if (Math.max(Math.abs(a - x), Math.abs(b - z)) !== r || a < 0 || b < 0 || a >= this.nx || b >= this.nz) continue;
          const i = b * this.nx + a;
          if (this.part[i] !== this.main) continue;
          const d = Math.hypot(a - x, b - z);
          if (d < low) [best, low] = [i, d];
        }
      if (best >= 0) return best;
    }
    return -1;
  }
  /** Places on the way, one after another. */
  way(from: Vec3, to: Vec3): Vec3[] {
    const [s, e] = [this.index(from), this.index(to)];
    if (s < 0 || e < 0) return [];
    const g = new Map([[s, 0]]);
    const back = new Map<number, number>();
    const goal = this.at(e);
    const guess = (i: number) => { const p = this.at(i); return Math.hypot(p.x - goal.x, p.z - goal.z) / CELL; };
    const open = [{ i: s, f: guess(s) }];
    const done = new Set<number>();
    while (open.length) {
      let k = 0;
      for (let n = 1; n < open.length; n++) if (open[n]!.f < open[k]!.f) k = n;
      const { i } = open.splice(k, 1)[0]!;
      if (i === e) break;
      if (done.has(i)) continue;
      done.add(i);
      for (const j of this.next(i)) {
        const c = g.get(i)! + (j % this.nx !== i % this.nx && Math.floor(j / this.nx) !== Math.floor(i / this.nx) ? 1.414 : 1);
        if (c >= (g.get(j) ?? Infinity)) continue;
        g.set(j, c);
        back.set(j, i);
        open.push({ i: j, f: c + guess(j) });
      }
    }
    if (e !== s && !back.has(e)) return [];
    const out: Vec3[] = [];
    for (let i: number | undefined = e; i !== undefined && i !== s; i = back.get(i)) out.push(this.at(i));
    return out.reverse();
  }
  /** Whether it can go straight from one to the other. */
  straight(a: Vec3, b: Vec3): boolean {
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    for (let t = CELL / 2; t < l; t += CELL / 2) {
      const [x, z] = [Math.floor((a.x + ((b.x - a.x) * t) / l - this.sky.x0 + 4) / CELL), Math.floor((a.z + ((b.z - a.z) * t) / l - this.sky.z0 + 4) / CELL)];
      if (x < 0 || z < 0 || x >= this.nx || z >= this.nz || this.part[z * this.nx + x] !== this.main) return false;
    }
    return true;
  }
}

// ---------- the rules ----------
/** Runs it. A client's copy has the state, but not this. */
export class Chase {
  readonly state = freshChase();
  readonly roads: Roads;
  readonly sky: Sky;
  private rng: Rng;
  private drawn = false;
  private bite = 1;
  private hits = new Map<string, number>();
  /** Who drove what: they may not be here any more. */
  readonly pilots: Partial<Record<HullKind, string>> = {};

  constructor(private m: Match, private wishes: ReadonlyMap<string, ChaseRole> = new Map(), private been: ReadonlySet<string> = new Set()) {
    this.rng = new Rng(m.seed + 15485863);
    this.sky = skyOf(m.prepared.nav, m.world);
    this.roads = new Roads(m.world, this.sky);
    const { x0, x1, z0, z1 } = this.sky;
    this.state.zone = this.place({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 }, 0, 18);
  }
  get open() {
    return this.state.phase === 'open';
  }
  /** Too late to come in: only to watch. */
  get late() {
    return this.drawn;
  }
  hunters() {
    return this.m.people.filter((p) => p.alive && p.team === 'a');
  }
  prey() {
    return this.m.people.filter((p) => p.alive && p.team === 'b');
  }
  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rng.next() * list.length)]!;
  }

  // ---------- the start ----------
  /** Who hunts: whoever has asked for it or, among the rest, somebody who hasn't yet. */
  private draw() {
    const { m, state: s } = this;
    const { people } = m;
    const kinds: HullKind[] = people.length >= CHASE.crowd ? ['heli', 'jeep'] : [people.some((p) => this.wishes.get(p.id) === 'jeep') ? 'jeep' : 'heli'];
    const taken = new Set<string>();
    for (const kind of kinds) {
      const free = people.filter((p) => !taken.has(p.id));
      const asked = free.filter((p) => this.wishes.get(p.id) === kind);
      const any = free.filter((p) => !this.wishes.has(p.id));
      const fresh = any.filter((p) => !this.been.has(p.id));
      const p = this.pick([asked, fresh, any, free].find((l) => l.length)!);
      if (!p) break;
      taken.add(p.id);
      this.pilots[kind] = p.id;
      p.team = 'a';
      this.board(p, kind);
    }
    const spots = m.prepared.spots.filter((q) => Math.abs(q.y) < 3);
    const put: Vec3[] = [];
    for (const p of people) {
      if (taken.has(p.id)) continue;
      p.team = 'b';
      // All over the map, each on their own, and out of the way of whoever comes.
      let [at, best]: [Vec3, number] = [spots[0] ?? p, -Infinity];
      for (let i = 0; i < 30 && spots.length; i++) {
        const q = this.pick(spots);
        const gap = put.reduce((n, o) => Math.min(n, Math.hypot(q.x - o.x, q.z - o.z)), 40);
        const near = this.hunters().reduce((n, o) => Math.min(n, Math.hypot(q.x - o.x, q.z - o.z)), 30);
        if (gap + near > best) [at, best] = [q, gap + near];
      }
      put.push(at);
      Object.assign(p, { x: at.x, y: at.y, z: at.z, yaw: this.rng.next() * 6.28 });
      this.equip(p);
    }
    s.total = s.alive = put.length;
    for (const p of people) m.events.push({ type: 'spawn', player: p.id });
    this.report();
  }
  /** What those on foot carry. */
  private equip(p: Player) {
    Object.assign(p, { throwable: SMOKE, grenades: 1, protectedFor: 0 });
    this.m.give(p, [...CHASE_KIT.ground]);
    for (const w of p.weapons) if (w.id === 'pistol') w.reserve = 0;
    p.input.yaw = p.yaw;
    p.bot?.reset();
  }
  /** Back from the fallen, as they were: only in a lesson. */
  raise(p: Player) {
    const { heli, jeep } = this.pilots;
    this.state.fallen = this.state.fallen.filter((id) => id !== p.id);
    this.m.spawn(p);
    if (p.id === heli || p.id === jeep) this.board(p, p.id === heli ? 'heli' : 'jeep');
    else this.equip(p);
  }
  /** Something else to drive, also for a lesson. */
  hand(p: Player, kind: HullKind) {
    delete this.pilots[p.ride?.kind as HullKind];
    this.pilots[kind] = p.id;
    this.board(p, kind);
  }
  /** The place to be, somewhere else: as far from somebody as that. */
  send(from: { x: number; z: number }, near: number, far: number) {
    this.state.zone = this.place(from, near, far);
  }
  private board(p: Player, kind: HullKind) {
    const { m, sky } = this;
    p.ride = { kind, health: m.rideHealth(kind), left: 1e6, yaw: 0, home: { x: p.x, y: p.y, z: p.z, yaw: 0 }, kept: { weapons: [], current: 0 } };
    const [sx, sz] = [this.rng.next() < 0.5 ? 0 : 1, this.rng.next() < 0.5 ? 0 : 1];
    const mid = { x: (sky.x0 + sky.x1) / 2, z: (sky.z0 + sky.z1) / 2 };
    const corner = { x: sx ? sky.x1 : sky.x0, z: sz ? sky.z1 : sky.z0 };
    const out = kind === 'heli' ? 45 : 0;
    const l = Math.hypot(corner.x - mid.x, corner.z - mid.z);
    let c: Vec3 = { x: corner.x + ((corner.x - mid.x) / l) * out, y: sky.low + 9, z: corner.z + ((corner.z - mid.z) / l) * out };
    if (kind === 'jeep') c = this.roads.near(corner) ?? { ...corner, y: 0 };
    const yaw = Math.atan2(-(mid.x - c.x), -(mid.z - c.z));
    Object.assign(p, { base: CHASE.health, health: CHASE.health, armor: 0, yaw, pitch: kind === 'heli' ? -0.35 : 0, vx: 0, vy: 0, vz: 0, grenades: 0, size: 1, protectedFor: 0 });
    p.ride.yaw = kind === 'heli' ? wrap(yaw + Math.PI / 2) : yaw;
    sit(p, c);
    m.give(p, [...CHASE_KIT.hunter]);
    Object.assign(p.input, { yaw, pitch: p.pitch });
    p.bot?.reset();
  }

  // ---------- time ----------
  tick(dt: number) {
    const { m, state: s } = this;
    if (!this.drawn) {
      // One alone has nobody to run from.
      if (m.people.length < 2) return;
      this.drawn = true;
      this.draw();
    }
    s.left = Math.max(0, s.left - dt);
    if (s.phase === 'ready' && s.left <= 0) {
      Object.assign(s, { phase: 'open', left: CHASE.time });
      m.events.push({ type: 'chase', what: 'open' });
    } else if (s.phase === 'open') {
      this.shift(dt);
      this.stray(dt);
      this.trample();
    }
    this.report();
    if (this.held) return;
    if (!this.hunters().length) this.end('ground');
    else if (!this.prey().length) this.end('hunters');
    else if (s.phase === 'open' && s.left <= 0) this.end('ground');
  }
  /** A lesson: it isn't over until it says so, and the place to be stays where it is. */
  held = false;
  private end(won: 'hunters' | 'ground') {
    this.state.won = won;
    for (const p of this.m.people) if (p.alive) p.score += won === 'ground' && p.team === 'b' ? 3 : 0;
    this.m.finish();
  }
  /** What everybody gets to know. */
  private report() {
    const { m, state: s } = this;
    s.alive = this.prey().length;
    s.hulls = this.hunters().filter((p) => isHull(p.ride?.kind)).map((p) => ({ id: p.id, kind: p.ride!.kind as HullKind, health: Math.ceil(p.ride!.health), body: Math.ceil(p.health) }));
    s.warned = {};
    for (const p of m.players) if (p.alive && p.team === 'b' && p.homing > 0.3) { const t = m.player(p.aims); if (t) s.warned[t.id] = 1; }
    for (const r of m.projectiles) if (r.spec.against && r.target && m.player(r.target)?.alive) s.warned[r.target] = 2;
  }
  private place(from: { x: number; z: number }, near: number, far: number) {
    const { r } = CHASE.zone;
    const { x0, x1, z0, z1 } = this.sky;
    const pad = r * 0.6;
    const fits = this.m.prepared.spots.filter((p) => {
      const d = Math.hypot(p.x - from.x, p.z - from.z);
      return d >= near && d <= far && p.x > x0 + pad && p.x < x1 - pad && p.z > z0 + pad && p.z < z1 - pad;
    });
    const p = fits.length ? this.pick(fits) : from;
    return { x: p.x, z: p.z, r };
  }
  private shift(dt: number) {
    const { m, state: s } = this;
    if (this.held) return;
    s.timer -= dt;
    if (!s.next && s.timer <= CHASE.zone.warn) {
      s.next = this.place(s.zone, 30, 55);
      m.events.push({ type: 'chase', what: 'next' });
    }
    if (s.timer > 0) return;
    Object.assign(s, { zone: s.next ?? s.zone, next: null, timer: CHASE.zone.every });
    m.events.push({ type: 'chase', what: 'moved' });
  }
  inZone(p: { x: number; z: number }, zone = this.state.zone) {
    return Math.hypot(p.x - zone.x, p.z - zone.z) <= zone.r;
  }
  private stray(dt: number) {
    const { m, state: s } = this;
    for (const p of this.prey()) {
      // (Already on the way to the next one: that one counts too.)
      if (this.inZone(p) || (s.next && this.inZone(p, s.next))) delete s.out[p.id];
      else s.out[p.id] = Math.round(((s.out[p.id] ?? 0) + dt) * 1000) / 1000;
    }
    if ((this.bite -= dt) > 0) return;
    this.bite = 1;
    for (const p of this.prey()) if ((s.out[p.id] ?? 0) > CHASE.out.hurt) m.damage(null, p, CHASE.out.cost, 'astray', false, { x: p.x, y: p.y + 1, z: p.z }, { x: 0, y: -1, z: 0 });
  }
  /** Out of it for too long: the hunters know where. */
  shown(p: Player) {
    return (this.state.out[p.id] ?? 0) > CHASE.out.seen;
  }

  // ---------- blows ----------
  private trample() {
    const { m } = this;
    for (const p of this.hunters()) {
      if (p.ride?.kind !== 'jeep') continue;
      const v = Math.hypot(p.vx, p.vz);
      if (v < CHASE.run.from) continue;
      const c = hullAt(p);
      const { f, r } = axes(p.ride.yaw);
      for (const q of this.prey()) {
        const [dx, dz] = [q.x - c.x, q.z - c.z];
        if (Math.abs(q.y - c.y) > 1.2 || Math.abs(dx * f.x + dz * f.z) > 2.5 || Math.abs(dx * r.x + dz * r.z) > 1.3 || (this.hits.get(q.id) ?? -9) > m.time - CHASE.run.every) continue;
        this.hits.set(q.id, m.time);
        const side = Math.sign(dx * r.x + dz * r.z) || 1;
        const dir = { x: p.vx / v + r.x * side * 0.8, y: 0, z: p.vz / v + r.z * side * 0.8 };
        const l = Math.hypot(dir.x, dir.z);
        Object.assign(dir, { x: dir.x / l, z: dir.z / l });
        toss(q, dir, 8, 4, p, 0.6);
        m.damage(p, q, CHASE.run.damage, 'tracks', false, chestAt(q), dir, true);
      }
    }
  }
  /** A missile reaches what somebody drives. */
  strike(by: Player | null, q: Player, spec: ProjectileSpec, at: Vec3) {
    const { m } = this;
    const { ride } = q;
    if (!this.open || !ride || !q.alive || m.over) return;
    const amount = spec.against === ride.kind ? CHASE.missile.right : CHASE.missile.wrong;
    ride.health -= amount;
    if (by) {
      by.score++;
      q.hurts.set(by.id, { damage: (q.hurts.get(by.id)?.damage ?? 0) + amount, at: m.time });
      q.bot?.hurtBy(by);
    }
    m.events.push({ type: 'hit', attacker: by?.id ?? null, victim: q.id, weapon: 'hull', damage: amount, head: false, at, killed: ride.health <= 0 });
    if (ride.health > 0) return;
    q.protectedFor = 0;
    m.damage(by, q, 1e6, 'wreck', false, at, { x: 0, y: -1, z: 0 });
  }
  /** A hunter hits somebody: it does them good, and to what they drive. */
  fed(by: Player, killed: boolean) {
    if (!by.ride || by.team !== 'a') return;
    const n = killed ? CHASE.fed.kill : CHASE.fed.hit;
    by.health = Math.min(CHASE.health, by.health + n);
    by.ride.health = Math.min(this.m.rideHealth(by.ride.kind), by.ride.health + n);
  }
  killed(p: Player) {
    const s = this.state;
    p.respawnIn = 9999;
    if (!s.fallen.includes(p.id)) s.fallen.push(p.id);
    delete s.out[p.id];
    if (!p.ride || !isHull(p.ride.kind)) return;
    // One doesn't go on without the other.
    this.m.events.push({ type: 'wreck', player: p.id, kind: p.ride.kind, at: hullAt(p), yaw: p.ride.yaw, vx: p.vx, vz: p.vz });
    p.ride = null;
  }
}
