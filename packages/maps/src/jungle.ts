import { buildPlan, nodeMap, pointInRing, riverRing, SLAB_THICKNESS, type FloorSpec, type PlanContent, type Relief, type Vec2 } from '@wts/core';
import { at, type Item, type P } from './big';

/**
 * The jungle: a river crosses it from corner to corner, with a camp on one bank and some ruins on the
 * other. In the middle, a house around a tree, with a hanging bridge to the top of the temple. Nobody
 * needs the bridges: one can wade anywhere.
 */
const RUNGS = 3 + SLAB_THICKNESS;
const TRUNK = '#5d4630';
const WOOD = '#7a5b3d';
const STONE = '#9c9184';
/** Where the tree is. */
const TREE: P = [23, 18];
const RIVER: P[] = [[2.6, 34], [7, 29.5], [11.6, 24.4], [12.7, 19], [13.4, 13.5], [17.6, 8.2], [24.6, 5.9], [32, 5.2], [38.4, 4.6], [43.4, 2.8]];

const around = ([x, y]: P, r: number, n = 12, squash = 1): Vec2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r * squash]);
const relief: Relief[] = [
  { id: 'rio', ring: riverRing(RIVER, [2.6, 4.4, 4.6, 4.2, 4.6, 4.8, 4.4, 4.2, 4.2, 2.6]), height: -0.95, bank: 1.4, water: 0.55 },
  { id: 'loma', ring: around([39.4, 30.4], 4.8, 16), height: 1.2, bank: 3.2 },
  { id: 'monticulo', ring: around([6.4, 5], 3.8, 14, 0.9), height: 0.8, bank: 2.4 },
  { id: 'hondonada', ring: around([29.6, 29.6], 3.4, 14), height: -0.8, bank: 1.6 },
];

/** A broken column: what's left standing of it. */
const column = (x: number, y: number, h: number): Item[] => [
  { c: 'column-square', at: [x, y], w: 0.95, d: 0.95, h: 0.25, color: STONE },
  { c: 'column-round', at: [x, y], w: 0.65, d: 0.65, h, color: STONE },
];
/** Undergrowth all over the place, which stops nobody. It leaves the river, the camp, the buildings and the ways in alone. */
function undergrowth(): Item[] {
  const clear: [number, number, number, number][] = [[0, 8, 11, 26], [16, 11, 30, 25], [31, 16, 46, 20], [35, 12, 45, 24], [38, 10, 42, 26], [21, 24, 25, 32], [28, 0, 32, 11], [33, 13, 36, 23]];
  const kinds: Item['c'][] = ['fern', 'tall-grass', 'fern', 'bush', 'tall-grass', 'bamboo', 'fern'];
  const river = relief[0]!.ring;
  const out: Item[] = [];
  for (let i = 0; i * 2.1 < 43; i++)
    for (let j = 0; j * 2.1 < 33; j++) {
      const k = i * 31 + j * 17;
      const p: P = [1.4 + i * 2.1 + ((k * 0.618) % 1) * 1.2, 1.4 + j * 2.1 + ((k * 0.755) % 1) * 1.2];
      if (k % 9 === 4 || pointInRing(p, river) || clear.some(([x0, y0, x1, y1]) => p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1)) continue;
      out.push({ c: kinds[k % kinds.length]!, at: p, face: (['N', 'S', 'E', 'W'] as const)[k % 4] });
    }
  return out;
}
const opening = (p: P, w: number, h = 2.3): FloorSpec['openings'][number] => ({ at: p, type: 'balcony', w, h });

export function jungle(): PlanContent {
  const ground: FloorSpec = {
    outline: [[36, 13, 8, 10], [2, 10, 6, 5]],
    facade: 'stone',
    walls: [
      { pts: [[0, 0], [46, 0], [46, 36], [0, 36]], closed: true, kind: 'hedge', h: 2.4 },
      // The temple
      { pts: [[36, 13], [44, 13], [44, 23], [36, 23]], closed: true, t: 0.4 },
      // What was around it
      { pts: [[32, 26.4], [36.4, 26.4]], kind: 'stone-wall', h: 1.5 },
      { pts: [[33, 9.6], [38, 9.6]], kind: 'stone-wall', h: 1.2 },
      { pts: [[27, 23.4], [27, 26]], kind: 'stone-wall', h: 1.8 },
      { pts: [[18, 30.6], [22, 30.6], [22, 33]], kind: 'stone-wall', h: 1.3 },
      // The hut of the camp
      { pts: [[2, 10], [8, 10], [8, 15], [2, 15]], closed: true, t: 0.15 },
    ],
    rooms: [
      { at: [15, 3], name: 'Selva', kind: 'patio', floor: 'grass' },
      { at: [40, 15], name: 'Templo', floor: 'paving' },
      { at: [5, 12], name: 'Cabaña', floor: 'deck' },
    ],
    openings: [
      opening([36, 15], 1.8),
      opening([36, 21], 1.8),
      opening([40, 13], 2),
      opening([40, 23], 2),
      opening([44, 14.4], 1.6),
      { at: [8, 12.5], type: 'balcony', w: 1.4, h: 2.2 },
      { at: [5, 15], type: 'door', w: 1.1 },
      { at: [5, 10], type: 'window', w: 1.8 },
    ],
    items: [
      // The tree of the house, and what holds it up.
      { c: 'column-round', at: TREE, w: 1.9, d: 1.9, h: 3, color: TRUNK },
      ...at([[17.5, 12.5], [28.5, 12.5], [17.5, 23.5], [28.5, 23.5], [32.5, 17.2], [32.5, 18.8]], { c: 'column-round', w: 0.32, d: 0.32, h: 3, color: TRUNK }),
      { c: 'stairs', at: [23, 26.7], w: 2, d: 4.2, face: 'N', color: WOOD },
      { c: 'tree-ladder', at: [16.9, 18], face: 'W', wall: false, h: RUNGS },
      { c: 'tree-ladder', at: [23, 11.9], wall: false, h: RUNGS },
      { c: 'crate', at: [26.2, 15] },
      { c: 'crate-small', at: [25.3, 14.6] },
      { c: 'barrel', at: [19.4, 21.6], color: WOOD },
      { c: 'rope-coil', at: [20.4, 21.2] },
      // Bridges
      { c: 'wood-bridge', at: [12.7, 18.6], face: 'E', w: 2.2, d: 6.4 },
      { c: 'stone-bridge', at: [30, 5.4], w: 2.4, d: 6.4 },
      // Camp
      { c: 'camp-tent', at: [4, 20] },
      { c: 'camp-tent', at: [7.2, 21.4], face: 'E' },
      { c: 'camp-tent', at: [3.6, 24.6], face: 'E', color: '#8a7a55' },
      { c: 'stump', at: [6.2, 18] },
      { c: 'lantern', at: [6.2, 18], z: 0.5 },
      { c: 'weapon-rack', at: [2.6, 14.5], wall: true },
      { c: 'desk', at: [3.4, 10.6], color: WOOD },
      { c: 'radio-set', at: [3.2, 10.6], z: 0.75 },
      { c: 'typewriter', at: [3.9, 10.6], z: 0.75 },
      { c: 'chair', at: [3.4, 11.5], face: 'N' },
      { c: 'bed-single', at: [2.6, 12.9], wall: true },
      { c: 'chest', at: [7.4, 10.6], wall: true },
      { c: 'weapon-crate', at: [9.4, 16.4] },
      { c: 'ammo-box', at: [9.4, 16.4], z: 0.5 },
      { c: 'sandbags', at: [9.6, 9.2], face: 'E' },
      { c: 'sandbags', at: [13.2, 3.6], face: 'E' },
      { c: 'military-crate', at: [2, 17.2] },
      { c: 'generator', at: [1.6, 8.4] },
      { c: 'wheelbarrow', at: [9.6, 13.8] },
      { c: 'crate', at: [18.6, 3] },
      { c: 'crate-small', at: [19.5, 2.8] },
      { c: 'barrel', at: [11.2, 6] },
      // Ruins
      ...column(34, 12, 2.6),
      ...column(34, 24, 1.4),
      ...column(31.4, 12.6, 1.1),
      ...column(31.4, 23.4, 2.2),
      ...column(40, 26.2, 1.7),
      ...column(36.6, 9.4, 0.8),
      { c: 'stairs', at: [42.8, 18.2], w: 1.7, d: 4.8, color: STONE },
      { c: 'chest', at: [38.2, 18] },
      { c: 'trophy', at: [38.2, 18], z: 0.62 },
      { c: 'vase', at: [36.8, 13.8] },
      { c: 'vase', at: [36.8, 22.2], color: '#a8693e' },
      { c: 'rock', at: [39.6, 20.4] },
      { c: 'lantern', at: [41.4, 14] },
      { c: 'crate-small', at: [37, 18] },
      // Jungle
      ...at([[3, 29.6], [16.4, 27.4], [14.6, 33], [27, 33.4], [34.4, 33.6], [43.6, 26], [43.4, 9.8], [25.6, 9.2], [21, 2.4], [35, 1.9], [2.2, 2.2]], { c: 'jungle-tree' }),
      ...at([[10.6, 32.6], [32.6, 14.8], [10.8, 2.6], [27.4, 2.2], [16.6, 22.6], [32, 21.4]], { c: 'palm' }),
      ...at([[8.4, 26.2], [15.8, 13], [35.6, 6.6], [21.4, 8.8]], { c: 'mangrove', w: 2.4, d: 2.4 }),
      ...at([[1.4, 26.6], [12.2, 34.6], [24.6, 34.6], [44.6, 13], [44.6, 21], [16, 1.2], [31.4, 1.2], [1.2, 6.8]], { c: 'bamboo' }),
      ...at([[14.8, 25.4], [20, 28], [30.4, 26], [24.8, 31], [33.4, 29], [26, 11], [19.6, 10.8], [9, 7.4], [41.4, 7], [10.4, 22], [34.2, 19.8], [42.6, 33.6]], { c: 'bush' }),
      ...at([[5.8, 26.6], [15.6, 20.8], [16, 15.6], [21.4, 13], [27.6, 20.4], [30.6, 17], [38, 12], [38.4, 24.6], [44.8, 30], [8.6, 34], [30, 32.4], [22.6, 4], [12.4, 9], [4.6, 8.6], [35.2, 17]], { c: 'fern' }),
      ...at([[9.8, 24.8], [14.6, 11], [15.4, 17.2], [20.8, 4], [26, 8], [34.6, 7.6], [6, 32], [4, 32.4], [40.6, 6.6], [16.2, 5.6]], { c: 'tall-grass' }),
      { c: 'fallen-log', at: [18.6, 25.4] },
      { c: 'fallen-log', at: [30, 9.8], w: 3 },
      { c: 'fallen-log', at: [10, 28.4], face: 'E' },
      { c: 'stump', at: [36, 29.4] },
      // Where the river comes from, and where it goes.
      { c: 'boulder', at: [1.4, 34.6] },
      { c: 'rock', at: [3.4, 34.8] },
      { c: 'boulder', at: [44.6, 2] },
      { c: 'rock', at: [42.2, 1.4] },
      { c: 'boulder', at: [20.4, 33.6] },
      { c: 'boulder', at: [26.4, 31.6], w: 1.6, d: 1.4, h: 1.3 },
      { c: 'rock', at: [32.4, 31.6] },
      { c: 'rock', at: [13.8, 7] },
      ...at([[9.6, 30.2], [14.8, 22.4], [15.4, 11.6], [28, 8], [22, 7.6], [37.4, 7], [42.2, 29.2]], { c: 'rock-small' }),
    ],
    lights: [
      { at: [5, 12.5], lumens: 1100 },
      { at: [38.6, 15], lumens: 1500 },
      { at: [38.6, 21], lumens: 1500 },
    ],
    roomFinishes: { Templo: 'stone', Cabaña: 'wood-h' },
  };
  ground.items.push(...undergrowth());
  const rail = (pts: P[], closed = false) => ({ pts, closed, kind: 'fence' as const, h: 1.05 });
  const house: FloorSpec = {
    outline: [[17, 12, 12, 12], [29, 17, 7, 2], [36, 13, 8, 10], [21.7, 24, 2.6, 5]],
    facade: 'wood-h',
    walls: [
      rail([[17, 12], [29, 12], [29, 24], [17, 24]], true),
      { pts: [[19.6, 14.6], [26.4, 14.6], [26.4, 21.4], [19.6, 21.4]], closed: true, t: 0.15 },
      rail([[29, 17], [36, 17]]),
      rail([[29, 19], [36, 19]]),
      rail([[21.7, 24], [21.7, 29], [24.3, 29], [24.3, 24]]),
      { pts: [[36, 13], [44, 13], [44, 23], [36, 23]], closed: true, kind: 'parapet', t: 0.4 },
    ],
    rooms: [
      { at: [18, 13], name: 'Plataforma', kind: 'terrace', floor: 'deck' },
      { at: [20.2, 15.2], name: 'Casa del árbol', floor: 'parquet-walnut' },
      { at: [32, 18], name: 'Puente colgante', kind: 'terrace', floor: 'deck' },
      { at: [22, 28.7], name: 'Escalera', kind: 'terrace', floor: 'deck' },
      { at: [38, 15], name: 'Azotea del templo', kind: 'terrace', floor: 'paving' },
    ],
    openings: [
      opening([17, 18], 1),
      opening([23, 12], 1),
      opening([23, 24], 2.2),
      opening([29, 18], 1.7),
      opening([36, 18], 1.7),
      { at: [23, 21.4], type: 'balcony', w: 1.5, h: 2.2 },
      { at: [26.4, 18], type: 'balcony', w: 1.5, h: 2.2 },
      { at: [19.6, 19.6], type: 'door', w: 1.1 },
      { at: [21, 14.6], type: 'window', w: 1.6 },
      { at: [25, 14.6], type: 'window', w: 1.6 },
      { at: [19.6, 16.4], type: 'window', w: 1.6 },
      { at: [20.8, 21.4], type: 'window', w: 1.2 },
    ],
    items: [
      { c: 'column-round', at: TREE, w: 1.7, d: 1.7, h: 3, color: TRUNK },
      // Its crown, over the roof.
      { c: 'jungle-tree', at: TREE, w: 9, d: 9, h: 7, z: 3.25 },
      { c: 'bed-single', at: [20.4, 15.2], wall: true },
      { c: 'chest', at: [25.8, 20.7], wall: true },
      { c: 'bookshelf', at: [25.9, 15.8], wall: true },
      { c: 'globe', at: [25.9, 20.7], z: 0.62 },
      { c: 'desk', at: [23.4, 15.1], color: WOOD },
      { c: 'lantern', at: [23.1, 15.1], z: 0.75 },
      { c: 'teapot', at: [23.7, 15.1], z: 0.75 },
      { c: 'rope-coil', at: [18.1, 13.1] },
      { c: 'crate-small', at: [28.2, 23.2] },
      { c: 'crate-small', at: [18, 23.1] },
      { c: 'weapon-crate', at: [28.2, 13], face: 'E' },
      { c: 'sandbags', at: [37.6, 14.4] },
      { c: 'crate', at: [38, 21.6] },
      { c: 'gnome', at: [38, 21.6], z: 1 },
      ...at([[36.9, 13.9], [36.9, 22.1]], { c: 'column-round', w: 0.6, d: 0.6, h: 1.5, color: STONE }),
    ],
    lights: [{ at: [21, 16], lumens: 900 }, { at: [25, 20], lumens: 900 }],
    roomFinishes: { 'Casa del árbol': 'wood-h' },
  };
  const plan = buildPlan('house', ground, [{ name: 'Casa del árbol', floor: house }], { wallHeight: 3, wallThickness: 0.2 });
  // The hut is of planks, not of stone.
  const pos = nodeMap(plan.walls);
  const planks = (m?: { id?: string }) => (m?.id === 'stone' ? { id: 'wood-h' } : m);
  const edges = plan.walls.edges.map((e) => (pos.get(e.a)![0] <= 8 && pos.get(e.b)![0] <= 8 && !e.kind ? { ...e, materialLeft: planks(e.materialLeft), materialRight: planks(e.materialRight) } : e));
  /** The parapet of the temple is of the same stone as its walls. */
  const stone = (l: PlanContent['levels'][number]) => ({ ...l.walls, edges: l.walls.edges.map((e) => (e.kind === 'parapet' ? { ...e, materialLeft: { id: 'stone' }, materialRight: { id: 'stone' } } : e)) });
  // And what hangs from the trees is of wood all the way through.
  const levels = plan.levels.map((l) => ({ ...l, walls: stone(l), rooms: l.rooms.map((r) => (r.kind === 'terrace' && r.floorMaterial?.id === 'deck' ? { ...r, floorMaterial: { id: 'deck', color: '#8d6748' } } : r)) }));
  return { ...plan, walls: { ...plan.walls, edges }, levels, relief };
}
