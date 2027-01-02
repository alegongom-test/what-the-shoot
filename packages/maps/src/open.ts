import { buildPlan, pointInRing, rect, riverRing, type FloorSpec, type PlanContent, type Relief, type Vec2 } from '@wts/core';
import { at, type Item, type P } from './big';

/**
 * Where the humans are hunted: a hundred metres each way, open to the sky, with few buildings and room
 * for a 4x4 nearly everywhere. What hides one from a helicopter is a tree, a crop or something overhead.
 */
type Area = readonly [number, number, number, number];
type Opening = FloorSpec['openings'][number];
const way = (p: P, w = 1.4, h = 2.2): Opening => ({ at: p, type: 'balcony', w, h });
const pane = (p: P, w = 1.4): Opening => ({ at: p, type: 'window', w });
const area = ([x0, y0, x1, y1]: Area): [number, number, number, number] => [x0, y0, x1 - x0, y1 - y0];
const walls = ([x0, y0, x1, y1]: Area) => ({ ...rect(x0, y0, x1, y1), t: 0.3 });
const around = ([x, y]: P, r: number, n = 18, squash = 1): Vec2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r * squash]);
/** A roof over one, with its ridge along the longer side. */
const roof = ([x0, y0, x1, y1]: Area, color: string): Item => {
  const [w, d] = [x1 - x0 + 0.9, y1 - y0 + 0.9];
  return { c: 'gable-roof', at: [(x0 + x1) / 2, (y0 + y1) / 2], face: w >= d ? 'E' : 'S', w: Math.min(w, d), d: Math.max(w, d), z: 2.96, color };
};
const SIDE = 100;
/** A square with its corners cut: nobody gets cornered in one. */
const EDGE: P[] = [[14, 0], [86, 0], [100, 14], [100, 86], [86, 100], [14, 100], [0, 86], [0, 14]];

/** A track along some points, in stretches. */
const track = (pts: P[], w: number, color?: string): Item[] =>
  pts.slice(1).map((b, i) => {
    const a = pts[i]!;
    return { c: 'dirt-track', at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], turn: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI - 90, w, d: Math.hypot(b[0] - a[0], b[1] - a[1]) + w * 0.4, ...(color ? { color } : {}) } as Item;
  });

/** Sows things at random, always the same ones. What's solid leaves the 4x4 room to go by. */
function sower(seed: number, taken: Item[], keep: { areas: Area[]; rings: Vec2[][]; ways: P[][] }) {
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const edge = EDGE.map(([x, y]): Vec2 => [x + (SIDE / 2 - x) * 0.05, y + (SIDE / 2 - y) * 0.05]);
  const solids: P[] = taken.filter((t) => t.c !== 'dirt-track').map((t) => t.at as P);
  const toWay = (p: P) => keep.ways.reduce((low, pts) => pts.slice(1).reduce((n, b, i) => {
    const a = pts[i]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.min(n, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t));
  }, low), Infinity);
  const out: Item[] = [];
  const sow = (n: number, [x0, y0, x1, y1]: Area, list: readonly [string, number?][], gap: number, solid = false) => {
    const mine: P[] = [];
    for (let k = 0; k < n * 16 && mine.length < n; k++) {
      const p: P = [x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)];
      const [c, size] = list[Math.floor(rnd() * list.length)]!;
      const room = solid ? 3.4 : 1.2;
      if (!pointInRing(p, edge) || keep.areas.some(([a, b, d, e]) => p[0] > a - room && p[0] < d + room && p[1] > b - room && p[1] < e + room)) continue;
      if (keep.rings.some((r) => pointInRing(p, r)) || toWay(p) < (solid ? 4 : 2)) continue;
      if (mine.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap) || solids.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < (solid ? 4.2 : 1.3))) continue;
      mine.push(p);
      if (solid) solids.push(p);
      out.push({ c, at: p, turn: Math.floor(rnd() * 360), ...(size ? { w: size, d: size } : {}) } as Item);
    }
  };
  return { sow, out };
}

// ---------------------------------------------------------------- El Valle
const HOUSE: Area = [14, 16, 24, 24];
const BARN: Area = [31, 12, 43, 21];
const MILL: Area = [70, 46, 78, 53];
const CHAPEL: Area = [78, 79, 86, 91];
const HUT: Area = [84, 13, 91, 19];
const FARMS = [HOUSE, BARN, MILL, CHAPEL, HUT];
const STREAM: P[] = [[61, 1], [57, 14], [62, 28], [58, 42], [50, 54], [53, 68], [46, 82], [42, 99]];
const valleyGround: Relief[] = [
  { id: 'arroyo', ring: riverRing(STREAM, [7, 8, 8.5, 8, 9, 8.5, 8, 7]), height: -0.7, bank: 3.2, water: 0.4 },
  { id: 'loma-este', ring: around([82, 65], 10, 20, 0.85), height: 2, bank: 8 },
  { id: 'loma-norte', ring: around([63, 89], 8, 18), height: 1.7, bank: 6.5 },
  { id: 'loma-oeste', ring: around([38, 58], 7, 18), height: 1.5, bank: 6 },
  { id: 'loma-sur', ring: around([73, 11], 7.5, 18), height: 1.6, bank: 6 },
];
const LANES: P[][] = [
  [[2, 30], [27, 29], [44, 31], [58, 34], [74, 41], [98, 42]],
  [[27, 29], [27, 10]],
  [[64, 37], [66, 56], [70, 76], [73, 97]],
  [[44, 31], [31, 52], [24, 74], [26, 97]],
];

export function valley(): PlanContent {
  const corn: Item[] = [];
  for (let i = 0; i < 15; i++) for (let j = 0; j < 9; j++) {
    // (With two alleys across it, for whoever is on foot.)
    if (i === 5 || i === 10 || j === 4) continue;
    corn.push({ c: 'corn', at: [5.4 + i * 1.5, 35.4 + j * 1.75], face: (i + j) % 2 ? 'S' : 'N' });
  }
  const ground: FloorSpec = {
    outline: FARMS.map(area),
    facade: 'stone',
    walls: [
      { pts: EDGE, closed: true, kind: 'hedge', h: 3, t: 0.8 },
      ...FARMS.map(walls),
      // Dry stone walls between the fields, with gaps to go through
      { pts: [[4, 32.6], [14, 32.2]], kind: 'stone-wall', h: 1.2 },
      { pts: [[30, 35], [30, 41]], kind: 'stone-wall', h: 1.2 },
      { pts: [[30, 47], [30, 50]], kind: 'stone-wall', h: 1.2 },
      { pts: [[40, 40], [47, 42]], kind: 'stone-wall', h: 1.3 },
      { pts: [[68, 22], [68, 30]], kind: 'stone-wall', h: 1.2 },
      { pts: [[74, 36.4], [84, 37]], kind: 'stone-wall', h: 1.2 },
      { pts: [[90, 46], [90, 54]], kind: 'stone-wall', h: 1.3 },
      { pts: [[76, 94], [88, 94]], kind: 'stone-wall', h: 1.1 },
      { pts: [[91, 80], [91, 88]], kind: 'stone-wall', h: 1.1 },
      { pts: [[56, 74], [63, 76]], kind: 'stone-wall', h: 1.3 },
      { pts: [[12, 54], [20, 55]], kind: 'stone-wall', h: 1.3 },
      { pts: [[10, 12], [10, 20]], kind: 'picket' },
      { pts: [[46, 10], [46, 19]], kind: 'picket' },
    ],
    rooms: [
      { at: [50, 30], name: 'El Valle', kind: 'patio', floor: 'grass' },
      { at: [19, 20], name: 'Caserío', floor: 'parquet-walnut' },
      { at: [37, 16], name: 'Granero', floor: 'concrete' },
      { at: [74, 49], name: 'Molino', floor: 'paving' },
      { at: [82, 85], name: 'Ermita', floor: 'paving' },
      { at: [87, 16], name: 'Majada', floor: 'deck' },
    ],
    openings: [
      way([19, 24], 1.6), way([24, 19], 1.4), way([14, 21]), pane([16.4, 16]), pane([21.4, 16]), pane([16, 24]),
      way([37, 21], 4, 2.8), way([37, 12], 4, 2.8), way([43, 16.5], 1.6),
      way([70, 49.5], 1.6), way([78, 48]), pane([74, 53]), pane([74, 46]),
      way([82, 79], 2.2), way([86, 86], 1.4), way([78, 86], 1.4), pane([82, 91], 1.2),
      way([84, 16], 1.6), way([88, 19]), pane([91, 16]),
    ],
    items: [
      ...LANES.flatMap((l) => track(l, 3.4)),
      ...corn,
      ...[roof(HOUSE, '#a8553a'), roof(BARN, '#7a3b2e'), roof(MILL, '#8f4a33'), roof(CHAPEL, '#7d7468'), roof(HUT, '#8a6b45')],
      // Farm
      { c: 'tractor', at: [33, 26] },
      { c: 'hay-cart', at: [41.5, 25.4], face: 'E' },
      { c: 'well', at: [20, 27.4] },
      { c: 'woodpile', at: [12.6, 22], face: 'E' },
      ...at([[32.6, 13.4], [32.6, 14.2], [41.6, 19.6], [33.4, 19.4]], { c: 'hay-bale' }),
      { c: 'workbench', at: [42.4, 13.6], face: 'W' },
      { c: 'round-table', at: [17, 19] },
      { c: 'bookshelf', at: [22.4, 23.5], wall: true },
      { c: 'bed-single', at: [14.5, 17.6], wall: true },
      { c: 'wheelbarrow', at: [29, 22.6] },
      // Round bales all over the fields, in pairs
      ...at([[49, 24], [50.3, 24.4], [14, 62], [74, 30], [75.2, 30.3], [92, 72], [60, 62], [61, 62.8], [35, 42], [94, 34], [52, 92], [88, 58]], { c: 'hay-bale', w: 1.5, d: 1.2, h: 1.25 }),
      // Mill and chapel
      { c: 'wine-barrel', at: [71, 52] },
      { c: 'crate', at: [77, 52] },
      { c: 'forge', at: [77.3, 50.2], face: 'W' },
      ...at([[80.2, 84], [80.2, 87], [83.8, 84], [83.8, 87]], { c: 'bench', w: 1.8 }),
      { c: 'statue', at: [75, 83], w: 0.9, d: 1.6, h: 2.4 },
      { c: 'chest', at: [90, 14.4] },
      // To cross the stream, and to hide under
      { c: 'stone-bridge', at: [54.2, 47.8], turn: -42, d: 10 },
      { c: 'stone-bridge', at: [50, 75], turn: -65, d: 10 },
      ...at([[34, 66], [90, 24], [62, 52], [12, 92], [94, 92], [53, 7]], { c: 'rock-shelter' }),
      ...at([[24, 52], [93, 50], [70, 70]], { c: 'pergola', w: 3.4, d: 5, color: '#8d6748' }),
      { c: 'camp-tent', at: [18, 84] },
    ],
    lights: ([[19, 20], [37, 16], [74, 49.5], [82, 85], [87.5, 16]] as P[]).map((p) => ({ at: p, lumens: 1500 })),
    roomFinishes: { Caserío: 'wood-h', Granero: 'wood-v', Molino: 'stone', Ermita: 'stone', Majada: 'wood-h' },
  };
  const wild = sower(77013, ground.items, { areas: [...FARMS, [3, 33, 29, 52]], rings: [valleyGround[0]!.ring], ways: LANES });
  // The wood, an orchard and some trees along the stream
  wild.sow(44, [3, 55, 42, 97], [['tree', 3.4], ['tree', 4], ['tree', 3]], 5.2, true);
  wild.sow(14, [72, 21, 96, 35], [['tree', 3], ['tree', 3.3]], 5.4, true);
  wild.sow(16, [44, 2, 72, 98], [['mangrove', 2.8], ['tree', 3.4]], 7, true);
  wild.sow(16, [60, 44, 97, 97], [['tree', 3.6], ['tree', 3]], 7, true);
  wild.sow(12, [3, 3, 97, 97], [['boulder'], ['rock'], ['fallen-log']], 13, true);
  wild.sow(70, [3, 55, 42, 97], [['fern'], ['tall-grass'], ['bush']], 2.6);
  wild.sow(110, [3, 3, 97, 97], [['tall-grass'], ['bush'], ['tall-grass']], 3.6);
  ground.items.push(...wild.out);
  return { ...buildPlan('house', ground, [], { wallHeight: 3, wallThickness: 0.3 }), relief: valleyGround };
}
export const VALLEY_PAINT = { Caserío: '#c9a27a', Granero: '#a5795a', Molino: '#b5ab9b', Ermita: '#cfc4b0', Majada: '#a58560' };

// ---------------------------------------------------------------- La Cantera
const SHOP: Area = [82, 8, 92, 15];
const OFFICE: Area = [9, 78, 18, 86];
const CRUSHER: Area = [45, 84, 56, 93];
const GARAGE: Area = [62, 9, 71, 17];
const SHEDS = [SHOP, OFFICE, CRUSHER, GARAGE];
const quarryGround: Relief[] = [
  { id: 'hoyo', ring: around([35, 54], 18, 26, 0.9), height: -2, bank: 8 },
  { id: 'charca', ring: around([87.5, 52], 8, 22, 0.78), height: -1, bank: 3.6, water: 0.7 },
  { id: 'escombrera-norte', ring: around([30, 86], 8.5, 18, 0.85), height: 2.6, bank: 7.5 },
  { id: 'escombrera-oeste', ring: around([11, 40], 7.5, 18), height: 2.2, bank: 6.5 },
  { id: 'escombrera-centro', ring: around([62, 58], 8, 18), height: 2.4, bank: 7 },
  { id: 'escombrera-sur', ring: around([32, 14], 8.5, 18, 0.8), height: 2.2, bank: 6.5 },
  { id: 'escombrera-este', ring: around([86, 37], 6, 18), height: 1.8, bank: 5.2 },
];
const ROAD: P[] = [[1.5, 27], [98.5, 27]];
const HAULS: P[][] = [[[22, 27], [26, 42], [35, 54]], [[35, 54], [48, 66], [50, 82]], [[54, 27], [52, 46], [48, 66]], [[48, 66], [68, 72], [94, 70]], [[35, 54], [20, 66], [16, 75]]];

export function quarry(): PlanContent {
  const ground: FloorSpec = {
    outline: SHEDS.map(area),
    facade: 'metal',
    walls: [
      { pts: EDGE, closed: true, kind: 'stone-wall', h: 3.4, t: 1 },
      ...SHEDS.map(walls),
      // The scrapyard
      { pts: [[64, 76], [64, 84]], kind: 'mesh', h: 2 },
      { pts: [[70, 97], [82, 97]], kind: 'mesh', h: 2 },
      { pts: [[72, 74.6], [80, 74.6]], kind: 'mesh', h: 2 },
      // Loose stretches, to get behind
      { pts: [[10, 54], [10, 62]], kind: 'stone-wall', h: 1.4 },
      { pts: [[58, 40], [66, 40]], kind: 'stone-wall', h: 1.4 },
      { pts: [[40, 34], [46, 34]], kind: 'stone-wall', h: 1.2 },
      { pts: [[76, 60], [76, 66]], kind: 'stone-wall', h: 1.4 },
      { pts: [[46, 10], [46, 17]], kind: 'stone-wall', h: 1.4 },
    ],
    rooms: [
      { at: [50, 36], name: 'La Cantera', kind: 'patio', floor: 'gravel' },
      { at: [87, 12], name: 'Tienda', floor: 'tile-grey' },
      { at: [14, 82], name: 'Oficina', floor: 'concrete' },
      { at: [50, 88], name: 'Trituradora', floor: 'concrete' },
      { at: [66, 13], name: 'Taller', floor: 'concrete' },
    ],
    openings: [
      way([86, 15], 1.8), way([82, 11]), way([92, 11]), pane([89.6, 15], 2.2), pane([87, 8], 2),
      way([14, 78], 1.6), way([18, 83]), pane([9, 82]), pane([14, 86], 2),
      way([50.5, 84], 4, 2.8), way([45, 88.5], 2), way([56, 88.5], 2), pane([50.5, 93], 3),
      way([66.5, 17], 4, 2.8), way([62, 12]), pane([71, 13], 2),
    ],
    items: [
      ...track(ROAD, 6.4, '#4b4d52'),
      ...HAULS.flatMap((l) => track(l, 3.6, '#a08f76')),
      // Petrol station
      { c: 'gas-canopy', at: [80, 20.6], face: 'S' },
      ...at([[76.4, 20.6], [83.6, 20.6]], { c: 'gas-pump', z: 0.14 }),
      { c: 'fuel-truck', at: [95, 19.6] },
      { c: 'car', at: [72.6, 21.4], color: '#3f6f8f' },
      { c: 'car-wreck', at: [58, 21] },
      { c: 'shop-shelf', at: [85.4, 11.4], face: 'E', w: 2.4 },
      { c: 'shop-shelf', at: [88.4, 11.4], face: 'E', w: 2.4 },
      { c: 'cash-register', at: [90.6, 13.6], z: 0.9 },
      { c: 'kitchen-counter', at: [90.6, 13.6], w: 1.6 },
      { c: 'vending-machine', at: [80.9, 13], face: 'W' },
      ...at([[63, 15.4], [70.2, 10.2]], { c: 'tyre-stack' }),
      { c: 'workbench', at: [66, 9.5], wall: true },
      { c: 'tool-cart', at: [68, 12.4] },
      // The pit and around it
      { c: 'excavator', at: [41, 60], turn: 130 },
      { c: 'excavator', at: [70, 51], turn: -35, color: '#c8702f' },
      ...at([[27, 58], [44, 49], [6, 70], [57, 73], [94, 62], [20, 34], [66, 33], [10, 24], [38, 76], [92, 44], [40, 20], [54, 6]], { c: 'rock-shelter', color: '#a58f72' }),
      { c: 'generator', at: [20.4, 80] },
      { c: 'pipes', at: [25, 74], face: 'E' },
      { c: 'container', at: [13, 92], face: 'E', color: '#2f6f8f' },
      { c: 'desk', at: [12, 84], face: 'S' },
      { c: 'locker', at: [9.5, 79.6], wall: true },
      ...at([[47, 91.4], [54.4, 86]], { c: 'crate' }),
      { c: 'pallet-goods', at: [47, 86] },
      // The scrapyard: wrecks in rows, and heaps between them
      ...at([[72, 79], [76.4, 79], [85, 79], [72, 92.6], [80.6, 92.6]], { c: 'car-wreck' }),
      ...at([[88.6, 84], [68.4, 86]], { c: 'car-wreck', color: '#5f6f78', turn: 25 }),
      ...at([[77, 86], [93, 77], [66.4, 93]], { c: 'scrap-heap' }),
      { c: 'container', at: [84.6, 87.6], color: '#b5482f' },
      { c: 'boxcar', at: [60, 97 - 8], color: '#6b5a4a' },
      ...at([[70, 83], [80.4, 82.4], [90, 90], [74, 95]], { c: 'tyre-stack' }),
      { c: 'car-wreck', at: [42, 40], turn: 60 },
      { c: 'car-wreck', at: [14, 16], turn: -30, color: '#6f7f5a' },
      { c: 'boxcar', at: [22, 7], face: 'E' },
      ...at([[36, 22.6], [48, 31.4], [64, 31.2], [30, 31.4]], { c: 'concrete-barrier' }),
    ],
    lights: ([[87, 11.5], [13.5, 82], [50.5, 88.5], [66.5, 13]] as P[]).map((p) => ({ at: p, lumens: 1700 })),
    roomFinishes: { Trituradora: 'metal', Taller: 'metal' },
  };
  const dry = sower(40961, ground.items, { areas: SHEDS, rings: [quarryGround[1]!.ring], ways: [ROAD, ...HAULS] });
  dry.sow(34, [3, 3, 97, 97], [['boulder', 2.6], ['boulder'], ['boulder', 3], ['rock', 1.8]], 7.5, true);
  dry.sow(24, [3, 3, 97, 97], [['tree', 2.8], ['tree', 3.4]], 8, true);
  dry.sow(60, [3, 3, 97, 97], [['rock-small'], ['tall-grass'], ['bush']], 4);
  dry.sow(60, [3, 3, 97, 97], [['tall-grass'], ['bush']], 4);
  // Green only by the water
  dry.sow(3, [76, 43, 98, 61], [['mangrove', 2.8], ['tree', 3]], 6, true);
  dry.sow(34, [77, 43, 98, 61], [['tall-grass'], ['fern'], ['tall-grass']], 1.5);
  ground.items.push(...dry.out);
  return { ...buildPlan('house', ground, [], { wallHeight: 3, wallThickness: 0.3 }), relief: quarryGround };
}
export const QUARRY_PAINT = { Tienda: '#dfe5e2', Oficina: '#c4ccd0', Trituradora: '#8d979f', Taller: '#a5967a' };
