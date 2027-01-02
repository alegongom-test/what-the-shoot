import { buildPlan, pointInRing, rect, type FloorSpec, type PlanContent, type Relief, type Vec2 } from '@wts/core';
import { at, table, type Item, type P } from './big';
import { plane } from './hangar';

/**
 * Where the hunger games are played, as big as four of the others. The square is in the middle, and each
 * corner is somewhere else: the jungle with its temple, the airfield, the village and the ruins by the
 * lake. Dirt tracks go from the square to all four.
 */
type Opening = FloorSpec['openings'][number];
type Area = readonly [number, number, number, number];
const way = (p: P, w = 1.4, h = 2.2): Opening => ({ at: p, type: 'balcony', w, h });
const pane = (p: P, w = 1.4): Opening => ({ at: p, type: 'window', w });
const STONE = '#9c9184';
const WOOD = '#8d6748';

/** Outlines of the buildings: x0, y0, x1, y1. */
const HUT: Area = [12, 24, 20, 31];
const TEMPLE: Area = [32, 12, 44, 22];
const DEPOT: Area = [72, 7, 92, 17];
const TOWER: Area = [103, 27, 113, 35];
const TAVERN: Area = [12, 76, 22, 84];
const SHOP: Area = [34, 74, 43, 82];
const FARM: Area = [10, 92, 19, 100];
const SCHOOL: Area = [30, 96, 40, 104];
const CHAPEL: Area = [74, 102, 84, 112];
const MILL: Area = [102, 74, 112, 82];
const ALL = [HUT, TEMPLE, DEPOT, TOWER, TAVERN, SHOP, FARM, SCHOOL, CHAPEL, MILL];
const TALL = [TOWER, TAVERN, SCHOOL, MILL];
const area = ([x0, y0, x1, y1]: Area): [number, number, number, number] => [x0, y0, x1 - x0, y1 - y0];
const walls = ([x0, y0, x1, y1]: Area, t = 0.25) => ({ ...rect(x0, y0, x1, y1), t });
const RISE = 3.25;
/** Low enough for the tiles to rest on the walls. */
const EAVES = RISE - 0.29;
/** Along the wall at the top (on a drawing), in the middle of it. */
const flight = ([x0, y0, x1]: Area, color = WOOD): Item => ({ c: 'stairs', at: [(x0 + x1) / 2, y0 + 1.08], w: 1.8, d: 4.6, face: 'W', color });
const roof = ([x0, y0, x1, y1]: Area, color: string): Item => ({ c: 'gable-roof', at: [(x0 + x1) / 2, (y0 + y1) / 2], face: 'E', w: y1 - y0 + 0.9, d: x1 - x0 + 0.9, z: EAVES, color });
/** The same things as in a corner at (0, 0), somewhere else. */
const move = (items: Item[], dx: number, dy: number): Item[] => items.map((i) => ({ ...i, at: [i.at[0] + dx, i.at[1] + dy] }));

const EDGE: P[] = [[24, 0], [96, 0], [120, 24], [120, 96], [96, 120], [24, 120], [0, 96], [0, 24]];
const around = ([x, y]: P, r: number, n = 16, squash = 1): Vec2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r * squash]);
const relief: Relief[] = [
  { id: 'lago', ring: around([95, 94], 9, 20, 0.8), height: -1.1, bank: 2.6, water: 0.6 },
  { id: 'poza', ring: around([22, 45], 4.6, 16), height: -0.9, bank: 1.8, water: 0.45 },
  { id: 'loma-norte', ring: around([57, 22], 5.5, 16), height: 1.6, bank: 4.5 },
  { id: 'loma-este', ring: around([97, 59], 5, 16, 1.2), height: 1.5, bank: 4 },
  { id: 'loma-sur', ring: around([60, 99], 5.6, 16, 0.9), height: 1.6, bank: 4.5 },
  { id: 'loma-oeste', ring: around([17, 61], 4.4, 16), height: 1.4, bank: 4 },
  { id: 'hondonada', ring: around([46, 34], 3.6, 14), height: -0.8, bank: 1.8 },
  { id: 'crater', ring: around([106, 48], 3, 14), height: -0.8, bank: 1.6 },
];

/** From the square to each corner. */
const tracks: Item[] = [-140, -42, 135, 44].flatMap((deg) => {
  const [u, v] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return [20.2, 30].map((r): Item => ({ c: 'dirt-track', at: [60 + u * r, 60 + v * r], turn: deg - 90 }));
});
const column = (x: number, y: number, h: number): Item[] => [
  { c: 'column-square', at: [x, y], w: 0.95, d: 0.95, h: 0.25, color: STONE },
  { c: 'column-round', at: [x, y], w: 0.65, d: 0.65, h, color: STONE },
];

/** What grows by itself, in its place: a lot in the jungle, and some everywhere. Never where something else is. */
function wild(taken: Item[]): Item[] {
  let seed = 20261;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: Item[] = [];
  const edge = EDGE.map(([x, y]): Vec2 => [x + (60 - x) * 0.03, y + (60 - y) * 0.03]);
  const clear = (p: P, r: number, solid: boolean) =>
    pointInRing(p, edge) &&
    Math.hypot(p[0] - 60, p[1] - 60) > (solid ? 17 : 15.6) + r &&
    !ALL.some(([x0, y0, x1, y1]) => p[0] > x0 - 1.6 - r && p[0] < x1 + 1.6 + r && p[1] > y0 - 1.6 - r && p[1] < y1 + 1.6 + r) &&
    !tracks.some((t) => Math.hypot(t.at[0] - p[0], t.at[1] - p[1]) < (solid ? 5 : 3.4)) &&
    !(p[0] > 72 && p[0] < 104 && p[1] > 24 && p[1] < 48) &&
    !relief.some((x) => x.water && pointInRing(p, x.ring)) &&
    !taken.some((t) => Math.hypot(t.at[0] - p[0], t.at[1] - p[1]) < r + 1.5);
  const sow = (n: number, [x0, y0, x1, y1]: Area, list: readonly [string, number][], gap: number, solid = false) => {
    const mine: P[] = [];
    for (let k = 0; k < n * 14 && mine.length < n; k++) {
      const p: P = [x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0)];
      const [c, size] = list[Math.floor(rnd() * list.length)]!;
      if (!clear(p, solid ? 0.9 : 0.2, solid) || mine.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < gap)) continue;
      mine.push(p);
      out.push({ c, at: p, face: (['N', 'S', 'E', 'W'] as const)[Math.floor(rnd() * 4)], ...(size ? { w: size, d: size } : {}) } as Item);
    }
  };
  const [NW, NE, SW, SE]: Area[] = [[2, 2, 56, 56], [62, 2, 118, 56], [2, 64, 56, 118], [64, 64, 118, 118]];
  sow(46, NW!, [['jungle-tree', 0], ['jungle-tree', 0], ['palm', 0], ['mangrove', 2.4]], 5, true);
  sow(8, NE!, [['tree', 3], ['palm', 0]], 9, true);
  sow(20, SW!, [['tree', 3], ['tree', 3.6]], 8, true);
  sow(20, SE!, [['tree', 3], ['mangrove', 2.4], ['palm', 0]], 8, true);
  sow(12, [3, 3, 117, 117], [['rock', 0], ['boulder', 0], ['fallen-log', 0]], 14, true);
  sow(150, NW!, [['fern', 0], ['tall-grass', 0], ['bush', 0], ['fern', 0], ['bamboo', 0]], 2.2);
  sow(36, NE!, [['tall-grass', 0], ['bush', 0]], 4);
  sow(50, SW!, [['tall-grass', 0], ['bush', 0], ['tall-grass', 0]], 3.6);
  sow(60, SE!, [['tall-grass', 0], ['fern', 0], ['bush', 0]], 3.2);
  return out;
}

export function arena(): PlanContent {
  const ground: FloorSpec = {
    outline: ALL.map(area),
    facade: 'stone',
    walls: [
      { pts: EDGE, closed: true, kind: 'hedge', h: 3, t: 0.8 },
      ...ALL.map((a) => walls(a, a === TEMPLE || a === CHAPEL ? 0.4 : 0.25)),
      // Within them
      { pts: [[86, 7], [86, 17]], t: 0.15 },
      // What's left of others, to hide behind
      { pts: [[72, 74], [72, 78.4]], kind: 'stone-wall', h: 1.3 },
      { pts: [[78, 72], [83, 72]], kind: 'stone-wall', h: 1.8 },
      { pts: [[88, 78.6], [88, 82.6]], kind: 'stone-wall', h: 1.2 },
      { pts: [[72, 90], [77, 90], [77, 94]], kind: 'stone-wall', h: 1.6 },
      { pts: [[103, 102], [103, 106]], kind: 'stone-wall', h: 1.3 },
      { pts: [[28, 36], [33, 36]], kind: 'stone-wall', h: 1.4 },
      { pts: [[50, 10], [50, 15]], kind: 'stone-wall', h: 1.7 },
      // Gardens and pens
      { pts: [[27.4, 76], [27.4, 80]], kind: 'stone-wall', h: 1.1 },
      { pts: [[21.5, 92], [26, 92]], kind: 'picket' },
      { pts: [[21.5, 92], [21.5, 97]], kind: 'picket' },
      { pts: [[44, 88], [50, 88]], kind: 'stone-wall', h: 1.1 },
      { pts: [[30, 90], [34, 90]], kind: 'hedge' },
      { pts: [[48, 106], [48, 112]], kind: 'picket' },
      // Airfield
      { pts: [[66, 24], [66, 31]], kind: 'mesh', h: 2 },
      { pts: [[98, 20], [104, 20]], kind: 'mesh', h: 2 },
      // Halfway between two corners
      { pts: [[58, 32], [63, 32]], kind: 'stone-wall', h: 1.2 },
      { pts: [[86, 57], [86, 62]], kind: 'stone-wall', h: 1.2 },
      { pts: [[56, 86], [61, 86]], kind: 'stone-wall', h: 1.2 },
      { pts: [[31, 57], [31, 62]], kind: 'stone-wall', h: 1.2 },
    ],
    rooms: [
      { at: [60, 50], name: 'La Arena', kind: 'patio', floor: 'grass' },
      { at: [16, 28], name: 'Cabaña', floor: 'deck' },
      { at: [38, 19], name: 'Templo', floor: 'paving' },
      { at: [78, 12], name: 'Almacén', floor: 'concrete' },
      { at: [89, 12], name: 'Oficina', floor: 'tile-grey' },
      { at: [108, 33], name: 'Torre de control', floor: 'concrete' },
      { at: [17, 82], name: 'Taberna', floor: 'parquet-walnut' },
      { at: [38, 78], name: 'Tienda', floor: 'tile-grey' },
      { at: [14, 96], name: 'Granja', floor: 'concrete' },
      { at: [35, 102], name: 'Escuela', floor: 'parquet-oak' },
      { at: [79, 107], name: 'Capilla', floor: 'paving' },
      { at: [107, 80], name: 'Molino', floor: 'parquet-oak' },
    ],
    openings: [
      way([20, 27.5], 1.6), way([15, 31]), pane([12, 27.5]), pane([16, 24], 1.8),
      way([38, 22], 2.4), way([32, 18.6], 1.8), way([44, 18.6], 1.8),
      way([78, 17], 4, 2.7), way([72, 12], 2), way([86, 13], 1.4), way([89, 17], 1.4), way([92, 10.4]), pane([78, 7], 3), pane([89, 7], 2),
      way([103, 32.6]), way([108, 35], 1.8), pane([113, 32]), pane([105.4, 35]), pane([110.6, 35]),
      way([22, 81], 1.6), way([15, 84]), way([12, 80.6]), pane([19.4, 84]),
      way([34, 79], 1.6), way([40, 82]), way([43, 77]), pane([36.4, 82]), pane([38.5, 74], 2),
      way([19, 96], 2.4, 2.6), way([14, 92], 1.6), pane([10, 96]), pane([14.5, 100], 2),
      way([40, 101], 1.6), way([30, 101]), way([35, 104], 1.6), pane([32, 104]), pane([38, 104]),
      way([79, 102], 2.2), way([84, 107], 1.6), way([74, 107], 1.6), pane([77, 112], 1.2), pane([81, 112], 1.2),
      way([102, 79.6], 1.6), way([107, 82], 1.6), way([112, 79.6]), pane([104.2, 82]), pane([109.8, 82]),
    ],
    items: [
      { c: 'arena-floor', at: [60, 60] },
      { c: 'arena-monument', at: [60, 60] },
      ...tracks,
      // About the square: the first thing to hide behind
      ...at([[60, 41.6], [79, 60], [60, 78.6], [41, 60]], { c: 'boulder' }),
      ...at([[52.6, 42.8], [67.4, 42.8], [52.6, 77.2], [67.4, 77.2]], { c: 'crate' }),
      ...at([[77.6, 52.4], [77.6, 67.6], [42.4, 52.4], [42.4, 67.6]], { c: 'sandbags', face: 'E' }),
      // ---- Jungle
      { c: 'stairs', at: [38, 13.4], w: 1.8, d: 4.6, face: 'W', color: STONE },
      ...column(35.4, 24.6, 2.8), ...column(40.6, 24.6, 1.6), ...column(35.4, 28.4, 1.2), ...column(40.6, 28.4, 2.4),
      ...column(29.2, 14, 1.8), ...column(47, 14, 2.6),
      { c: 'statue', at: [33.4, 15.2], w: 1, d: 1.6, h: 2.4 },
      { c: 'vase', at: [42.8, 20.8] },
      { c: 'rock', at: [41, 17.4] },
      { c: 'camp-tent', at: [8, 34] },
      { c: 'camp-tent', at: [24, 20.6], face: 'E', color: '#8a7a55' },
      { c: 'weapon-crate', at: [22.6, 24.2] },
      { c: 'radio-set', at: [13, 24.9] },
      { c: 'desk', at: [13.2, 24.8], color: WOOD },
      { c: 'bed-single', at: [19.5, 29.6], wall: true },
      { c: 'metal-shelf', at: [12.5, 30], wall: true },
      { c: 'military-crate', at: [22.4, 29.8], face: 'E' },
      { c: 'generator', at: [10, 26] },
      { c: 'wood-bridge', at: [22, 45], face: 'E', w: 2.2, d: 11.5 },
      // ---- Airfield
      { c: 'dirt-track', at: [87, 47], face: 'E', w: 4, d: 26, color: '#6f7377' },
      ...move(plane(), 70, 21),
      { c: 'military-crate', at: [90.9, 35.2], z: 0.9 },
      { c: 'crate-small', at: [84, 35.2], z: 0.9 },
      { c: 'fuel-truck', at: [72, 24], face: 'E' },
      { c: 'container', at: [97, 12.6], color: '#2f6f8f' },
      { c: 'container', at: [106, 41], face: 'E', color: '#b3532f' },
      { c: 'container', at: [68.6, 41] },
      { c: 'tow-tug', at: [80, 22], face: 'E' },
      { c: 'spare-engine', at: [95, 26] },
      { c: 'pallet-goods', at: [78, 27.4] },
      { c: 'concrete-barrier', at: [98, 42], face: 'E' },
      { c: 'concrete-barrier', at: [79, 43] },
      { c: 'concrete-barrier', at: [110, 54] },
      { c: 'sandbags', at: [72, 50] },
      { c: 'crate', at: [99, 30] },
      { c: 'crate', at: [93.6, 51] },
      { c: 'barrel', at: [94.6, 51.3] },
      { c: 'luggage-cart', at: [100.4, 24.4] },
      ...at([[74, 9], [76, 9]], { c: 'pallet-goods' }),
      { c: 'metal-shelf', at: [80.6, 7.5], wall: true },
      { c: 'metal-shelf', at: [82, 7.5], wall: true },
      { c: 'crate', at: [82.6, 13] },
      { c: 'crate-small', at: [83.5, 13.3] },
      { c: 'generator', at: [74.4, 15.6] },
      { c: 'workbench', at: [84.6, 7.6], wall: true },
      { c: 'desk', at: [89, 9], face: 'N' },
      { c: 'filing-cabinet', at: [86.5, 8.4], wall: true },
      { c: 'locker', at: [91.5, 14.6], wall: true },
      flight(TOWER, '#8b9096'),
      { c: 'radio-set', at: [111.8, 29] },
      { c: 'crate', at: [104.4, 30] },
      // ---- Village
      { c: 'well', at: [28, 84] },
      { c: 'market-stall', at: [30.4, 79.4], face: 'E' },
      { c: 'market-stall', at: [26, 88], face: 'N', color: '#2f6fa8' },
      { c: 'hay-cart', at: [22, 88.6], face: 'E' },
      ...at([[24, 95], [25, 95.3], [23.6, 101], [52, 92], [46, 99]], { c: 'hay-bale' }),
      { c: 'car', at: [45.6, 80], color: '#7a8f5a' },
      { c: 'crate', at: [33, 86] },
      { c: 'wine-barrel', at: [23, 76.6] },
      { c: 'woodpile', at: [26.6, 103], w: 2.4 },
      { c: 'park-bench', at: [30.4, 86.6], face: 'N' },
      ...at([[24.4, 85.6], [32.4, 92.4], [44.6, 84]], { c: 'street-lamp' }),
      { c: 'wheelbarrow', at: [20.6, 102] },
      roof(DEPOT, '#5f6f78'),
      roof(SHOP, '#a8553a'),
      roof(FARM, '#6f747a'),
      flight(TAVERN),
      { c: 'kitchen-island', at: [19.6, 79.6], w: 2.2, d: 0.7, h: 1.1, color: '#6b4a2e' },
      ...table(14.4, 82).slice(0, 2),
      { c: 'wine-barrel', at: [17.4, 83.3] },
      { c: 'shop-shelf', at: [37, 77.4], face: 'E', d: 0.7 },
      { c: 'kitchen-counter', at: [40.4, 79], face: 'E', w: 1.6 },
      { c: 'cash-register', at: [40.4, 79], z: 0.9, face: 'E' },
      { c: 'metal-shelf', at: [34.5, 75], wall: true },
      { c: 'anvil', at: [13, 97.6] },
      { c: 'hay-bale', at: [11.4, 98.9] },
      { c: 'hay-bale', at: [11.4, 93] },
      { c: 'workbench', at: [17.4, 99.5], wall: true },
      flight(SCHOOL),
      ...at([[33, 100.6], [37, 100.6]], { c: 'kids-desk' }),
      { c: 'bookshelf', at: [30.5, 98.6], wall: true },
      // ---- Ruins
      ...column(76, 80, 2.8), ...column(82, 78, 1.2), ...column(84, 86, 2.2), ...column(78, 86, 1.6), ...column(92, 74, 2.6), ...column(96, 78, 1.4),
      ...column(77, 98.6, 2.8), ...column(81, 98.6, 2.8), ...column(90, 110, 1.4),
      { c: 'fountain', at: [80, 82.4] },
      { c: 'rock', at: [86.4, 74.6] },
      { c: 'boulder', at: [100, 84.4] },
      { c: 'rock', at: [105, 89] },
      { c: 'fallen-log', at: [90, 104.6], w: 3 },
      { c: 'camp-tent', at: [110, 90], face: 'E' },
      { c: 'crate', at: [100.6, 76] },
      { c: 'barrel', at: [101, 82.8], color: WOOD },
      { c: 'hay-bale', at: [114, 77] },
      ...at([[76.6, 106], [76.6, 109], [81.4, 109.6]], { c: 'bench', w: 1.8 }),
      { c: 'kitchen-island', at: [79, 110.6], w: 2, d: 0.7, color: STONE },
      { c: 'rock', at: [82.4, 104] },
      roof(CHAPEL, '#7d7468'),
      roof(HUT, '#7a5b3d'),
      flight(MILL),
      { c: 'wine-barrel', at: [103, 76] },
      { c: 'workbench', at: [111.4, 77.4], wall: true },
      // ---- Halfway
      { c: 'crate', at: [60.4, 30.6] },
      { c: 'hay-bale', at: [58.6, 88] },
      { c: 'military-crate', at: [88, 59.6], face: 'E' },
      { c: 'boxcar', at: [63, 108], face: 'E' },
      { c: 'camp-tent', at: [11, 54], face: 'E' },
      { c: 'car', at: [104, 66], face: 'E', color: '#8a3b2e' },
      { c: 'rock', at: [29, 59.6] },
      { c: 'container', at: [60, 10], face: 'E', color: '#4f6b3a' },
    ],
    lights: ([[16, 27.5], [35, 19], [41, 19], [76, 12], [82, 12], [89, 12], [108, 32], [17, 81], [38.5, 78], [14.5, 96], [35, 101], [79, 107], [107, 79.6]] as P[]).map((p) => ({ at: p, lumens: 1700 })),
    roomFinishes: { Templo: 'stone', Cabaña: 'wood-h', Almacén: 'metal', Taberna: 'wood-h', Granja: 'stone', Capilla: 'stone', Molino: 'wood-h' },
  };
  ground.items.push(...wild(ground.items));
  const upper: FloorSpec = {
    outline: [...TALL, TEMPLE].map(area),
    facade: 'render',
    walls: [...TALL.map((a) => walls(a)), { ...rect(...(TEMPLE as [number, number, number, number])), kind: 'parapet', t: 0.3 }],
    rooms: [
      { at: [108, 33], name: 'Sala de control', floor: 'tile-grey' },
      { at: [17, 82], name: 'Habitaciones', floor: 'parquet-walnut' },
      { at: [35, 102], name: 'Biblioteca', floor: 'parquet-oak' },
      { at: [107, 80], name: 'Granero', floor: 'parquet-oak' },
      { at: [38, 19], name: 'Lo alto del templo', kind: 'terrace', floor: 'paving' },
    ],
    openings: [
      // A door to nowhere in each: whoever is cornered jumps.
      way([113, 32]), pane([103, 32], 2.6), pane([106, 35], 2.6), pane([110.4, 35], 2.6),
      way([12, 81]), pane([22, 81]), pane([15, 84]), pane([19.4, 84]),
      way([30, 101]), pane([40, 101], 2), pane([33, 104]), pane([37.4, 104]),
      way([107, 82], 1.6), pane([102, 79.4]), pane([112, 79.4]),
      way([44, 19], 1.4), way([33.6, 22], 1.4),
    ],
    items: [
      roof(TAVERN, '#a8553a'), roof(SCHOOL, '#b0603f'), roof(MILL, '#8f4a33'), roof(TOWER, '#5f6f78'),
      { c: 'desk', at: [108, 34.3], face: 'S' },
      { c: 'monitor', at: [108, 34.3], z: 0.75, face: 'S' },
      { c: 'locker', at: [112.4, 29.8], wall: true },
      { c: 'bed-single', at: [21.4, 82.6], wall: true },
      { c: 'chest', at: [13.2, 83.2] },
      { c: 'wardrobe', at: [17, 83.6], wall: true },
      { c: 'bookshelf', at: [39.4, 98.6], wall: true },
      { c: 'bookshelf', at: [31.4, 103.6], wall: true },
      { c: 'desk', at: [35.6, 101.2], face: 'N' },
      ...at([[103.2, 81], [104.2, 81.2], [111, 81]], { c: 'hay-bale' }),
      ...column(33.4, 20.4, 1), ...column(42.6, 13.6, 1.4),
      { c: 'sandbags', at: [38, 20.6] },
      { c: 'crate', at: [33.2, 15.6] },
    ],
    lights: ([[108, 32], [17, 81], [35, 101], [107, 79.6]] as P[]).map((p) => ({ at: p, lumens: 1500 })),
    roomFinishes: { Habitaciones: 'wood-h', Granero: 'wood-v' },
  };
  const plan = buildPlan('house', ground, [{ name: 'Primera', floor: upper }], { wallHeight: 3, wallThickness: 0.25 });
  return { ...plan, relief };
}
export const ARENA_PAINT = { Cabaña: '#a58560', Almacén: '#8d979f', Oficina: '#c4ccd0', 'Torre de control': '#a9b1b6', 'Sala de control': '#a9b1b6', Taberna: '#b08a5a', Tienda: '#9fb3a0', Escuela: '#cfd8cf', Biblioteca: '#8fa08c', Habitaciones: '#c9a27a', Molino: '#b5895c', Granero: '#b5895c' };
