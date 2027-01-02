import {
  allLevelViews,
  BRIDGE,
  catalogById,
  furnitureObb,
  groundOf,
  isLow,
  isOutdoor,
  isStraightStair,
  openAbove,
  roomAt,
  levelStairs,
  levelVoids,
  listLevels,
  nodeMap,
  SLAB_THICKNESS,
  stairRing,
  stairUp,
  glassPanels,
  isGlassWall,
  wallKindInfo,
  wallLength,
  wallPieces,
  wallPoint,
  wallTangent,
  type FurnitureItem,
  type Ground,
  type PlanContent,
  type Ring,
  type Vec2,
} from '@wts/core';
import { liftRing, type BorderKind, type Lift as LiftSpec } from '@wts/maps';
import { buildBorder, type Border } from './border';
import { Breaks } from './breaks';
import { CABIN, Lift } from './lifts';
import hitboxes from './hitboxes.json';
import { findRollers, placeRoller, type Roller } from './rolls';
import { canHide, type Part, type Thing } from './things';

/**
 * Collision world of a map in 3D. Coordinates are those of the renderer: x right, y up,
 * z = -plan y; metres. Built from the plan alone (no graphics), so it also runs on a server.
 *
 * - Boxes: walls around their openings, window panes, furniture (one box to bump into and, for
 *   bullets, one per part of the model: you can shoot under a table).
 * - Slabs: floors of upper levels and ceilings, with the stairwells cut out.
 * - Ramps: straight flights of stairs.
 * - The ground: flat, but for its hollows and mounds.
 * - The natural bank that closes the map (see border.ts).
 */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Surface = 'wall' | 'wood' | 'metal' | 'glass' | 'soft' | 'ground' | 'water';

export interface BoxCollider {
  cx: number;
  cz: number;
  hx: number;
  hz: number;
  /** Direction of the box's local x axis in the xz plane. */
  ux: number;
  uz: number;
  y0: number;
  y1: number;
  /** Bounding radius in plan. */
  r: number;
  /** Stops walkers / bullets / sight. */
  move: boolean;
  shot: boolean;
  see: boolean;
  surface: Surface;
  /** Bullets go through, but grenades bounce off it. */
  bounces?: boolean;
  /** Window pane, curtain or glass screen: id of the opening, the piece of furniture or the stretch of wall. Breaks when hit. */
  pane?: string;
  /** Loose object: furniture id. Bullets go through and knock it. */
  loose?: string;
  /** Position in `things` of the object it belongs to. */
  item?: number;
  /** A whole piece of furniture for people; whoever is the size of an object bumps into its parts instead. */
  coarse?: boolean;
  /** A floor, however thin, in something one can get into. */
  deck?: boolean;
  gone?: boolean;
  /** Part of a wall that may get holes: height of its floor, and whether it looks outside. */
  wall?: { floor: number; outer: boolean };
  /** Its grid in `Breaks.panels`. */
  panel?: number;
  /** Fence or railing: the wall of the plan it comes from, the stretch of it (metres along) and where the middle of the box falls. */
  fence?: { edge: string; level: number; from: number; to: number; origin: number; top: number; wood: boolean };
  /** What closes a door to pay for, or a window next to a closed room (see gates.ts). */
  shutter?: boolean;
  /** Low enough to jump over, and leading nowhere one shouldn't get to (see `Nav.judge`). */
  vault?: boolean;
}

export interface Slab {
  ring: Vec2[];
  cuts: Vec2[][];
  y0: number;
  y1: number;
  /** Top ceiling: nobody is meant to walk on it. */
  roof: boolean;
  /** Floor of the building it holds up, from 1, and whether it's that floor or the ceiling right under it. */
  deck?: number;
  floor?: boolean;
  /** Its grid in `Breaks.panels`. */
  panel?: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Ramp {
  /** Centre of the foot edge and horizontal direction up the stairs. */
  x: number;
  z: number;
  ux: number;
  uz: number;
  len: number;
  hw: number;
  y0: number;
  y1: number;
}

/** Something climbed by its front, up to `y1`. */
export interface Ladder {
  /** Middle of its front, and the way out of it. */
  x: number;
  z: number;
  nx: number;
  nz: number;
  hw: number;
  y0: number;
  y1: number;
  /** From its front to its back. */
  deep: number;
}
/** How far from a ladder one can hold on to it. */
const GRASP = 0.75;

export interface RayHit {
  t: number;
  n: Vec3;
  surface: Surface;
  box?: BoxCollider;
  /** Grid of the wall or floor it hits, if it can get holes. */
  panel?: number;
}

export const BODY_RADIUS = 0.28;
export const STEP = 0.42;
/** Highest fence one can jump over. */
export const VAULT = 1.45;
/** Through the water: how deep it has to be to slow somebody down, how much, what a metre of it costs on top, and what it leaves of the damage of a fall. */
export const WADE = { from: 0.18, slow: 0.7, toil: 0.4, fall: 0.3 } as const;
const CELL = 2;
/** Highest thing one can stand on in a sealed map, and how far up what closes it goes. */
const PERCH = 1.6;
const SKY = 60;

type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };

/** Plan ring → xz ring. */
const toXZ = (r: Ring): Vec2[] => r.map((p) => [p[0], -p[1]]);

/** Depth of the sea, from the ground floor. */
const SEABED = -4;
interface Shore extends Bounds {
  ring: Vec2[];
}
const shore = (ring: Vec2[]): Shore => {
  const [xs, zs] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  return { ring, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
};

function inRing(x: number, z: number, ring: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]!;
    const [xj, zj] = ring[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Built with mitred corners; garden walls and fences just end. */
const MITRED = new Set(['wall', 'parapet']);
/** Kinds of low wall that break as pieces: garden walls of brick or stone and hedges don't. */
const FRAIL = new Set(['railing', 'glass', 'fence', 'picket', 'mesh']);
const METALLIC = new Set([
  'fridge', 'oven', 'dishwasher', 'washer', 'dryer', 'boiler', 'radiator', 'hood', 'metal-shelf', 'filing-cabinet', 'car', 'barrel', 'container',
  'dumpster', 'generator', 'pipes', 'locker', 'vending-machine', 'bbq', 'spiral-stairs', 'towel-radiator', 'air-conditioner', 'desktop-pc', 'bicycle',
  'motorbike', 'moped', 'street-lamp', 'hand-truck', 'wheelbarrow', 'anchor', 'bollard', 'shopping-cart', 'shelf-cart', 'photocopier', 'arcade', 'ticket-machine', 'luggage-cart', 'ammo-box', 'radio-set',
  'cannon', 'cannonballs', 'armour', 'torpedo', 'periscope', 'oxygen-tanks', 'wall-ladder',
  'rails', 'flat-wagon', 'tank-wagon', 'locomotive', 'buffer-stop', 'rail-signal', 'swings', 'climbing-frame', 'merry-go-round', 'drinking-fountain', 'litter-bin', 'statue', 'park-gate', 'anvil',
  'plane-cabin', 'plane-nose', 'plane-tail', 'plane-wing', 'plane-engine', 'airstair', 'tow-tug', 'fuel-truck', 'tool-cart', 'spare-engine', 'slide',
  'tractor', 'car-wreck', 'scrap-heap', 'excavator', 'gas-canopy', 'gas-pump',
]);
/** Stone: it sounds and chips like a wall. */
const STONY = new Set(['rock-small', 'rock', 'boulder', 'fountain', 'stone-bridge', 'ramp', 'well', 'bandstand', 'pergola', 'forge', 'gable-roof', 'ping-pong', 'rock-shelter']);
const CLOTH = new Set(['sofa', 'sofa-chaise', 'armchair', 'bed-double', 'bed-single', 'outdoor-sofa', 'lounger', 'sandbags', 'cushions', 'bunk-bed', 'crib', 'hay-bale', 'pram', 'rope-coil', 'camp-tent', 'space-suit', 'tyre-stack']);
const surfaceOf = (id: string): Surface => (METALLIC.has(id) ? 'metal' : CLOTH.has(id) ? 'soft' : STONY.has(id) ? 'wall' : 'wood');

export class World {
  readonly boxes: BoxCollider[] = [];
  readonly slabs: Slab[] = [];
  readonly ramps: Ramp[] = [];
  readonly ladders: Ladder[] = [];
  /** Whether it has glass that doesn't break. */
  private armoured = false;
  readonly lifts: Lift[];
  /** Low railings, with the height they're drawn at (see `guard`). */
  guarded = false;
  readonly rails: { box: BoxCollider; top: number; floor: number }[] = [];
  /** Every piece of furniture, as a body. */
  readonly things: Thing[] = [];
  /** Playable rectangle (nobody leaves it). */
  bounds: Bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
  private grid = new Map<number, BoxCollider[]>();
  /** The same for bodies the size of an object. */
  private fine = new Map<number, BoxCollider[]>();
  /** Boxes that stop bullets or sight, for ray casts. */
  private solid: BoxCollider[] = [];

  /** With the sea around, what isn't under it. */
  private land: Shore[] = [];
  readonly border: Border | null;
  /** Hollows and mounds; null: it's all flat. */
  readonly ground: Ground | null;

  constructor(
    readonly plan: PlanContent,
    border: BorderKind = 'hills',
    lifts: readonly LiftSpec[] = [],
    /** Nobody gets over the outer wall, up to a roof or onto anything the undead can't reach (see `lid`). */
    readonly sealed = false,
    /** Height of the sea all around, or null. */
    readonly sea: number | null = null,
  ) {
    this.ground = groundOf(plan);
    if (sea !== null) this.land = [...plan.rooms.map((r) => r.polygon), ...lifts.map(liftRing)].map((ring) => shore(ring.map(([x, y]): Vec2 => [x, -y])));
    const stairsByLevel = allLevelViews(plan);
    const levels = listLevels(plan);
    stairsByLevel.forEach(({ info, content }, i) => {
      const above = stairsByLevel[i + 1]?.content;
      this.addWalls(content, info.elevation, i);
      if (sealed) this.lid(content, above, info.elevation, i);
      const stairs = levelStairs(plan, info.id);
      const voids = levelVoids(plan, info.id);
      const leaving = new Set(stairs.leaving.map((f) => f.id));
      for (const f of content.furniture) this.addFurniture(f, info.elevation, leaving.has(f.id), sealed ? (roomAt(above?.rooms ?? [], [f.position[0], f.position[1]]) ? info.elevation + content.settings.wallHeight : SKY) : 0);
      const top = info.elevation + content.settings.wallHeight;
      // Floors above the ground, and ceilings.
      if (i > 0) for (const r of content.rooms) if (r.kind !== 'void' || !voids.own.length) this.addSlab(r.polygon, [...stairs.arriving.map(stairRing), ...voids.own], info.elevation - SLAB_THICKNESS, info.elevation, false, i, true);
      if (content.settings.ceiling)
        for (const r of content.rooms) {
          if (openAbove(content, r)) continue;
          const y = info.elevation + (r.ceilingHeight ?? content.settings.wallHeight);
          // A lower ceiling is a roof one can stand on (as thin as it's drawn).
          if (isLow(content, r)) this.addSlab(r.polygon, [], y, y + 0.01, true);
          else this.addSlab(r.polygon, [...stairs.leaving.map(stairRing), ...voids.above], y, levels[i + 1] ? Math.max(y + 0.05, top + SLAB_THICKNESS) : y + 0.12, !levels[i + 1], levels[i + 1] ? i + 1 : undefined);
        }
      for (const f of stairs.arriving) this.addStairRails(f, info.elevation);
    });
    this.lifts = lifts.map((l) => new Lift(l, levels.map((x) => x.elevation)));
    for (const l of this.lifts) this.boxes.push(...l.boxes);
    this.fitBounds();
    this.border = buildBorder(plan, border, lifts.flatMap(liftRing));
    if (this.border) this.addBorder(this.border);
    for (const b of this.boxes) {
      if (b.shot || b.see || b.bounces) this.solid.push(b);
      this.index(b);
    }
  }

  // ---------- construction ----------
  private box(b: Omit<BoxCollider, 'r'>) {
    if (b.y1 - b.y0 < 1e-3 || b.hx < 1e-4 || b.hz < 1e-4) return;
    this.boxes.push({ ...b, r: Math.hypot(b.hx, b.hz) });
  }

  private segment(a: Vec2, b: Vec2, half: number, y0: number, y1: number, k: Pick<BoxCollider, 'move' | 'shot' | 'see' | 'surface' | 'pane'>) {
    const dx = b[0] - a[0];
    const dz = -(b[1] - a[1]);
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return;
    this.box({ cx: (a[0] + b[0]) / 2, cz: -(a[1] + b[1]) / 2, hx: len / 2, hz: half, ux: dx / len, uz: dz / len, y0, y1, ...k });
  }

  /**
   * Raises the railings and low fences for bodies, so that nobody gets over them by jumping, or
   * leaves them as they're drawn. Bullets and sight don't notice. Those that only save a detour stay low.
   */
  guard(on: boolean) {
    this.guarded = on;
    for (const { box, top } of this.rails) box.y1 = on && !box.vault ? Math.max(top, box.y0 + 3) : top;
  }
  /** Top of the low fence somebody at `p` would come across going that way (a unit vector), if it's one to jump over. */
  vaultAhead(p: Vec3, ux: number, uz: number): number | null {
    for (let d = 0.2; d < 1.3; d += 0.2) {
      const [x, z] = [p.x + ux * d, p.z + uz * d];
      for (const b of this.near(x, z)) {
        if (!b.vault || b.y1 < p.y + 0.3 || b.y1 > p.y + VAULT + 0.05 || b.y0 > p.y + 1) continue;
        const [dx, dz] = [x - b.cx, z - b.cz];
        if (Math.abs(dx * b.ux + dz * b.uz) <= b.hx + BODY_RADIUS && Math.abs(-dx * b.uz + dz * b.ux) <= b.hz + 0.05) return b.y1;
      }
    }
    return null;
  }

  private addWalls(c: PlanContent, elev: number, level: number) {
    const upper = level > 0;
    const pos = nodeMap(c.walls);
    const meet = new Map<string, { id: string; half: number; dir: Vec2; top: number }[]>();
    for (const e of c.walls.edges) {
      const [a, b] = [pos.get(e.a), pos.get(e.b)];
      if (!a || !b || wallLength(a, b, e.sagitta) < 1e-4) continue;
      const end = wallTangent(a, b, e.sagitta, wallLength(a, b, e.sagitta));
      for (const [n, dir] of [[e.a, wallTangent(a, b, e.sagitta, 0)], [e.b, [-end[0], -end[1]] as Vec2]] as const) meet.set(n, [...(meet.get(n) ?? []), { id: e.id, half: e.thickness / 2, dir, top: MITRED.has(e.kind ?? 'wall') ? (e.height ?? wallKindInfo(e.kind).height ?? c.settings.wallHeight) : 0 }]);
    }
    /** How far a wall goes on past its end, to fill the (more or less square) corner it makes with others as tall. */
    const corner = (node: string, id: string): number => {
      if (c.walls.edges.find((x) => x.id === id)!.sagitta) return 0;
      const all = meet.get(node)!;
      const me = all.find((x) => x.id === id)!;
      return Math.max(0, ...all.filter((x) => x !== me && me.top > 0 && Math.abs(x.top - me.top) < 0.01 && Math.abs(x.dir[0] * me.dir[0] + x.dir[1] * me.dir[1]) < 0.15).map((x) => x.half));
    };
    for (const e of c.walls.edges) {
      const a = pos.get(e.a);
      const b = pos.get(e.b);
      if (!a || !b) continue;
      const len = wallLength(a, b, e.sagitta);
      if (len < 1e-4) continue;
      const kind = e.kind ?? 'wall';
      const half = e.thickness / 2;
      const base = elev - (upper ? SLAB_THICKNESS : 0);
      const top = elev + (e.height ?? wallKindInfo(e.kind).height ?? c.settings.wallHeight);
      // Railings and meshes stop people, not bullets; hedges and reeds hide you but don't protect.
      const open = kind === 'railing' || kind === 'mesh' || kind === 'picket' || kind === 'glass';
      const leafy = kind === 'hedge' || kind === 'reed';
      const k = {
        move: true,
        shot: !open && !leafy,
        see: !open,
        surface: (kind === 'fence' ? 'wood' : 'wall') as Surface,
      };
      if (isGlassWall(kind)) {
        // Each pane on its own; the armoured ones never break.
        const armor = kind === 'armor-glass';
        if (armor) this.armoured = true;
        for (const p of glassPanels(e.id, len, top - elev, c.openings))
          for (const [q0, q1] of wallPieces(a, b, e.sagitta, p.from, p.to)) this.segment(q0, q1, half, elev + p.y0, elev + p.y1, { move: true, shot: true, see: false, surface: 'glass', ...(armor ? {} : { pane: p.id }) });
        continue;
      }
      const side = (s: number) => roomAt(c.rooms, wallPoint(a, b, e.sagitta, len / 2, s * (half + 0.05)));
      const outer = [side(1), side(-1)].some((r) => !r || isOutdoor(r));
      const run = (t0: number, t1: number, y0: number, y1: number, kk: typeof k & { pane?: string } = k, h = half) => {
        if (t1 - t0 < 1e-4 || y1 - y0 < 1e-3) return;
        const from = this.boxes.length;
        const pieces = wallPieces(a, b, e.sagitta, t0, t1);
        pieces.forEach(([p, q], i) => {
          const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
          const u: Vec2 = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
          const s = i === 0 && t0 < 1e-6 && !kk.pane ? corner(e.a, e.id) : 0;
          const f = i === pieces.length - 1 && t1 > len - 1e-6 && !kk.pane ? corner(e.b, e.id) : 0;
          this.segment([p[0] - u[0] * s, p[1] - u[1] * s], [q[0] + u[0] * f, q[1] + u[1] * f], h, y0, y1, kk);
        });
        if (!kk.pane && (kind === 'wall' || kind === 'parapet')) for (const box of this.boxes.slice(from)) box.wall = { floor: elev, outer };
        // (Curved ones are many short pieces: they hold.)
        if (!kk.pane && pieces.length === 1 && this.boxes.length > from && FRAIL.has(kind)) this.boxes[from]!.fence = { edge: e.id, level, from: t0, to: t1, origin: (t0 + t1) / 2, top: y1, wood: kind !== 'railing' && kind !== 'mesh' };
        if (kind !== 'wall' && !kk.pane && y1 - elev > 0.3 && y1 - elev < 1.7) for (const box of this.boxes.slice(from)) this.rails.push({ box, top: y1, floor: elev });
      };
      let cursor = 0;
      const ops = c.openings.filter((o) => o.edgeId === e.id).sort((x, y) => x.offset - y.offset);
      for (const o of ops) {
        const s0 = Math.max(cursor, o.offset - o.width / 2);
        const s1 = Math.min(len, o.offset + o.width / 2);
        if (s1 <= s0) continue;
        run(cursor, s0, base, top);
        const y0 = elev + o.sillHeight;
        const y1 = Math.min(top, y0 + o.height);
        run(s0, s1, base, o.sillHeight > 0.01 || upper ? y0 : base);
        run(s0, s1, y1, top);
        if (o.kind === 'window') run(s0, s1, y0, y1, { move: true, shot: true, see: false, surface: 'glass', pane: o.id }, 0.02);
        cursor = s1;
      }
      run(cursor, len, base, top);
    }
  }

  /**
   * What closes a sealed map, only for bodies: the outer walls go on up to the sky, whatever gaps they have, and so
   * do those of every module with nothing over it, so that its roof is nowhere one can get to.
   */
  private lid(c: PlanContent, above: PlanContent | undefined, elev: number, level: number) {
    const pos = nodeMap(c.walls);
    const only = { move: true, shot: false, see: false, surface: 'metal' as Surface };
    for (const e of c.walls.edges) {
      const [a, b] = [pos.get(e.a), pos.get(e.b)];
      if (!a || !b) continue;
      const len = wallLength(a, b, e.sagitta);
      if (len < 1e-4) continue;
      const half = e.thickness / 2;
      const sides = [1, -1].map((s) => {
        const p = wallPoint(a, b, e.sagitta, len / 2, s * (half + 0.05));
        const room = roomAt(c.rooms, p);
        return { room, roofed: !!room && !isOutdoor(room) && !roomAt(above?.rooms ?? [], p) };
      });
      const shut = level === 0 && sides.some((s) => !s.room);
      if (!shut && !sides.some((s) => s.roofed)) continue;
      const y0 = shut ? -1 : elev + Math.min(e.height ?? Infinity, c.settings.wallHeight);
      for (const [p, q] of wallPieces(a, b, e.sagitta)) {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const [u, v] = [((q[0] - p[0]) / d) * half, ((q[1] - p[1]) / d) * half];
        this.segment([p[0] - u, p[1] - v], [q[0] + u, q[1] + v], half, y0, SKY, only);
      }
    }
  }

  /** `cap`: in sealed maps, how far up whatever is too high to be reached on top goes on. */
  private addFurniture(f: FurnitureItem, elev: number, stairs: boolean, cap: number) {
    const cat = catalogById(f.catalogId);
    const o = furnitureObb(f);
    const y0 = elev + f.position[2];
    const y1 = y0 + f.size.h;
    const ux = Math.cos(f.rotationY);
    const uz = -Math.sin(f.rotationY);
    const at = { cx: o.c[0], cz: -o.c[1], ux, uz };
    const surface = surfaceOf(f.catalogId);
    const frac = cat?.solidFrac ?? 1;
    const flat = f.size.h < 0.05;
    const item = this.things.length;
    const { w, d, h } = f.size;
    const whole = (k = 1): Part[] => [[(-w / 2) * k, (w / 2) * k, 0, h, (-d / 2) * k, (d / 2) * k]];
    const thing: Thing = {
      index: item, id: f.id, kind: f.catalogId, name: cat?.name ?? 'Objeto', x: at.cx, y: y0, z: at.cz, yaw: f.rotationY, w, d, h,
      solid: !cat?.loose && !flat && frac > 0, hides: canHide(f), structure: cat?.fullHeight || cat?.toNextFloor || cat?.sturdy || f.catalogId === 'concrete-barrier', parts: whole(cat?.soft ? Math.max(0.5, frac) : 1),
    };
    this.things.push(thing);
    if (cat?.screen) {
      // It works like a window pane, so it isn't furniture that wears down.
      this.box({ ...at, hx: o.hw, hz: o.hd, y0, y1, move: true, shot: true, see: cat.screen === 'cloth', surface: cat.screen === 'cloth' ? 'soft' : 'glass', pane: f.id });
      return;
    }
    if (cat?.leafy) this.box({ ...at, hx: o.hw * 0.72, hz: o.hd * 0.72, y0, y1: y0 + h * 0.85, move: false, shot: false, see: true, surface: 'soft' });
    if (cat?.ladder) {
      const n = { nx: -uz, nz: ux };
      this.ladders.push({ x: at.cx + (n.nx * d) / 2, z: at.cz + (n.nz * d) / 2, ...n, hw: w / 2, y0, y1, deep: d });
    }
    if (cat?.slope && !cat.toNextFloor) {
      const u = stairUp(f);
      const from = (t: number, len: number, s: 1 | -1, top: number) =>
        this.ramps.push({ x: f.position[0] + u[0] * d * (t - 0.5), z: -(f.position[1] + u[1] * d * (t - 0.5)), ux: u[0] * s, uz: -u[1] * s, len: d * len, hw: w / 2 - (cat.slope === 'bridge' ? 0.12 : 0), y0, y1: y0 + top });
      if (cat.slope === 'ramp') from(0, 1, 1, h);
      else {
        from(0, BRIDGE.ramp, 1, h * BRIDGE.deck);
        from(1, BRIDGE.ramp, -1, h * BRIDGE.deck);
        const body = { ...at, move: true, shot: false, see: false, surface, item, coarse: true };
        this.box({ ...body, hx: w / 2, hz: d * (0.5 - BRIDGE.ramp), y0, y1: y0 + h * BRIDGE.deck });
        // Its railings.
        for (const s of [-1, 1]) this.box({ ...body, cx: at.cx + ux * s * (w / 2 - 0.05), cz: at.cz + uz * s * (w / 2 - 0.05), hx: 0.05, hz: d / 2, y0, y1: Math.max(y1, cap) });
      }
    } else if (stairs && isStraightStair(f)) {
      const u = stairUp(f);
      this.ramps.push({
        x: f.position[0] - (u[0] * f.size.d) / 2,
        z: -(f.position[1] - (u[1] * f.size.d) / 2),
        ux: u[0],
        uz: -u[1],
        len: f.size.d,
        hw: f.size.w / 2,
        y0: elev,
        y1: elev + f.size.h,
      });
    } else if (!cat?.loose && !cat?.hollow && !flat && frac > 0) {
      this.box({ ...at, hx: o.hw * frac, hz: o.hd * frac, y0, y1: y1 - elev > PERCH && !cat?.ladder ? Math.max(y1, cap) : y1, move: true, shot: false, see: false, surface, item, coarse: !cat?.soft });
    }
    if (flat && !cat?.loose) return;
    if (cat?.soft) {
      if (frac > 0) this.box({ ...at, hx: o.hw * frac, hz: o.hd * frac, y0, y1, move: false, shot: true, see: false, surface, item });
      return;
    }
    if (cat?.loose) {
      this.box({ ...at, hx: o.hw, hz: o.hd, y0, y1, move: false, shot: true, see: false, surface, loose: f.id, item });
      return;
    }
    // One box per part of the model (unit box: x ±.5, y 0..1, z ±.5 with front +z).
    const parts = (hitboxes as Record<string, number[][]>)[f.catalogId] ?? [[-0.5, 0.5, 0, 1, -0.5, 0.5]];
    thing.parts = parts.map(([x0, x1, py0, py1, z0, z1]) => [x0! * w, x1! * w, py0! * h, py1! * h, z0! * d, z1! * d]);
    for (const [x0, x1, py0, py1, z0, z1] of parts as [number, number, number, number, number, number][]) {
      const lx = ((x0 + x1) / 2) * f.size.w;
      const lz = ((z0 + z1) / 2) * f.size.d;
      const hx = ((x1 - x0) / 2) * f.size.w;
      const hz = ((z1 - z0) / 2) * f.size.d;
      const tall = (py1 - py0) * h;
      this.box({
        cx: at.cx + lx * ux - lz * uz,
        cz: at.cz + lx * uz + lz * ux,
        hx,
        hz,
        ux,
        uz,
        y0: y0 + py0 * h,
        y1: y0 + py1 * h,
        move: !!cat?.hollow,
        ...(cat?.hollow && Math.min(hx, hz) >= 0.24 && tall < 0.43 ? { deck: true } : {}),
        shot: true,
        // Thin legs and handles don't hide anybody.
        see: Math.max(hx, hz) * 2 > 0.35 && tall > 0.25,
        surface,
        item,
      });
    }
  }

  private addSlab(ring: Ring, cuts: Ring[], y0: number, y1: number, roof: boolean, deck?: number, floor = false) {
    const r = toXZ(ring);
    const xs = r.map((p) => p[0]);
    const zs = r.map((p) => p[1]);
    this.slabs.push({ ring: r, cuts: cuts.map(toXZ), y0, y1, roof, deck, floor, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) });
  }

  /**
   * Railing around a stairwell, open where the flight arrives. For bodies it goes from the underside
   * of the slab, whose edge nobody gets into from the steps, to over their heads: nobody climbs it.
   */
  private addStairRails(f: FurnitureItem, elev: number) {
    const [fl, fr, br, bl] = stairRing(f) as [Vec2, Vec2, Vec2, Vec2];
    const rail = { move: true, shot: false, see: false, surface: 'metal' as Surface };
    const add = (a: Vec2, b: Vec2) => this.segment(a, b, 0.03, elev - SLAB_THICKNESS, elev + 2.4, rail);
    add(fl, fr);
    add(fr, br);
    add(bl, fl);
    if (!isStraightStair(f)) add(br, bl);
  }

  private fitBounds() {
    const xs: number[] = [];
    const zs: number[] = [];
    for (const b of this.boxes) {
      xs.push(b.cx - b.r, b.cx + b.r);
      zs.push(b.cz - b.r, b.cz + b.r);
    }
    for (const poly of this.plan.footprint) for (const p of poly[0] ?? []) (xs.push(p[0]), zs.push(-p[1]));
    if (!xs.length) return;
    const m = 3;
    this.bounds = { minX: Math.min(...xs) - m, maxX: Math.max(...xs) + m, minZ: Math.min(...zs) - m, maxZ: Math.max(...zs) + m };
  }

  private addBorder({ ring, rocks }: Border) {
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      const [ux, uz] = [(q.x - p.x) / len, (q.z - p.z) / len];
      // Outwards, whichever way the ring runs. The slope stops bullets; nobody gets over it.
      const s = -uz * p.nx + ux * p.nz > 0 ? 1 : -1;
      const half = 0.6;
      const at = { cx: (p.x + q.x) / 2 - uz * s * (half + 0.15), cz: (p.z + q.z) / 2 + ux * s * (half + 0.15), hx: len / 2 + 0.45, hz: half, ux, uz, y0: this.sea === null ? -1 : SEABED - 20, surface: 'ground' as Surface };
      if (this.sea === null) this.box({ ...at, y1: Math.min(p.h, q.h), move: false, shot: true, see: true });
      this.box({ ...at, y1: 60, move: true, shot: false, see: false });
    });
    for (const r of rocks) this.box({ cx: r.x, cz: r.z, hx: r.r * 0.8, hz: r.r * 0.72, ux: Math.cos(r.turn), uz: Math.sin(r.turn), y0: -1, y1: r.h * 0.85, move: true, shot: true, see: true, surface: 'wall' });
    const xs = ring.map((p) => p.x);
    const zs = ring.map((p) => p.z);
    this.bounds = { minX: Math.min(...xs) - 0.5, maxX: Math.max(...xs) + 0.5, minZ: Math.min(...zs) - 0.5, maxZ: Math.max(...zs) + 0.5 };
  }

  private key = (i: number, j: number) => (i + 5000) * 10007 + (j + 5000);
  private index(b: BoxCollider) {
    if (b.move) this.file(this.grid, b);
    // (Loose objects don't stop anybody.)
    // (And whoever is the size of an object slips under a curtain.)
    if (b.pane && b.surface === 'soft') return;
    if (b.move ? !b.coarse : b.item !== undefined && b.shot && !b.loose) this.file(this.fine, b);
  }
  private file(grid: Map<number, BoxCollider[]>, b: BoxCollider) {
    const r = b.r + BODY_RADIUS + 0.2;
    for (let i = Math.floor((b.cx - r) / CELL); i <= Math.floor((b.cx + r) / CELL); i++)
      for (let j = Math.floor((b.cz - r) / CELL); j <= Math.floor((b.cz + r) / CELL); j++) {
        const k = this.key(i, j);
        const list = grid.get(k);
        if (list) list.push(b);
        else grid.set(k, [b]);
      }
  }
  private near(x: number, z: number, fine = false): BoxCollider[] {
    return (fine ? this.fine : this.grid).get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE;
  }

  /** Pieces of furniture, solid for bodies, whose top is at (x, z). */
  tops(x: number, z: number): BoxCollider[] {
    return this.near(x, z).filter((b) => b.item !== undefined && Math.abs((x - b.cx) * b.ux + (z - b.cz) * b.uz) <= b.hx && Math.abs(-(x - b.cx) * b.uz + (z - b.cz) * b.ux) <= b.hz);
  }

  /** Something put up during the match that stops bodies, but neither bullets nor sight. */
  putUp(b: Omit<BoxCollider, 'r'>): BoxCollider {
    const box = { ...b, r: Math.hypot(b.hx, b.hz) };
    this.boxes.push(box);
    this.index(box);
    return box;
  }
  takeDown(box: BoxCollider) {
    box.gone = true;
    const i = this.boxes.indexOf(box);
    if (i >= 0) this.boxes.splice(i, 1);
    for (const grid of [this.grid, this.fine]) for (const list of grid.values()) if (list.includes(box)) list.splice(list.indexOf(box), 1);
  }

  /** What closes a way through until it's paid for: it stops everything. It's always there, `gone` or not. */
  readonly shutters: BoxCollider[] = [];
  addShutter(b: Omit<BoxCollider, 'r'>): BoxCollider {
    const box = this.putUp({ ...b, shutter: true });
    this.solid.push(box);
    this.shutters.push(box);
    return box;
  }

  /** Whether there's armoured glass between two points: one sees, but it's no use shooting. */
  armour(a: Vec3, b: Vec3): boolean {
    if (!this.armoured) return false;
    const [x, y, z] = [b.x - a.x, b.y - a.y, b.z - a.z];
    const l = Math.hypot(x, y, z) || 1;
    return this.raycast(a, { x: x / l, y: y / l, z: z / l }, l, 'shot', (o) => !!o.pane || o.surface !== 'glass')?.surface === 'glass';
  }
  /** The first pane or curtain between two points, if there's nothing that hides one from the other but that; null: something else does, or glass that doesn't break. */
  between(a: Vec3, b: Vec3): BoxCollider | 'free' | null {
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const l = Math.hypot(d.x, d.y, d.z);
    if (l < 1e-6) return 'free';
    const u = { x: d.x / l, y: d.y / l, z: d.z / l };
    if (this.raycast(a, u, l, 'see', (x) => !!x.pane)) return null;
    const box = this.raycast(a, u, l, 'shot', (x) => !x.pane && !(x.move && x.surface === 'glass'))?.box;
    return !box ? 'free' : box.pane ? box : null;
  }
  /** Pane or curtain that stops a body at `p` going that way (a unit vector), closer than `far`. */
  paneAhead(p: Vec3, ux: number, uz: number, far: number): BoxCollider | null {
    for (const y of [1.1, 0.5]) {
      const box = this.raycast({ x: p.x, y: p.y + y, z: p.z }, { x: ux, y: 0, z: uz }, far, 'shot', (b) => !b.pane)?.box;
      if (box?.pane) return box;
    }
    return null;
  }

  breakPane(id: string): boolean {
    let hit = false;
    for (const b of this.boxes) if (b.pane === id && !b.gone) hit = b.gone = true;
    return hit;
  }

  // ---------- what rolls ----------
  private wheeled: Roller[] | null = null;
  /** Things on wheels. */
  get rollers(): readonly Roller[] {
    return (this.wheeled ??= findRollers(this, (kind) => catalogById(kind)?.wheels));
  }
  /** Whether they can be pushed. If not, they're as solid as any other furniture. */
  rolling = false;
  /** Puts them all back in their place, on their wheels or not. */
  allowRolls(on: boolean) {
    for (const r of this.rollers) {
      placeRoller(this, r, r.home.x, r.home.y, r.home.z, r.home.yaw);
      Object.assign(r, { vx: 0, vz: 0, spin: 0 });
      if (on === this.rolling) continue;
      if (!on) for (const { box } of r.boxes) this.index(box);
    }
    if (on && !this.rolling && this.rollers.length) {
      const mine = new Set(this.rollers.flatMap((r) => r.boxes.map((b) => b.box)));
      for (const grid of [this.grid, this.fine]) for (const [k, list] of grid) if (list.some((b) => mine.has(b))) grid.set(k, list.filter((b) => !mine.has(b)));
    }
    this.rolling = on && this.rollers.length > 0;
  }

  // ---------- what breaks ----------
  breaks: Breaks | null = null;
  /** Lets the match break it: 1, furniture and fences; 2, walls and floors too. Always starts whole. */
  allowBreaks(much: number) {
    for (const b of this.boxes) delete b.panel;
    for (const s of this.slabs) delete s.panel;
    this.breaks = much > 0 ? new Breaks(this, much > 1) : null;
    this.fences = this.boxes.filter((b) => b.fence);
  }
  private fences: BoxCollider[] = [];
  inSlab(s: Slab, x: number, z: number): boolean {
    return x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ && inRing(x, z, s.ring) && !s.cuts.some((c) => inRing(x, z, c));
  }
  /** Whether a wall, a rail or a lift, not furniture, is within `r` of (x, z) between those heights. */
  structureNear(x: number, z: number, y0: number, y1: number, r: number, except?: BoxCollider): boolean {
    return this.near(x, z).some((b) => {
      if (b === except || b.shutter || b.item !== undefined || b.y0 >= y1 || b.y1 <= y0) return false;
      const [dx, dz] = [x - b.cx, z - b.cz];
      return Math.hypot(Math.max(0, Math.abs(dx * b.ux + dz * b.uz) - b.hx), Math.max(0, Math.abs(-dx * b.uz + dz * b.ux) - b.hz)) < r;
    });
  }
  /** Fences a ray goes through on its way, those that don't stop bullets included, closest first. */
  fencesAhead(o: Vec3, d: Vec3, max: number): { t: number; box: BoxCollider }[] {
    const out: { t: number; box: BoxCollider }[] = [];
    for (const box of this.fences) {
      const oz = -(o.x - box.cx) * box.uz + (o.z - box.cz) * box.ux;
      const dz = -d.x * box.uz + d.z * box.ux;
      const t = -oz / dz;
      if (!(t > 0 && t < max)) continue;
      const [x, y, z] = [o.x + d.x * t, o.y + d.y * t, o.z + d.z * t];
      if (y > box.y0 && y < box.fence!.top && Math.abs((x - box.cx) * box.ux + (z - box.cz) * box.uz) < box.hx) out.push({ t, box });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  // ---------- movement ----------
  /** Height of a ramp under (x, z), or null when off it. `pad` widens it sideways. */
  rampHeight(r: Ramp, x: number, z: number, pad = 0): number | null {
    const dx = x - r.x;
    const dz = z - r.z;
    const t = (dx * r.ux + dz * r.uz) / r.len;
    const s = Math.abs(dx * r.uz - dz * r.ux);
    return t >= 0 && t <= 1 && s <= r.hw + pad ? r.y0 + (r.y1 - r.y0) * t : null;
  }

  /** The ladder somebody at `p` can hold on to. */
  ladderAt(p: Vec3): Ladder | null {
    for (const l of this.ladders) {
      if (p.y < l.y0 - 0.1 || p.y > l.y1 - 0.02) continue;
      const [dx, dz] = [p.x - l.x, p.z - l.z];
      const out = dx * l.nx + dz * l.nz;
      if (out > 0 && out < GRASP && Math.abs(dx * l.nz - dz * l.nx) < l.hw + 0.15) return l;
    }
    return null;
  }

  /** Height of the stairs at (x, z) if it's between `minY` and `maxY`. */
  slopeUnder(x: number, z: number, minY: number, maxY: number): number | null {
    let best: number | null = null;
    for (const r of this.ramps) {
      const h = this.rampHeight(r, x, z);
      if (h !== null && h >= minY && h <= maxY && (best === null || h > best)) best = h;
    }
    return best;
  }

  /** Whether the sea doesn't get to (x, z). */
  dry(x: number, z: number): boolean {
    return this.sea === null || this.land.some((s) => x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ && inRing(x, z, s.ring));
  }
  /** Whether somebody has fallen into the sea. */
  atSea(p: Vec3): boolean {
    return this.sea !== null && p.y < this.sea - 0.1 && !this.dry(p.x, p.z);
  }
  /** Height of the ground itself, whatever there is on it. */
  bed(x: number, z: number): number {
    if (this.sea !== null && !this.dry(x, z)) return Math.min(SEABED, this.sea - 3);
    return this.ground ? this.ground.at(x, -z) : 0;
  }
  /** How deep in the water somebody's feet are; 0: they aren't. */
  depth(p: Vec3): number {
    if (this.atSea(p)) return this.sea! - p.y;
    if (!this.ground || p.y >= 0) return 0;
    return Math.max(0, (this.ground.water(p.x, -p.z) ?? -Infinity) - p.y);
  }

  /** Highest surface under a body at (x, z) whose top is at or below `maxY`. `fine`: the body is the size of an object. */
  groundHeight(x: number, z: number, maxY: number, radius = BODY_RADIUS * 0.6, fine = false): number {
    let best = this.bed(x, z);
    for (const s of this.slabs) {
      if (s.y1 <= best || s.y1 > maxY || x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      if (inRing(x, z, s.ring) && !s.cuts.some((c) => inRing(x, z, c))) best = s.y1;
    }
    for (const r of this.ramps) {
      const h = this.rampHeight(r, x, z);
      if (h !== null && h > best && h <= maxY) best = h;
    }
    for (const l of this.lifts) if (l.y > best && l.y <= maxY && l.over(x, z)) best = l.y;
    for (const b of this.near(x, z, fine)) {
      if (b.gone || b.y1 <= best || b.y1 > maxY) continue;
      const dx = x - b.cx;
      const dz = z - b.cz;
      if (Math.abs(dx * b.ux + dz * b.uz) <= b.hx + radius && Math.abs(-dx * b.uz + dz * b.ux) <= b.hz + radius) best = b.y1;
    }
    return best;
  }

  /** Lowest obstacle above a body at (x, z) whose underside is at or above `minY`. */
  ceilingHeight(x: number, z: number, minY: number, radius = BODY_RADIUS * 0.6, fine = false): number {
    let best = Infinity;
    for (const s of this.slabs) {
      if (s.y0 >= best || s.y0 < minY || x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ) continue;
      if (inRing(x, z, s.ring) && !s.cuts.some((c) => inRing(x, z, c))) best = s.y0;
    }
    for (const l of this.lifts) if (l.y + CABIN < best && l.y + CABIN >= minY && l.over(x, z)) best = l.y + CABIN;
    for (const b of this.near(x, z, fine)) {
      if (b.gone || b.y0 >= best || b.y0 < minY) continue;
      const dx = x - b.cx;
      const dz = z - b.cz;
      if (Math.abs(dx * b.ux + dz * b.uz) <= b.hx + radius && Math.abs(-dx * b.uz + dz * b.ux) <= b.hz + radius) best = b.y0;
    }
    return best;
  }

  /** Pushes a standing cylinder out of everything between `y0` and `y1`, but for what it goes `past`. Returns the free position. */
  resolve(x: number, z: number, y0: number, y1: number, r = BODY_RADIUS, fine = false, past?: (b: BoxCollider) => boolean): { x: number; z: number; hit: boolean } {
    let hit = false;
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const b of this.near(x, z, fine)) {
        if (b.gone || b.y1 <= y0 || b.y0 >= y1 || past?.(b)) continue;
        const dx = x - b.cx;
        const dz = z - b.cz;
        const lx = dx * b.ux + dz * b.uz;
        const lz = -dx * b.uz + dz * b.ux;
        const ox = b.hx + r - Math.abs(lx);
        const oz = b.hz + r - Math.abs(lz);
        if (ox <= 0 || oz <= 0) continue;
        let px = 0;
        let pz = 0;
        const ex = Math.abs(lx) - b.hx;
        const ez = Math.abs(lz) - b.hz;
        if (ex > 0 && ez > 0) {
          // Corner: push away from it.
          const d = Math.hypot(ex, ez);
          if (d >= r) continue;
          const k = (r - d) / Math.max(d, 1e-6);
          px = Math.sign(lx) * ex * k;
          pz = Math.sign(lz) * ez * k;
        } else if (ox < oz) px = (lx < 0 ? -1 : 1) * ox;
        else pz = (lz < 0 ? -1 : 1) * oz;
        x += px * b.ux - pz * b.uz;
        z += px * b.uz + pz * b.ux;
        moved = hit = true;
      }
      for (const rp of this.ramps) {
        // The body of the flight: solid wherever its surface is above what can be stepped on.
        const dx = x - rp.x;
        const dz = z - rp.z;
        const t = dx * rp.ux + dz * rp.uz;
        const s = dx * rp.uz - dz * rp.ux;
        if (t < -r || t > rp.len + r || Math.abs(s) >= rp.hw + r) continue;
        const h = rp.y0 + (rp.y1 - rp.y0) * Math.min(1, Math.max(0, t / rp.len));
        if (h <= y0 || rp.y0 >= y1) continue;
        const side = rp.hw + r - Math.abs(s);
        const back = rp.len + r - t;
        if (side <= back) {
          const k = (s < 0 ? -1 : 1) * side;
          x += rp.uz * k;
          z -= rp.ux * k;
        } else {
          x += rp.ux * back;
          z += rp.uz * back;
        }
        moved = hit = true;
      }
      if (!moved) break;
    }
    const m = this.bounds;
    const cx = Math.min(m.maxX - r, Math.max(m.minX + r, x));
    const cz = Math.min(m.maxZ - r, Math.max(m.minZ + r, z));
    return { x: cx, z: cz, hit: hit || cx !== x || cz !== z };
  }

  /** Whether a body of `height` standing with its feet at y fits at (x, z). */
  fits(x: number, z: number, y: number, height: number, r = BODY_RADIUS): boolean {
    const p = this.resolve(x, z, y + STEP, y + height, r);
    if (Math.hypot(p.x - x, p.z - z) > 1e-3) return false;
    return this.ceilingHeight(x, z, y + 0.5) >= y + height;
  }

  // ---------- rays ----------
  /**
   * First thing a ray hits within `max`. `d` must be a unit vector. mode 'shot': bullets (loose
   * objects and window panes included); 'throw': grenades; 'see': line of sight. `skip` filters boxes out. `whole`: as if there were no holes.
   */
  raycast(o: Vec3, d: Vec3, max: number, mode: 'shot' | 'see' | 'throw' = 'shot', skip?: (b: BoxCollider) => boolean, whole = mode === 'throw'): RayHit | null {
    const breaks = whole ? null : this.breaks;
    let best = max;
    let hit: RayHit | null = null;
    const plane = (y: number, ny: number) => {
      const t = (y - o.y) / d.y;
      return t > 1e-6 && t < best && Math.sign(d.y) === -ny ? t : -1;
    };
    if (this.ground) {
      const g = this.rayGround(this.ground, o, d, best);
      if (g) {
        best = g.t;
        hit = g;
      }
    }
    if (d.y !== 0) {
      // (Bullets stay on the surface of the sea; what's thrown goes under.)
      if (this.sea !== null && mode === 'shot') {
        const t = plane(this.sea, 1);
        if (t > 0 && !this.dry(o.x + d.x * t, o.z + d.z * t)) {
          best = t;
          hit = { t, n: { x: 0, y: 1, z: 0 }, surface: 'water' };
        }
      }
      const g = this.ground ? -1 : plane(0, 1);
      if (g > 0 && this.dry(o.x + d.x * g, o.z + d.z * g)) {
        best = g;
        hit = { t: g, n: { x: 0, y: 1, z: 0 }, surface: 'ground' };
      }
      for (const s of this.slabs) {
        for (const [y, ny] of [[s.y1, 1], [s.y0, -1]] as const) {
          const t = plane(y, ny);
          if (t < 0) continue;
          const x = o.x + d.x * t;
          const z = o.z + d.z * t;
          if (x < s.minX || x > s.maxX || z < s.minZ || z > s.maxZ || !inRing(x, z, s.ring) || s.cuts.some((c) => inRing(x, z, c))) continue;
          if (breaks && s.panel !== undefined && breaks.crossesFloor(s.panel, o, d)) continue;
          best = t;
          hit = { t, n: { x: 0, y: ny, z: 0 }, surface: 'wall', panel: s.panel };
        }
      }
    }
    const dl2 = d.x * d.x + d.z * d.z;
    for (const b of this.solid) {
      if (b.gone || !(mode === 'see' ? b.see : b.shot || (mode === 'throw' && b.bounces))) continue;
      // Quick reject: distance from the box centre to the ray in plan.
      const wx = b.cx - o.x;
      const wz = b.cz - o.z;
      const along = wx * d.x + wz * d.z;
      const w2 = wx * wx + wz * wz;
      const r2 = b.r * b.r;
      if (along < 0 ? w2 > r2 : w2 * dl2 - along * along > r2 * dl2 + 1e-9) continue;
      // Slab test in the box's frame.
      const ox = -wx * b.ux - wz * b.uz;
      const oz = wx * b.uz - wz * b.ux;
      const dx = d.x * b.ux + d.z * b.uz;
      const dz = -d.x * b.uz + d.z * b.ux;
      let t0 = -Infinity;
      let t1 = best;
      let axis = 0;
      let sign = 1;
      let miss = false;
      for (let a = 0; a < 3 && !miss; a++) {
        const p = a === 0 ? ox : a === 1 ? o.y : oz;
        const v = a === 0 ? dx : a === 1 ? d.y : dz;
        const lo = a === 0 ? -b.hx : a === 1 ? b.y0 : -b.hz;
        const hi = a === 0 ? b.hx : a === 1 ? b.y1 : b.hz;
        if (Math.abs(v) < 1e-9) {
          if (p < lo || p > hi) miss = true;
          continue;
        }
        let n0 = (lo - p) / v;
        let n1 = (hi - p) / v;
        if (n0 > n1) [n0, n1] = [n1, n0];
        if (n0 > t0) {
          t0 = n0;
          axis = a;
          sign = v > 0 ? -1 : 1;
        }
        if (n1 < t1) t1 = n1;
        if (t0 > t1) miss = true;
      }
      if (miss || t0 <= 1e-6 || t0 >= best) continue;
      if (skip?.(b) || (breaks && b.panel !== undefined && breaks.crossesWall(b.panel, o, d))) continue;
      best = t0;
      const n = axis === 1 ? { x: 0, y: sign, z: 0 } : axis === 0 ? { x: b.ux * sign, y: 0, z: b.uz * sign } : { x: -b.uz * sign, y: 0, z: b.ux * sign };
      hit = { t: t0, n, surface: b.surface, box: b, panel: axis === 2 ? b.panel : undefined };
    }
    return hit;
  }

  /** Where a ray goes into the ground, when it isn't flat: in small steps, but only along the stretch at the height of its ups and downs. */
  private rayGround(g: Ground, o: Vec3, d: Vec3, max: number): RayHit | null {
    const flat = Math.abs(d.y) < 1e-9;
    if (flat ? o.y > g.high || o.y < g.low : false) return null;
    let [t0, t1] = [0, max];
    if (!flat) {
      const [a, b] = [(g.high + 1e-4 - o.y) / d.y, (g.low - 1e-4 - o.y) / d.y];
      t0 = Math.max(0, Math.min(a, b));
      t1 = Math.min(max, Math.max(a, b));
      if (t0 >= t1) return null;
    }
    const over = (t: number) => o.y + d.y * t - this.bed(o.x + d.x * t, o.z + d.z * t);
    const step = Math.min(0.2 / Math.max(Math.hypot(d.x, d.z), 1e-3), Math.max((t1 - t0) / 2, 1e-4));
    let before = over(t0);
    for (let t = t0; t < t1; ) {
      const next = Math.min(t1, t + step);
      const now = over(next);
      if (before > 0 && now <= 0) {
        let [lo, hi] = [t, next];
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) / 2;
          if (over(mid) > 0) lo = mid;
          else hi = mid;
        }
        if (hi <= 1e-6) return null;
        const [x, z] = [o.x + d.x * hi, o.z + d.z * hi];
        const [sx, sz] = [this.bed(x + 0.1, z) - this.bed(x - 0.1, z), this.bed(x, z + 0.1) - this.bed(x, z - 0.1)].map((v) => -v / 0.2) as [number, number];
        const l = Math.hypot(sx, 1, sz);
        return { t: hi, n: { x: sx / l, y: 1 / l, z: sz / l }, surface: 'ground' };
      }
      before = now;
      t = next;
    }
    return null;
  }

  /** Whether `a` and `b` see each other. */
  sees(a: Vec3, b: Vec3): boolean {
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    const l = Math.hypot(d.x, d.y, d.z);
    if (l < 1e-6) return true;
    return !this.raycast(a, { x: d.x / l, y: d.y / l, z: d.z / l }, l, 'see');
  }
}

const NONE: BoxCollider[] = [];
