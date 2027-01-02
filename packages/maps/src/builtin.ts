import { buildPlan, rect, SAMPLE_PLANS, type FloorSpec, type PlanContent, type Vec2 } from '@wts/core';
import { academy } from './academy';
import { arena, ARENA_PAINT } from './arena';
import { at, bigMaps, weeds } from './big';
import { castle } from './castle';
import { hamlet } from './hamlet';
import { hangar } from './hangar';
import { jungle } from './jungle';
import { quarry, QUARRY_PAINT, valley, VALLEY_PAINT } from './open';
import { lunar } from './lunar';
import { market } from './market';
import { park } from './park';
import { newMap, SEA, type GameMap, type Gate, type Pickup, type Spawn, type Zone } from './schema';
import { submarine } from './submarine';

/**
 * Maps that ship with the game: arenas made for it, and homes from the Walk Your Place sample
 * plans. Whatever a map leaves out (spawns, pickups, zones) is filled in when it's loaded.
 */
export interface BuiltinMap {
  id: string;
  name: string;
  description: string;
  max: number;
  build: () => GameMap;
}

type Door = [x: number, y: number, price: number, name: string, floor?: number];
export type Extras = Partial<Pick<GameMap, 'sky' | 'bots' | 'border' | 'sea' | 'gravity' | 'sealed' | 'max' | 'lifts' | 'depot' | 'arena'>> & {
  /** `floor`: counted from the ground one, which is 0. */
  gates?: Door[];
  spawns?: [x: number, y: number, yawDeg: number, team?: 'a' | 'b'][];
  pickups?: [x: number, y: number, kind: Pickup['kind'], weapon?: string][];
  zones?: [x: number, y: number, r: number][];
};

export function make(id: string, name: string, description: string, plan: () => PlanContent, x: Extras = {}): BuiltinMap {
  return {
    id,
    name,
    description,
    max: x.max ?? 16,
    build: () => {
      const map = newMap(id, name, plan());
      return {
        ...map,
        description,
        sky: x.sky ?? 'day',
        border: x.border ?? 'hills',
        sea: x.sea ?? SEA,
        gravity: x.gravity ?? 1,
        sealed: x.sealed ?? false,
        bots: x.bots ?? 5,
        max: x.max ?? 16,
        lifts: x.lifts ?? [],
        gates: (x.gates ?? []).map(([px, py, price, name, floor = 0], i): Gate => ({ id: `g${i}`, p: [px, py], level: map.plan.levels[floor - 1]?.id ?? null, price, name })),
        depot: x.depot ?? null,
        arena: x.arena ?? null,
        spawns: (x.spawns ?? []).map(([px, py, yaw, team], i): Spawn => ({ id: `s${i}`, p: [px, py], level: null, yaw: (yaw * Math.PI) / 180, ...(team ? { team } : {}) })),
        pickups: (x.pickups ?? []).map(([px, py, kind, weapon], i): Pickup => ({ id: `u${i}`, p: [px, py], level: null, kind, ...(weapon ? { weapon } : {}) })),
        zones: (x.zones ?? []).map(([px, py, r], i): Zone => ({ id: `z${i}`, p: [px, py], level: null, r })),
      };
    },
  };
}

const sample = (id: string) => SAMPLE_PLANS.find((s) => s.id === id)!.build;

/** Paints a plan's rooms by name. */
export function paint(plan: PlanContent, colors: Record<string, string>): PlanContent {
  const on = (rooms: PlanContent['rooms']) => rooms.map((r) => (colors[r.name] ? { ...r, wallMaterial: { color: colors[r.name] } } : r));
  return { ...plan, rooms: on(plan.rooms), levels: plan.levels.map((l) => ({ ...l, rooms: on(l.rooms) })) };
}

/** Warehouse: a tall hall with containers and crates, offices in a corner and a loading yard. */
function warehouse(): PlanContent {
  const floor: FloorSpec = {
    outline: [[0, 0, 28, 24]],
    walls: [
      rect(0, 7, 28, 24),
      { pts: [[0, 7], [0, 0], [28, 0], [28, 7]], kind: 'brick-wall', h: 2.7 },
      { pts: [[20, 24], [20, 16.5], [28, 16.5]], t: 0.15 },
      { pts: [[20, 20.5], [28, 20.5]], t: 0.12 },
    ],
    rooms: [
      { at: [8, 15], name: 'Nave', floor: 'concrete' },
      { at: [24, 18], name: 'Oficina', floor: 'carpet' },
      { at: [24, 22], name: 'Vestuario', floor: 'tile-grey' },
      { at: [14, 3], name: 'Muelle de carga', kind: 'patio', floor: 'paving' },
    ],
    openings: [
      { at: [5.5, 7], type: 'balcony', w: 3, h: 3 },
      { at: [22.5, 7], type: 'balcony', w: 3, h: 3 },
      { at: [14, 7], type: 'door', w: 1.1 },
      { at: [20, 18.4], type: 'door', w: 1 },
      { at: [22, 16.5], type: 'door', w: 1 },
      { at: [25.4, 16.5], type: 'window', w: 2.4 },
      { at: [24, 20.5], type: 'door', w: 1 },
      { at: [20, 22.3], type: 'door', w: 1 },
      { at: [10, 7], type: 'window', w: 2 },
      { at: [18, 7], type: 'window', w: 2 },
      { at: [0, 15], type: 'window', w: 2.4 },
    ],
    facade: 'metal',
    items: [
      // Hall: two rows of containers and the crates between them.
      { c: 'container', at: [4.2, 19.6], color: '#b5482f' },
      { c: 'container', at: [9.8, 18.2], color: '#2f6f8f' },
      { c: 'container', at: [15.6, 19.7], color: '#3f7f4a' },
      { c: 'container', at: [11.6, 11.8], face: 'E', color: '#c9992e' },
      { c: 'crate', at: [6.6, 13.4] },
      { c: 'crate', at: [7.65, 13.4] },
      { c: 'crate', at: [7.1, 13.4], z: 1 },
      { c: 'crate-small', at: [6.4, 14.4] },
      { c: 'pallet-goods', at: [2, 11.4] },
      { c: 'pallet-goods', at: [3.6, 11.5], face: 'E' },
      { c: 'pallet', at: [13.1, 16.2] },
      { c: 'cardboard-boxes', at: [12.9, 20.4] },
      { c: 'metal-shelf', at: [0.5, 9.4], wall: true, w: 1.6, h: 2.1 },
      { c: 'barrel', at: [18.4, 9.2] },
      { c: 'barrel', at: [19.05, 9.35], color: '#8a2c2c' },
      { c: 'barrel', at: [18.7, 9.9], color: '#c9992e' },
      { c: 'crate', at: [17.2, 14.2] },
      { c: 'crate', at: [18.3, 14.4] },
      { c: 'crate-small', at: [17.4, 13.3] },
      { c: 'military-crate', at: [22.6, 13] },
      { c: 'military-crate', at: [22.6, 13], z: 0.55, color: '#5d6a45' },
      { c: 'pipes', at: [26.3, 11.6] },
      { c: 'generator', at: [24.2, 15.8], wall: true },
      { c: 'pallet-goods', at: [24.4, 9.4] },
      { c: 'sandbags', at: [9.4, 9] },
      { c: 'ladder', at: [0.6, 22.8] },
      { c: 'workbench', at: [2.2, 23.6], wall: true },
      { c: 'toolbox', at: [0, 0], onPrev: true, z: 0.9 },
      { c: 'traffic-cone', at: [7.6, 8.2] },
      { c: 'traffic-cone', at: [20.4, 8.4] },
      { c: 'fire-extinguisher', at: [13, 7.35], wall: true },
      { c: 'first-aid', at: [15.2, 7.2] },
      // Office
      { c: 'desk', at: [26.6, 19.9], wall: true },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'keyboard', at: [26.6, 19.55], z: 0.75, face: 'N' },
      { c: 'office-chair', at: [26.5, 19] },
      { c: 'desk', at: [23.1, 19.9], wall: true },
      { c: 'laptop', at: [0, 0], onPrev: true },
      { c: 'mug', at: [22.6, 19.9], z: 0.75 },
      { c: 'filing-cabinet', at: [27.6, 17.2], wall: true },
      { c: 'plant', at: [20.5, 20] },
      { c: 'vending-machine', at: [20.6, 17.1], wall: true },
      { c: 'wall-clock', at: [24.8, 20.3] },
      // Changing room
      { c: 'locker', at: [26.8, 23.6], wall: true },
      { c: 'locker', at: [25.4, 23.6], wall: true },
      { c: 'bench', at: [26, 22.2], w: 1.8 },
      { c: 'boots', at: [25.4, 21.8] },
      { c: 'sneakers', at: [26.5, 21.8] },
      { c: 'backpack', at: [26.2, 22.2], z: 0.45 },
      { c: 'sink', at: [21.4, 23.7], wall: true },
      { c: 'bath-mirror', at: [21.4, 23.8] },
      // Loading yard
      { c: 'container', at: [14.2, 1.8], face: 'E', color: '#7a3b6b' },
      { c: 'concrete-barrier', at: [8, 4.4] },
      { c: 'concrete-barrier', at: [19.8, 4.2] },
      { c: 'car', at: [2.4, 3.2], face: 'N', color: '#d9dde0', w: 1.9, d: 4.6, h: 1.7 },
      { c: 'dumpster', at: [26.6, 1.2] },
      { c: 'crate', at: [24.4, 4.8] },
      { c: 'crate-small', at: [25.4, 4.9] },
      { c: 'pallet', at: [11.8, 5.6] },
      { c: 'tires', at: [5.2, 1] },
      { c: 'traffic-cone', at: [9.6, 2] },
      { c: 'can', at: [20.6, 2.2] },
      { c: 'football', at: [17.6, 5] },
      { c: 'motorbike', at: [24, 1.3] },
      { c: 'puddle', at: [21.8, 3.4] },
      { c: 'puddle', at: [6, 5.4], w: 1.3, d: 1 },
      { c: 'wet-ground', at: [16.6, 4.6], w: 4 },
      // Back in the hall
      { c: 'wood-ramp', at: [9.5, 13.56], face: 'E', w: 0.8 },
      { c: 'hand-truck', at: [16.4, 7.9] },
      { c: 'weapon-crate', at: [18.9, 16.2] },
      { c: 'ammo-box', at: [18.7, 16.2], z: 0.5 },
      { c: 'weapon-rack', at: [27.6, 9.2], wall: true },
      { c: 'water-cooler', at: [23.4, 16.8], wall: true },
      { c: 'helmet', at: [2.6, 23.6], z: 0.9 },
    ],
    lights: [
      { at: [4.2, 10.5], lumens: 3000 },
      { at: [7, 16], lumens: 3000 },
      { at: [13, 15], lumens: 3000 },
      { at: [18, 11], lumens: 3000 },
      { at: [24, 11], lumens: 3000 },
      { at: [18.2, 20], lumens: 2400 },
      { at: [7, 22], lumens: 2400 },
    ],
  };
  return paint(buildPlan('commercial', floor, [], { wallHeight: 4.6, wallThickness: 0.2 }), {
    Nave: '#c9cdcf', Oficina: '#d9dfe0', Vestuario: '#bcd0d6',
  });
}

/** Village: a square with three small houses on its corners. */
function village(): PlanContent {
  const floor: FloorSpec = {
    outline: [[0, 0, 30, 26]],
    walls: [
      { pts: [[0, 0], [30, 0], [30, 26], [0, 26]], closed: true, kind: 'brick-wall', h: 3 },
      // South-west house (two rooms)
      { pts: [[0, 9], [9, 9], [9, 0]], t: 0.25 },
      { pts: [[5, 0], [5, 9]], t: 0.12 },
      // North-east house (three rooms)
      { pts: [[19, 26], [19, 16], [30, 16]], t: 0.25 },
      { pts: [[19, 21], [30, 21]], t: 0.12 },
      { pts: [[25, 16], [25, 21]], t: 0.12 },
      // North-west workshop
      { pts: [[0, 18], [8, 18], [8, 26]], t: 0.25 },
      // Garden walls and hedges in the square
      { pts: [[13, 19], [13, 23]], kind: 'stone-wall' },
      { pts: [[20, 3], [25.5, 3]], kind: 'hedge' },
      { pts: [[20, 3], [20, 7]], kind: 'hedge' },
      { pts: [[3, 13.4], [7.5, 13.4]], kind: 'hedge' },
      { pts: [[24, 10.5], [27.5, 10.5]], kind: 'stone-wall' },
    ],
    rooms: [
      { at: [2.5, 4], name: 'Salón', floor: 'parquet-oak' },
      { at: [7, 4], name: 'Cocina', floor: 'hydraulic' },
      { at: [22, 18], name: 'Comedor', floor: 'herringbone' },
      { at: [27.5, 18], name: 'Baño', floor: 'tile-white' },
      { at: [24, 23.5], name: 'Dormitorio', floor: 'parquet-walnut' },
      { at: [4, 22], name: 'Taller', floor: 'concrete' },
      { at: [15, 11], name: 'Plaza', kind: 'patio', floor: 'paving' },
    ],
    openings: [
      { at: [2.6, 9], type: 'entrance' },
      { at: [9, 6.6], type: 'door', w: 0.95 },
      { at: [5, 5.5], type: 'door', w: 0.95 },
      { at: [9, 2.8], type: 'window', w: 1.4 },
      { at: [7, 9], type: 'window' },
      { at: [19, 18.4], type: 'door', w: 1 },
      { at: [22, 16], type: 'window', w: 1.6 },
      { at: [23, 21], type: 'door', w: 0.95 },
      { at: [25, 18.5], type: 'door', w: 0.95 },
      { at: [28, 16], type: 'small-window' },
      { at: [19, 23.6], type: 'door', w: 0.95 },
      { at: [8, 21], type: 'balcony', w: 2.6 },
      { at: [3, 18], type: 'window', w: 1.6 },
      { at: [5.8, 18], type: 'door', w: 1 },
    ],
    facade: 'render',
    roomFinishes: { Baño: 'tile-metro' },
    items: [
      // Square
      { c: 'tree', at: [14.6, 12.4], w: 3.4, d: 3.4, h: 4.6 },
      { c: 'planter-box', at: [13, 11.2] },
      { c: 'planter-box', at: [16.2, 13.6] },
      { c: 'bench', at: [12.6, 13.4], face: 'E', w: 1.6 },
      { c: 'bench', at: [16.8, 11.4], face: 'W', w: 1.6 },
      { c: 'car', at: [12.4, 4.4], face: 'E', color: '#2f6fb0' },
      { c: 'car', at: [26.6, 13.4], face: 'N', color: '#8a1c1c' },
      { c: 'dumpster', at: [10.2, 17.2] },
      { c: 'concrete-barrier', at: [17.6, 7.8] },
      { c: 'sandbags', at: [10.6, 9.8] },
      { c: 'crate', at: [21.6, 12.4] },
      { c: 'crate-small', at: [22.6, 12.2] },
      { c: 'barrel', at: [17.8, 17.2] },
      { c: 'barrel', at: [17.3, 17.9], color: '#c9992e' },
      { c: 'pallet-goods', at: [15.6, 24.6] },
      { c: 'pallet-goods', at: [17, 21.8] },
      { c: 'outdoor-table', at: [23.2, 5.6] },
      { c: 'outdoor-chair', at: [22, 5.6], face: 'E' },
      { c: 'outdoor-chair', at: [24.4, 5.6], face: 'W' },
      { c: 'bbq', at: [27.9, 1.2] },
      { c: 'tree', at: [28, 6.4], w: 2.4, d: 2.4 },
      { c: 'tree', at: [10.4, 24], w: 2.2, d: 2.2 },
      { c: 'football', at: [19.2, 9.6] },
      { c: 'traffic-cone', at: [15.4, 6] },
      { c: 'traffic-cone', at: [9.8, 3] },
      { c: 'bicycle', at: [2, 11.4] },
      { c: 'bottle', at: [22.9, 5.6], z: 0.74 },
      { c: 'fruit-bowl', at: [23.4, 5.7], z: 0.74 },
      { c: 'market-stall', at: [19, 14.3] },
      { c: 'market-stall', at: [10, 13.4], face: 'E' },
      { c: 'fruit-crate', at: [20.6, 14.4] },
      { c: 'fruit-crate', at: [20.6, 14.9] },
      { c: 'fruit-crate', at: [9.8, 15.1], face: 'E' },
      { c: 'pumpkin', at: [21.5, 12.4], z: 1 },
      { c: 'watermelon', at: [9.8, 15.1], z: 0.32 },
      { c: 'street-lamp', at: [13.4, 16.6] },
      { c: 'street-lamp', at: [18, 5.6] },
      { c: 'moped', at: [15, 1.4] },
      { c: 'hay-bale', at: [12.6, 25.2] },
      { c: 'hay-bale', at: [13.7, 24.5], face: 'E' },
      { c: 'wheelbarrow', at: [9.8, 19.2] },
      { c: 'gnome', at: [21, 2.4] },
      { c: 'lantern', at: [23.5, 5.4], z: 0.74 },
      { c: 'puddle', at: [16.6, 3.2] },
      { c: 'bush', at: [28.8, 9.2] },
      // The pond, and green against the walls
      ...at([[20.4, 9.9], [25, 8]], { c: 'rock-small' }),
      ...at([[1.4, 15.4], [18, 24.9]], { c: 'tree', w: 2.4, d: 2.4, h: 4.2 }),
      ...at([[7.4, 10], [20.8, 15.3], [17.9, 20.9], [3, 17.3]], { c: 'flower-bed', w: 1.6, d: 0.7 }),
      // Living room
      { c: 'sofa', at: [2.4, 5.4], face: 'S' },
      { c: 'coffee-table', at: [2.4, 4] },
      { c: 'books', at: [2.1, 4], z: 0.42 },
      { c: 'game-console', at: [2.4, 1], z: 0.5 },
      { c: 'tv-unit', at: [2.4, 0.4], wall: true },
      { c: 'tv', at: [0, 0], onPrev: true },
      { c: 'bookshelf', at: [0.4, 7.4], wall: true },
      { c: 'sneakers', at: [1.4, 8.4] },
      { c: 'umbrella-stand', at: [3.6, 8.6] },
      { c: 'guitar', at: [4.5, 1] },
      // Kitchen
      { c: 'kitchen-counter', at: [6.8, 0.4], wall: true },
      { c: 'cooking-pot', at: [6.4, 0.45], z: 0.9 },
      { c: 'mug', at: [7.5, 0.5], z: 0.9 },
      { c: 'fridge', at: [8.4, 0.5], wall: true },
      { c: 'round-table', at: [7.1, 4.4] },
      { c: 'pizza-box', at: [7.1, 4.4], z: 0.75 },
      { c: 'chair', at: [6.2, 4.4], face: 'E' },
      { c: 'chair', at: [7.9, 4.4], face: 'W' },
      { c: 'bin', at: [5.5, 8.5] },
      // Dining room
      { c: 'dining-table', at: [22, 18.8] },
      { c: 'plate', at: [21.6, 18.6], z: 0.75 },
      { c: 'plate', at: [22.4, 18.6], z: 0.75 },
      { c: 'water-bottle', at: [22, 18.9], z: 0.75 },
      { c: 'chair', at: [21.6, 18], face: 'N' },
      { c: 'chair', at: [22.4, 18], face: 'N' },
      { c: 'sideboard', at: [23.9, 16.4], wall: true, w: 1.3 },
      { c: 'vase', at: [23.9, 16.4], z: 0.8 },
      // Bathroom
      { c: 'bathtub', at: [28.4, 20.6], wall: true },
      { c: 'toilet', at: [29.6, 18.6], wall: true },
      { c: 'vanity', at: [26.6, 16.3], wall: true },
      { c: 'bath-mirror', at: [26.6, 16.2] },
      { c: 'slippers', at: [27.4, 19.4] },
      // Bedroom
      { c: 'bed-double', at: [27.4, 25.6], wall: true },
      { c: 'nightstand', at: [25.9, 25.7], wall: true },
      { c: 'alarm-clock', at: [25.9, 25.7], z: 0.5 },
      { c: 'wardrobe', at: [22, 25.6], wall: true },
      { c: 'backpack', at: [25.2, 21.4] },
      { c: 'dumbbells', at: [29.2, 21.8] },
      { c: 'fan', at: [24.6, 25.4] },
      // Workshop
      { c: 'workbench', at: [0.5, 22], wall: true },
      { c: 'toolbox', at: [0, 0], onPrev: true, z: 0.9 },
      { c: 'metal-shelf', at: [2.4, 25.6], wall: true },
      { c: 'paint-bucket', at: [3.6, 25.4] },
      { c: 'crate', at: [6.6, 24.8] },
      { c: 'pallet-goods', at: [4.6, 21.6] },
      { c: 'generator', at: [1.2, 18.8] },
      { c: 'tires', at: [7.2, 18.8] },
      { c: 'skateboard', at: [6.6, 22.8] },
    ],
  };
  floor.items.push(...weeds(1187, floor.items, [
    [[9.8, 25, 18.4, 25.5], 7],
    [[0.5, 10, 1, 17.4], 6, ['tall-grass', 'fern', 'bush']],
    [[10.4, 0.5, 29.4, 1], 12, ['tall-grass', 'fern', 'bush']],
    [[28.9, 2, 29.5, 15], 8],
    [[20.5, 3.4, 20.9, 7], 3, ['fern']],
  ]));
  const plan = paint(buildPlan('house', floor, [], { wallHeight: 2.8 }), { Salón: '#e3d6bf', Cocina: '#cfdcd3', Comedor: '#d8c2ae', Dormitorio: '#c3cfdd', Taller: '#c9c6bf' });
  return { ...plan, relief: [{ id: 'estanque', ring: Array.from({ length: 16 }, (_, i): Vec2 => [22.6 + Math.cos((i / 8) * Math.PI) * 2.4, 9 + Math.sin((i / 8) * Math.PI) * 1.5]), height: -0.45, bank: 0.8, water: 0.3 }] };
}

/** Shooting range: lanes with targets at 8, 16, 24 and 34 m. */
function range(): PlanContent {
  const lanes = [2.4, 5, 7.6, 10.2];
  const floor: FloorSpec = {
    outline: [[0, 0, 13, 42]],
    walls: [rect(0, 0, 13, 42)],
    rooms: [{ at: [6, 20], name: 'Galería de tiro', floor: 'concrete' }],
    openings: [],
    items: [
      ...[3.7, 6.3, 8.9].map((x) => ({ c: 'workbench', at: [x, 5] as [number, number], w: 1.2, d: 0.6 })),
      ...lanes.map((x, i) => ({ c: 'target', at: [x + 0.6, [12, 20, 28, 38][i]!] as [number, number], face: 'S' as const })),
      ...lanes.map((x, i) => ({ c: 'target', at: [x - 0.8, [28, 12, 38, 20][i]!] as [number, number], face: 'S' as const })),
      { c: 'bottle', at: [3.4, 5], z: 0.9 },
      { c: 'can', at: [3.7, 5], z: 0.9 },
      { c: 'can', at: [6.1, 5], z: 0.9 },
      { c: 'water-bottle', at: [6.5, 5], z: 0.9 },
      { c: 'vase', at: [8.7, 5], z: 0.9 },
      { c: 'mug', at: [9.1, 5], z: 0.9 },
      { c: 'crate', at: [1.2, 17] },
      { c: 'crate-small', at: [1.2, 17], z: 1 },
      { c: 'bottle', at: [1.2, 17], z: 1.6 },
      { c: 'crate', at: [11.7, 24] },
      { c: 'football', at: [11.7, 24], z: 1 },
      { c: 'barrel', at: [11.9, 14] },
      { c: 'can', at: [11.9, 14], z: 0.88 },
      { c: 'sandbags', at: [6.4, 24] },
      { c: 'locker', at: [1.2, 0.4], wall: true },
      { c: 'military-crate', at: [11.4, 0.6], wall: true },
      { c: 'wall-clock', at: [6.5, 0.2] },
      { c: 'fire-extinguisher', at: [9.4, 0.4], wall: true },
      { c: 'weapon-rack', at: [3.2, 0.4], wall: true },
      { c: 'weapon-crate', at: [11.6, 30] },
      { c: 'pumpkin', at: [11.6, 30], z: 0.5 },
      { c: 'watermelon', at: [11.9, 24.3], z: 1 },
      { c: 'rubber-duck', at: [6.3, 5], z: 0.9 },
    ],
    lights: [4, 12, 20, 28, 36].map((y) => ({ at: [6.5, y] as [number, number], lumens: 2600 })),
  };
  return paint(buildPlan('commercial', floor, [], { wallHeight: 3.4 }), { 'Galería de tiro': '#b9bfc4' });
}

const D = 180;
export const BUILTIN_MAPS: BuiltinMap[] = [
  make('warehouse', 'Almacén 47', 'Nave industrial con contenedores, oficinas y muelle de carga. Líneas largas y rincones cerrados.', warehouse, {
    bots: 7,
    border: 'cliffs',
    zones: [[13.4, 14.2, 2.4], [14, 4.6, 2.2], [24, 14.4, 2.2]],
    pickups: [
      [7.1, 15.6, 'weapon', 'rocket-launcher'], [14, 4.3, 'weapon', 'missile-launcher'], [21.4, 22.4, 'weapon', 'sniper'], [2, 13.4, 'weapon', 'shotgun'],
      [18, 22.6, 'weapon', 'grenade-launcher'], [22, 18.2, 'health'], [24.8, 22, 'armor'], [1.2, 6, 'health'], [27, 14, 'ammo'], [7, 21.8, 'armor'], [12.6, 9.4, 'ammo'], [22, 1.6, 'health'],
    ],
  }),
  make('village', 'La Plaza', 'Tres casas alrededor de una plaza: ventanas, setos y coches para cubrirse.', village, {
    bots: 7,
    sky: 'sunset',
    zones: [[14.6, 9, 2.4], [22, 14, 2], [4, 15.6, 2]],
    // Each house has two doors.
    gates: [[2.6, 9, 750, 'Casa pequeña'], [9, 6.6, 750, 'Casa pequeña'], [19, 18.4, 1250, 'Casa grande'], [19, 23.6, 1250, 'Casa grande'], [8, 21, 2000, 'Refuerzos'], [5.8, 18, 2000, 'Refuerzos']],
    depot: { p: [2.8, 23.4], level: null },
  }),
  ...bigMaps(make, paint),
  make('castle', 'Castillo del Cuervo', 'Cuatro torres unidas por murallas que se recorren por dentro y por arriba, y en medio el patio, la capilla y la torre del homenaje.', castle, {
    max: 24, bots: 11, sky: 'sunset', border: 'forest',
    // The keep, with its two ways in from the walls above, is what costs the most.
    gates: [
      [8, 21, 750, 'Capilla'], [17, 21, 750, 'Capilla'],
      ...[[43, 18], [43, 26], [52, 22]].map(([x, y]): Door => [x!, y!, 750, 'Caballerizas']),
      ...[[48, 42], [54, 36], [49.75, 37.75]].map(([x, y]): Door => [x!, y!, 1250, 'Campanario']),
      ...[[48, 42], [54, 36]].map(([x, y]): Door => [x!, y!, 1250, 'Campanario', 1]),
      ...[[18, 42], [42, 42], [25, 32], [37, 32]].map(([x, y]): Door => [x!, y!, 2000, 'Refuerzos']),
      ...[[18, 42.4], [42, 42.4]].map(([x, y]): Door => [x!, y!, 2000, 'Refuerzos', 1]),
    ],
    depot: { p: [29, 40.5], level: null },
  }),
  make('submarine', 'Submarino Calamar', 'Dos cubiertas estrechas llenas de máquinas, escotillas a los dos lados y la vela por fuera, en mitad del mar: siempre hay alguien detrás, y quien cae al agua no vuelve.', () => paint(submarine(), { 'Sala de máquinas': '#7f9488', Baterías: '#8b969e', Pañol: '#a5967a', 'Sala de torpedos': '#7c8a72', Literas: '#b9a98a', Cocina: '#d5dcda', Comedor: '#b98f6a', 'Sala de mando': '#6d7f8c', Sonar: '#5f7078', 'Camarote del capitán': '#a87c58', Vela: '#8b969e' }), { max: 14, bots: 6, sky: 'night', border: 'sea', sea: 4.5 }),
  make('lunar', 'Base Lunar', 'Módulos, túneles y un cráter bajo una cúpula en la Luna. Se salta altísimo y se cae despacio, pero de aquí no sale nadie, ni vivo ni muerto.', () => paint(lunar(), { 'Módulo central': '#aab4bd', 'Túnel oeste': '#8d979f', 'Túnel este': '#8d979f', Hábitat: '#c4b394', Laboratorio: '#d3dbdf', Hangar: '#9a9fa3', Invernadero: '#a9bfa2', Observatorio: '#7f8d9c' }), { max: 20, bots: 9, sky: 'space', border: 'crater', gravity: 0.4, sealed: true,
    // Against the undead one starts in the crater and the central module; each module has three doors, all in one payment.
    gates: [
      ...[[12, 18], [8, 23], [8, 13]].map(([x, y]): Door => [x!, y!, 750, 'Hábitat']),
      ...[[14.5, 8], [9, 5.5], [20, 5.5]].map(([x, y]): Door => [x!, y!, 750, 'Invernadero']),
      ...[[36, 18], [40, 23], [40, 13]].map(([x, y]): Door => [x!, y!, 1250, 'Laboratorio']),
      ...[[24, 28], [17, 31], [31, 31]].map(([x, y]): Door => [x!, y!, 2000, 'Refuerzos']),
    ],
    depot: { p: [24, 31], level: null } }),
  make('jungle', 'Selva del Jaguar', 'Un río que se cruza por los puentes o a pie, un campamento, un templo en ruinas y, en medio, la casa del árbol con su puente colgante.', () => paint(jungle(), { Templo: '#a59a8a', Cabaña: '#a58560', 'Casa del árbol': '#b08d5f' }), { max: 18, bots: 8, border: 'forest' }),
  make('market', 'Hipermercado Ganga', 'Pasillos llenos de cosas, carritos que se empujan, almacén y una exposición de muebles arriba. El mejor sitio para esconderse de objeto.', () => paint(market(), { Tienda: '#dfe5e2', Almacén: '#b7a98f', Personal: '#8fa9b0', Cafetería: '#d0a878', Exposición: '#e2d6c2' }), { max: 20, bots: 9 }),
  make('hamlet', 'La Aldea', 'Seis edificios y dos plazas, la del pozo y la del mercado. Desde la buhardilla del ayuntamiento se ve todo, si nadie sube por la escalera.', () => paint(hamlet(), { Taberna: '#b08a5a', Ayuntamiento: '#d9cdb0', 'Salón de plenos': '#c9a27a', Ultramarinos: '#9fb3a0', Panadería: '#ece6d8', Posada: '#b5895c', Escuela: '#cfd8cf', Biblioteca: '#8fa08c', 'Casa del maestro': '#d6c3a0', Buhardilla: '#9a7650' }), { max: 24, bots: 11, sky: 'sunset', border: 'forest' }),
  make('park', 'Parque de las Acacias', 'Templete, rosaleda, zona infantil con tobogán y columpios, estanque con puente y una cafetería con mirador. Casi todo al aire libre: cuidado con quien esté en lo alto.', () => paint(park(), { Cafetería: '#e0c79a' }), { max: 20, bots: 9 }),
  make('hangar', 'Hangar 7', 'Un avión de carga en medio y tres plantas alrededor. Se entra por su rampa, y de galería a galería se cruza andando por las alas.', () => paint(hangar(), { Hangar: '#8d979f', 'Galería de proa': '#9aa4ab', 'Galería de popa': '#9aa4ab', Pasarelas: '#a9b1b6', Almacén: '#a5967a', Taller: '#b9826a', Oficina: '#c4ccd0', Vestuario: '#a9bfc4', 'Sala de pilotos': '#5f7f95', Cantina: '#d8c9a0' }), { max: 24, bots: 11,
    lifts: [{ id: 'lift-0', p: [41.13, 15], rot: -Math.PI / 2, w: 2.2, d: 2, speed: 2.5 }] }),
  make('arena', 'La Arena', 'El mapa de los Juegos del hambre: una plaza con las mejores armas y, alrededor, una selva con su templo, un pueblo, un aeródromo y unas ruinas junto al lago.', () => paint(arena(), ARENA_PAINT), { max: 24, bots: 15, border: 'forest', arena: { p: [60, 60], r: 12.6 } }),
  make('valley', 'El Valle', 'Una granja con su maizal, un bosque y un arroyo que se vadea. Hecho para la Caza del humano: campo abierto, y a cubierto solo bajo los árboles.', () => paint(valley(), VALLEY_PAINT), { max: 24, bots: 11, border: 'forest' }),
  make('quarry', 'La Cantera', 'Un hoyo enorme, escombreras, un desguace y una gasolinera junto a la carretera. Poca sombra: desde el aire se ve casi todo.', () => paint(quarry(), QUARRY_PAINT), { max: 24, bots: 11, sky: 'sunset' }),
  make('house', 'Casa de dos plantas', 'Chalet con jardín y escalera entre plantas: combates a corta distancia.', sample('house'), { bots: 4 }),
  make('office', 'Oficina', 'Planta diáfana con columnas, sala de reuniones y despacho.', sample('office'), { bots: 4 }),
  make('curved-garden', 'Casa del jardín curvo', 'Terraza y jardín redondeados, con seto y barandilla de cristal.', sample('curved-garden'), { bots: 4, border: 'forest', sky: 'sunset' }),
  make('flat', 'Piso de 70 m²', 'Pasillo y habitaciones pequeñas: caos asegurado.', sample('flat'), { bots: 3, sky: 'night' }),
  make('range', 'Campo de tiro', 'Galería con dianas a varias distancias para probar el arsenal.', range, {
    bots: 4,
    spawns: [[6.3, 2.4, 0, 'a'], [3, 2.4, 0], [9.6, 2.4, 0], [3.6, 15, D, 'b'], [6.2, 21, D, 'b'], [8.8, 31, D, 'b'], [4.6, 36, D, 'b']],
    pickups: [
      [2, 3.4, 'weapon', 'sniper'], [11, 3.4, 'weapon', 'rocket-launcher'], [11, 6.4, 'weapon', 'missile-launcher'], [2, 6.4, 'weapon', 'grenade-launcher'], [11.6, 2, 'ammo'],
    ],
  }),
];

/** Where the tutorial begins. It isn't in the lists of maps: nobody fights here. */
export const TRAINING: BuiltinMap = make('academy', 'La Academia', 'El circuito, la galería de tiro y el taller donde se aprende a jugar.', () => paint(academy(), { Recepción: '#e3d6bf', Pista: '#c9d6dd', Foso: '#c9d6dd', 'Salida del túnel': '#c9d6dd', Escalera: '#dfe5e2', 'Galería de tiro': '#b9bfc4', Taller: '#cfc6b4', Almacén: '#cfc6b4', Descansillo: '#dfe5e2' }), {
  border: 'forest',
  bots: 0,
  spawns: [[2, 3.5, -90], [3.2, 14.5, -90], [26.4, 12, -90]],
  pickups: [[3.2, 19.6, 'weapon', 'shotgun'], [6, 20.4, 'health'], [7.6, 20.4, 'armor']],
  lifts: [{ id: 'lift-0', p: [41.13, 4.5], rot: -Math.PI / 2, w: 2.2, d: 2, speed: 2.5 }],
});
