import { buildPlan, rect, type FloorSpec, type PlanContent } from '@wts/core';
import { at, type Item, type P } from './big';

/**
 * A base on the Moon, under a dome: modules joined by tunnels, a hangar and a greenhouse on their own, and the
 * crater all around them. It's played with little gravity, so nothing here is a place to be out of reach.
 */
const HUB: P[] = [[19, 12], [29, 12], [32, 15], [32, 21], [29, 24], [19, 24], [16, 21], [16, 15]];
/** Module with its corners cut, from its left side. */
const module = (x: number): P[] => [[x + 2, 13], [x + 6, 13], [x + 8, 15], [x + 8, 21], [x + 6, 23], [x + 2, 23], [x, 21], [x, 15]];
const hatch = (p: P, w = 1.6): FloorSpec['openings'][number] => ({ at: p, type: 'balcony', w, h: 2.2 });
const pane = (p: P, w: number): FloorSpec['openings'][number] => ({ at: p, type: 'window', w, h: 1.3 });
const STEEL = '#c9ced3';
const PANEL = { id: 'metal', color: '#b4bbc1' };
const DARK = '#36424d';
const GOLD = '#c9a24a';

/** The lander: a golden body on four legs with the cabin on top. */
const lander = (x: number, y: number): Item[] => [
  { c: 'column-round', at: [x, y], w: 2.8, d: 2.8, h: 1.5, z: 0.45, color: GOLD },
  { c: 'column-round', at: [x, y], w: 1, d: 1, h: 0.45, color: DARK },
  { c: 'column-round', at: [x, y], w: 2, d: 2, h: 1.4, z: 1.95, color: STEEL },
  { c: 'column-round', at: [x, y], w: 0.8, d: 0.8, h: 0.4, z: 3.35, color: DARK },
  ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([i, j]): Item[] => [
    { c: 'column-square', at: [x + i! * 1.25, y + j! * 1.25], w: 0.16, d: 0.16, h: 1.3, color: STEEL },
    { c: 'column-round', at: [x + i! * 1.25, y + j! * 1.25], w: 0.6, d: 0.6, h: 0.1, color: STEEL },
  ]),
];
/** The rover, looking along x. */
const rover = (x: number, y: number): Item[] => [
  { c: 'column-square', at: [x, y], w: 2.8, d: 1.3, h: 0.35, z: 0.4, color: STEEL },
  { c: 'column-square', at: [x - 0.75, y], w: 0.9, d: 1.1, h: 0.5, z: 0.75, color: GOLD },
  { c: 'column-square', at: [x + 0.35, y], w: 0.2, d: 1.1, h: 0.6, z: 0.75, color: DARK },
  ...[-1, 0, 1].flatMap((i) => [-1, 1].map((j): Item => ({ c: 'column-square', at: [x + i * 1, y + j * 0.8], w: 0.62, d: 0.26, h: 0.62, color: DARK }))),
];
const panel = (x: number, y: number): Item[] => [
  { c: 'column-square', at: [x, y], w: 0.2, d: 0.2, h: 0.75, color: STEEL },
  { c: 'column-square', at: [x, y], w: 3, d: 1.5, h: 0.08, z: 0.75, color: '#1d3f8a' },
];

export function lunar(): PlanContent {
  const ground: FloorSpec = {
    outline: [[0, 0, 48, 36]],
    facade: 'metal',
    walls: [
      { pts: [[6, 0], [42, 0], [48, 6], [48, 30], [42, 36], [6, 36], [0, 30], [0, 6]], closed: true, kind: 'glass', h: 2.6 },
      { pts: HUB, closed: true, t: 0.25 },
      { pts: module(4), closed: true, t: 0.25 },
      { pts: module(36), closed: true, t: 0.25 },
      ...[16.4, 19.6].flatMap((y) => [{ pts: [[12, y], [16, y]] as P[], t: 0.2 }, { pts: [[32, y], [36, y]] as P[], t: 0.2 }]),
      { ...rect(17, 28, 31, 34), t: 0.25 },
      { ...rect(9, 3, 20, 8), t: 0.2 },
    ],
    rooms: [
      { at: [8, 10], name: 'Cráter', kind: 'patio', floor: 'moon-dust' },
      { at: [24, 14], name: 'Módulo central', floor: 'tile-grey' },
      { at: [14, 18], name: 'Túnel oeste', floor: 'concrete' },
      { at: [34, 18], name: 'Túnel este', floor: 'concrete' },
      { at: [8, 18], name: 'Hábitat', floor: 'carpet' },
      { at: [40, 18], name: 'Laboratorio', floor: 'tile-white' },
      { at: [24, 31], name: 'Hangar', floor: 'concrete' },
      { at: [14, 5.5], name: 'Invernadero', floor: 'tile-grey' },
    ],
    openings: [
      ...([[16, 18], [32, 18], [12, 18], [36, 18]] as P[]).map((p) => hatch(p)),
      hatch([24, 24], 2),
      hatch([24, 12], 2),
      ...([[8, 23], [8, 13], [40, 23], [40, 13]] as P[]).map((p) => hatch(p)),
      hatch([24, 28], 4),
      hatch([17, 31]),
      hatch([31, 31]),
      hatch([14.5, 8], 1.8),
      hatch([9, 5.5]),
      hatch([20, 5.5]),
      ...([[20.8, 24], [27.2, 24], [20.8, 12], [27.2, 12]] as P[]).map((p) => pane(p, 1.8)),
      ...([[4, 18], [44, 18]] as P[]).map((p) => pane(p, 3)),
      ...([[11.5, 8], [17.6, 8], [11.5, 3], [17.6, 3], [14.5, 3]] as P[]).map((p) => pane(p, 2.2)),
      ...([[14, 16.4], [14, 19.6], [34, 16.4], [34, 19.6]] as P[]).map((p) => pane(p, 1.6)),
    ],
    items: [
      { c: 'stairs', at: [20.2, 18], w: 1.8, d: 4.8 },
      { c: 'stairs', at: [27.8, 18], w: 1.8, d: 4.8, face: 'N' },
      // Central module: the chart table, and the consoles by the windows.
      { c: 'column-round', at: [24, 18], w: 2, d: 2, h: 0.9, color: DARK },
      { c: 'column-round', at: [24, 18], w: 1.5, d: 1.5, h: 0.06, z: 0.9, color: '#5fb8e8' },
      ...at([[20.8, 23.4], [27.2, 23.4]], { c: 'desk', w: 1.6, color: DARK }),
      ...at([[20.8, 23.5], [27.2, 23.5]], { c: 'monitor', z: 0.75 }),
      { c: 'military-crate', at: [27.2, 12.8] },
      { c: 'vending-machine', at: [16.6, 15.4], wall: true },
      { c: 'locker', at: [31.4, 20.6], wall: true },
      // Living quarters
      { c: 'bunk-bed', at: [4.7, 20], wall: true },
      { c: 'bunk-bed', at: [4.7, 16], wall: true },
      { c: 'round-table', at: [8.6, 18] },
      { c: 'chair', at: [8.6, 17.1], face: 'N' },
      { c: 'chair', at: [8.6, 18.9] },
      { c: 'fridge', at: [11.5, 15.6], wall: true },
      { c: 'locker', at: [11.5, 20.6], wall: true },
      // Laboratory
      { c: 'kitchen-island', at: [40.4, 18], face: 'E', w: 2.6, d: 0.9, color: STEEL },
      { c: 'monitor', at: [40.4, 18.6], face: 'E', z: 0.9 },
      { c: 'laptop', at: [40.4, 17.4], face: 'W', z: 0.9 },
      { c: 'metal-shelf', at: [43.5, 15.8], wall: true },
      { c: 'metal-shelf', at: [43.5, 20.4], wall: true },
      { c: 'fridge', at: [36.6, 15.6], wall: true },
      { c: 'generator', at: [37, 20.6], w: 1, d: 0.8, h: 1.1, color: STEEL },
      // Hangar
      { c: 'workbench', at: [19.6, 33.4], wall: true },
      { c: 'metal-shelf', at: [28.6, 33.5], wall: true, w: 2 },
      { c: 'generator', at: [24, 32.9], w: 2.6, d: 1.2, h: 1.4, color: GOLD },
      { c: 'crate', at: [19, 29.2] },
      { c: 'crate-small', at: [20, 29] },
      { c: 'pallet-goods', at: [29, 29.4], h: 1.2 },
      { c: 'oxygen-tanks', at: [30.6, 32.9], wall: true },
      { c: 'space-suit', at: [21.6, 33.4] },
      { c: 'space-suit', at: [26.4, 33.4] },
      // Greenhouse: beds with a way on both sides.
      ...at([[12.2, 5.5], [17, 5.5]], { c: 'planter-box', w: 3, d: 0.9, h: 0.7 }),
      ...at([[11.4, 5.5], [13, 5.5], [16.2, 5.5], [17.8, 5.5]], { c: 'plant', z: 0.55, h: 0.8 }),
      // The crater
      ...lander(34, 6),
      ...rover(38.6, 30),
      ...at([[34.4, 27.2], [41.6, 26.4]], { c: 'crate' }),
      { c: 'crate-small', at: [35.4, 27] },
      ...[[6, 28], [10.2, 28], [6, 31.4], [10.2, 31.4]].flatMap(([x, y]) => panel(x!, y!)),
      { c: 'barrel', at: [14.6, 26.6], color: STEEL },
      { c: 'barrel', at: [15.3, 26.3], color: GOLD },
      { c: 'military-crate', at: [27.6, 5] },
      { c: 'boulder', at: [44, 7] },
      { c: 'rock', at: [4, 6.6] },
      { c: 'rock', at: [43.6, 29.6], face: 'E' },
      { c: 'rock', at: [30.4, 2.6] },
      ...at([[31.6, 3.4], [12.6, 33], [37.4, 10.4], [33.6, 32.4]], { c: 'rock-small' }),
      { c: 'crate', at: [25.4, 3] },
      ...at([[41.6, 9.6], [4, 9.8]], { c: 'pipes', w: 2, d: 1, h: 1 }),
      { c: 'concrete-barrier', at: [24, 6.6] },
      { c: 'concrete-barrier', at: [24, 26] },
      { c: 'concrete-barrier', at: [2, 18], face: 'E' },
      { c: 'concrete-barrier', at: [46, 18], face: 'E' },
      // Under the balcony.
      ...at([[19.4, 9.4], [28.6, 9.4]], { c: 'column-square', w: 0.3, d: 0.3, h: 3, color: STEEL }),
    ],
    lights: ([[18, 13.8], [24, 15], [30, 13.8], [24, 21.4], [14, 18], [34, 18], [8, 15], [8, 21], [40, 15], [40, 21], [20.5, 31], [27.5, 31], [11.8, 5.5], [17.2, 5.5]] as P[]).map((p) => ({ at: p, lumens: 1500 })),
    roomFinishes: { Cráter: 'metal' },
  };
  const upper: FloorSpec = {
    outline: [[16, 12, 16, 12], [19, 9, 10, 3]],
    facade: 'metal',
    walls: [{ pts: HUB, closed: true, t: 0.25 }, { pts: [[19, 12], [19, 9], [29, 9], [29, 12]], kind: 'railing' }],
    rooms: [
      { at: [24, 14], name: 'Observatorio', floor: 'tile-grey' },
      { at: [24, 10.5], name: 'Balcón', kind: 'terrace', floor: 'concrete' },
    ],
    openings: [
      hatch([24, 12], 2.4),
      // (None over the tunnels: they'd lead onto their roofs.)
      ...([[21.2, 24], [26.8, 24]] as P[]).map((p) => pane(p, 3)),
      ...([[17.5, 22.5], [30.5, 22.5], [17.5, 13.5], [30.5, 13.5]] as P[]).map((p) => pane(p, 2.6)),
    ],
    items: [
      { c: 'column-round', at: [24, 18], w: 1, d: 1, h: 0.8, color: DARK },
      { c: 'column-square', at: [24, 18.3], w: 0.4, d: 1.8, h: 0.4, z: 0.95, color: STEEL },
      ...at([[21.2, 23.3], [26.8, 23.3]], { c: 'desk', w: 1.6, color: DARK }),
      ...at([[21.2, 23.4], [26.8, 23.4]], { c: 'monitor', z: 0.75 }),
      { c: 'locker', at: [16.6, 18], wall: true, w: 1.6 },
      { c: 'metal-shelf', at: [31.4, 18], wall: true, w: 1.8 },
      { c: 'military-crate', at: [20, 10] },
    ],
    lights: ([[18.4, 15.4], [24, 14.6], [29.6, 15.4], [24, 21.2]] as P[]).map((p) => ({ at: p, lumens: 1500 })),
    roomFinishes: { Balcón: 'metal' },
  };
  const plan = buildPlan('commercial', ground, [{ name: 'Observatorio', floor: upper }], { wallHeight: 3, wallThickness: 0.2 });
  // White panels outside: under this sun, the usual dark sheet would be a hole.
  const white = (edges: PlanContent['walls']['edges']) =>
    edges.map((e) => ({ ...e, ...(e.materialLeft?.id === 'metal' ? { materialLeft: PANEL } : {}), ...(e.materialRight?.id === 'metal' ? { materialRight: PANEL } : {}) }));
  return { ...plan, walls: { ...plan.walls, edges: white(plan.walls.edges) }, levels: plan.levels.map((l) => ({ ...l, walls: { ...l.walls, edges: white(l.walls.edges) } })) };
}
