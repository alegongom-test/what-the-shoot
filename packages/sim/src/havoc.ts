import { ACID, foeById } from './foes';
import { ail } from './daze';
import { chestAt, eyeAt, HEIGHT, heightOf, rayBody, type Gadget, type GameEvent, type Match, type Player, type Projectile } from './match';
import { roomAtPoint } from './rooms';
import { hops } from './turrets';
import { weaponById, type ProjectileSpec, type WeaponDef } from './weapons';
import { MINES, TORNADO } from './streaks';
import { BODY_RADIUS, type Vec3 } from './world';

/** What the crazy weapons do: at the moment of the shot, and what they leave going on. */
type Traces = Extract<GameEvent, { type: 'shot' }>['traces'];
const gap = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const isBoss = (q: Player) => !!q.foe && !!foeById(q.foe.kind).boss;
const isEgg = (q: Player) => q.foe?.kind === 'egg';

/** Pushes somebody through the air; the big undead only lose a step. */
export function toss(q: Player, dir: Vec3, speed: number, up: number, by: Player | null, time = 1.1) {
  const f = q.foe;
  if (!q.alive || isEgg(q) || (!f && !ail(q))) return;
  const k = isBoss(q) ? 0.25 : 1;
  q.vx = dir.x * speed * k;
  q.vz = dir.z * speed * k;
  if (k < 1) return;
  q.vy = Math.max(q.vy, up);
  q.grounded = false;
  if (f) Object.assign(f, { toss: Math.max(f.toss, time), tossedBy: by?.id ?? null });
  else Object.assign(q, { tossed: Math.max(q.tossed, time + 1), tossedBy: by?.id ?? null });
}

/** Cold builds up until it can't move at all. */
export function chill(m: Match, q: Player, much: number, time: number) {
  const f = q.foe;
  if (!f && ail(q) && q.frozen <= 0 && (q.chill += much) >= 1) {
    Object.assign(q, { chill: 0, frozen: PEOPLE.frozen });
    m.events.push({ type: 'freeze', at: chestAt(q) });
  }
  if (!f || f.frozen > 0) return;
  f.chill += much * (isBoss(q) ? 0.35 : 1);
  if (f.chill > 0.3) f.cold = Math.max(f.cold, 1);
  if (f.chill < 1) return;
  f.chill = 0;
  // The big ones break free soon.
  f.frozen = isBoss(q) ? 1 : time;
  m.events.push({ type: 'freeze', at: chestAt(q) });
}

/** How small they get, and what's left then of their speed and their blows. Blows to them count for more. */
export const SHRUNK = { size: 0.42, boss: 0.8, speed: 0.7, force: 0.4, frail: 2.2 };
/** People get over it sooner, seconds. Whoever is thrown the mirror ball has time to get out of the way. */
export const PEOPLE = { frozen: 1.6, float: 1.9, shrunk: 5, disco: 3.5, dance: 1 };

/** Whoever is inside the cone and in sight, closest first. */
function inCone(m: Match, p: Player, from: Vec3, aim: Vec3, reach: number, cone: number) {
  const view = p.queue ? p.input.view : undefined;
  const out: { q: Player; at: Vec3; l: number; dir: Vec3; off: number }[] = [];
  for (const q of m.players) {
    if (!q.alive || !m.enemies(p, q)) continue;
    const body = view === undefined ? q : m.seenAt(q, view);
    const at = { x: body.x, y: body.y + chestAt(q).y - q.y, z: body.z };
    const l = gap(from, at);
    if (l > reach || l < 1e-3) continue;
    const dir = { x: (at.x - from.x) / l, y: (at.y - from.y) / l, z: (at.z - from.z) / l };
    const off = Math.acos(Math.min(1, dir.x * aim.x + dir.y * aim.y + dir.z * aim.z)) - Math.atan2(0.4, l);
    if (off < cone && (m.world.sees(from, at) || m.world.sees(from, { ...at, y: body.y + 0.4 }))) out.push({ q, at, l, dir, off });
  }
  return out.sort((a, b) => a.l - b.l);
}

/** One shot of those that throw nothing solid. Returns what is seen of it. On a client's copy nobody is hurt. */
export function unleash(m: Match, p: Player, def: WeaponDef, aim: Vec3, state: { mag: number }): Traces {
  const c = def.crazy!;
  const from = eyeAt(p);
  if (c.kind === 'portal') return drill(m, p, def, from, aim, state);
  const wall = m.world.raycast(from, aim, c.reach, 'shot', (b) => !!b.loose);
  const end = wall?.t ?? c.reach;
  const to = { x: from.x + aim.x * end, y: from.y + aim.y * end, z: from.z + aim.z * end };
  let traces: Traces = [{ to, n: wall?.n ?? null, surface: wall?.surface ?? null }];
  let hit = inCone(m, p, from, aim, c.reach, c.cone);
  if (c.kind === 'arc') {
    const first = [...hit].sort((a, b) => a.off * 20 + a.l * 0.1 - (b.off * 20 + b.l * 0.1))[0];
    const chain = first ? hops(m, from, first.q, c.power, 6.5, p) : [];
    if (chain.length) traces = chain.map((q) => ({ to: chestAt(q), n: null, surface: 'body' as const }));
    hit = chain.map((q) => ({ q, at: chestAt(q), l: 0, dir: aim, off: 0 }));
  }
  if (c.kind === 'shrink') {
    hit = [...hit].sort((a, b) => a.off - b.off).slice(0, 1);
    if (hit.length) traces = [{ to: hit[0]!.at, n: null, surface: 'body' }];
  }
  // Only the one closest to the crosshair.
  if (c.kind === 'piano' || c.kind === 'hook' || c.kind === 'swap') {
    hit = [...hit].sort((a, b) => a.off - b.off).slice(0, 1);
    if (hit.length && c.kind !== 'piano') traces = [{ to: hit[0]!.at, n: null, surface: 'body' }];
  }
  if (c.kind === 'pierce') return pierce(m, p, def, from, aim);
  if (m.replica) return traces;
  if (c.kind === 'slots') roll(m, p, def, hit, from);
  if (c.kind === 'piano') {
    piano(m, p, def, hit[0]?.q ?? null, to);
    return traces;
  }
  if (c.kind === 'swap') {
    if (hit[0]) trade(m, p, def, hit[0].q, hit[0].dir);
    return traces;
  }
  hit.forEach(({ q, at, l, dir }, n) => {
    const f = q.foe;
    if (c.kind === 'slots') return;
    const plan = Math.hypot(dir.x, dir.z) || 1;
    const flat = { x: dir.x / plan, y: 0, z: dir.z / plan };
    if (c.kind === 'hook') reel(q, p, flat, plan * l, c);
    if (!f) {
      if (ail(q)) {
        if (c.kind === 'fire') Object.assign(q, { burn: Math.max(q.burn, c.time), harmBy: p.id });
        if (c.kind === 'wind') toss(q, flat, c.power * (1 - (0.4 * l) / c.reach), 4.5, p, c.time);
        if (c.kind === 'lift' && q.float <= 0) Object.assign(q, { float: PEOPLE.float, tossed: PEOPLE.float + 2, tossedBy: p.id });
      }
      m.damage(p, q, def.damage * (c.kind === 'arc' ? 0.85 ** n : 1 - (0.4 * l) / c.reach), def.id, false, at, dir, true);
      if (c.kind === 'shrink' && ail(q)) q.shrunk = PEOPLE.shrunk;
      if (c.kind === 'ice') chill(m, q, c.power, c.time);
      return;
    }
    if (c.kind === 'fire') Object.assign(q, { burn: Math.max(q.burn, c.time), harmBy: p.id });
    if (c.kind === 'arc') f.cold = Math.max(f.cold, 0.5);
    if (c.kind === 'wind') toss(q, flat, c.power * (1 - (0.4 * l) / c.reach), 4.5, p, c.time);
    if (c.kind === 'lift' && !isBoss(q) && !isEgg(q) && f.float <= 0) Object.assign(f, { float: c.time, tossedBy: p.id });
    m.damage(p, q, def.damage * (c.kind === 'arc' ? 0.85 ** n : 1 - (0.4 * l) / c.reach) * ((c.kind === 'lift' || c.kind === 'shrink') && isBoss(q) ? 4 : 1), def.id, false, at, dir, true);
    if (c.kind === 'shrink' && q.alive && !isEgg(q)) f.shrunk = c.time;
    if (c.kind === 'ice' && q.alive) chill(m, q, c.power, c.time);
    m.taint(p, q);
  });
  // Now and then the fire stays on the floor.
  if (c.kind === 'fire' && m.rng.next() < 0.12) flame(m, p, def.id, to, 4);
  return traces;
}

/** What the slot machine may give: how often, how much harder it hits, and points. The order is that of the event. */
export const ROLLS = [
  { chance: 0.46, times: 1, points: 0 },
  { chance: 0.3, times: 2, points: 0 },
  { chance: 0.17, times: 3, points: 0 },
  { chance: 0.07, times: 12, points: 300 },
];
function roll(m: Match, p: Player, def: WeaponDef, hit: ReturnType<typeof inCone>, from: Vec3) {
  let r = m.rng.next();
  const k = Math.max(0, ROLLS.findIndex((x) => (r -= x.chance) <= 0));
  const { times, points } = ROLLS[k]!;
  m.events.push({ type: 'slots', player: p.id, at: from, roll: k });
  // The prize doesn't come for shooting at the sky.
  if (points && hit.length) m.brain?.earn(p, points);
  for (const { q, at, l, dir } of hit) {
    if (times === 3 && q.foe && !isBoss(q)) q.foe.dance = Math.max(q.foe.dance, def.crazy!.time);
    if (times === 3 && ail(q)) q.dance = Math.max(q.dance, PEOPLE.dance);
    m.damage(p, q, def.damage * (isBoss(q) ? Math.min(4, times) : times) * (1 - (0.6 * l) / def.crazy!.reach), def.id, false, at, dir, true);
    m.taint(p, q);
  }
}

/** Straight through walls and bodies, harder after each one. */
function pierce(m: Match, p: Player, def: WeaponDef, from: Vec3, aim: Vec3): Traces {
  const c = def.crazy!;
  const view = p.queue ? p.input.view : undefined;
  const hits = m.players
    .filter((q) => q.alive && m.enemies(p, q))
    .map((q) => ({ q, h: rayBody(from, aim, view === undefined ? q : m.seenAt(q, view), c.reach) }))
    .filter((x) => x.h)
    .sort((a, b) => a.h!.t - b.h!.t);
  const on = (t: number) => ({ x: from.x + aim.x * t, y: from.y + aim.y * t, z: from.z + aim.z * t });
  const traces: Traces = [...hits.map(({ h }) => ({ to: on(h!.t), n: null, surface: 'body' as const })), { to: on(c.reach), n: null, surface: null }];
  if (m.replica) return traces;
  hits.forEach(({ q, h }, n) => {
    const head = h!.part === 'head';
    m.damage(p, q, def.damage * (1 + c.power * n) * (head ? def.headshot : 1), def.id, head, on(h!.t), aim);
    m.taint(p, q);
  });
  return traces;
}

// ---------- pianos, fishing rods, boomerangs and changing places ----------
/** One is on its way down, over somebody or over wherever that was aimed at. */
function piano(m: Match, p: Player, def: WeaponDef, target: Player | null, to: Vec3) {
  const at = target ?? to;
  const y = m.world.groundHeight(at.x, at.z, at.y + 0.3);
  if (y === -Infinity) return;
  begin(m, 'piano', p.id, def.id, { x: at.x, y, z: at.z }, def.crazy!.time, def.projectile);
  Object.assign(m.gadgets[m.gadgets.length - 1]!, { yaw: p.yaw, target: target?.id ?? null });
  m.events.push({ type: 'land', player: '', at: { x: at.x, y: y + 1, z: at.z }, what: 'piano' });
}

/** Hooked: through the air to the feet of whoever has the rod, and dizzy for a while. */
function reel(q: Player, p: Player, away: Vec3, far: number, c: NonNullable<WeaponDef['crazy']>) {
  if (far > 1.5) toss(q, { x: -away.x, y: 0, z: -away.z }, Math.min(c.power, (far - 1.2) * 3.6), 4, p, c.time);
  if (q.foe ? !isBoss(q) : ail(q)) q.slow = Math.max(q.slow, c.time);
}

/** Each one where the other was, if both fit, and a blast for whoever has been moved. */
function trade(m: Match, p: Player, def: WeaponDef, q: Player, dir: Vec3) {
  const c = def.crazy!;
  m.damage(p, q, def.damage, def.id, false, chestAt(q), dir, true);
  const fits = (o: Player) => m.world.fits(o.x, o.z, o.y, HEIGHT.stand, BODY_RADIUS);
  if (q.alive && !q.ride && !q.decoyOf && q.protectedFor <= 0 && !isBoss(q) && !isEgg(q) && fits(p) && fits(q)) {
    const [a, b] = [p, q].map((o) => ({ x: o.x, y: o.y, z: o.z })) as [Vec3, Vec3];
    Object.assign(p, b, { vx: 0, vy: 0, vz: 0, grounded: false });
    Object.assign(q, a, { vx: 0, vy: 0, vz: 0, grounded: false });
    p.bot?.hurry();
    q.bot?.hurry();
    m.events.push({ type: 'trade', player: p.id, victim: q.id, from: { ...a, y: a.y + 1 }, to: { ...b, y: b.y + 1 } });
  }
  burstAt(m, p, def.id, chestAt(q), 2.4, c.power);
}

/** One step of something that goes through everybody and comes back. True: it's home, or lost. */
export function stepDisc(m: Match, r: Projectile, owner: Player | null, dt: number): boolean {
  const { spec } = r;
  if (r.age >= spec.life || !owner?.alive) return true;
  r.struck ??= new Set();
  const turn = () => {
    r.returning = true;
    r.struck!.clear();
  };
  if (!r.returning && r.age >= spec.back!) turn();
  if (r.returning) {
    const c = chestAt(owner);
    const l = gap(c, r) || 1;
    if (l < 0.9) return true;
    const v = spec.speed * Math.min(1.25, 0.35 + (r.age - Math.min(r.age, spec.back!)) * 2.5);
    Object.assign(r, { vx: ((c.x - r.x) / l) * v, vy: ((c.y - r.y) / l) * v, vz: ((c.z - r.z) / l) * v });
  }
  const v = Math.hypot(r.vx, r.vy, r.vz) || 1;
  const d = { x: r.vx / v, y: r.vy / v, z: r.vz / v };
  let go = v * dt;
  // Walls turn it round. On the way back nothing stops it.
  for (let guard = 0; guard < 4 && !r.returning; guard++) {
    const wall = m.world.raycast(r, d, go + 0.15, 'shot', (b) => !!b.loose);
    if (!wall) break;
    if (wall.box?.pane && m.world.breakPane(wall.box.pane)) {
      m.events.push({ type: 'glass', id: wall.box.pane, at: { x: r.x + d.x * wall.t, y: r.y + d.y * wall.t, z: r.z + d.z * wall.t }, dir: d });
      continue;
    }
    go = Math.max(0, wall.t - 0.15);
    m.events.push({ type: 'bounce', at: { x: r.x, y: r.y, z: r.z } });
    turn();
  }
  for (const q of [...m.players]) {
    if (!q.alive || r.struck.has(q.id) || !m.enemies(owner, q)) continue;
    // Closest to the middle of the body along this step.
    const t = Math.max(0, Math.min(go, (q.x - r.x) * d.x + (q.z - r.z) * d.z));
    const at = { x: r.x + d.x * t, y: r.y + d.y * t, z: r.z + d.z * t };
    if (Math.hypot(q.x - at.x, q.z - at.z) > spec.radius || at.y < q.y - 0.15 || at.y > q.y + heightOf(q) + 0.15) continue;
    r.struck.add(q.id);
    m.damage(owner, q, spec.damage, r.weapon, false, at, d);
    m.taint(owner, q);
  }
  Object.assign(r, { x: r.x + d.x * go, y: r.y + d.y * go, z: r.z + d.z * go });
  return false;
}

// ---------- portals ----------
/** How far from its wall one comes out, half as wide as it is, how far through a wall it gets, and how much the floor may change. */
const MOUTH = { out: BODY_RADIUS + 0.1, half: 0.6, deep: 2.4, step: 0.45 };
/** What a portal in that wall would join: the two mouths, by the floor, and the way in. Null: nowhere to go from there. */
export function portalAt(m: Match, from: Vec3, aim: Vec3, reach: number): { a: Vec3; b: Vec3; yaw: number } | null {
  const { world, prepared: { nav } } = m;
  const hit = world.raycast(from, aim, reach, 'shot', (b) => !!b.loose || !!b.pane);
  if (!hit?.box || hit.box.item !== undefined || hit.box.fence || Math.abs(hit.n.y) > 0.1) return null;
  const at = { x: from.x + aim.x * hit.t, y: from.y + aim.y * hit.t, z: from.z + aim.z * hit.t };
  const { n } = hit;
  // Not half inside of the wall next to it.
  const [chest, room] = [{ x: at.x + n.x * MOUTH.out, y: at.y, z: at.z + n.z * MOUTH.out }, MOUTH.half + 0.12];
  const free = (s: number) => world.raycast(chest, { x: n.z * s, y: 0, z: -n.x * s }, room, 'shot', (b) => !!b.loose || b.item !== undefined)?.t ?? room;
  const slide = free(1) - free(-1);
  at.x += n.z * slide;
  at.z -= n.x * slide;
  /** The floor there, if a person can stand on it and walk away. */
  const floor = (d: number, y: number) => {
    const [x, z] = [at.x + n.x * d, at.z + n.z * d];
    const g = world.groundHeight(x, z, y);
    if (g === -Infinity || !world.fits(x, z, g, HEIGHT.stand, BODY_RADIUS + 0.02) || !roomAtPoint(world.plan, { x, y: g, z })) return null;
    const k = nav.nearest({ x, y: g, z }, 0.7);
    return k >= 0 && Math.abs(nav.nodes[k]!.y - g) < 0.3 && nav.reachable({ x, y: g, z }) ? g : null;
  };
  const near = floor(MOUTH.out, at.y + 0.3);
  // (Up on a wall with nobody's floor under it, there's no way in.)
  if (near === null || at.y - near > 3.2) return null;
  for (let d = 0.05; d < MOUTH.deep; d += 0.05) {
    const g = floor(-d - MOUTH.out, near + MOUTH.step);
    if (g === null || Math.abs(g - near) > MOUTH.step) continue;
    // Really on the other side, and not further along this one.
    if (world.sees({ x: at.x + n.x * 0.1, y: near + 1, z: at.z + n.z * 0.1 }, { x: at.x - n.x * (d + 0.02), y: g + 1, z: at.z - n.z * (d + 0.02) })) return null;
    // Right on the face of the wall on that side, as long as one fits there too.
    const back = world.raycast({ x: at.x - n.x * (d + MOUTH.out), y: g + 1, z: at.z - n.z * (d + MOUTH.out) }, { x: n.x, y: 0, z: n.z }, MOUTH.out, 'shot', (b) => !!b.loose || !!b.pane)?.t ?? 0;
    const face = back && floor(-d - 2 * MOUTH.out + back, near + MOUTH.step) === g ? d + MOUTH.out - back : d;
    return { a: { x: at.x, y: near, z: at.z }, b: { x: at.x - n.x * face, y: g, z: at.z - n.z * face }, yaw: Math.atan2(n.x, n.z) };
  }
  return null;
}
/** Opens one, and scratches whoever is in between. What can't be opened isn't spent. */
function drill(m: Match, p: Player, def: WeaponDef, from: Vec3, aim: Vec3, state: { mag: number }): Traces {
  const c = def.crazy!;
  const wall = m.world.raycast(from, aim, c.reach, 'shot', (b) => !!b.loose);
  const end = wall?.t ?? c.reach;
  const to = { x: from.x + aim.x * end, y: from.y + aim.y * end, z: from.z + aim.z * end };
  const way = portalAt(m, from, aim, c.reach);
  if (!way && !(m.horde && m.endless)) state.mag++;
  if (m.replica) return [{ to, n: null, surface: null }];
  const view = p.queue ? p.input.view : undefined;
  for (const q of m.players) {
    const h = q.alive && m.enemies(p, q) ? rayBody(from, aim, view === undefined ? q : m.seenAt(q, view), end) : null;
    if (!h) continue;
    m.damage(p, q, def.damage, def.id, false, { x: from.x + aim.x * h.t, y: from.y + aim.y * h.t, z: from.z + aim.z * h.t }, aim);
    m.taint(p, q);
  }
  if (!way) m.events.push({ type: 'fizzle', player: p.id, at: to });
  else {
    const mine = m.gadgets.filter((g) => g.kind === 'portal' && g.owner === p.id);
    if (mine.length >= c.power) m.gadgets.splice(m.gadgets.indexOf(mine[0]!), 1);
    begin(m, 'portal', p.id, def.id, way.a, c.time);
    Object.assign(m.gadgets[m.gadgets.length - 1]!, { yaw: way.yaw, far: way.b });
    for (const at of [way.a, way.b]) m.events.push({ type: 'land', player: '', at: { ...at, y: at.y + 1 }, what: 'portal' });
  }
  return [{ to, n: null, surface: null }];
}
/** Where somebody who walks towards a portal comes out. People only: neither the undead nor bots, who don't know what's behind. */
export function throughPortal(m: Match, p: Player, tx: number, tz: number): Vec3 | null {
  if (p.foe || p.bot || p.ride || p.decoyOf || !p.alive) return null;
  for (const g of m.gadgets) {
    if (g.kind !== 'portal' || !g.far) continue;
    // Out of the wall, on the first side.
    const [nx, nz] = [Math.sin(g.yaw), Math.cos(g.yaw)];
    for (const [here, there, s] of [[g, g.far, 1], [g.far, g, -1]] as const) {
      const [dx, dz] = [p.x - here.x, p.z - here.z];
      const off = (dx * nx + dz * nz) * s;
      if (off < -0.1 || off > MOUTH.out + 0.06 || Math.abs(dx * nz - dz * nx) > MOUTH.half || Math.abs(p.y - here.y) > 0.9) continue;
      // Going in, and not just past it. Whoever comes out goes the other way: there's no coming back by accident.
      if ((tx * nx + tz * nz) * s > -0.4 * Math.hypot(tx, tz) || Math.hypot(tx, tz) < 0.3) continue;
      return { x: there.x - nx * s * MOUTH.out, y: there.y + Math.max(0, p.y - here.y), z: there.z - nz * s * MOUTH.out };
    }
  }
  return null;
}

const FLAME = { radius: 1.2, damage: 9, most: 14 };
/** A patch of fire on the floor under a point. */
export function flame(m: Match, p: Player, weapon: string, at: Vec3, time: number) {
  const mine = m.gadgets.filter((g) => g.kind === 'flame');
  if (mine.length >= FLAME.most || mine.some((g) => gap(g, at) < 0.7)) return;
  const y = m.world.groundHeight(at.x, at.z, at.y + 0.3);
  if (at.y - y > 3 || y === -Infinity) return;
  begin(m, 'flame', p.id, weapon, { x: at.x, y, z: at.z }, time);
}

/** Acid on the floor under a point. The oldest one dries up to make room. */
export function puddle(m: Match, owner: string, at: Vec3) {
  const all = m.gadgets.filter((g) => g.kind === 'acid');
  if (all.some((g) => gap(g, at) < 0.8)) return;
  const y = m.world.groundHeight(at.x, at.z, at.y + 0.3);
  if (at.y - y > 5 || y === -Infinity) return;
  if (all.length >= ACID.most) m.gadgets.splice(m.gadgets.indexOf(all[0]!), 1);
  begin(m, 'acid', owner, 'acid', { x: at.x, y, z: at.z }, ACID.time, { speed: 0, gravity: 0, radius: ACID.radius, damage: ACID.damage, life: 0 });
}

function begin(m: Match, kind: Gadget['kind'], owner: string, weapon: string, at: Vec3, left: number, spec?: Projectile['spec']) {
  m.gadgets.push({ id: m.newId(), kind, owner, weapon, spec, x: at.x, y: at.y, z: at.z, yaw: 0, health: 1, left, wait: 0, think: 0, target: null, path: [] });
}

export const PETARDO: ProjectileSpec = { speed: 9, gravity: 0, radius: 2, damage: 62, life: 2.6, homing: 12, safe: true };
/** Off they go, up and all around, each one after somebody else while there are enough. */
function swarm(m: Match, r: Projectile, owner: Player | null, spec: ProjectileSpec) {
  m.explode({ ...r, spec }, owner);
  const near = m.players.filter((q) => prey(m, owner, q) && gap(q, r) < 22).sort((a, b) => gap(a, r) - gap(b, r));
  const n = weaponById('traca').crazy!.power;
  const y = Math.min(m.world.ceilingHeight(r.x, r.z, r.y) - 0.2, r.y + 0.3);
  for (let i = 0; i < n; i++) {
    const a = ((i + m.rng.next() * 0.6) / n) * Math.PI * 2;
    m.projectiles.push({ id: m.newId(), owner: r.owner, weapon: 'petardo', spec: PETARDO, x: r.x, y, z: r.z, vx: Math.cos(a) * 5, vy: 2, vz: Math.sin(a) * 5, age: -0.08 * m.rng.next(), target: near.length ? near[i % near.length]!.id : null });
  }
}

/** Whom the things that act by themselves go for: whoever is against their owner. */
const prey = (m: Match, owner: Player | null, q: Player) => q.alive && q.protectedFor <= 0 && (owner ? m.enemies(owner, q) : !!q.foe);

/** Something thrown has got where it was going, and something begins there. */
export function land(m: Match, r: Projectile, owner: Player | null) {
  const { land: kind, ...spec } = r.spec;
  if (!kind || kind === 'swarm') return swarm(m, r, owner, spec);
  const time = { hole: 3, hen: 8, disco: m.horde ? 6 : PEOPLE.disco }[kind];
  const floor = m.world.groundHeight(r.x, r.z, r.y + 0.3);
  const roof = m.world.ceilingHeight(r.x, r.z, r.y) - 0.5;
  const y = kind === 'hen' ? floor : Math.min(roof, Math.max(r.y, floor + (kind === 'hole' ? 1.3 : 2)));
  begin(m, kind, owner?.id ?? r.owner, r.weapon, { x: r.x, y, z: r.z }, time, spec);
  m.events.push({ type: 'land', player: '', at: { x: r.x, y, z: r.z }, what: kind });
}

/** One step of what goes on by itself. True: it's over. */
export function stepHavoc(m: Match, g: Gadget, owner: Player | null, dt: number): boolean {
  const foes = m.players.filter((q) => prey(m, owner, q));
  /** Rewards work against anybody. */
  const rivals = () => (owner ? m.players.filter((q) => q.alive && q.down <= 0 && q.protectedFor <= 0 && m.enemies(owner, q)) : []);
  const end = () => {
    m.explode({ id: 0, owner: g.owner, weapon: g.weapon!, spec: g.spec!, x: g.x, y: g.y, z: g.z, vx: 0, vy: 0, vz: 0, age: 0, target: null }, owner);
    return true;
  };
  g.wait -= dt;
  switch (g.kind) {
    case 'flame':
      if (g.wait <= 0) {
        g.wait = 0.5;
        for (const q of foes) {
          if (Math.hypot(q.x - g.x, q.z - g.z) > FLAME.radius || Math.abs(q.y - g.y) > 1) continue;
          Object.assign(q, { burn: Math.max(q.burn, 2.5), harmBy: g.owner });
          m.damage(owner, q, FLAME.damage, g.weapon!, false, chestAt(q), { x: 0, y: 1, z: 0 }, true);
        }
      }
      return g.left <= 0;
    case 'hole': {
      const R = g.spec!.radius;
      const bite = g.wait <= 0;
      if (bite) g.wait = 0.25;
      for (const q of foes) {
        const c = chestAt(q);
        const l = gap(c, g);
        if (l > R || !m.blastReaches(g, c)) continue;
        if (q.foe && (isBoss(q) || isEgg(q))) q.foe.cold = Math.max(q.foe.cold, 0.3);
        else {
          const [dx, dz] = [g.x - q.x, g.z - q.z];
          const flat = Math.hypot(dx, dz) || 1;
          // Round and round, closer and closer.
          const pull = Math.min(8, 3 + 5 * (1 - l / R)) * Math.min(1, flat / 0.5);
          q.vx = (dx / flat) * pull - (dz / flat) * 2;
          q.vz = (dz / flat) * pull + (dx / flat) * 2;
          q.vy = Math.max(-2, Math.min(3, (g.y - c.y) * 4)) + m.gravity * dt;
          q.grounded = false;
          if (q.foe) Object.assign(q.foe, { toss: 0.25, tossedBy: g.owner });
          else Object.assign(q, { tossed: Math.max(q.tossed, 0.6), tossedBy: g.owner });
        }
        if (bite && l < 1.6) m.damage(owner, q, 14, g.weapon!, false, c, { x: 0, y: 1, z: 0 }, true);
      }
      return g.left <= 0 && end();
    }
    case 'disco':
      g.yaw += dt * 2;
      for (const q of foes) {
        const c = chestAt(q);
        if (gap(c, g) > g.spec!.radius || !m.blastReaches(g, c)) continue;
        if (!q.foe) {
          if (ail(q)) q.dance = Math.max(q.dance, 0.3);
          continue;
        }
        if (isBoss(q)) q.foe.cold = Math.max(q.foe.cold, 0.3);
        else q.foe.dance = Math.max(q.foe.dance, 0.3);
      }
      return g.left <= 0 && end();
    case 'hen': {
      if ((g.think -= dt) <= 0) {
        g.think = 0.4;
        const t = foes.sort((a, b) => gap(a, g) - gap(b, g)).find((q) => Math.abs(q.y - g.y) < 5);
        g.target = t?.id ?? null;
        g.path = t ? (m.prepared.nav.path(g, t, undefined, false, false)?.filter((w) => !w.lift) ?? []) : [];
      }
      const t = m.player(g.target);
      if (g.left <= 0 || (t?.alive && Math.hypot(t.x - g.x, t.z - g.z) < 1 && Math.abs(t.y - g.y) < 1.6)) return end();
      while (g.path[0] && Math.hypot(g.path[0].x - g.x, g.path[0].z - g.z) < 0.25) g.path.shift();
      const to = g.path[0] ?? (t?.alive ? t : null);
      if (to) {
        const [dx, dz] = [to.x - g.x, to.z - g.z];
        const l = Math.hypot(dx, dz) || 1;
        const s = Math.min(l, 6.5 * dt);
        g.yaw = Math.atan2(-dx, -dz);
        const r = m.world.resolve(g.x + (dx / l) * s, g.z + (dz / l) * s, g.y + 0.45, g.y + 0.6, 0.2);
        g.x = r.x;
        g.z = r.z;
      }
      const floor = m.world.groundHeight(g.x, g.z, g.y + 0.5);
      g.y = Math.max(floor, g.y - 9 * dt);
      return false;
    }
    case 'piano': {
      // It follows whoever it's meant for, a bit slower than they run.
      const t = m.player(g.target);
      if (t?.alive && g.left > 0.15) {
        const [dx, dz] = [t.x - g.x, t.z - g.z];
        const l = Math.hypot(dx, dz) || 1;
        const s = Math.min(l, weaponById('pianista').crazy!.power * dt);
        g.x += (dx / l) * s;
        g.z += (dz / l) * s;
        const y = m.world.groundHeight(g.x, g.z, t.y + 0.3);
        if (y > -Infinity) g.y = y;
      }
      if (g.left > 0) return false;
      g.y += 0.5;
      return end();
    }
    case 'portal':
      return g.left <= 0;
    case 'den':
      return !owner?.ride;
    case 'acid':
      if (g.wait <= 0) {
        g.wait = 0.5;
        for (const q of m.players) {
          if (q.foe || q.decoyOf || !q.alive || q.down > 0 || Math.hypot(q.x - g.x, q.z - g.z) > ACID.radius || Math.abs(q.y - g.y) > 0.5) continue;
          m.damage(owner, q, ACID.damage, 'acid', false, chestAt(q), { x: 0, y: 1, z: 0 });
          Object.assign(q, { poison: Math.max(q.poison, 1.2), harmBy: g.owner });
        }
      }
      return g.left <= 0;
    case 'smoke':
      return g.left <= 0;
    case 'mine':
      if (g.wait <= 0 && rivals().some((q) => Math.hypot(q.x - g.x, q.z - g.z) < MINES.reach && q.y - g.y > -0.6 && q.y - g.y < 1)) return end();
      return g.left <= 0 || !owner;
    case 'tornado': {
      const list = rivals();
      if ((g.think -= dt) <= 0) {
        g.think = 0.5;
        const t = list.sort((a, b) => gap(a, g) - gap(b, g))[0];
        g.target = t?.id ?? null;
        g.path = t ? (m.prepared.nav.path(g, t, undefined, false, false)?.filter((w) => !w.lift) ?? []) : [];
      }
      while (g.path[0] && Math.hypot(g.path[0].x - g.x, g.path[0].z - g.z) < 0.25) g.path.shift();
      const to = g.path[0] ?? m.player(g.target);
      if (to) {
        const [dx, dz] = [to.x - g.x, to.z - g.z];
        const l = Math.hypot(dx, dz) || 1;
        const s = Math.min(l, TORNADO.speed * dt);
        // What people put up doesn't stop it.
        const r = m.world.resolve(g.x + (dx / l) * s, g.z + (dz / l) * s, g.y + 0.45, g.y + 1.4, 0.25, false, (b) => m.walls.some((w) => w.box === b));
        g.x = r.x;
        g.z = r.z;
      }
      g.y = Math.max(m.world.groundHeight(g.x, g.z, g.y + 0.5), g.y - 9 * dt);
      g.yaw += dt * 9;
      const bite = g.wait <= 0;
      if (bite) g.wait = 0.25;
      for (const q of list) {
        const [dx, dz] = [g.x - q.x, g.z - q.z];
        const l = Math.hypot(dx, dz) || 1e-3;
        if (l > TORNADO.radius || q.y - g.y > 3.2 || q.y - g.y < -1 || !m.blastReaches({ x: g.x, y: g.y + 1, z: g.z }, chestAt(q))) continue;
        if (q.foe && (isBoss(q) || isEgg(q))) q.foe.cold = Math.max(q.foe.cold, 0.3);
        else {
          // Round and round, up to the top, and there it lets go.
          q.vx = (dx / l) * 3 - (dz / l) * 5;
          q.vz = (dz / l) * 3 + (dx / l) * 5;
          q.vy = q.y - g.y < 2.6 ? 4.5 : Math.min(q.vy, 1);
          q.grounded = false;
          if (q.foe) Object.assign(q.foe, { toss: 0.25, tossedBy: g.owner });
        }
        if (bite) m.damage(owner, q, TORNADO.damage, 'tornado', false, chestAt(q), { x: 0, y: 1, z: 0 }, true);
      }
      return g.left <= 0 || !owner;
    }
    default:
      return true;
  }
}

const VAMPIRE = 0.05;
/** The crazy mods act on whoever has just been hurt. */
export function touched(m: Match, by: Player, q: Player, dmg: number, weapon: string, killed: boolean, max: number) {
  const mods = by.weapons.find((w) => w.id === weapon)?.mods;
  if (!mods?.length || !q.foe) return;
  if (mods.includes('ember')) Object.assign(q, { burn: Math.max(q.burn, 3), harmBy: by.id });
  if (mods.includes('venom')) Object.assign(q, { poison: Math.max(q.poison, 5), harmBy: by.id });
  if (mods.includes('frost')) q.foe.cold = Math.max(q.foe.cold, 1.5);
  if (mods.includes('vampire') && by.alive && by.down <= 0) by.health = Math.min(max, by.health + Math.min(12, dmg * VAMPIRE));
  if (killed && mods.includes('pinata') && m.rng.next() < 1 / 3) burstAt(m, by, 'confetti', chestAt(q), 2.8, 75);
}

/** An explosion that doesn't hurt people. */
export function burstAt(m: Match, by: Player | null, weapon: string, at: Vec3, radius: number, damage: number) {
  m.explode({ id: 0, owner: by?.id ?? '', weapon, spec: { speed: 0, gravity: 0, radius, damage, life: 0, safe: true }, x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, age: 0, target: null }, by);
}
