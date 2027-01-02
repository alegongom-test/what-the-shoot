import { normalizeContent, PlanContent, Vec2 } from '@wts/core';
import { z } from 'zod';

/**
 * A playable map: a plan (walls, floors, furniture: the same model Walk Your Place edits) plus
 * what the game needs on top. Positions are plan metres on a floor (`level`: null = ground floor).
 * This file format is the only thing the map editor and the game share.
 */
export const MAP_FORMAT = 'wts-map';
export const MAP_VERSION = 1;
/** The most a big map may hold. */
export const MAX_PLAYERS = 24;
/** Format tag of the plans exported by Walk Your Place (.wyp.json). */
const WYP_FORMAT = 'walk-your-place';

const Spot = { id: z.string(), p: Vec2, level: z.string().nullable().default(null) };

export const Team = z.enum(['a', 'b']);
export type Team = z.infer<typeof Team>;

/** `yaw`: camera yaw, looking along plan direction (-sin yaw, cos yaw). */
export const Spawn = z.object({ ...Spot, yaw: z.number().default(0), team: Team.optional() });
export type Spawn = z.infer<typeof Spawn>;

export const PickupKind = z.enum(['weapon', 'health', 'armor', 'ammo']);
export type PickupKind = z.infer<typeof PickupKind>;
export const Pickup = z.object({ ...Spot, kind: PickupKind, weapon: z.string().optional() });
export type Pickup = z.infer<typeof Pickup>;

/** Area to hold in the zone mode. */
export const Zone = z.object({ ...Spot, r: z.number().min(0.8).max(10).default(2) });
export type Zone = z.infer<typeof Zone>;

/**
 * Lift: a glass shaft against an outer wall, with doors on every floor. `p` is the centre of the
 * shaft and its doors look along plan direction (sin rot, -cos rot), like the front of furniture.
 * Each floor needs a way through the wall in front of them.
 */
export const Lift = z.object({
  id: z.string(),
  p: Vec2,
  rot: z.number().default(0),
  w: z.number().min(1.4).max(4).default(2),
  d: z.number().min(1.4).max(4).default(2),
  /** Metres per second. */
  speed: z.number().min(0.5).max(6).default(2.5),
});
export type Lift = z.infer<typeof Lift>;
/** Corners of the shaft on the plan. */
export const liftRing = (l: Lift): Vec2[] => {
  const [c, s] = [Math.cos(l.rot), Math.sin(l.rot)];
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => [l.p[0] + (i * l.w * c - j * l.d * s) / 2, l.p[1] + (i * l.w * s + j * l.d * c) / 2]);
};

/**
 * A door to pay for against the undead: `p` falls on a way through a wall that's already in the plan. Those with
 * the same name are opened together, with a single payment. What they close is worked out, not declared.
 */
export const Gate = z.object({ p: Vec2, level: z.string().nullable().default(null), price: z.number().int().min(0).max(20000).default(750), name: z.string().min(1).max(24), id: z.string() });
export type Gate = z.infer<typeof Gate>;
/** Where the box of reinforcements stays for good. Only in maps with gates: in the others it turns up at random. */
export const Depot = z.object({ p: Vec2, level: z.string().nullable().default(null) });
export type Depot = z.infer<typeof Depot>;

/** Where the hunger games begin: the middle, with the best weapons, and how far from it everybody starts. On the ground floor. */
export const Plaza = z.object({ p: Vec2, r: z.number().min(3).max(40) });
export type Plaza = z.infer<typeof Plaza>;

export const Sky = z.enum(['day', 'sunset', 'night', 'space']);
export type Sky = z.infer<typeof Sky>;

/** What closes the map all around: grassy banks, rock walls, a thicket, the bare rim of a crater or the open sea; 'none' leaves it open. */
export const BorderKind = z.enum(['hills', 'cliffs', 'forest', 'crater', 'sea', 'none']);
export type BorderKind = z.infer<typeof BorderKind>;
/** Height of the sea, from a quay. */
export const SEA = -0.6;

export const GameMap = z.object({
  format: z.literal(MAP_FORMAT),
  version: z.number().int(),
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  description: z.string().max(300).default(''),
  sky: Sky.default('day'),
  border: BorderKind.default('hills'),
  /** With the sea around: height of its surface. Under it, only the rooms of the ground floor are dry. */
  sea: z.number().min(-1.5).max(20).default(SEA),
  /** How much things weigh: 1 is the Earth. */
  gravity: z.number().min(0.2).max(1).default(1),
  /** Under a dome: no way out over the outer wall, nor up to the roofs and whatever else is out of the undead's reach. */
  sealed: z.boolean().default(false),
  /** Suggested number of bots, and how many may play at once, people included. */
  bots: z.number().int().min(0).max(MAX_PLAYERS - 1).default(5),
  max: z.number().int().min(2).max(MAX_PLAYERS).default(16),
  updatedAt: z.string().optional(),
  plan: PlanContent,
  spawns: z.array(Spawn).default([]),
  pickups: z.array(Pickup).default([]),
  zones: z.array(Zone).default([]),
  lifts: z.array(Lift).max(8).default([]),
  gates: z.array(Gate).max(30).default([]),
  depot: Depot.nullable().default(null),
  arena: Plaza.nullable().default(null),
});
export type GameMap = z.infer<typeof GameMap>;

export const newMap = (id: string, name: string, plan: PlanContent): GameMap => ({
  format: MAP_FORMAT,
  version: MAP_VERSION,
  id,
  name,
  description: '',
  sky: 'day',
  border: 'hills',
  sea: SEA,
  gravity: 1,
  sealed: false,
  bots: 5,
  max: 16,
  plan,
  spawns: [],
  pickups: [],
  zones: [],
  lifts: [],
  gates: [],
  depot: null,
  arena: null,
});

/**
 * Reads a map file. Also accepts a plan exported from Walk Your Place (.wyp.json), which becomes
 * a map without spawns or pickups. Throws a readable error for anything else.
 */
export function parseMapFile(text: string, newId: () => string): GameMap {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('El fichero no es un JSON válido.');
  }
  const o = data as { format?: string; version?: number; name?: string; content?: unknown } | null;
  if (o?.format === MAP_FORMAT) {
    if ((o.version ?? 0) > MAP_VERSION) throw new Error('El mapa se creó con una versión más nueva del editor.');
    const r = GameMap.safeParse(data);
    if (!r.success) throw new Error(`El mapa está dañado (${r.error.issues[0]?.path.join('.')}).`);
    return r.data;
  }
  if (o?.format === WYP_FORMAT && o.content) {
    const name = (o.name ?? '').trim().slice(0, 60) || 'Plano importado';
    return newMap(newId(), name, normalizeContent(o.content));
  }
  throw new Error('No es un mapa del juego ni un plano de Walk Your Place.');
}
