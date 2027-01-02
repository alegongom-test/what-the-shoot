import { burstAt, toss } from './havoc';
import { chestAt, idleInput, type Carried, type Match, type Player } from './match';
import { permitted } from './mods';
import { weaponById } from './weapons';
import type { Vec3 } from './world';

/** What comes in the box of reinforcements: something to drive for a while, or two people to help. */
export type RideKind = 'drone' | 'tank' | 'heli' | 'jeep';
export type Gift = 'drone' | 'tank' | 'squad';
export interface Aid extends Vec3 {
  gift: Gift;
}
/** `squad`: hired helpers there may be at once; `each`: how many come each time. */
export const AID = { chance: 0.35, from: 3, reach: 1.9, squad: 4, each: 2 };
export const GIFTS: { id: Gift; name: string; description: string; price: number }[] = [
  { id: 'drone', name: 'Dron de combate', description: 'Lo pilotas tú durante 40 segundos: sube con saltar y baja con agacharte.', price: 2500 },
  { id: 'tank', name: 'Minitanque', description: 'Lo conduces durante 45 segundos: cañón, ametralladora y a atropellar.', price: 2000 },
  { id: 'squad', name: 'Refuerzos', description: 'Dos soldados luchan contigo hasta que caigan. Como mucho, cuatro a la vez.', price: 5000 },
];
export const giftById = (id: string) => GIFTS.find((g) => g.id === id);
/** What the cheapest of those that aren't locked costs. */
export const leastGift = (locked?: ReadonlySet<string>) => Math.min(...GIFTS.filter((g) => !locked?.has(g.id)).map((g) => g.price));

/** `size`: how tall it is next to a person. The order matters for the network. */
export const RIDES = {
  drone: { time: 40, health: 150, speed: 8, climb: 4, roof: 5, size: 0.28, weapons: ['drone-gun'] },
  tank: { time: 45, health: 600, speed: 5.6, climb: 0, roof: 0, size: 0.62, weapons: ['tank-cannon', 'tank-gun'] },
  /** (Those of the hunt of the humans: one isn't inside but on them, and doesn't get off. See chase.ts.) */
  heli: { time: 0, health: 400, speed: 11, climb: 5, roof: 0, size: 1, weapons: ['montero'] },
  jeep: { time: 0, health: 400, speed: 10.5, climb: 0, roof: 0, size: 1, weapons: ['montero'] },
} as const;
export const RIDE_KINDS = Object.keys(RIDES) as RideKind[];
export interface Ride {
  kind: RideKind;
  health: number;
  left: number;
  /** Where it's heading, when that isn't where one looks. */
  yaw: number;
  /** Where one was, and what one was carrying. */
  home: Vec3 & { yaw: number };
  kept: { weapons: Carried[]; current: number };
}

/** Somebody gets into the box and starts driving what comes out of it. */
export function mount(m: Match, p: Player, kind: RideKind, box: Vec3) {
  if (p.ride) return;
  const r = RIDES[kind];
  p.ride = { kind, health: r.health, left: r.time, yaw: p.yaw, home: { x: p.x, y: p.y, z: p.z, yaw: p.yaw }, kept: { weapons: p.weapons, current: p.current } };
  Object.assign(p, { size: r.size, crouch: 0, vx: 0, vy: 0, vz: 0, current: 0, burn: 0, poison: 0, slow: 0, blind: 0, ads: 0, reloading: 0, throwing: 0, knife: 0, burst: 0, bloom: 0, cooldown: 0, mending: 0, swapping: 0.5, sprinting: false });
  p.weapons = r.weapons.map((id) => m.fresh(p, id));
  if (kind === 'drone') p.y = Math.min(p.y + 1.2, m.world.ceilingHeight(p.x, p.z, p.y + 0.9) - 0.6);
  m.gadgets.push({ id: m.newId(), kind: 'den', owner: p.id, x: box.x, y: box.y, z: box.z, yaw: 0, health: 1, left: r.time, wait: 0, think: 0, target: null, path: [] });
  m.events.push({ type: 'ride', player: p.id, kind, on: true, at: { x: p.x, y: p.y + 0.4, z: p.z } });
}

/** Back in one's own body. `broken`: what one was driving bursts. */
export function dismount(m: Match, p: Player, broken: boolean) {
  const { ride } = p;
  if (!ride) return;
  const at = chestAt(p);
  p.ride = null;
  Object.assign(p, { ...ride.home, vx: 0, vy: 0, vz: 0, size: 1, crouch: 0, grounded: true, weapons: ride.kept.weapons, current: ride.kept.current, ads: 0, reloading: 0, burst: 0, bloom: 0, cooldown: 0, swapping: 0.45, protectedFor: 2, burn: 0, poison: 0, slow: 0 });
  if (p.input) p.input = { ...idleInput(), yaw: p.yaw, use: p.input.use };
  m.events.push({ type: 'ride', player: p.id, kind: ride.kind, on: false, at });
  if (broken) burstAt(m, p, 'scrap', at, 3.2, 130);
}

/** One step at the controls. A client plays it ahead of the server too. */
export function drive(m: Match, p: Player, dt: number) {
  const ride = p.ride!;
  if (!m.replica) {
    if ((p.input.use && !p.prevUse) || (ride.left -= dt) <= 0) return dismount(m, p, false);
  }
  p.input = { ...p.input, sprint: false, grenade: false, knife: false, power: false };
  if (ride.kind === 'drone') hover(m, p, dt);
  else {
    p.input = { ...p.input, jump: false, crouch: false };
    m.roll(p, dt);
    if (!m.replica) runOver(m, p);
  }
}

/** Whether there's somewhere to walk under a point: it's not for leaving the map. */
function overGround(m: Match, x: number, z: number, y: number) {
  const g = m.world.groundHeight(x, z, y + 0.1);
  if (g === -Infinity || m.shut({ x, y: g + 0.1, z })) return false;
  // (Or under what's under it: the top of a container, a roof…)
  return [0, 1.3, 2.6, 3.9].some((down) => m.prepared.nav.nearest({ x, y: g - down, z }, 1.6) >= 0);
}

function hover(m: Match, p: Player, dt: number) {
  const { world } = m;
  const r = RIDES.drone;
  const i = p.input;
  p.yaw = i.yaw;
  p.pitch = Math.max(-1.5, Math.min(1.5, i.pitch));
  p.grounded = true;
  p.crouch = 0;
  const l = Math.max(1, Math.hypot(i.forward, i.right));
  const [sin, cos] = [Math.sin(p.yaw), Math.cos(p.yaw)];
  const [f, s] = [(i.forward / l) * r.speed, (i.right / l) * r.speed];
  const k = 1 - Math.exp(-dt * 5);
  p.vx += (-sin * f + cos * s - p.vx) * k;
  p.vz += (-cos * f - sin * s - p.vz) * k;
  p.vy += (((i.jump ? 1 : 0) - (i.crouch ? 1 : 0)) * r.climb - p.vy) * (1 - Math.exp(-dt * 8));
  const [x0, z0] = [p.x, p.z];
  const n = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vz) * dt) / 0.1));
  for (let k = 0; k < n; k++) {
    const [x, z] = [p.x + (p.vx * dt) / n, p.z + (p.vz * dt) / n];
    const q = world.resolve(x, z, p.y + 0.02, p.y + 0.5);
    if (Math.hypot(q.x - x, q.z - z) > 0.25) break;
    [p.x, p.z] = [q.x, q.z];
  }
  if (!overGround(m, p.x, p.z, p.y) && overGround(m, x0, z0, p.y)) {
    [p.x, p.z] = [x0, z0];
    p.vx = p.vz = 0;
  }
  const floor = world.groundHeight(p.x, p.z, p.y + 0.3);
  const top = Math.min(world.ceilingHeight(p.x, p.z, p.y + 0.3) - 0.55, floor + r.roof);
  const y = p.y + p.vy * dt;
  // Over the edge of something high it comes down little by little.
  p.y = Math.max(floor + 0.25, y > top ? Math.max(top, Math.min(p.y, p.y - 3 * dt)) : y);
}

/** Whoever is in the way of the tracks. */
function runOver(m: Match, p: Player) {
  const v = Math.hypot(p.vx, p.vz);
  if (v < 2) return;
  const dir = { x: p.vx / v, y: 0, z: p.vz / v };
  for (const q of [...m.players]) {
    if (!q.alive || !m.enemies(p, q) || q.protectedFor > 0 || Math.abs(q.y - p.y) > 1) continue;
    const [dx, dz] = [q.x - p.x, q.z - p.z];
    const l = Math.hypot(dx, dz) || 1;
    if (l > 1.05 || (dx * dir.x + dz * dir.z) / l < 0.2 || (q.foe && q.foe.toss > 0) || (q.hurts.get(p.id)?.at ?? -9) > m.time - 0.4) continue;
    toss(q, dir, 8, 4, p, 0.8);
    m.damage(p, q, 70, 'tracks', false, chestAt(q), dir, true);
  }
}

// ---------- hired helpers ----------
const RANKS = ['Cabo Roca', 'Cabo Luna', 'Cabo Vidal', 'Cabo Rey', 'Cabo Soto', 'Cabo Mora', 'Cabo Prado', 'Cabo Vega'];
/** Their ids start like this: with it a client knows who they are without being told. */
export const HIRED = '+';
export const hiredName = (id: string) => RANKS[(Number(id.slice(1)) - 1) % RANKS.length] ?? 'Refuerzo';
const TOOLS = ['rifle', 'lmg', 'shotgun', 'martinete'];

/** Two more, next to whoever asked for them. They fight until they fall, and then they're gone. */
export function hire(m: Match, by: Player) {
  const { nav } = m.prepared;
  for (let k = 0; k < AID.each && m.hired.length < AID.squad; k++) {
    const p = m.enlist(`${HIRED}${m.nextHired++}`);
    const a = by.yaw + (k ? 1 : -1) * 1.3;
    const n = nav.nearest({ x: by.x - Math.sin(a) * 1.6, y: by.y, z: by.z - Math.cos(a) * 1.6 }, 1.5);
    const at = n >= 0 && nav.straight(by, nav.nodes[n]!) ? nav.nodes[n]! : by;
    Object.assign(p, { x: at.x, y: at.y, z: at.z, yaw: by.yaw, base: 200, health: 200, armor: 50 });
    p.weapons = [TOOLS[Math.floor(m.rng.next() * TOOLS.length)]!, 'pistol'].map((id) => ({ ...m.fresh(p, permitted(id, m.locked)), reserve: 9999 }));
    p.current = 0;
    p.bot!.reset();
    m.events.push({ type: 'poof', at: chestAt(p) });
  }
}
export const isVehicle = (weapon: string) => !!weaponById(weapon).vehicle;
