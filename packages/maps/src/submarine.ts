import { buildPlan, type FloorSpec, type PlanContent } from '@wts/core';
import { at, type Item, type P } from './big';

/** A submarine: two low decks full of machines, with doors on both sides, and the casing on top with its sail. */
const HULL: P[] = [[0, 1.8], [3, 0], [38, 0], [43.2, 2.1], [45.6, 3.7], [45.6, 5.3], [43.2, 6.9], [38, 9], [3, 9], [0, 7.2]];
const bulkhead = (x: number, y0 = 0, y1 = 9) => ({ pts: [[x, y0], [x, y1]] as P[], t: 0.16 });
/** Two ways through each bulkhead, so nobody holds one alone. */
const hatches = (x: number, ys: number[], w = 1.15): FloorSpec['openings'] => ys.map((y) => ({ at: [x, y] as P, type: 'balcony', w, h: 2 }));
const pipe = (x: number, y: number, w: number, z: number, color = '#b5482f'): Item => ({ c: 'column-square', at: [x, y], w, d: 0.14, h: 0.14, z, color });
const HATCH = { c: 'stairs', w: 1.6, d: 3.9 } satisfies Partial<Item>;

export function submarine(): PlanContent {
  const lower: FloorSpec = {
    outline: [[0, 0, 46, 9]],
    facade: 'metal',
    walls: [{ pts: HULL, closed: true, t: 0.3 }, bulkhead(11), bulkhead(22), bulkhead(32)],
    rooms: [
      { at: [5, 4.5], name: 'Sala de máquinas', floor: 'tile-grey' },
      { at: [16, 4.5], name: 'Baterías', floor: 'concrete' },
      { at: [27, 4.5], name: 'Pañol', floor: 'tile-grey' },
      { at: [38, 4.5], name: 'Sala de torpedos', floor: 'concrete' },
    ],
    openings: [...hatches(11, [1.8, 6.4]), ...hatches(22, [2.6, 7.2]), ...hatches(32, [3, 6.6])],
    items: [
      { ...HATCH, at: [6, 7.9], face: 'W' },
      { ...HATCH, at: [27.4, 7.9], face: 'E' },
      { ...HATCH, at: [35.4, 1.2], face: 'W' },
      // Engines, with a way around them.
      { c: 'generator', at: [5.2, 3], w: 4.2, d: 1.5, h: 1.5, color: '#3f6f5a' },
      { c: 'generator', at: [5.2, 5.3], w: 4.2, d: 0.9, h: 1.2, color: '#3f6f5a' },
      { c: 'pipes', at: [1.3, 4.5], w: 1.6, d: 1 },
      { c: 'barrel', at: [9.8, 8.3], color: '#c9992e' },
      { c: 'workbench', at: [8.8, 0.5], wall: true, w: 1.3 },
      { c: 'toolbox', at: [0, 0], onPrev: true, z: 0.9 },
      { c: 'puddle', at: [8.6, 6.2], w: 1.3, d: 1 },
      // Batteries
      { c: 'oxygen-tanks', at: [11.3, 4.1], wall: true },
      ...at([[13.4, 3.4], [13.4, 5.6], [16.4, 3.4], [16.4, 5.6], [19.4, 3.4], [19.4, 5.6]], { c: 'locker', w: 1.7, d: 1, h: 1.5, color: '#4a555f' }),
      ...at([[13.4, 8.5], [19, 0.5]], { c: 'locker', wall: true, h: 1.8, color: '#5d6a45' }),
      // Stores
      ...at([[24.4, 4.6], [28.2, 3]], { c: 'pallet-goods', h: 1.2 }),
      { c: 'crate', at: [29.8, 5] },
      { c: 'crate-small', at: [29, 5.6] },
      { c: 'metal-shelf', at: [25.6, 0.4], wall: true, w: 2 },
      { c: 'fridge', at: [30.6, 0.5], wall: true },
      { c: 'cardboard-boxes', at: [23, 0.8] },
      // Torpedoes, on their racks and in their tubes.
      ...at([[37.4, 3.7], [37.4, 5.5]], { c: 'torpedo', face: 'E' }),
      ...at([[43.6, 3.5], [43.6, 5.5]], { c: 'column-round', w: 0.9, d: 0.9, h: 1.7, color: '#c9992e' }),
      { c: 'military-crate', at: [34, 8.2] },
      { c: 'military-crate', at: [40.6, 6.9] },
      ...[[5.5, 1.5], [16.5, 1], [27, 1.6]].map(([x, y]) => pipe(x!, y!, 8, 2.32)),
      ...[[16.5, 8.2], [38, 7.6]].map(([x, y]) => pipe(x!, y!, 7, 2.3, '#c9992e')),
    ],
    lights: ([[3, 4.5], [8.6, 4.5], [14.8, 4.5], [20.4, 4.5], [25.6, 3.4], [30.4, 6], [35, 4.6], [41, 4.5]] as P[]).map((p) => ({ at: p, lumens: 1500 })),
  };
  const main: FloorSpec = {
    outline: [[0, 0, 46, 9]],
    facade: 'metal',
    walls: [{ pts: HULL, closed: true, t: 0.3 }, bulkhead(12), bulkhead(21), bulkhead(31), bulkhead(40), { pts: [[12, 4.8], [21, 4.8]], t: 0.12 }],
    rooms: [
      { at: [10, 4.5], name: 'Literas', floor: 'carpet' },
      { at: [16, 2], name: 'Cocina', floor: 'tile-white' },
      { at: [16, 7], name: 'Comedor', floor: 'parquet-walnut' },
      { at: [30, 4.5], name: 'Sala de mando', floor: 'tile-grey' },
      { at: [38.6, 4.5], name: 'Sonar', floor: 'carpet' },
      { at: [42, 4.5], name: 'Camarote del capitán', floor: 'parquet-walnut' },
    ],
    openings: [...hatches(12, [2.4, 6.4]), ...hatches(21, [2, 6.8]), ...hatches(31, [3, 6.2]), ...hatches(40, [3.2, 5.8], 1.05), { at: [16.5, 4.8], type: 'balcony', w: 1.3, h: 2 }],
    items: [
      { ...HATCH, at: [6.2, 1.15], face: 'W' },
      { ...HATCH, at: [25, 4.5], face: 'W' },
      { ...HATCH, at: [35.4, 7.8], face: 'E' },
      // Bunks
      { c: 'bunk-bed', at: [2, 5], face: 'E' },
      { c: 'bunk-bed', at: [5.4, 4.5], w: 2 },
      { c: 'bunk-bed', at: [9.2, 4.4], w: 2 },
      { c: 'locker', at: [10.4, 0.5], wall: true },
      { c: 'suitcase', at: [10.8, 8.2] },
      // Galley and mess
      { c: 'kitchen-counter', at: [16.4, 0.5], wall: true, w: 3 },
      { c: 'cooking-pot', at: [16, 0.5], z: 0.9 },
      { c: 'fridge', at: [19.6, 0.5], wall: true },
      { c: 'kitchen-island', at: [16.4, 2.8], w: 2.2, d: 0.7 },
      { c: 'dining-table', at: [16.4, 7], w: 3.4, d: 0.9 },
      ...at([[16.4, 6.2], [16.4, 7.8]], { c: 'bench', w: 3 }),
      { c: 'plate', at: [15.6, 7], z: 0.75 },
      { c: 'mug', at: [17, 7.1], z: 0.75 },
      // Control room: consoles along the sides and the periscope past the ladder.
      ...at([[23.4, 0.6], [25.2, 0.6], [27, 0.6]], { c: 'desk', w: 1.6, face: 'N', color: '#36424d' }),
      ...at([[23.4, 0.5], [25.2, 0.5], [27, 0.5]], { c: 'monitor', z: 0.75, face: 'N' }),
      ...at([[23.4, 1.6], [27, 1.6]], { c: 'office-chair' }),
      { c: 'periscope', at: [29.2, 4.5], h: 2.6 },
      { c: 'desk', at: [22.6, 8.4], w: 1.6, color: '#36424d' },
      { c: 'monitor', at: [22.6, 8.5], z: 0.75 },
      { c: 'locker', at: [30.4, 8.5], wall: true },
      // Sonar
      ...at([[33.4, 4.6]], { c: 'kitchen-island', face: 'E', w: 2.2, d: 0.8, h: 1.05, color: '#36424d' }),
      ...at([[33.4, 4], [33.4, 5.2]], { c: 'monitor', face: 'E', z: 1.05 }),
      { c: 'desk', at: [37.4, 4.5], face: 'E', w: 1.5, color: '#36424d' },
      { c: 'laptop', at: [37.4, 4.5], face: 'E', z: 0.75 },
      // Captain
      { c: 'bed-single', at: [44.1, 4.5], face: 'W' },
      { c: 'bookshelf', at: [40.4, 7.4], wall: true, w: 0.7 },
      ...[[6, 7.9], [26, 8.6]].map(([x, y]) => pipe(x!, y!, 8, 2.32)),
    ],
    lights: ([[3.4, 6.4], [9, 6.6], [16.4, 2], [16.4, 7], [24, 2.2], [29.4, 6.6], [34.6, 3], [38.6, 4.5], [42.4, 4.5]] as P[]).map((p) => ({ at: p, lumens: 1500 })),
  };
  const casing: FloorSpec = {
    outline: [[0, 0, 46, 9]],
    facade: 'metal',
    walls: [{ pts: HULL, closed: true, kind: 'railing' }, { pts: [[20.4, 2.6], [30, 2.6], [31.4, 4.5], [30, 6.4], [20.4, 6.4]], closed: true, t: 0.25 }],
    rooms: [
      { at: [10, 4.5], name: 'Cubierta', kind: 'terrace', floor: 'deck' },
      { at: [29, 4.5], name: 'Vela', floor: 'tile-grey' },
    ],
    openings: [
      { at: [20.4, 4.5], type: 'balcony', w: 1.3, h: 2 },
      { at: [28.7, 2.6], type: 'balcony', w: 1.2, h: 2 },
      { at: [28.7, 6.4], type: 'balcony', w: 1.2, h: 2 },
      { at: [24, 2.6], type: 'window', w: 2, h: 0.8 },
      { at: [24, 6.4], type: 'window', w: 2, h: 0.8 },
    ],
    items: [
      // Deck gun, life rafts and what's still to be stowed.
      { c: 'column-round', at: [40, 4.5], w: 1.3, d: 1.3, h: 0.9, color: '#4a555f' },
      { c: 'column-square', at: [41.2, 4.5], w: 3, d: 0.2, h: 0.2, z: 1, color: '#36424d' },
      { c: 'crate', at: [33.8, 2.6] },
      { c: 'crate-small', at: [34.7, 2.4] },
      { c: 'pallet-goods', at: [16.4, 6.4] },
      { c: 'crate', at: [16.2, 2.4] },
      { c: 'pipes', at: [12.2, 4.6], w: 2, d: 1 },
      { c: 'barrel', at: [10, 7.4], color: '#c9992e' },
      { c: 'barrel', at: [10.7, 7.6], color: '#8a2c2c' },
      { c: 'sandbags', at: [3.2, 6], face: 'E' },
      { c: 'military-crate', at: [37.6, 3] },
      ...at([[22, 2.3], [26.6, 6.7]], { c: 'lifebuoy' }),
      { c: 'rope-coil', at: [43, 4.5] },
      ...at([[14.2, 1], [14.2, 8]], { c: 'bollard' }),
      { c: 'locker', at: [23, 1.2], w: 1.6, d: 0.6, h: 1.1, color: '#c9642e' },
      { c: 'locker', at: [25.4, 7.9], w: 1.6, d: 0.6, h: 1.1, color: '#c9642e' },
    ],
    lights: [{ at: [29, 4.5], lumens: 1200 }],
  };
  const plan = buildPlan('commercial', lower, [{ name: 'Cubierta principal', floor: main }, { name: 'Exterior', floor: casing }], { wallHeight: 2.6, wallThickness: 0.2 });
  // Red light where there's work to do in the dark.
  const RED = ['Sala de mando', 'Sonar', 'Sala de torpedos', 'Vela'];
  const tint = (c: Pick<PlanContent, 'lights' | 'rooms'>) => c.lights.map((l) => (RED.includes(c.rooms.find((r) => r.id === l.roomId)?.name ?? '') ? { ...l, color: '#ff8a70' } : l));
  return { ...plan, lights: tint(plan), levels: plan.levels.map((l) => ({ ...l, lights: tint(l) })) };
}
