import { buildPlan, rect, type FloorSpec, type PlanContent } from '@wts/core';
import { at, type P } from './big';

/**
 * Where one learns to play (see apps/game/src/course). Three parts, one behind the other:
 * - The circuit: reception, a corridor with something to jump and something to crouch under, stairs,
 *   a ladder and a lift, one after another, so that each thing can only be done its own way.
 * - The gallery: a long room with somewhere to shoot from.
 * - The workshop: a partition to knock down, things to push and room to drive.
 * There's place for more behind: another room, and a door to it.
 */
type Opening = FloorSpec['openings'][number];
const way = (p: P, w = 1.6, h = 2.2): Opening => ({ at: p, type: 'balcony', w, h });
const pane = (p: P, w = 1.8): Opening => ({ at: p, type: 'window', w });
/** Height between floors. */
const RISE = 3.5;

/** Places of the lessons, in plan metres and with their floor: what moves here, moves there. */
export const ACADEMY = {
  start: [2, 3.5, 0], walk: [6.6, 3.5, 0], sprint: [18, 3.5, 0], jump: [22.4, 3.5, 0], crouch: [28, 3.5, 0], stairs: [37.6, 1.6, 1], ladder: [32, 4.9, 2], lift: [38.8, 4.5, 2],
  gallery: [3.2, 14.5, 0], dummies: [[9, 14.5, 0], [15.5, 11, 0], [20.5, 17.5, 0], [14, 19.4, 0], [15.2, 20, 0]],
  weapon: [3.2, 19.6, 0], health: [6, 20.4, 0], armor: [7.6, 20.4, 0],
  workshop: [26.4, 12, 0], cart: [28.6, 15.6, 0], partition: [33, 11.5, 0],
} as const satisfies Record<string, readonly [number, number, number] | readonly (readonly [number, number, number])[]>;

export function academy(): PlanContent {
  const ground: FloorSpec = {
    outline: [[0, 0, 40, 22]],
    facade: 'metal',
    walls: [
      rect(0, 0, 40, 22),
      { pts: [[0, 7], [40, 7]] },
      { pts: [[8, 0], [8, 7]], t: 0.16 },
      { pts: [[20, 0], [20, 7]], kind: 'parapet', h: 0.95 },
      { pts: [[25, 0], [25, 7]], t: 0.3 },
      { pts: [[30, 0], [30, 7]] },
      { pts: [[24, 7], [24, 22]] },
      // The one to knock down
      { pts: [[33, 7], [33, 22]], t: 0.14 },
    ],
    rooms: [
      { at: [3, 5], name: 'Recepción', floor: 'parquet-oak' },
      { at: [12, 5], name: 'Pista', floor: 'tile-grey' },
      { at: [22, 5], name: 'Foso', floor: 'tile-grey' },
      { at: [27, 5], name: 'Salida del túnel', floor: 'tile-grey' },
      { at: [35, 5], name: 'Escalera', floor: 'tile-grey' },
      { at: [12, 12], name: 'Galería de tiro', floor: 'concrete' },
      { at: [28, 18], name: 'Taller', floor: 'concrete' },
      { at: [37, 18], name: 'Almacén', floor: 'concrete' },
    ],
    openings: [
      way([8, 3.5], 2), way([30, 4.6], 1.6),
      // Too low to go through standing up
      { at: [25, 3.5], type: 'balcony', w: 2.4, h: 1.35 },
      way([3, 7]), way([35.4, 7]), way([24, 14.5], 2), way([33, 18.5], 1.6),
      way([40, 4.5], 1.5), 
      pane([3.4, 0], 2.4), pane([12, 0], 2.4), pane([16, 0], 2.4), pane([5, 22]), pane([0, 11]), pane([0, 18]), pane([28.5, 22], 2.4), pane([36.5, 22], 2.4), pane([40, 14], 2.4),
    ],
    items: [
      { c: 'stairs', at: [33.9, 1.2], w: 2, d: 4.9, face: 'W', color: '#c9a13a' },
      // Reception
      { c: 'desk', at: [1.4, 0.6], wall: true },
      { c: 'bench', at: [5.6, 0.6], wall: true, w: 1.6 },
      { c: 'plant', at: [7.3, 0.8] },
      { c: 'trophy', at: [1.4, 0.6], z: 0.75 },
      { c: 'vending-machine', at: [7.3, 6.4], wall: true },
      // Circuit
      ...at([[9, 1.6], [9, 5.4], [19, 1.6], [19, 5.4]], { c: 'traffic-cone' }),
      ...at([[23.6, 0.8], [23.6, 6.2]], { c: 'tires' }),
      { c: 'sandbags', at: [14, 6.4] },
      { c: 'locker', at: [12, 6.7], wall: true },
      { c: 'plant', at: [39.2, 6.2] },
      // Gallery: what one shoots from, and beyond
      ...at([[4.8, 12.4], [4.8, 16.6]], { c: 'workbench', w: 1.4, d: 0.6, face: 'E' }),
      ...at([[23.4, 9.6], [23.4, 12], [23.4, 18], [23.4, 20.6]], { c: 'target', face: 'W' }),
      { c: 'sandbags', at: [12, 9.2], face: 'E' },
      { c: 'crate', at: [18.4, 8.4] },
      { c: 'crate', at: [18.6, 20.8] },
      { c: 'weapon-rack', at: [1.4, 21.7], wall: true },
      { c: 'weapon-crate', at: [1, 8] },
      { c: 'first-aid', at: [6.8, 21.7], z: 1.4, wall: true },
      // Workshop
      { c: 'shopping-cart', at: [28.6, 15.6], face: 'E' },
      { c: 'workbench', at: [26, 21.5], wall: true },
      { c: 'toolbox', at: [0, 0], onPrev: true, z: 0.9 },
      { c: 'generator', at: [25.4, 7.6], wall: true },
      { c: 'crate', at: [38.6, 8.4] },
      { c: 'crate-small', at: [37.4, 8.2] },
      { c: 'pallet-goods', at: [38.4, 20.4] },
      { c: 'barrel', at: [35, 20.8], color: '#8a2c2c' },
      { c: 'barrel', at: [35.8, 21], color: '#c9992e' },
      { c: 'metal-shelf', at: [39.5, 11.4], wall: true },
    ],
    lights: ([[4, 3.5], [11, 3.5], [16.5, 3.5], [22.5, 3.5], [27.5, 3.5], [36, 4], [5, 11], [5, 18], [13, 11], [13, 18], [20, 11], [20, 18], [28.5, 11], [28.5, 18], [36.5, 11], [36.5, 18]] as P[]).map((p) => ({ at: p, lumens: 2200 })),
  };
  const glass = (pts: P[]) => ({ pts, kind: 'armor-glass' as const });
  const first: FloorSpec = {
    outline: [[22, 0, 18, 7]],
    facade: 'metal',
    walls: [rect(30, 0, 40, 7), glass([[30, 0], [22, 0], [22, 7], [30, 7]])],
    rooms: [
      { at: [35, 5], name: 'Descansillo', floor: 'tile-grey' },
      { at: [26, 4], name: 'Terraza', kind: 'terrace', floor: 'deck' },
    ],
    openings: [way([30, 2], 1.6), way([40, 4.5], 1.5), pane([35, 7], 2.4)],
    items: [
      // Up to the roof
      { c: 'wall-ladder', at: [29.8, 4.9], h: RISE },
      { c: 'planter-box', at: [23, 1.2] },
      { c: 'planter-box', at: [23, 5.8] },
      { c: 'bench', at: [26.4, 0.7], w: 1.6 },
      { c: 'plant', at: [39.2, 6.2] },
    ],
    lights: [{ at: [35, 4.5], lumens: 2000 }],
  };
  const roof: FloorSpec = {
    outline: [[30, 0, 10, 7]],
    walls: [{ pts: [[30, 0], [30, 7]], kind: 'parapet' }, glass([[30, 0], [40, 0], [40, 7], [30, 7]])],
    rooms: [{ at: [35, 3], name: 'Azotea', kind: 'terrace', floor: 'outdoor-tile' }],
    openings: [way([30, 4.9], 1), way([40, 4.5], 1.5)],
    items: [
      { c: 'generator', at: [34, 0.9] },
      { c: 'planter-box', at: [37.4, 0.8] },
    ],
  };
  return buildPlan('commercial', ground, [{ name: 'Primera', floor: first }, { name: 'Azotea', floor: roof }], { wallHeight: 3.2, wallThickness: 0.25 });
}
