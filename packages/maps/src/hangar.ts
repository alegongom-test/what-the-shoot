import { buildPlan, rect, type FloorSpec, type PlanContent } from '@wts/core';
import { at, table, weeds, type Item, type P } from './big';

/**
 * A hangar with a cargo plane in the middle and three floors around it. The hold is open at the back and
 * by both sides, and the wings reach the first gallery from end to end: they're the shortest way across,
 * without any railing.
 */
type Opening = FloorSpec['openings'][number];
const way = (p: P, w: number, h = 2.3): Opening => ({ at: p, type: 'balcony', w, h });
const pane = (p: P, w: number, h = 1.6): Opening => ({ at: p, type: 'window', w, h });
/** Line the plane stands on, its floor, and where the wings are. */
const AXIS = 15;
const WING = 18;
const hole = (x0: number, x1: number) => ({ ...rect(x0, 5, x1, 25), kind: 'railing' as const, t: 0.06 });

export const plane = (): Item[] => [
  { c: 'plane-nose', at: [9, AXIS], face: 'W' },
  { c: 'plane-cabin', at: [17.2, AXIS], face: 'W' },
  { c: 'plane-tail', at: [27, AXIS], face: 'W' },
  { c: 'plane-wing', at: [WING, AXIS], face: 'W', z: 3.8 },
  ...at([[16.1, 7.2], [16.1, 10.6], [16.1, 19.4], [16.1, 22.8]], { c: 'plane-engine', face: 'W', z: 1.75 }),
  // Its ramp, and the steps up to both doors.
  { c: 'airstair', at: [24.3, AXIS], face: 'E', w: 3, color: '#8f9a86' },
  { c: 'airstair', at: [13, 12.1], face: 'S' },
  { c: 'airstair', at: [13, 17.9], face: 'N' },
];
/** Cargo lashed down in the hold. */
const cargo = (): Item[] => [
  { c: 'military-crate', at: [20.9, 14.2], z: 0.9 },
  { c: 'weapon-crate', at: [16.4, 15.7], z: 0.9 },
  { c: 'ammo-box', at: [16.2, 15.7], z: 1.4 },
  { c: 'crate-small', at: [12, 14.2], z: 0.9 },
];

export function hangar(): PlanContent {
  const ground: FloorSpec = {
    outline: [[0, 0, 40, 30]],
    facade: 'metal',
    walls: [
      rect(0, 0, 40, 30),
      { pts: [[0, 3], [-11, 3], [-11, 27], [0, 27]], kind: 'brick-wall', h: 2.4 },
      { pts: [[9, 0], [9, 5], [0, 5]], t: 0.15 },
      { pts: [[28, 0], [28, 6], [40, 6]], t: 0.15 },
      { pts: [[0, 25], [14, 25], [14, 30]], t: 0.15 },
      { pts: [[40, 25], [30, 25], [30, 30]], t: 0.15 },
    ],
    rooms: [
      { at: [20, 8], name: 'Hangar', floor: 'concrete' },
      { at: [4, 2], name: 'Vestuario', floor: 'tile-grey' },
      { at: [34, 3], name: 'Almacén', floor: 'concrete' },
      { at: [6, 28], name: 'Taller', floor: 'concrete' },
      { at: [35, 28], name: 'Oficina', floor: 'carpet' },
      { at: [-5, 15], name: 'Pista', kind: 'patio', floor: 'concrete' },
    ],
    openings: [
      way([0, AXIS], 14, 3.7),
      way([9, 2.6], 1.4),
      way([5, 5], 1.6),
      way([28, 3.4], 2),
      way([35, 6], 2.6),
      way([5, 25], 3, 2.8),
      way([14, 27.6], 1.8),
      way([30, 27.4], 1.4),
      way([35.4, 25], 1.6),
      way([40, AXIS], 1.8),
      pane([24, 0], 3), pane([34, 0], 3), pane([4, 0], 2, 1), pane([17, 30], 3), pane([35, 30], 3), pane([7, 30], 3),
      pane([40, 10], 2.4), pane([40, 20], 2.4),
    ],
    items: [
      ...plane(),
      ...cargo(),
      { c: 'stairs', at: [17, 1.08], w: 1.8, d: 6, face: 'W' },
      { c: 'stairs', at: [23, 28.92], w: 1.8, d: 6, face: 'E' },
      ...at([[7.4, 5.2], [33, 24.8], [32.6, 5.2], [8, 24.6], [25, 5.2], [25, 24.8]], { c: 'column-square', w: 0.4, d: 0.4 }),
      // What a plane needs around it
      { c: 'tow-tug', at: [4, 12.4], face: 'E' },
      { c: 'spare-engine', at: [32.6, 20.6] },
      { c: 'spare-engine', at: [24, 8], face: 'E' },
      ...at([[21.6, 20.4], [11, 9], [31.4, 10.4], [29, 24.2]], { c: 'tool-cart' }),
      { c: 'pallet-goods', at: [30.6, 16.4] },
      { c: 'pallet-goods', at: [37.4, 11.6] },
      { c: 'generator', at: [10.4, 20.6], face: 'E' },
      { c: 'crate', at: [7.6, 21.8] },
      { c: 'crate-small', at: [8.5, 21.6] },
      { c: 'crate', at: [28.6, 20] },
      { c: 'crate', at: [26.6, 11.4] },
      { c: 'barrel', at: [22, 11] },
      { c: 'barrel', at: [22.7, 11.3], color: '#c9992e' },
      { c: 'military-crate', at: [36.8, 18.6], face: 'E' },
      { c: 'concrete-barrier', at: [3.6, 19.4], face: 'E' },
      { c: 'ladder', at: [20.6, 23.6] },
      ...at([[6, 15], [11.8, 23.6], [11.8, 6.4], [31.4, 15]], { c: 'traffic-cone' }),
      { c: 'wet-ground', at: [24.4, 19.6] },
      { c: 'fire-extinguisher', at: [27.6, 0.4], wall: true },
      // Changing room
      ...at([[1.2, 0.5], [2.5, 0.5]], { c: 'locker', wall: true }),
      { c: 'locker', at: [0.5, 3.4], wall: true },
      { c: 'bench', at: [4.6, 2.4], w: 2 },
      { c: 'helmet', at: [4.2, 2.4], z: 0.45 },
      { c: 'boots', at: [5.4, 1.8] },
      { c: 'backpack', at: [7.8, 0.6] },
      // Storeroom
      ...at([[30, 0.5], [31.2, 0.5], [37.4, 0.5]], { c: 'metal-shelf', wall: true }),
      { c: 'tires', at: [39.2, 1.2] },
      { c: 'tires', at: [38.8, 2.2] },
      { c: 'pallet-goods', at: [32.6, 3] },
      { c: 'cardboard-boxes', at: [38.6, 4.8] },
      { c: 'oxygen-tanks', at: [29, 5.4], wall: true },
      // Workshop
      ...at([[2.6, 29.5], [8.4, 29.5]], { c: 'workbench', wall: true }),
      { c: 'toolbox', at: [2.3, 29.5], z: 0.9 },
      { c: 'radio', at: [8.8, 29.5], z: 0.9 },
      { c: 'tool-cart', at: [11.6, 29.2] },
      { c: 'pipes', at: [1.2, 27.2] },
      { c: 'crate', at: [9.4, 26.6] },
      { c: 'paint-bucket', at: [12.8, 25.6] },
      // Office
      { c: 'desk', at: [33, 29.3], face: 'N' },
      { c: 'monitor', at: [33, 29.4], z: 0.75, face: 'N' },
      { c: 'office-chair', at: [33, 28.2] },
      { c: 'filing-cabinet', at: [39.5, 29], wall: true },
      { c: 'sofa', at: [38.9, 26.9], face: 'W' },
      { c: 'globe', at: [33.5, 29.2], z: 0.75 },
      { c: 'plant', at: [30.6, 29.4] },
      // Outside
      { c: 'fuel-truck', at: [-6, 23.4], face: 'E' },
      { c: 'container', at: [-8.6, 7.4], color: '#2f6f8f' },
      { c: 'tow-tug', at: [-3.4, 5.4], face: 'W' },
      { c: 'luggage-cart', at: [-5.4, 5.6], face: 'E' },
      { c: 'concrete-barrier', at: [-7, 15], face: 'E' },
      { c: 'concrete-barrier', at: [-4, 12] },
      { c: 'sandbags', at: [-3.6, 18.6] },
      { c: 'crate', at: [-9.8, 18.6] },
      { c: 'rail-signal', at: [-10.2, 25.8], face: 'E' },
      ...at([[-2, 9.6], [-2, 20.4], [-8.6, 12.4], [-8.6, 17.6]], { c: 'traffic-cone' }),
      { c: 'puddle', at: [-6.6, 18.4] },
      { c: 'puddle', at: [-3.2, 9.2], turn: 40 },
      { c: 'puddle', at: [-5.4, 20.9], turn: -25, w: 2.4 },
      ...at([[-9.8, 4.2], [-9.8, 21.8]], { c: 'tree', w: 2.6, d: 2.6, h: 4.8 }),
    ],
    lights: ([[4.5, 2.5], [34, 3], [7, 27.6], [35, 27.6], [4, 10], [4, 20], [24, 3], [37.5, 10], [37.5, 20]] as P[]).map((p) => ({ at: p, lumens: 2600 })),
    roomFinishes: { Hangar: 'metal', Almacén: 'concrete', Taller: 'brick-painted' },
  };
  // The apron cracks, and what grows in it nobody pulls out.
  ground.items.push(...weeds(6121, ground.items, [
    [[-10.5, 3.6, -9.9, 26.4], 14, ['tall-grass', 'bush', 'tall-grass', 'fern']],
    [[-10, 3.5, -0.8, 4], 8],
    [[-10, 26, -0.8, 26.5], 9],
    [[-1, 4.6, -0.5, 7.6], 3],
    [[-1, 22.6, -0.5, 25.6], 3],
  ], 1));
  const gallery: FloorSpec = {
    outline: [[0, 0, 40, 30]],
    facade: 'metal',
    walls: [
      rect(0, 0, 40, 30),
      hole(5, 35),
      { pts: [[35, 0], [35, 5], [40, 5]], t: 0.12 },
      { pts: [[0, 25], [5, 25], [5, 30]], t: 0.12 },
    ],
    rooms: [
      { at: [20, 3.4], name: 'Galería de proa', kind: 'interior', floor: 'tile-grey' },
      { at: [37.5, 15], name: 'Galería de popa', kind: 'interior', floor: 'tile-grey' },
      { at: [20, 15], name: 'Hueco del avión', kind: 'void' },
      { at: [37.5, 2.5], name: 'Sala de pilotos', floor: 'carpet' },
      { at: [2.5, 27.5], name: 'Cantina', floor: 'hydraulic' },
    ],
    openings: [
      // Onto the wings
      way([WING, 5], 2.4),
      way([WING, 25], 2.4),
      way([35, 3.4], 1.4),
      way([37.4, 5], 1.4),
      way([2.6, 25], 1.4),
      way([5, 26.6], 1.4),
      way([40, AXIS], 1.8),
      ...([[12, 0], [24, 0], [16, 30], [30, 30]] as P[]).map((p) => pane(p, 3, 1.8)),
      ...([[0, 9], [0, 15], [0, 21], [40, 9], [40, 21]] as P[]).map((p) => pane(p, 3, 1.8)),
      pane([37.5, 0], 2), pane([2.5, 30], 2),
    ],
    items: [
      { c: 'stairs', at: [29, 1.08], w: 1.8, d: 6, face: 'W' },
      { c: 'stairs', at: [11, 28.92], w: 1.8, d: 6, face: 'E' },
      { c: 'crate', at: [1, 7.4] },
      { c: 'planter-box', at: [2.4, 12], w: 2.2, d: 0.7, h: 1 },
      { c: 'planter-box', at: [2.4, 18.4], w: 2.2, d: 0.7, h: 1 },
      { c: 'bench', at: [0.6, 15], face: 'W', w: 2 },
      { c: 'metal-shelf', at: [39.5, 12], wall: true },
      { c: 'cardboard-boxes', at: [37.6, 18.4] },
      { c: 'military-crate', at: [37.4, 11] },
      { c: 'crate', at: [36.4, 23.4] },
      { c: 'vending-machine', at: [27.4, 29.5], wall: true },
      { c: 'bench', at: [32, 29.2], w: 2 },
      { c: 'planter-box', at: [29.6, 26], w: 2.2, d: 0.7, h: 1 },
      { c: 'tool-cart', at: [13, 3.8] },
      { c: 'pallet-goods', at: [8, 1.4] },
      { c: 'wall-art', at: [5, 0.2] },
      { c: 'crate-small', at: [22.8, 3.8] },
      { c: 'sofa', at: [38.9, 2], face: 'W' },
      { c: 'armour', at: [36, 0.6], wall: true },
      { c: 'trophy', at: [39.3, 4.4] },
      { c: 'coat-rack', at: [39.4, 0.6] },
      ...table(2.2, 28.2),
      { c: 'fridge', at: [0.5, 29.5], wall: true },
      { c: 'pizza-box', at: [2.2, 28.2], z: 0.75 },
    ],
    lights: ([[9, 2.5], [20, 2.5], [31, 3.6], [2.5, 9], [2.5, 20], [37.5, 9], [37.5, 20], [16, 27], [28, 27], [37.5, 2.5], [2.5, 27.5]] as P[]).map((p) => ({ at: p, lumens: 2200 })),
    roomFinishes: { 'Galería de proa': 'metal', 'Galería de popa': 'metal', Cantina: 'tile-metro' },
  };
  const top: FloorSpec = {
    outline: [[0, 0, 40, 30]],
    facade: 'metal',
    walls: [
      rect(0, 0, 40, 30),
      // The footbridge goes between the two voids, over the cockpit.
      hole(5, 11.6),
      hole(14, 35),
      { pts: [[5, 0], [5, 5], [0, 5]], kind: 'glass-wall', t: 0.06 },
    ],
    rooms: [
      { at: [20, 3.4], name: 'Pasarelas', kind: 'interior', floor: 'tile-grey' },
      { at: [8, 15], name: 'Hueco de proa', kind: 'void' },
      { at: [25, 15], name: 'Hueco de popa', kind: 'void' },
      { at: [2, 2], name: 'Torre de control', floor: 'carpet' },
    ],
    openings: [
      way([5, 3.2], 1.4),
      way([2.6, 5], 1.4),
      way([40, AXIS], 1.8),
      ...([[12, 0], [22, 0], [30, 0], [10, 30], [20, 30], [30, 30]] as P[]).map((p) => pane(p, 4, 2)),
      ...([[0, 10], [0, 15], [0, 20], [40, 8], [40, 22]] as P[]).map((p) => pane(p, 3.4, 2)),
      pane([2.5, 0], 2.6, 2), pane([0, 2.5], 2.6, 2),
    ],
    items: [
      { c: 'desk', at: [2.4, 0.6], face: 'N' },
      { c: 'monitor', at: [2, 0.6], z: 0.75 },
      { c: 'radio-set', at: [2.8, 0.6], z: 0.75 },
      { c: 'office-chair', at: [2.4, 1.6], face: 'N' },
      { c: 'photocopier', at: [0.6, 4.4] },
      { c: 'crate', at: [12.8, 15] },
      { c: 'sandbags', at: [2.4, 14] },
      { c: 'pipes', at: [1.2, 21], h: 0.9 },
      { c: 'crate', at: [3.6, 26.4] },
      { c: 'generator', at: [18, 0.6], wall: true },
      { c: 'pallet-goods', at: [24, 1.2] },
      { c: 'crate-small', at: [20, 3.8] },
      { c: 'metal-shelf', at: [39.5, 11.4], wall: true },
      { c: 'crate', at: [37.8, 18.4] },
      { c: 'weapon-rack', at: [37.5, 29.5], wall: true },
      { c: 'cardboard-boxes', at: [33, 28.6] },
      { c: 'planter-box', at: [22, 27], w: 2.4, d: 0.7, h: 1 },
      { c: 'tool-cart', at: [27, 26.2] },
      { c: 'barrel', at: [36.6, 1.2] },
      { c: 'crate', at: [37.8, 4.6] },
      { c: 'ladder', at: [14.6, 29] },
    ],
    lights: ([[2.5, 2.5], [12.8, 9], [12.8, 21], [20, 2.5], [32, 3], [2.5, 12], [2.5, 22], [37.5, 9], [37.5, 21], [18, 27.5], [30, 27.5]] as P[]).map((p) => ({ at: p, lumens: 2400 })).concat(
      // Over the plane, from the roof itself: there's no ceiling any lower to hang them from.
      ([[25, 11], [29, 19.5], [8, 9], [8, 21], [18, 15]] as P[]).map((p) => ({ at: p, lumens: 9000 })),
    ),
    roomFinishes: { Pasarelas: 'metal' },
  };
  return buildPlan('commercial', ground, [{ name: 'Galería', floor: gallery }, { name: 'Pasarelas', floor: top }], { wallHeight: 4, wallThickness: 0.2 });
}
