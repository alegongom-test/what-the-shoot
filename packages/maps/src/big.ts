import { buildPlan, nodeMap, rect, roomAt, SLAB_THICKNESS, wallPoint, type FloorSpec, type PlanContent, type Vec2 } from '@wts/core';
import type { BuiltinMap, Extras } from './builtin';
import type { Lift } from './schema';

/** The big maps: several floors, lifts and room for up to 24. */
export type Item = FloorSpec['items'][number];
export type P = [number, number];

/** The same thing in several places. */
export const at = (points: P[], item: Omit<Item, 'at'>): Item[] => points.map((p) => ({ ...item, at: p }));
/** A table with its chairs. */
export const table = (x: number, y: number): Item[] => [
  { c: 'round-table', at: [x, y] },
  { c: 'chair', at: [x - 0.85, y], face: 'E' },
  { c: 'chair', at: [x + 0.85, y], face: 'W' },
];
/** Plants that stop nobody, scattered over some places (always the same way) and away from everything else. */
export function weeds(seed: number, taken: Item[], patches: readonly [area: readonly [number, number, number, number], n: number, kinds?: readonly string[]][], gap = 1.3): Item[] {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: Item[] = [];
  for (const [[x0, y0, x1, y1], n, kinds = ['tall-grass', 'fern', 'tall-grass']] of patches)
    for (let k = 0, left = n; k < n * 12 && left; k++) {
      const p: P = [x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)];
      const c = kinds[Math.floor(rnd() * kinds.length)]!;
      const turn = Math.floor(rnd() * 360);
      if ([...taken, ...out].some((t) => Math.hypot(t.at[0] - p[0], t.at[1] - p[1]) < gap)) continue;
      out.push({ c, at: p, turn });
      left--;
    }
  return out;
}
/** Two desks back to back, with their screens. */
const desks = (x: number, y: number): Item[] => [
  { c: 'desk', at: [x, y], face: 'S' },
  { c: 'monitor', at: [x, y + 0.1], z: 0.75 },
  { c: 'laptop', at: [x + 0.45, y - 0.1], z: 0.75 },
  { c: 'office-chair', at: [x, y - 0.75], face: 'N' },
  { c: 'desk', at: [x, y + 0.72], face: 'N' },
  { c: 'monitor', at: [x, y + 0.62], z: 0.75, face: 'N' },
  { c: 'office-chair', at: [x, y + 1.5] },
];
/** Lift against a wall. `to`: way the doors look, on the plan. */
const lift = (id: string, p: P, to: 'N' | 'S' | 'E' | 'W', size: Partial<Lift> = {}): Lift => ({ id, p, rot: { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 }[to], w: 2.2, d: 2, speed: 2.5, ...size });

// ---------------------------------------------------------------- Torre Mirador
const LIFTS = [9, 17, 25];

/** A tower of three floors around a void, with three glass lifts on its south front. */
function tower(): PlanContent {
  const doors: FloorSpec['openings'] = LIFTS.map((x) => ({ at: [x, 0], type: 'balcony', w: 1.8, h: 2.3 }));
  const windows = (skip: P[] = []): FloorSpec['openings'] =>
    ([[4, 0], [13, 0], [21, 0], [30, 0], [0, 4], [0, 12], [0, 20], [34, 4], [34, 12], [34, 20], [8, 24], [17, 24], [26, 24]] as P[])
      .filter((p) => !skip.some((s) => s[0] === p[0] && s[1] === p[1]))
      .map((p) => ({ at: p, type: 'window', w: 2.8, h: 1.9 }));
  const shell = rect(0, 0, 34, 24);
  const hole = { ...rect(12, 8, 22, 16), kind: 'glass' as const, t: 0.06 };
  const columns = at([[11.4, 7.4], [22.6, 7.4], [11.4, 16.6], [22.6, 16.6]], { c: 'column-square', w: 0.5, d: 0.5 });
  const ground: FloorSpec = {
    outline: [[0, 0, 34, 24]],
    facade: 'metal',
    walls: [shell, { pts: [[5, 24], [5, 18], [13, 18], [13, 24]], t: 0.15 }, { pts: [[21, 24], [21, 18], [29, 18], [29, 24]], t: 0.15 }],
    rooms: [
      { at: [17, 5], name: 'Vestíbulo', floor: 'marble' },
      { at: [9, 21], name: 'Cafetería', floor: 'parquet-walnut' },
      { at: [25, 21], name: 'Tienda', floor: 'tile-grey' },
    ],
    openings: [
      ...doors,
      ...windows([[17, 24], [0, 12], [34, 12], [13, 0], [21, 0]]),
      { at: [17, 24], type: 'balcony', w: 3, h: 2.6 },
      { at: [0, 12], type: 'balcony', w: 2, h: 2.4 },
      { at: [34, 12], type: 'balcony', w: 2, h: 2.4 },
      { at: [13, 0], type: 'balcony', w: 2, h: 2.4 },
      { at: [21, 0], type: 'balcony', w: 2, h: 2.4 },
      { at: [7.5, 18], type: 'balcony', w: 1.8 },
      { at: [13, 21], type: 'door', w: 1.1 },
      { at: [26.5, 18], type: 'balcony', w: 1.8 },
      { at: [21, 21], type: 'door', w: 1.1 },
    ],
    items: [
      { c: 'stairs', at: [1.12, 8], w: 2, d: 5 },
      { c: 'stairs', at: [32.88, 15.2], w: 2, d: 5, face: 'N' },
      ...columns,
      // Reception, under the void.
      { c: 'kitchen-island', at: [17, 13.4], w: 4.2, d: 0.9, h: 1.1, color: '#3c4650' },
      { c: 'monitor', at: [16, 13.5], z: 1.1, face: 'N' },
      { c: 'monitor', at: [18, 13.5], z: 1.1, face: 'N' },
      { c: 'office-chair', at: [16.2, 14.6] },
      { c: 'office-chair', at: [17.9, 14.6] },
      { c: 'planter-box', at: [14, 9.4], w: 2.4, d: 0.8, h: 0.8, color: '#5f6a72' },
      { c: 'planter-box', at: [20, 9.4], w: 2.4, d: 0.8, h: 0.8, color: '#5f6a72' },
      { c: 'plant', at: [13.4, 9.4], z: 0.6 },
      { c: 'plant', at: [20.6, 9.4], z: 0.6 },
      { c: 'sofa', at: [7.4, 6.2], face: 'E', color: '#35658a' },
      { c: 'sofa', at: [9.8, 6.2], face: 'W', color: '#35658a' },
      { c: 'coffee-table', at: [8.6, 6.2], face: 'E' },
      { c: 'sofa', at: [24.2, 6.2], face: 'E', color: '#8a4a35' },
      { c: 'sofa', at: [26.6, 6.2], face: 'W', color: '#8a4a35' },
      { c: 'coffee-table', at: [25.4, 6.2], face: 'E' },
      { c: 'locker', at: [4.4, 23.6], wall: true },
      { c: 'planter-box', at: [6.6, 13], face: 'E', w: 2.6, d: 0.6, h: 1 },
      { c: 'planter-box', at: [27.4, 11], face: 'E', w: 2.6, d: 0.6, h: 1 },
      { c: 'suitcase', at: [10.6, 4.6] },
      { c: 'suitcase', at: [23.4, 4.9], color: '#8a2c2c' },
      { c: 'cardboard-boxes', at: [30.4, 22.6] },
      // Café
      { c: 'kitchen-counter', at: [11, 23.6], wall: true, w: 3.4 },
      { c: 'coffee-maker', at: [11, 23.5], z: 0.9 },
      { c: 'fridge', at: [8.9, 23.5], wall: true },
      { c: 'kitchen-island', at: [10.6, 21.9], w: 3, d: 0.7, h: 1.05 },
      ...table(6.6, 20.2),
      ...table(9.6, 19.6),
      // Shop
      { c: 'metal-shelf', at: [23.6, 20.4], w: 2 },
      { c: 'metal-shelf', at: [23.6, 22], w: 2 },
      { c: 'metal-shelf', at: [27, 21.6], face: 'E', w: 2 },
      { c: 'storage-box', at: [23.2, 20.4], z: 1.8 },
      { c: 'vending-machine', at: [28.6, 23.4], wall: true },
      { c: 'shopping-cart', at: [22, 19] },
      { c: 'shopping-cart', at: [25.4, 23], face: 'E' },
      { c: 'photocopier', at: [13.3, 22.6], wall: true },
      { c: 'luggage-cart', at: [20.4, 3.4], face: 'E' },
      // Water under the void, and green by the doors
      { c: 'fountain', at: [17, 10.9] },
      ...at([[11.2, 1], [22.8, 1], [14.6, 23.2], [19.4, 23.2], [1, 14.4], [33, 9.4]], { c: 'planter' }),
    ],
    lights: ([[6, 4], [17, 3.5], [28, 4], [4, 13], [30, 12], [9, 21], [25, 21], [17, 20]] as P[]).map((p) => ({ at: p, lumens: 2200 })),
  };
  const offices: FloorSpec = {
    outline: [[0, 0, 34, 24]],
    facade: 'metal',
    walls: [shell, hole, { pts: [[5, 24], [5, 18], [13, 18], [13, 24]], kind: 'glass-wall' }, { pts: [[25, 24], [25, 18], [34, 18]], t: 0.12 }],
    rooms: [
      { at: [17, 4], name: 'Oficinas', floor: 'carpet' },
      { at: [17, 12], name: 'Hueco', kind: 'void' },
      { at: [9, 21], name: 'Sala de reuniones', floor: 'parquet-oak' },
      { at: [29, 21], name: 'Servidores', floor: 'tile-grey' },
    ],
    openings: [
      ...doors,
      ...windows([[26, 24]]),
      { at: [29.5, 24], type: 'window', w: 2.8, h: 1.9 },
      { at: [7, 18], type: 'door', w: 1.1 },
      { at: [13, 21], type: 'door', w: 1.1 },
      { at: [25, 21], type: 'door', w: 1.1 },
      { at: [29, 18], type: 'door', w: 1.1 },
    ],
    items: [
      { c: 'stairs', at: [1.12, 16], w: 2, d: 5 },
      { c: 'stairs', at: [32.88, 8], w: 2, d: 5, face: 'N' },
      ...columns,
      ...desks(6, 5),
      ...desks(6, 9),
      ...desks(8.8, 12.4),
      ...desks(28, 5.4),
      ...desks(25.6, 11.4),
      ...desks(28.4, 13.6),
      ...desks(17, 19.4),
      { c: 'filing-cabinet', at: [20.4, 23.5], wall: true },
      { c: 'filing-cabinet', at: [21, 23.5], wall: true },
      { c: 'bookshelf', at: [13.4, 22.8], wall: true },
      { c: 'sofa', at: [13, 4], face: 'N' },
      { c: 'sofa', at: [21, 4], face: 'N' },
      { c: 'vending-machine', at: [23, 23.4], wall: true },
      { c: 'plant', at: [11.4, 1] },
      { c: 'plant', at: [22.8, 1] },
      { c: 'dining-table', at: [9, 21.2], w: 3.6, d: 1.3 },
      ...at([[8, 20.1], [10, 20.1]], { c: 'office-chair', face: 'N' }),
      ...at([[8, 22.3], [10, 22.3]], { c: 'office-chair' }),
      { c: 'photocopier', at: [24.6, 19.2], wall: true },
      { c: 'water-cooler', at: [15.4, 23.7], wall: true },
      { c: 'globe', at: [5.5, 8.95], z: 0.75 },
      { c: 'trophy', at: [27.85, 13.5], z: 0.75 },
      ...at([[27, 21], [28.4, 21], [31, 21], [32.4, 21]], { c: 'locker', w: 0.8, d: 1.6, h: 2.1, color: '#23282e' }),
      { c: 'air-conditioner', at: [30, 23.8] },
      { c: 'generator', at: [33.2, 23.2], wall: true },
    ],
    lights: ([[6, 6], [28, 6], [17, 4], [5, 14], [28, 13], [9, 21], [30, 21], [18, 20]] as P[]).map((p) => ({ at: p, lumens: 2200 })),
  };
  const lookout: FloorSpec = {
    outline: [[0, 0, 34, 24]],
    facade: 'metal',
    walls: [
      { pts: [[0, 24], [0, 0], [34, 0], [34, 17]], t: 0.25 },
      { pts: [[0, 24], [13, 24]], t: 0.25 },
      { pts: [[13, 24], [13, 17], [34, 17]], t: 0.25 },
      { pts: [[13, 24], [34, 24], [34, 17]], kind: 'glass' },
      { ...hole, pts: [[12, 8], [22, 8], [22, 16], [12, 16]] },
      { pts: [[5, 24], [5, 18], [13, 18]], t: 0.12 },
    ],
    rooms: [
      { at: [17, 4], name: 'Restaurante', floor: 'herringbone' },
      { at: [17, 12], name: 'Hueco', kind: 'void' },
      { at: [9, 21], name: 'Cocina', floor: 'tile-white' },
      { at: [24, 21], name: 'Terraza', kind: 'terrace', floor: 'deck' },
    ],
    roomFinishes: { Cocina: 'tile-metro' },
    openings: [
      ...doors,
      ...windows([[17, 24], [26, 24], [34, 20]]),
      { at: [17, 17], type: 'balcony', w: 2.4, h: 2.4 },
      { at: [29, 17], type: 'balcony', w: 2.4, h: 2.4 },
      { at: [23, 17], type: 'window', w: 3, h: 1.9 },
      { at: [7, 18], type: 'door', w: 1.1 },
      { at: [13, 21], type: 'door', w: 1.1 },
    ],
    items: [
      ...at([[11.4, 7.4], [22.6, 7.4]], { c: 'column-square', w: 0.5, d: 0.5 }),
      ...table(6, 4),
      ...table(6, 8),
      ...table(9.4, 11),
      ...table(14.6, 5),
      ...table(19.4, 5),
      ...table(25.6, 9.4),
      ...table(25.6, 13.4),
      ...table(29.4, 12.4),
      { c: 'kitchen-island', at: [28.4, 4.6], w: 4.4, d: 0.8, h: 1.1, color: '#5a3d2b' },
      ...at([[27, 5.6], [28.4, 5.6], [29.8, 5.6]], { c: 'bar-stool' }),
      { c: 'bottle', at: [27.6, 4.6], z: 1.1 },
      { c: 'bottle', at: [28.1, 4.6], z: 1.1 },
      { c: 'bottle', at: [29.2, 4.6], z: 1.1 },
      { c: 'planter-box', at: [9.4, 6.6], w: 2.4, d: 0.6, h: 1 },
      { c: 'planter-box', at: [24, 6.4], face: 'E', w: 2.4, d: 0.6, h: 1 },
      { c: 'kitchen-counter', at: [9.4, 23.6], wall: true, w: 4 },
      { c: 'fridge', at: [5.4, 22.8], wall: true },
      { c: 'kitchen-island', at: [9.4, 21], w: 2.6 },
      { c: 'cooking-pot', at: [9, 21], z: 0.9 },
      { c: 'outdoor-sofa', at: [15.4, 22.4], face: 'E' },
      { c: 'planter-box', at: [20, 20.4], face: 'E', w: 2.4, d: 0.8, h: 1 },
      { c: 'outdoor-table', at: [23.6, 21.6] },
      { c: 'outdoor-chair', at: [22.4, 21.6], face: 'E' },
      { c: 'outdoor-chair', at: [24.8, 21.6], face: 'W' },
      { c: 'parasol', at: [23.6, 21.6] },
      { c: 'planter-box', at: [27.4, 21], face: 'E', w: 2.4, d: 0.8, h: 1 },
      { c: 'lounger', at: [30.4, 21.6] },
      { c: 'lounger', at: [31.8, 21.6] },
    ],
    lights: ([[6, 6], [17, 3.5], [28, 6], [17, 12], [5, 14], [28, 13], [9, 21]] as P[]).map((p) => ({ at: p, lumens: 2200 })),
  };
  return buildPlan('commercial', ground, [{ name: 'Oficinas', floor: offices }, { name: 'Mirador', floor: lookout }], { wallHeight: 3.2, wallThickness: 0.2 });
}

// ---------------------------------------------------------------- El Carguero
/** A cargo ship in a dry dock: its hold below, and on deck the containers and the bridge. */
function freighter(): PlanContent {
  const RUNGS = 3 + SLAB_THICKNESS;
  const hold: FloorSpec = {
    outline: [[0, 6, 50, 12]],
    facade: 'metal',
    walls: [
      { pts: [[0, 6], [50, 6], [60, 12], [50, 18], [0, 18]], closed: true, t: 0.25 },
      { pts: [[0, 6], [0, 0], [50, 0], [50, 6]], kind: 'parapet' },
      { pts: [[14, 6], [14, 18]], t: 0.2 },
      { pts: [[46, 6], [46, 18]], t: 0.2 },
    ],
    rooms: [
      { at: [30, 12], name: 'Bodega', floor: 'concrete' },
      { at: [7, 12], name: 'Sala de máquinas', floor: 'tile-grey' },
      { at: [52, 12], name: 'Pañol de proa', floor: 'concrete' },
      { at: [25, 3], name: 'Muelle', kind: 'patio', floor: 'paving' },
    ],
    openings: [
      { at: [5, 6], type: 'balcony', w: 1.6, h: 2.2 },
      { at: [23, 6], type: 'balcony', w: 3.2, h: 2.5 },
      { at: [37, 6], type: 'balcony', w: 3.2, h: 2.5 },
      { at: [48, 6], type: 'door', w: 1.2 },
      { at: [14, 8.4], type: 'balcony', w: 1.6 },
      { at: [14, 15.6], type: 'balcony', w: 1.6 },
      { at: [46, 9], type: 'balcony', w: 1.6 },
      { at: [46, 15], type: 'balcony', w: 1.6 },
      { at: [0, 12], type: 'balcony', w: 1.8, h: 2.3 },
    ],
    items: [
      // Ways up: two gangways on the dock, one in the engine room and one in the bow.
      { c: 'stairs', at: [18, 3.3], w: 2, d: 4.2 },
      { c: 'stairs', at: [42, 3.3], w: 2, d: 4.2 },
      { c: 'stairs', at: [10.4, 16.9], w: 1.9, d: 4.4, face: 'W' },
      { c: 'stairs', at: [50.4, 12], w: 1.8, d: 4.6, face: 'W' },
      // And two ladders: up the hull and out of the aft hatch.
      { c: 'wall-ladder', at: [34.4, 5.8], h: RUNGS },
      { c: 'wall-ladder', at: [25.2, 14.5], wall: false, h: RUNGS },
      // Dock
      { c: 'container', at: [28.6, 1.6], face: 'E', color: '#b5482f' },
      { c: 'container', at: [8, 1.7], face: 'E', color: '#2f6f8f' },
      { c: 'pallet-goods', at: [23, 2.4] },
      { c: 'pallet-goods', at: [13.2, 2] },
      { c: 'crate', at: [33.6, 3.8] },
      { c: 'crate-small', at: [34.6, 3.7] },
      { c: 'concrete-barrier', at: [37.6, 2.4] },
      { c: 'barrel', at: [46, 4.6] },
      { c: 'barrel', at: [46.6, 4.2], color: '#c9992e' },
      { c: 'tires', at: [2, 4.6] },
      { c: 'traffic-cone', at: [20.6, 4.8] },
      { c: 'traffic-cone', at: [25.4, 4.8] },
      ...at([[3.6, 0.7], [15.4, 0.7], [24, 0.7], [33.4, 0.7], [39.8, 0.7]], { c: 'bollard' }),
      { c: 'rope-coil', at: [32.4, 1.1] },
      { c: 'rope-coil', at: [44.6, 1.2] },
      { c: 'anchor', at: [46.4, 1.2] },
      { c: 'fishing-net', at: [1, 1.4], face: 'E' },
      ...at([[12.6, 5.7], [30, 5.7]], { c: 'lifebuoy' }),
      { c: 'puddle', at: [20.6, 1.6] },
      { c: 'puddle', at: [36.4, 4.6], w: 2.2 },
      { c: 'wet-ground', at: [12.8, 4.2] },
      { c: 'wet-ground', at: [31.6, 3.6] },
      // Engine room
      { c: 'oxygen-tanks', at: [13.7, 12], wall: true },
      { c: 'puddle', at: [6, 12], color: '#3a3a36' },
      { c: 'generator', at: [4, 15], w: 2.6, d: 1.4, h: 1.5 },
      { c: 'generator', at: [4, 9.6], w: 2.6, d: 1.4, h: 1.5 },
      { c: 'pipes', at: [9, 10.4] },
      { c: 'barrel', at: [7.4, 13.4] },
      { c: 'barrel', at: [8, 13.7], color: '#8a2c2c' },
      { c: 'workbench', at: [11, 6.5], wall: true },
      { c: 'toolbox', at: [0, 0], onPrev: true, z: 0.9 },
      { c: 'metal-shelf', at: [1.6, 17.6], wall: true },
      // Hold
      { c: 'container', at: [18.4, 15.4], face: 'E', color: '#3f7f4a' },
      { c: 'container', at: [18.6, 10.2], color: '#c9992e' },
      { c: 'container', at: [29.8, 9.2], face: 'E', color: '#7a3b6b' },
      { c: 'container', at: [30, 16.2], face: 'E', color: '#b5482f' },
      { c: 'container', at: [42.4, 14], color: '#2f6f8f' },
      { c: 'crate', at: [23, 12.6] },
      { c: 'crate', at: [24.05, 12.6] },
      { c: 'crate', at: [23.5, 12.6], z: 1 },
      { c: 'crate-small', at: [22.8, 13.7] },
      { c: 'pallet-goods', at: [35.6, 12.6] },
      { c: 'pallet-goods', at: [37.2, 12.8], face: 'E' },
      { c: 'military-crate', at: [26.8, 13.4] },
      { c: 'pallet-goods', at: [40.4, 8.2] },
      { c: 'barrel', at: [33.6, 13.2] },
      { c: 'weapon-crate', at: [39.4, 16.9] },
      { c: 'ammo-box', at: [39.2, 16.9], z: 0.5 },
      { c: 'hand-truck', at: [38.8, 11.4] },
      { c: 'puddle', at: [27, 11.4] },
      // Bow
      { c: 'crate', at: [54, 9.9] },
      { c: 'crate', at: [54.4, 14] },
      { c: 'cardboard-boxes', at: [47.6, 16.8] },
    ],
    lights: ([[4, 12], [10, 9], [19, 12.8], [27, 12], [35, 8.2], [43, 10], [54, 12]] as P[]).map((p) => ({ at: p, lumens: 2400 })),
  };
  const hatch = (x0: number, x1: number) => ({ ...rect(x0, 9.4, x1, 14.6), kind: 'railing' as const, t: 0.06 });
  const deck: FloorSpec = {
    outline: [[0, 6, 50, 12]],
    facade: 'metal',
    walls: [
      rect(0, 6, 14, 18),
      { pts: [[8, 6], [8, 18]], t: 0.15 },
      { pts: [[14, 6], [50, 6], [60, 12], [50, 18], [14, 18]], kind: 'parapet' },
      hatch(22, 26),
      hatch(34, 39),
      ...[18, 42].map((x) => ({ pts: [[x - 1.3, 6], [x - 1.3, 1], [x + 1.3, 1], [x + 1.3, 6]] as P[], kind: 'railing' as const })),
    ],
    rooms: [
      { at: [11, 12], name: 'Puente de mando', floor: 'tile-grey' },
      { at: [4, 12], name: 'Camarotes', floor: 'parquet-walnut' },
      { at: [30, 12], name: 'Cubierta', kind: 'terrace', floor: 'deck' },
      { at: [24, 12], name: 'Escotilla de popa', kind: 'void' },
      { at: [36, 12], name: 'Escotilla de proa', kind: 'void' },
      { at: [16.85, 3], name: 'Pasarela de popa', kind: 'terrace', floor: 'deck' },
      { at: [40.85, 3], name: 'Pasarela de proa', kind: 'terrace', floor: 'deck' },
    ],
    openings: [
      { at: [18, 6], type: 'balcony', w: 2.4 },
      { at: [42, 6], type: 'balcony', w: 2.4 },
      // Where the ladders arrive.
      { at: [34.4, 6], type: 'balcony', w: 1 },
      { at: [25.2, 14.6], type: 'balcony', w: 1 },
      { at: [14, 8], type: 'balcony', w: 1.6 },
      { at: [14, 16], type: 'balcony', w: 1.6 },
      { at: [14, 12], type: 'window', w: 4, h: 1.7 },
      { at: [8, 9], type: 'door', w: 1.1 },
      { at: [8, 13], type: 'door', w: 1.1 },
      { at: [11, 6], type: 'window', w: 2.4, h: 1.7 },
      { at: [11, 18], type: 'window', w: 2.4, h: 1.7 },
      { at: [4, 6], type: 'window', w: 1.4 },
      { at: [4, 18], type: 'window', w: 1.4 },
      { at: [0, 12], type: 'balcony', w: 1.8, h: 2.3 },
    ],
    items: [
      // Bridge
      { c: 'kitchen-island', at: [12.6, 12], face: 'E', w: 3.4, d: 0.8, h: 1, color: '#36424d' },
      { c: 'monitor', at: [12.7, 11], face: 'W', z: 1 },
      { c: 'monitor', at: [12.7, 12.8], face: 'W', z: 1 },
      { c: 'office-chair', at: [11.4, 12], face: 'E' },
      { c: 'filing-cabinet', at: [8.5, 11], wall: true },
      // Cabins
      { c: 'bunk-bed', at: [0.6, 8.4], wall: true },
      { c: 'bunk-bed', at: [0.6, 15.8], wall: true },
      { c: 'locker', at: [6.8, 17.6], wall: true },
      { c: 'round-table', at: [4.6, 12] },
      { c: 'bench', at: [4.6, 10.8] },
      { c: 'fridge', at: [6.6, 6.5], wall: true },
      // Deck: containers to hide behind, and to climb with the crates.
      // (This one stands well away from the bridge's doors.)
      { c: 'container', at: [18.6, 14.4], color: '#b5482f' },
      { c: 'container', at: [29.4, 8], face: 'E', color: '#2f6f8f' },
      { c: 'container', at: [30, 13.6], face: 'E', color: '#3f7f4a' },
      { c: 'container', at: [30, 16.6], face: 'E', color: '#c9992e' },
      { c: 'container', at: [44.6, 15.4], face: 'E', color: '#7a3b6b' },
      { c: 'crate', at: [33.8, 16.8] },
      { c: 'crate-small', at: [34.8, 16.8] },
      { c: 'crate', at: [21, 7.6] },
      { c: 'crate', at: [41.4, 10.6] },
      { c: 'crate-small', at: [41.4, 11.7] },
      { c: 'pipes', at: [38, 16.8] },
      { c: 'pallet-goods', at: [20.9, 10.4] },
      { c: 'pallet-goods', at: [47, 9] },
      { c: 'military-crate', at: [25, 16.8] },
      { c: 'sandbags', at: [53.6, 10.4] },
      { c: 'barrel', at: [55, 14] },
      { c: 'barrel', at: [36, 7.6], color: '#8a2c2c' },
      ...at([[14.3, 9.4], [14.3, 14.6]], { c: 'lifebuoy' }),
      { c: 'anchor', at: [57, 12], face: 'E' },
      { c: 'rope-coil', at: [51.6, 8.4] },
      ...at([[49.6, 6.9], [49.6, 17.1]], { c: 'bollard' }),
      { c: 'puddle', at: [32, 11.4] },
      { c: 'puddle', at: [17.4, 8.2] },
    ],
    lights: ([[11, 9.6], [4, 14]] as P[]).map((p) => ({ at: p, lumens: 2000 })),
  };
  return buildPlan('commercial', hold, [{ name: 'Cubierta', floor: deck }], { wallHeight: 3, wallThickness: 0.2 });
}

// ---------------------------------------------------------------- Estación Central
/** A railway station: hall with shops, two trains one can walk through and a gallery all around. */
const track = (y: number, x0: number, x1: number): Item => ({ c: 'rails', at: [(x0 + x1) / 2, y], face: 'E', d: x1 - x0 });
/** Behind the station: two tracks full of wagons. One goes through the boxcars, between the rest, and over the flat ones. */
const yard = (): Item[] => [
  track(42.5, 0.4, 49.6),
  track(47.6, 0.4, 49.6),
  ...at([[1, 42.5], [1, 47.6]], { c: 'buffer-stop', face: 'E' }),
  ...at([[49, 42.5], [49, 47.6]], { c: 'buffer-stop', face: 'W' }),
  { c: 'locomotive', at: [7.4, 42.5], face: 'W' },
  { c: 'boxcar', at: [18, 42.5], face: 'E' },
  { c: 'flat-wagon', at: [29, 42.5], face: 'E' },
  { c: 'crate', at: [27, 42.3], z: 0.9 },
  { c: 'crate', at: [30.6, 42.7], z: 0.9 },
  { c: 'crate-small', at: [29.5, 42.2], z: 0.9 },
  { c: 'boxcar', at: [40.6, 42.5], face: 'E', color: '#3f5f7a' },
  { c: 'tank-wagon', at: [9, 47.6], face: 'E' },
  { c: 'boxcar', at: [20.6, 47.6], face: 'E', color: '#7a6a3a' },
  { c: 'tank-wagon', at: [32, 47.6], face: 'E', color: '#d9d2bc' },
  { c: 'flat-wagon', at: [41.4, 47.6], face: 'E' },
  { c: 'pipes', at: [41.4, 47.6], face: 'E', z: 0.9 },
  // Ways up
  ...at([[18, 40], [40.6, 40]], { c: 'airstair', face: 'S', color: '#8d6748' }),
  { c: 'airstair', at: [20.6, 50.1], face: 'N', color: '#8d6748' },
  { c: 'airstair', at: [34.1, 42.5], face: 'E', color: '#8d6748' },
  { c: 'airstair', at: [46.5, 47.6], face: 'E', color: '#8d6748' },
  // Lying around
  { c: 'rail-signal', at: [24, 40.4], face: 'W' },
  { c: 'rail-signal', at: [26.4, 50], face: 'E' },
  ...at([[3.6, 39.4], [30, 51.6]], { c: 'pallet-goods' }),
  { c: 'pipes', at: [13, 51.8], face: 'E' },
  { c: 'concrete-barrier', at: [31.4, 39.2] },
  { c: 'crate', at: [6, 51.6] },
  { c: 'barrel', at: [7, 51.9] },
  { c: 'sandbags', at: [37.4, 51] },
  { c: 'dumpster', at: [46, 52.6] },
  { c: 'generator', at: [21.6, 36.6], wall: true },
  ...at([[5, 53], [25, 53], [45, 38.8]], { c: 'street-lamp' }),
  ...at([[2, 52.4], [33.6, 53], [48.6, 51]], { c: 'tall-grass' }),
  { c: 'puddle', at: [36, 45] },
];
function station(): PlanContent {
  const train = (x0: number, y0: number, x1: number) => ({ ...rect(x0, y0, x1, y0 + 3), t: 0.12, h: 2.6 });
  /** Doors on both sides and windows between them. */
  const doors = (x0: number, y0: number, x1: number): FloorSpec['openings'] => [
    ...[y0, y0 + 3].flatMap((y) => [
      ...[x0 + 2.4, (x0 + x1) / 2, x1 - 2.4].map((x) => ({ at: [x, y] as P, type: 'balcony' as const, w: 1.6, h: 2.1 })),
      ...[(x0 * 3 + x1) / 4 + 0.6, (x0 + x1 * 3) / 4 - 0.6].map((x) => ({ at: [x, y] as P, type: 'window' as const, w: 2.4, h: 1 })),
    ]),
    { at: [x0, y0 + 1.5], type: 'door', w: 1.1, h: 2.1 },
    { at: [x1, y0 + 1.5], type: 'door', w: 1.1, h: 2.1 },
  ];
  const seats = (x0: number, y0: number, x1: number): Item[] =>
    [x0 + 4.4, x1 - 4.4].flatMap((x) => [
      { c: 'bench', at: [x, y0 + 0.4], w: 1.8, face: 'N' as const, color: '#2f5f8f' },
      { c: 'bench', at: [x, y0 + 2.6], w: 1.8, color: '#2f5f8f' },
    ]);
  const A = [4, 19, 21] as const;
  const B = [29, 27, 46] as const;
  const C = [29, 19, 46] as const;
  const ground: FloorSpec = {
    outline: [[0, 0, 50, 36]],
    facade: 'brick',
    walls: [
      rect(0, 0, 50, 36),
      // The yard
      { pts: [[0, 36], [0, 54], [50, 54], [50, 36]], kind: 'brick-wall', h: 2.8 },
      { pts: [[0, 14], [50, 14]], t: 0.3 },
      { pts: [[9, 0], [9, 4], [16, 4], [16, 0]], kind: 'armor-glass', h: 2.8 },
      { pts: [[34, 0], [34, 4], [41, 4], [41, 0]], t: 0.12, h: 2.8 },
      train(...A),
      train(...B),
      train(...C),
    ],
    rooms: [
      { at: [25, 8], name: 'Vestíbulo', floor: 'marble' },
      { at: [25, 25], name: 'Andenes', floor: 'concrete' },
      { at: [25, 52], name: 'Playa de vías', kind: 'patio', floor: 'gravel' },
      { at: [12, 2], name: 'Taquillas', floor: 'tile-grey', h: 2.8 },
      { at: [37, 2], name: 'Quiosco', floor: 'parquet-oak', h: 2.8 },
      { at: [12, 20.5], name: 'Tren del norte', floor: 'carpet', h: 2.6 },
      { at: [37, 28.5], name: 'Tren del sur', floor: 'carpet', h: 2.6 },
      { at: [37, 20.5], name: 'Tren del este', floor: 'carpet', h: 2.6 },
    ],
    openings: [
      { at: [22, 0], type: 'balcony', w: 3, h: 2.6 },
      { at: [28, 0], type: 'balcony', w: 3, h: 2.6 },
      ...([[8, 14], [18, 14], [32, 14], [42, 14]] as P[]).map((p) => ({ at: p, type: 'balcony' as const, w: 4, h: 2.9 })),
      { at: [25, 14], type: 'window', w: 4, h: 1.8 },
      { at: [9, 2], type: 'door', w: 1 },
      { at: [37.5, 4], type: 'balcony', w: 2.6 },
      { at: [41, 2], type: 'door', w: 1 },
      { at: [0, 8], type: 'window', w: 3, h: 1.8 },
      { at: [50, 8], type: 'window', w: 3, h: 1.8 },
      { at: [0, 25], type: 'balcony', w: 2.4, h: 2.4 },
      { at: [0, 32], type: 'balcony', w: 1.8, h: 2.3 },
      { at: [50, 32], type: 'balcony', w: 1.8, h: 2.3 },
      { at: [50, 25], type: 'balcony', w: 2.4, h: 2.4 },
      { at: [12, 36], type: 'balcony', w: 1.8, h: 2.3 },
      { at: [38, 36], type: 'balcony', w: 1.8, h: 2.3 },
      { at: [25, 36], type: 'balcony', w: 4, h: 2.8 },
      { at: [6, 36], type: 'balcony', w: 2.4, h: 2.4 },
      { at: [44, 36], type: 'balcony', w: 2.4, h: 2.4 },
      ...doors(...A),
      ...doors(...B),
      ...doors(...C),
    ],
    items: [
      { c: 'stairs', at: [3, 7.4], w: 2.2, d: 5.4 },
      { c: 'stairs', at: [47, 7.4], w: 2.2, d: 5.4 },
      { c: 'stairs', at: [25, 30.4], w: 2.4, d: 5.4, face: 'N' },
      // Hall
      ...at([[7, 11.4], [16, 11.4], [25, 11.4], [34, 11.4], [43, 11.4]], { c: 'column-square', w: 0.6, d: 0.6 }),
      { c: 'kitchen-island', at: [25, 7.4], w: 3.4, d: 1.2, h: 1.1, color: '#5a3d2b' },
      { c: 'bench', at: [14, 7.2], w: 2.2 },
      { c: 'bench', at: [14, 8], w: 2.2, face: 'N' },
      { c: 'bench', at: [35, 7.2], w: 2.2 },
      { c: 'bench', at: [35, 8], w: 2.2, face: 'N' },
      { c: 'planter-box', at: [19, 8.6], face: 'E', w: 2.4, d: 0.8, h: 1 },
      { c: 'planter-box', at: [31, 8.6], face: 'E', w: 2.4, d: 0.8, h: 1 },
      { c: 'vending-machine', at: [20.4, 13.6], wall: true },
      { c: 'vending-machine', at: [29.6, 13.6], wall: true },
      ...at([[13, 9.4], [20.6, 5], [33.8, 9.2]], { c: 'suitcase' }),
      { c: 'suitcase', at: [28.4, 5.6], color: '#8a2c2c' },
      { c: 'wall-clock', at: [25, 13.8], z: 2.9 },
      // Ticket office and kiosk
      { c: 'desk', at: [11, 3.4], face: 'N' },
      { c: 'desk', at: [14, 3.4], face: 'N' },
      { c: 'office-chair', at: [11, 2.4], face: 'N' },
      { c: 'office-chair', at: [14, 2.4], face: 'N' },
      { c: 'typewriter', at: [11.4, 3.4], z: 0.75, face: 'S' },
      { c: 'filing-cabinet', at: [15.6, 0.6], wall: true },
      ...at([[24.5, 0.5], [25.5, 0.5]], { c: 'ticket-machine', wall: true }),
      { c: 'luggage-cart', at: [16.8, 9.4], face: 'E' },
      { c: 'pram', at: [28.6, 9.8], face: 'E' },
      ...at([[36.2, 13.4], [37.2, 13.4]], { c: 'arcade', wall: true }),
      { c: 'bookshelf', at: [34.4, 1.6], wall: true },
      { c: 'bookshelf', at: [36, 0.4], wall: true },
      { c: 'metal-shelf', at: [38.6, 0.4], wall: true },
      // Platforms
      ...seats(...A),
      ...seats(...B),
      ...seats(...C),
      ...at([[8, 24.6], [18, 24.6], [33, 24.6], [43, 24.6]], { c: 'bench', w: 2 }),
      // Rails under the trains, and a wagon with its load
      ...[[0.3, 3.9], [21.1, 28.9], [46.1, 49.7]].map(([a, b]) => track(20.5, a!, b!)),
      ...[[0.3, 22.4], [27.4, 28.9], [46.1, 49.7]].map(([a, b]) => track(28.5, a!, b!)),
      { c: 'buffer-stop', at: [0.9, 20.5], face: 'E' },
      { c: 'buffer-stop', at: [49.1, 20.5], face: 'W' },
      { c: 'buffer-stop', at: [0.9, 28.5], face: 'E' },
      { c: 'buffer-stop', at: [21.9, 28.5], face: 'W' },
      { c: 'buffer-stop', at: [49.1, 28.5], face: 'W' },
      { c: 'flat-wagon', at: [8.4, 28.5], face: 'E' },
      { c: 'container', at: [8.4, 28.5], face: 'E', z: 0.9, h: 2.3, d: 5.4, color: '#3f7f4a' },
      { c: 'pallet-goods', at: [14, 31.6] },
      { c: 'pallet-goods', at: [15.6, 31.8], face: 'E' },
      ...yard(),
      { c: 'crate', at: [18.6, 31] },
      { c: 'crate-small', at: [19.6, 31] },
      { c: 'crate', at: [4, 33.4] },
      { c: 'concrete-barrier', at: [24.9, 19.4], face: 'E' },
      { c: 'military-crate', at: [25, 23.8] },
      { c: 'cardboard-boxes', at: [46.4, 34.8] },
      { c: 'planter-box', at: [30.4, 33], w: 2.4, d: 0.8, h: 1 },
      { c: 'planter-box', at: [2.2, 17], face: 'E', w: 2, d: 0.8, h: 1 },
      { c: 'suitcase', at: [9.4, 24.8], color: '#c9992e' },
      { c: 'barrel', at: [22.4, 34.4] },
      { c: 'weapon-crate', at: [19.8, 34.8] },
      { c: 'luggage-cart', at: [33.4, 25.8], face: 'E' },
      { c: 'puddle', at: [26, 16.6] },
      // Nobody weeds the yard
      ...at([[15, 45], [36.4, 45.2], [44.6, 39.4]], { c: 'puddle' }),
      ...at([[2.4, 52], [48.4, 40], [48.2, 50.4]], { c: 'tree', w: 2.4, d: 2.4, h: 4.4 }),
    ],
    lights: ([[12, 9], [25, 5], [38, 9], [12.5, 2], [37.5, 2], [12, 16.6], [38, 16.6], [12, 26], [38, 24.6], [25, 21], [12, 20.5], [37, 28.5], [37, 20.5]] as P[]).map((p) => ({ at: p, lumens: 2400 })),
  };
  ground.items.push(...weeds(5077, ground.items, [
    [[0.8, 52.4, 49.2, 53.4], 22, ['tall-grass', 'bush', 'fern', 'tall-grass']],
    [[2, 44.4, 48, 45.8], 22, ['tall-grass']],
    [[0.7, 37.4, 1.6, 51], 7],
    [[48.4, 37.4, 49.3, 51], 7],
    [[9, 37, 23, 38.4], 5],
  ], 1.2));
  const hole = (x0: number, y0: number, x1: number, y1: number) => ({ ...rect(x0, y0, x1, y1), kind: 'railing' as const, t: 0.06 });
  const gallery: FloorSpec = {
    outline: [[0, 0, 50, 36]],
    facade: 'brick',
    walls: [rect(0, 0, 50, 36), hole(6, 4, 44, 10), hole(4, 17, 22, 32.4), hole(28, 17, 46, 32.4)],
    rooms: [
      { at: [25, 13], name: 'Galería', floor: 'tile-grey' },
      { at: [25, 7], name: 'Hueco del vestíbulo', kind: 'void' },
      { at: [12, 25], name: 'Hueco del andén oeste', kind: 'void' },
      { at: [38, 25], name: 'Hueco del andén este', kind: 'void' },
    ],
    openings: [
      ...([[8, 0], [17, 0], [25, 0], [33, 0], [42, 0], [25, 36], [5, 36], [45, 36]] as P[]).map((p) => ({ at: p, type: 'window' as const, w: 3, h: 2 })),
      ...([[0, 7], [0, 25], [50, 7], [50, 25]] as P[]).map((p) => ({ at: p, type: 'window' as const, w: 4, h: 2 })),
      { at: [0, 32], type: 'balcony', w: 1.8, h: 2.3 },
      { at: [50, 32], type: 'balcony', w: 1.8, h: 2.3 },
      ...([[13, 36], [37, 36]] as P[]).map((p) => ({ at: p, type: 'window' as const, w: 4, h: 2 })),
    ],
    items: [
      ...at([[12, 12], [38, 12]], { c: 'planter-box', w: 2.6, d: 0.8, h: 1 }),
      ...table(17, 14.4),
      ...table(33, 14.4),
      { c: 'kitchen-island', at: [25, 13.4], w: 4, d: 0.8, h: 1.1, color: '#5a3d2b' },
      ...at([[24, 12.4], [25, 12.4], [26, 12.4]], { c: 'bar-stool' }),
      { c: 'bench', at: [14, 1.4], w: 2.2 },
      { c: 'bench', at: [36, 1.4], w: 2.2 },
      { c: 'vending-machine', at: [21, 0.5], wall: true },
      { c: 'planter-box', at: [25, 2.4], w: 2.6, d: 0.7, h: 1 },
      { c: 'crate', at: [2.4, 20] },
      { c: 'crate-small', at: [2.4, 21.1] },
      { c: 'crate', at: [47.8, 28] },
      { c: 'planter-box', at: [47.6, 19], face: 'E', w: 2, d: 0.7, h: 1 },
      { c: 'planter-box', at: [23.4, 21.6], face: 'E', w: 2.4, d: 0.7, h: 1 },
      { c: 'planter-box', at: [26.6, 25], face: 'E', w: 2.4, d: 0.7, h: 1 },
      { c: 'cardboard-boxes', at: [18, 34.6] },
      { c: 'bench', at: [32, 34.8], w: 2.2 },
    ],
    lights: ([[12, 13], [25, 13], [38, 13], [25, 7], [12, 24], [38, 24], [25, 22], [12, 34], [38, 34]] as P[]).map((p) => ({ at: p, lumens: 2600 })),
  };
  return buildPlan('commercial', ground, [{ name: 'Galería', floor: gallery }], { wallHeight: 3.4, wallThickness: 0.2 });
}

const big = { max: 24, bots: 11 } satisfies Extras;
type Colors = Record<string, string>;
/** Walls of the ground floor by the room they belong to: the side that looks out of it. */
function livery(plan: PlanContent, colors: Colors): PlanContent {
  const pos = nodeMap(plan.walls);
  const edges = plan.walls.edges.map((e) => {
    const [a, b] = [pos.get(e.a)!, pos.get(e.b)!];
    const side = (k: number): Vec2 => wallPoint(a, b, e.sagitta, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, k);
    const [left, right] = [0.3, -0.3].map((k) => colors[roomAt(plan.rooms, side(k))?.name ?? '']);
    return { ...e, ...(right ? { materialLeft: { ...e.materialLeft, color: right } } : {}), ...(left ? { materialRight: { ...e.materialRight, color: left } } : {}) };
  });
  return { ...plan, walls: { ...plan.walls, edges } };
}
type Paint = (plan: PlanContent, colors: Colors) => PlanContent;
type Make = (id: string, name: string, description: string, plan: () => PlanContent, x?: Extras) => BuiltinMap;
export const bigMaps = (make: Make, paint: Paint): BuiltinMap[] => [
  make('tower', 'Torre Mirador', 'Tres plantas alrededor de un hueco central, con tres ascensores de cristal en la fachada y dos escaleras.', () => paint(tower(), { Vestíbulo: '#dfe3e6', Cafetería: '#c9a27a', Tienda: '#7fa8a3', Oficinas: '#d5dce2', 'Sala de reuniones': '#5f7f95', Servidores: '#55606b', Restaurante: '#b9826a', Cocina: '#e8ecee' }), {
    ...big,
    lifts: LIFTS.map((x, i) => lift(`lift-${i}`, [x, -1.13], 'N')),
  }),
  make('freighter', 'El Carguero', 'Un barco amarrado al muelle, con el mar alrededor: bodega y máquinas abajo; arriba, contenedores en cubierta y el puente de mando.', () => paint(freighter(), { Bodega: '#8c5a48', 'Sala de máquinas': '#6f8579', 'Pañol de proa': '#7d6a52', 'Puente de mando': '#a9b8b4', Camarotes: '#c7b28e' }), {
    ...big,
    sky: 'sunset',
    border: 'sea',
    lifts: [lift('lift-0', [-1.13, 12], 'E')],
  }),
  make('station', 'Estación Central', 'Vestíbulo, andenes con trenes que se cruzan por dentro, una galería por arriba y, detrás, la playa de vías: vagones de mercancías, cisternas y una locomotora.', () => livery(paint(station(), { Vestíbulo: '#e2d3b4', Andenes: '#a8755c', Taquillas: '#6f8f8a', Quiosco: '#c9914f', Galería: '#d9c7a3', 'Tren del norte': '#d8dde0', 'Tren del sur': '#e3dccb', 'Tren del este': '#d8dde0' }), { 'Tren del norte': '#2f6fa8', 'Tren del sur': '#b23a34', 'Tren del este': '#3f8a5a' }), {
    ...big,
    lifts: [lift('lift-0', [-1.13, 32], 'E'), lift('lift-1', [51.13, 32], 'W')],
  }),
];
