import type { Match } from './match';
import { slideThing, wrapAngle, type Thing } from './things';
import { BODY_RADIUS, type BoxCollider, type Vec3, type World } from './world';

/**
 * Things on wheels: carts, prams, office chairs. They stop nobody: whoever walks into one takes it
 * along or, if it can't move, walks through it, never slower: in online play that would be a
 * correction for whoever sees it a little late. So paths never change, neither for bots nor for the
 * undead. Bullets do hit them, wherever they are. The server moves them; its clients get where they
 * are now, as rows of whole numbers.
 */
export interface Roller {
  /** Position in `World.rollers`. */
  index: number;
  thing: Thing;
  /** Its boxes, with their place around it when it's not turned. */
  boxes: { box: BoxCollider; x: number; z: number; ux: number; uz: number }[];
  home: Vec3 & { yaw: number };
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  spin: number;
  /** 1: as light as an office chair. */
  mass: number;
}
/** index, x, y, z (cm) and yaw (mrad). */
export type RollRow = [number, number, number, number, number];

/** How fast they stop, how fast one can send them away, and highest step they get over. */
const ROLL = { drag: 1.5, turn: 2.6, most: 7.5, step: 0.12, bounce: 0.3 } as const;

export function findRollers(world: World, wheels: (kind: string) => number | undefined): Roller[] {
  const out: Roller[] = [];
  for (const thing of world.things) {
    const mass = wheels(thing.kind);
    if (!mass) continue;
    const { x, y, z, yaw } = thing;
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const boxes = world.boxes.filter((b) => b.item === thing.index).map((box) => {
      const [dx, dz] = [box.cx - x, box.cz - z];
      return { box, x: dx * c - dz * s, z: dx * s + dz * c, ux: box.ux * c - box.uz * s, uz: box.ux * s + box.uz * c };
    });
    out.push({ index: out.length, thing, boxes, home: { x, y, z, yaw }, x, y, z, yaw, vx: 0, vz: 0, spin: 0, mass });
  }
  return out;
}

/** Puts one somewhere, with everything that bullets hit. */
export function placeRoller(world: World, r: Roller, x: number, y: number, z: number, yaw: number) {
  const dy = y - r.y;
  Object.assign(r, { x, y, z, yaw });
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  for (const b of r.boxes) {
    b.box.cx = x + b.x * c + b.z * s;
    b.box.cz = z - b.x * s + b.z * c;
    b.box.ux = b.ux * c + b.uz * s;
    b.box.uz = -b.ux * s + b.uz * c;
    b.box.y0 += dy;
    b.box.y1 += dy;
  }
  const piece = world.breaks?.pieceOf(r.boxes[0]?.box, r);
  if (piece) Object.assign(piece.at, { x, y: y + r.thing.h / 2, z });
}

export const packRoller = (r: Roller): RollRow => [r.index, Math.round(r.x * 100), Math.round(r.y * 100), Math.round(r.z * 100), Math.round(r.yaw * 1000)];
export function applyRoll(world: World, [i, x, y, z, yaw]: RollRow) {
  const r = world.rollers[i];
  if (r) placeRoller(world, r, x / 100, y / 100, z / 100, yaw / 1000);
}
/** Those that aren't where the map puts them, for whoever comes in halfway. */
export const strayed = (world: World): RollRow[] => (world.rolling ? world.rollers.filter((r) => Math.hypot(r.x - r.home.x, r.z - r.home.z) > 0.005 || Math.abs(r.yaw - r.home.yaw) > 0.005).map(packRoller) : []);

/** The way out of one for a point around it, how deep in it a body there is, and the closest point of it. */
function touch(r: Roller, x: number, z: number, radius: number): { nx: number; nz: number; deep: number; cx: number; cz: number } | null {
  const [c, s] = [Math.cos(r.yaw), Math.sin(r.yaw)];
  const [dx, dz] = [x - r.x, z - r.z];
  const [lx, lz] = [dx * c - dz * s, dx * s + dz * c];
  const [hw, hd] = [r.thing.w / 2, r.thing.d / 2];
  const [qx, qz] = [Math.max(-hw, Math.min(hw, lx)), Math.max(-hd, Math.min(hd, lz))];
  let [nx, nz] = [lx - qx, lz - qz];
  const d = Math.hypot(nx, nz);
  if (d >= radius) return null;
  let deep = radius - d;
  if (d < 1e-6) {
    // Right inside: by the closest side.
    const [ox, oz] = [hw - Math.abs(lx), hd - Math.abs(lz)];
    [nx, nz] = ox < oz ? [Math.sign(lx) || 1, 0] : [0, Math.sign(lz) || 1];
    deep = radius + Math.min(ox, oz);
  } else {
    nx /= d;
    nz /= d;
  }
  return { nx: nx * c + nz * s, nz: -nx * s + nz * c, deep, cx: r.x + qx * c + qz * s, cz: r.z - qx * s + qz * c };
}

/** A push at a point: it moves and, off its middle, turns. */
export function shove(r: Roller, at: { x: number; z: number }, ix: number, iz: number) {
  r.vx += ix / r.mass;
  r.vz += iz / r.mass;
  const size = (r.thing.w ** 2 + r.thing.d ** 2) / 6;
  r.spin += (((at.z - r.z) * ix - (at.x - r.x) * iz) / r.mass / size) * 0.35;
  r.spin = Math.max(-4, Math.min(4, r.spin));
  const v = Math.hypot(r.vx, r.vz);
  if (v > ROLL.most) {
    r.vx *= ROLL.most / v;
    r.vz *= ROLL.most / v;
  }
}
/** A blast sends off those around. */
export function blowRollers(m: Match, at: Vec3, radius: number, much: number) {
  if (!m.world.rolling) return;
  for (const r of m.world.rollers) {
    const mid = { x: r.x, y: r.y + r.thing.h / 2, z: r.z };
    const [dx, dy, dz] = [mid.x - at.x, mid.y - at.y, mid.z - at.z];
    const d = Math.hypot(dx, dy, dz);
    if (d > radius || d < 1e-3) continue;
    // Something in between shelters it, but it doesn't shelter itself.
    if (m.world.raycast(at, { x: dx / d, y: dy / d, z: dz / d }, d, 'shot', (b) => !!b.loose || !!b.pane || b.item === r.thing.index)) continue;
    const flat = Math.hypot(dx, dz) || 1;
    const k = much * (1 - d / radius);
    shove(r, { x: at.x, z: at.z }, (dx / flat) * k, (dz / flat) * k);
  }
}

/** One step of them all. Returns those that have moved. */
export function stepRollers(m: Match, dt: number): Roller[] {
  const { world } = m;
  if (!world.rolling) return [];
  const moved: Roller[] = [];
  for (const r of world.rollers) {
    const reach = Math.hypot(r.thing.w, r.thing.d) / 2 + 0.6;
    for (const p of m.players) {
      if (!p.alive || p.foe?.aloft || Math.abs(p.x - r.x) > reach || Math.abs(p.z - r.z) > reach || p.y > r.y + r.thing.h - 0.1 || p.y < r.y - 1) continue;
      const t = touch(r, p.x, p.z, BODY_RADIUS + 0.04);
      if (!t) continue;
      // As fast as whoever pushes and, if they're one inside the other, out of the way little by little.
      const want = Math.max(-(p.vx * t.nx + p.vz * t.nz) * 1.08, Math.min(1.2, t.deep * 4));
      const has = -(r.vx * t.nx + r.vz * t.nz);
      if (want <= has) continue;
      const k = (want - has) * Math.min(1, (dt * 22) / r.mass) * r.mass;
      shove(r, { x: t.cx, z: t.cz }, -t.nx * k, -t.nz * k);
    }
    for (const o of world.rollers) {
      if (o.index <= r.index || Math.abs(o.x - r.x) > 1.6 || Math.abs(o.z - r.z) > 1.6 || Math.abs(o.y - r.y) > 1) continue;
      const small = Math.min(o.thing.w, o.thing.d) / 2;
      const t = touch(r, o.x, o.z, small);
      if (!t) continue;
      const near = (r.vx - o.vx) * t.nx + (r.vz - o.vz) * t.nz;
      const k = (Math.max(0, near) * 0.6 + Math.min(0.5, t.deep) * 0.8) * Math.min(r.mass, o.mass);
      if (k < 0.01) continue;
      shove(o, { x: t.cx, z: t.cz }, t.nx * k, t.nz * k);
      shove(r, { x: t.cx, z: t.cz }, -t.nx * k, -t.nz * k);
    }
    if (roll(world, r, dt)) moved.push(r);
  }
  return moved;
}

function roll(world: World, r: Roller, dt: number): boolean {
  const drag = Math.exp(-dt * (world.depth(r) > 0.1 ? 6 : ROLL.drag));
  r.vx *= drag;
  r.vz *= drag;
  r.spin *= Math.exp(-dt * ROLL.turn);
  if (Math.hypot(r.vx, r.vz) < 0.04 && Math.abs(r.spin) < 0.06) {
    r.vx = r.vz = r.spin = 0;
    return false;
  }
  const [x, z] = [r.x + r.vx * dt, r.z + r.vz * dt];
  let yaw = wrapAngle(r.yaw + r.spin * dt);
  let s = slideThing(world, r.thing, x, z, r.y, yaw, ROLL.step);
  if (!s.free && yaw !== r.yaw) {
    // No room to turn.
    r.spin = 0;
    yaw = r.yaw;
    s = slideThing(world, r.thing, x, z, r.y, yaw, ROLL.step);
  }
  const g = s.free ? world.groundHeight(s.x, s.z, r.y + ROLL.step, 0.12, true) : -Infinity;
  // Up a kerb, down a step or into a wall it doesn't go.
  if (!s.free || Math.abs(g - r.y) > ROLL.step || Math.hypot(s.x - x, s.z - z) > 0.3) {
    r.vx *= -ROLL.bounce;
    r.vz *= -ROLL.bounce;
    r.spin *= 0.5;
    return false;
  }
  const [bx, bz] = [s.x - x, s.z - z];
  const b = Math.hypot(bx, bz);
  if (b > 1e-4) {
    const into = (r.vx * bx + r.vz * bz) / b;
    if (into < 0) {
      r.vx -= (bx / b) * into * (1 + ROLL.bounce);
      r.vz -= (bz / b) * into * (1 + ROLL.bounce);
    }
  }
  placeRoller(world, r, s.x, g, s.z, yaw);
  return true;
}
