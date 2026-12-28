import { isOutdoor, listLevels, levelView, roomAt } from '@wts/core';
import { chestAt, eyeAt, forwardOf, Rng, TICK, type Match, type Vec3 } from '@wts/sim';

/**
 * Chooses what's worth filming of a match between bots, and holds the camera. The match is played once
 * without drawing it, to know what will happen; then the same one is drawn, only while there's a take.
 */
export type TakeKind =
  /** From high up, turning around the map. */
  | 'sky'
  /** Along a path, as if walking through it. */
  | 'walk'
  /** Still somewhere with a good view of both. */
  | 'stand'
  /** Over the shoulder of whoever wins. */
  | 'behind';
export interface Take {
  kind: TakeKind;
  /** Seconds of the match. */
  from: number;
  to: number;
  /** Second of the kill it's about, if any. */
  hit?: number;
  who?: string;
  victim?: string;
  /** Where the camera stands. */
  at?: Vec3;
  path?: Vec3[];
  score: number;
}
export interface View {
  at: Vec3;
  look: Vec3;
  /** Vertical, in degrees. */
  fov: number;
}

const EVERY = 6;
/** Under this share of sky, the map from above is only a roof. */
export const OPEN = 0.4;
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const mix = (a: Vec3, b: Vec3, k: number): Vec3 => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
const xz = ({ x, z }: { x: number; z: number }) => ({ x, z });
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Spot extends Vec3 {
  alive: boolean;
}
interface Kill {
  t: number;
  killer: string;
  victim: string;
  head: boolean;
  from: Vec3;
  at: Vec3;
}
export interface Story {
  kills: Kill[];
  blasts: { t: number; at: Vec3 }[];
  /** Where everybody was, every `EVERY` steps. */
  tracks: Map<string, Spot[]>;
  length: number;
}

/** Plays the whole match, or up to some second, writing down what happens. */
export function rehearse(m: Match, seconds = 600): Story {
  const s: Story = { kills: [], blasts: [], tracks: new Map(m.people.map((p) => [p.id, []])), length: 0 };
  for (let i = 0; m.time < seconds && !m.over; i++) {
    if (i % EVERY === 0) for (const [id, track] of s.tracks) {
      const p = m.player(id)!;
      track.push({ x: p.x, y: p.y, z: p.z, alive: p.alive });
    }
    m.step(TICK);
    for (const e of m.drain()) {
      if (e.type === 'explosion') s.blasts.push({ t: m.time, at: e.at });
      const [k, v] = e.type === 'kill' ? [m.player(e.killer), m.player(e.victim)] : [];
      if (e.type === 'kill' && k && v && k !== v && s.tracks.has(k.id)) s.kills.push({ t: m.time, killer: k.id, victim: v.id, head: e.head, from: { x: k.x, y: k.y, z: k.z }, at: { x: v.x, y: v.y, z: v.z } });
    }
  }
  s.length = m.time;
  return s;
}
const whereWas = (s: Story, id: string, t: number): Spot | undefined => {
  const track = s.tracks.get(id);
  return track?.[clamp(Math.round(t / (EVERY * TICK)), 0, track.length - 1)];
};

/** The takes of a match, in the order they happen. `seconds`: how long each one is. */
export function choose(m: Match, s: Story, count: number, seconds = 4, seed = 1): Take[] {
  const rnd = new Rng(seed);
  const open = openness(m, s);
  // With a roof over everything, from above there's nothing to see.
  const views = count < 2 ? 0 : count < 5 ? 1 : 2;
  const takes: Take[] = [];
  // The map comes first, when everybody is setting off.
  const start = 0.8;
  const fights = s.kills
    .map((k): Take => ({ kind: 'stand', from: k.t - seconds * 0.62, to: k.t + seconds * 0.38, hit: k.t, who: k.killer, victim: k.victim, score: worth(s, k, seconds) }))
    .filter((t) => t.from > (views ? start + seconds + 0.7 : 1) && t.to < s.length - 0.5);
  const overlap = (t: Take) => takes.some((x) => t.from < x.to + 0.6 && t.to > x.from - 0.6);
  while (takes.length < count - views) {
    const fresh = (t: Take) => {
      const at = whereWas(s, t.who!, t.hit!)!;
      return t.score - takes.reduce((n, x) => n + (x.who === t.who ? 0.9 : 0) + (flat(whereWas(s, x.who!, x.hit!)!, at) < 9 ? 0.8 : 0), 0);
    };
    const best = fights.filter((t) => !overlap(t)).sort((a, b) => fresh(b) - fresh(a))[0];
    if (!best) break;
    // One of every three goes over the shoulder, and so do those with nowhere to stand.
    const at = takes.length % 3 === 1 ? null : vantage(m, s, best, rnd);
    if (!at && climbs(s, best)) {
      // Falling from a floor to another there's always something in between.
      fights.splice(fights.indexOf(best), 1);
      continue;
    }
    takes.push({ ...best, ...(at ? { at } : { kind: 'behind' as const }) });
  }
  // And again in the longest pause there is.
  for (let i = 0; i < views; i++) {
    const all = [...takes].sort((a, b) => a.from - b.from);
    const gaps = all.map((t, j) => ({ from: t.to, to: all[j + 1]?.from ?? s.length })).filter((g) => g.to - g.from > seconds + 1.4);
    const gap = gaps.sort((a, b) => b.to - b.from - (a.to - a.from))[0];
    if (i && !gap) continue;
    const from = i ? (gap!.from + gap!.to - seconds) / 2 : start;
    const path = !i && open > OPEN ? null : stroll(m, rnd, seconds, open <= OPEN, takes.find((t) => t.path)?.path);
    if (!path && open <= OPEN) continue;
    takes.push({ kind: path ? 'walk' : 'sky', from, to: from + seconds, score: 0, ...(path ? { path } : {}) });
  }
  return takes.sort((a, b) => a.from - b.from);
}

const climbs = (s: Story, t: Take) => {
  const ys = Array.from({ length: 12 }, (_, i) => whereWas(s, t.who!, t.from + ((t.to - t.from) * i) / 11)!.y);
  return Math.max(...ys) - Math.min(...ys) > 1.2;
};

/** How much a kill shows: several in a row, not too far apart, with others around and things blowing up. */
function worth(s: Story, k: Kill, seconds: number): number {
  const [t0, t1] = [k.t - seconds * 0.62, k.t + seconds * 0.38];
  const d = flat(k.from, k.at);
  let n = 1 + (k.head ? 0.3 : 0);
  for (const o of s.kills) if (o !== k && o.t > t0 && o.t < t1) n += o.killer === k.killer ? 1.4 : flat(o.at, k.at) < 14 ? 0.6 : 0;
  n += Math.min(1, s.blasts.filter((b) => b.t > t0 && b.t < t1 && flat(b.at, k.at) < 12).length * 0.4);
  if (d < 3) n -= 0.5;
  if (d > 18) n -= (d - 18) * 0.1;
  if (Math.abs(k.from.y - k.at.y) > 2.5) n -= 0.4;
  // Whoever has just come back, or falls right after, leaves half a take.
  for (const t of [t0, k.t + 0.8]) if (!whereWas(s, k.killer, t)?.alive) n -= 1.2;
  if (!whereWas(s, k.victim, t0 + 0.6)?.alive) n -= 0.8;
  return n;
}

/** Tells whether somewhere has the sky above. */
export function skyAbove(m: Match): (p: Vec3) => boolean {
  const { map } = m.prepared;
  const levels = listLevels(map.plan).map((l) => ({ y: l.elevation, rooms: levelView(map.plan, l.id).rooms })).reverse();
  return (p) => {
    const room = roomAt(levels.find((l) => l.y < p.y + 0.6)?.rooms ?? [], [p.x, -p.z]);
    return !room || isOutdoor(room);
  };
}
/** Share of the time people spend with the sky above. */
export function openness(m: Match, s: Story): number {
  const sky = skyAbove(m);
  let [n, open] = [0, 0];
  for (const track of s.tracks.values()) for (let i = 0; i < track.length; i += 10) {
    const p = track[i]!;
    if (!p.alive) continue;
    n++;
    if (sky(p)) open++;
  }
  return n ? open / n : 0;
}

/** Somewhere to leave the camera with both in sight nearly all the time. */
function vantage(m: Match, s: Story, t: Take, rnd: Rng): Vec3 | null {
  const { nav, world } = m.prepared;
  const times = Array.from({ length: 12 }, (_, i) => t.from + ((t.to - t.from) * i) / 11);
  const seen = times.flatMap((x) => {
    const [a, b] = [whereWas(s, t.who!, x), whereWas(s, t.victim!, Math.min(x, t.hit! - 0.1))];
    return a && b ? [{ a, b }] : [];
  });
  const mid = seen[Math.floor(seen.length * 0.6)];
  if (!mid) return null;
  const centre = mix(mid.a, mid.b, 0.4);
  const near = nav.mainNodes.filter((n) => {
    const p = nav.nodes[n]!;
    const d = flat(p, centre);
    return d > 3 && d < 15 && Math.abs(p.y - centre.y) < 4.5;
  });
  let best: { at: Vec3; score: number } | null = null;
  for (let i = 0; i < 90 && near.length; i++) {
    const p = nav.nodes[near[Math.floor(rnd.next() * near.length)]!]!;
    const up = 1.2 + rnd.next() * 2.6;
    const at = { x: p.x, y: p.y + up, z: p.z };
    if (world.ceilingHeight(p.x, p.z, p.y + 0.5) < at.y + 0.25 || world.resolve(at.x, at.z, at.y - 0.2, at.y + 0.2, 0.25).hit) continue;
    let score = 0;
    for (const { a, b } of seen) {
      const [ca, cb] = [{ ...a, y: a.y + 1.2 }, { ...b, y: b.y + 1.2 }];
      const [da, db] = [flat(at, a), flat(at, b)];
      if (da < 1.6 || db < 1.6) score -= 2;
      if (world.sees(at, ca)) score += da < 13 ? 1 : 0.5;
      if (world.sees(at, cb)) score += db < 13 ? 0.7 : 0.35;
    }
    score /= seen.length * 1.7;
    if (!best || score > best.score) best = { at, score };
  }
  return best && best.score > 0.66 ? best.at : null;
}

/**
 * A walk through the map: the one that gets the furthest without stairs or jumps, with its corners rounded. `inside`: where
 * what matters has a roof, it doesn't go around the house; in a small one there's less to walk, so it goes slower.
 */
function stroll(m: Match, rnd: Rng, seconds: number, inside: boolean, seen: Vec3[] = []): Vec3[] | null {
  for (const speed of inside ? [3.4, 2.4, 1.6] : []) {
    const path = walk(m, rnd, seconds, speed, true, seen);
    if (path) return path;
  }
  return walk(m, rnd, seconds, 3.4, false, seen);
}
function walk(m: Match, rnd: Rng, seconds: number, speed: number, inside: boolean, seen: Vec3[]): Vec3[] | null {
  const { nav, world } = m.prepared;
  const sky = skyAbove(m);
  const spots = nav.mainNodes.map((n) => nav.nodes[n]!).filter((p) => !inside || !sky(p));
  if (!spots.length) return null;
  const any = () => spots[Math.floor(rnd.next() * spots.length)]!;
  const long = seconds * speed + 4;
  let best: { path: Vec3[]; score: number } | null = null;
  for (let i = 0; i < (inside ? 150 : 60); i++) {
    const [a, b] = [any(), any()];
    if (flat(a, b) < 5) continue;
    const way = nav.path(a, b);
    if (!way) continue;
    const pts = even([a, ...way.map((w) => ({ x: w.x, y: w.y, z: w.z }))], 0.25, long);
    if (pts.length < long / 0.25 - 2 || pts.some((p, j) => j > 0 && Math.abs(p.y - pts[j - 1]!.y) > 0.3)) continue;
    if (inside && pts.some(sky)) continue;
    // Straight ahead one sees further, with room at both sides; and not where it has been already.
    let score = flat(pts[0]!, pts.at(-1)!);
    for (let j = 4; j < pts.length; j += 4) {
      const [p, q] = [pts[j]!, pts[j - 4]!];
      const l = flat(p, q) || 1;
      const eye = { x: p.x, y: p.y + 1.65, z: p.z };
      const room = (x: number, z: number, far: number) => Math.min(far, world.raycast(eye, { x, y: 0, z }, far, 'see')?.t ?? far);
      const [x, z] = [(p.x - q.x) / l, (p.z - q.z) / l];
      score += (room(x, z, 14) / 14 + room(z, -x, 5) / 5 + room(-z, x, 5) / 5) * (24 / pts.length) - (seen.some((o) => flat(o, p) < 3) ? 48 / pts.length : 0);
    }
    if (!best || score > best.score) best = { path: pts, score };
  }
  if (!best) return null;
  const { path } = best;
  return path.map((_, i) => {
    const w = path.slice(Math.max(0, i - 4), i + 5);
    const p = { x: 0, y: 0, z: 0 };
    for (const q of w) for (const k of ['x', 'y', 'z'] as const) p[k] += q[k] / w.length;
    const r = world.resolve(p.x, p.z, p.y + 1.3, p.y + 1.9, 0.3);
    return { x: r.x, y: p.y + 1.65, z: r.z };
  });
}
/** Points at the same distance along a line, up to some length. */
function even(line: Vec3[], step: number, long: number): Vec3[] {
  const out = [line[0]!];
  let left = step;
  for (let i = 1; i < line.length; i++) {
    let a = line[i - 1]!;
    const b = line[i]!;
    for (let d = flat(a, b); d >= left && d > 0; d = flat(a, b)) {
      a = mix(a, b, left / d);
      out.push(a);
      left = step;
      if (out.length * step >= long) return out;
    }
    left -= flat(a, b);
  }
  return out;
}

/** Holds the camera during a take. */
export class Operator {
  private look: Vec3 | null = null;
  private pos: Vec3 | null = null;
  private yaw = 0;
  private pitch = 0;
  private fov = 50;
  private last: { eye: Vec3; chest: Vec3 } | null = null;
  constructor(
    private m: Match,
    private take: Take,
  ) {}

  /** `done`: 0…1, how far into the take it is (below 0 while it gets ready). */
  view(done: number, dt: number): View {
    const { take, m } = this;
    const { world } = m.prepared;
    const k = clamp(done, 0, 1);
    if (take.kind === 'sky') {
      const b = world.bounds;
      const [cx, cz, w, d] = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2, b.maxX - b.minX, b.maxZ - b.minZ];
      const r = Math.max(w, d) * 0.62 + 5;
      const a = 0.5 + k * 0.7;
      return { at: { x: cx + Math.sin(a) * r, y: r * (0.72 - k * 0.12), z: cz + Math.cos(a) * r }, look: { x: cx, y: 0, z: cz }, fov: 46 };
    }
    if (take.kind === 'walk') {
      const path = take.path!;
      const reach = path.length - 1 - 10;
      const on = (i: number) => {
        const j = clamp(i, 0, path.length - 1);
        return mix(path[Math.floor(j)]!, path[Math.ceil(j)]!, j % 1);
      };
      // Turning takes its time.
      const far = { x: 0, y: 0, z: 0 };
      for (let i = 6; i <= 14; i++) for (const q of ['x', 'y', 'z'] as const) far[q] += on(k * reach + i)[q] / 9;
      return { at: on(k * reach), look: { ...far, y: far.y - 0.12 }, fov: 58 };
    }
    const p = m.player(take.who)!;
    const v = m.player(take.victim);
    // Whoever falls or goes away stays where it was.
    if (p.alive || !this.last) this.last = { eye: eyeAt(p), chest: chestAt(p) };
    const { eye, chest } = this.last;
    const ease = (from: Vec3 | null, to: Vec3, speed: number) => (from ? mix(from, to, 1 - Math.exp(-dt * speed)) : to);
    if (take.kind === 'behind') {
      if (p.alive) {
        const turn = this.pos ? 1 - Math.exp(-dt * 6) : 1;
        this.yaw += Math.atan2(Math.sin(p.yaw - this.yaw), Math.cos(p.yaw - this.yaw)) * turn;
        this.pitch += (p.pitch * 0.7 - 0.06 - this.pitch) * turn;
      }
      const f = forwardOf(this.yaw, this.pitch);
      const side = { x: Math.cos(this.yaw), z: -Math.sin(this.yaw) };
      const want = { x: eye.x - f.x * 2.3 + side.x * 0.6, y: eye.y - f.y * 2.3 + 0.22, z: eye.z - f.z * 2.3 + side.z * 0.6 };
      /** As far as the walls let it go from the head. */
      const clear = (q: Vec3) => {
        const l = Math.hypot(q.x - eye.x, q.y - eye.y, q.z - eye.z) || 1;
        const wall = world.raycast(eye, { x: (q.x - eye.x) / l, y: (q.y - eye.y) / l, z: (q.z - eye.z) / l }, l + 0.3, 'shot', (b) => !!b.loose);
        const c = wall ? mix(eye, q, clamp((wall.t - 0.3) / l, 0.12, 1)) : q;
        return { ...c, ...xz(world.resolve(c.x, c.z, c.y - 0.1, c.y + 0.1, 0.16)) };
      };
      // It comes out little by little, but it never cuts a corner through the wall.
      this.pos = clear(ease(this.pos, clear(want), 14));
      return { at: this.pos, look: { x: this.pos.x + f.x * 10, y: this.pos.y + f.y * 10, z: this.pos.z + f.z * 10 }, fov: 56 };
    }
    const at = take.at!;
    const other = v?.alive ? chestAt(v) : null;
    // Between both, closer to whoever is going to win.
    const aim = other && flat(other, at) < 22 ? mix(chest, other, 0.42) : chest;
    this.look = ease(this.look, aim, 3.2);
    const to = (q: Vec3) => {
      const d = { x: q.x - at.x, y: q.y - at.y, z: q.z - at.z };
      const n = Math.hypot(d.x, d.y, d.z) || 1;
      return { x: d.x / n, y: d.y / n, z: d.z / n };
    };
    const apart = (q: Vec3) => {
      const [a, b] = [to(this.look!), to(q)];
      return (Math.acos(clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1)) * 180) / Math.PI;
    };
    const wide = clamp(Math.max(apart(chest), other ? apart(other) : 0) * 1.3 + 15, 26, 60);
    this.fov += (wide - this.fov) * (this.pos ? 1 - Math.exp(-dt * 1.6) : 1);
    this.pos = at;
    return { at, look: this.look, fov: this.fov };
  }
}
