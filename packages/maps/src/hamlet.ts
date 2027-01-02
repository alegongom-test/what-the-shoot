import { buildPlan, rect, riverRing, type FloorSpec, type PlanContent, type Relief, type Vec2 } from '@wts/core';
import { at, table, weeds, type Item, type P } from './big';

/**
 * A village of six buildings round two squares: the one with the well, among the tavern and the smithy, and
 * the one of the market. The town hall, in the middle, has an attic from which both can be seen, and a
 * covered way across to the roof of the shop. A brook comes down by the tavern to where the clothes are washed.
 */
type Opening = FloorSpec['openings'][number];
const way = (p: P, w = 1.4, h = 2.2): Opening => ({ at: p, type: 'balcony', w, h });
const pane = (p: P, w = 1.4): Opening => ({ at: p, type: 'window', w });
const wallT = (x0: number, y0: number, x1: number, y1: number) => ({ ...rect(x0, y0, x1, y1), t: 0.25 });
const TAVERN = [4, 3, 14, 11] as const;
const HALL = [20, 3, 30, 11] as const;
const SHOP = [36, 3, 46, 11] as const;
const SMITHY = [4, 27, 13, 35] as const;
const INN = [19, 27, 31, 35] as const;
const SCHOOL = [37, 27, 47, 35] as const;
const area = ([x0, y0, x1, y1]: readonly [number, number, number, number]): [number, number, number, number] => [x0, y0, x1 - x0, y1 - y0];
/** Height between floors, and the flights that suit it. */
const RISE = 3.25;
const flight = (x: number, y: number, face: 'N' | 'S' | 'E' | 'W'): Item => ({ c: 'stairs', at: [x, y], w: 1.8, d: 4.6, face, color: '#8d6748' });
/** Low enough for the tiles to rest on the walls. */
const EAVES = RISE - 0.29;
/** A roof over a building, with its eaves. */
const roof = ([x0, y0, x1, y1]: readonly [number, number, number, number], color: string): Item => ({ c: 'gable-roof', at: [(x0 + x1) / 2, (y0 + y1) / 2], face: 'E', w: y1 - y0 + 0.9, d: x1 - x0 + 0.9, z: EAVES, color });

const relief: Relief[] = [
  { id: 'arroyo', ring: riverRing([[17.2, 2.4], [16.7, 7], [17.3, 12], [16.6, 17], [16.9, 21.6]], [2.6, 3.2, 3.2, 3.2, 3.4]), height: -0.6, bank: 1, water: 0.38 },
  { id: 'lavadero', ring: Array.from({ length: 16 }, (_, i): Vec2 => [17 + Math.cos((i / 8) * Math.PI) * 2.9, 22 + Math.sin((i / 8) * Math.PI) * 2.3]), height: -0.6, bank: 1, water: 0.38 },
];

export function hamlet(): PlanContent {
  const ground: FloorSpec = {
    outline: [TAVERN, HALL, SHOP, SMITHY, INN, SCHOOL].map(area),
    facade: 'stone',
    walls: [
      { pts: [[0, 0], [50.5, 0], [50.5, 38], [0, 38]], closed: true, kind: 'brick-wall', h: 2.8 },
      ...[TAVERN, HALL, SHOP, SMITHY, INN, SCHOOL].map(([x0, y0, x1, y1]) => wallT(x0, y0, x1, y1)),
      { pts: [[9.6, 11], [9.6, 7], [14, 7]], t: 0.16 },
      { pts: [[41, 3], [41, 11]], t: 0.12 },
      { pts: [[27, 27], [27, 31], [31, 31]], t: 0.12 },
      // Between the two squares, and about them
      { pts: [[25, 13.6], [25, 17]], kind: 'stone-wall', h: 1.2 },
      { pts: [[25, 20.4], [25, 24]], kind: 'stone-wall', h: 1.2 },
      { pts: [[3, 24.4], [8, 24.4]], kind: 'stone-wall' },
      { pts: [[16.4, 30], [16.4, 34.6]], kind: 'stone-wall', h: 1.2 },
      { pts: [[34, 28.6], [34, 33]], kind: 'hedge' },
      { pts: [[40, 24.6], [45, 24.6]], kind: 'picket' },
    ],
    rooms: [
      { at: [17, 15], name: 'Calles', kind: 'patio', floor: 'paving' },
      { at: [6, 8], name: 'Taberna', floor: 'parquet-walnut' },
      { at: [12, 9], name: 'Bodega', floor: 'concrete' },
      { at: [25, 7], name: 'Ayuntamiento', floor: 'hydraulic' },
      { at: [38, 7], name: 'Ultramarinos', floor: 'tile-grey' },
      { at: [44, 7], name: 'Panadería', floor: 'tile-white' },
      { at: [8, 31], name: 'Herrería', floor: 'concrete' },
      { at: [22, 31], name: 'Posada', floor: 'parquet-oak' },
      { at: [29, 29], name: 'Cocina', floor: 'hydraulic' },
      { at: [42, 32], name: 'Escuela', floor: 'parquet-oak' },
    ],
    openings: [
      way([7, 11], 1.6), way([14, 5.4]), way([9.6, 9.6], 1.2), way([12, 11], 1.2), pane([4, 8.6]), pane([14, 9], 1),
      way([25, 11], 2.2), way([20, 8]), way([30, 9.4]), pane([22, 11]), pane([28, 11]), pane([30, 6]),
      way([38.4, 11], 1.8), way([43.6, 11], 1.6), way([41, 7], 1.2), way([36, 5]), pane([40, 3], 1), pane([46, 8]),
      way([8.4, 27], 3.2, 2.6), way([13, 32]), pane([4, 31]), pane([8.5, 35], 2),
      way([22, 35], 1.4), way([25, 27], 1.2), way([19, 31.4]), way([27, 30], 1.1), way([29.6, 31], 1.2), way([31, 29]), pane([31, 33]),
      way([38.6, 27], 1.4), way([37, 31.6]), way([42, 35], 1.6), pane([47, 31.4]), pane([45.6, 35]),
    ],
    items: [
      flight(9, 4.08, 'W'),
      flight(2.92, 7.9, 'N'),
      flight(25, 4.08, 'W'),
      flight(47.08, 8, 'N'),
      { ...flight(22.5, 28.08, 'W'), d: 4.4 },
      flight(27, 33.92, 'E'),
      flight(42.4, 28.08, 'W'),
      flight(48.08, 32, 'N'),
      roof(SMITHY, '#6f747a'),
      // Square of the well
      { c: 'well', at: [12.6, 18.6] },
      { c: 'tree', at: [6, 17.4], w: 3.4, d: 3.4, h: 5 },
      { c: 'park-bench', at: [8.2, 17.6], face: 'E' },
      { c: 'hay-cart', at: [21.4, 15.2], face: 'E' },
      { c: 'hay-bale', at: [22.4, 22] },
      { c: 'hay-bale', at: [23.2, 22.3], face: 'E' },
      { c: 'woodpile', at: [10.4, 26.5], face: 'N' },
      { c: 'wine-barrel', at: [10, 12] },
      { c: 'wine-barrel', at: [10.8, 12.1] },
      { c: 'round-table', at: [5, 13.4] },
      { c: 'bottle', at: [5, 13.4], z: 0.75 },
      { c: 'chair', at: [4.1, 13.4], face: 'E' },
      { c: 'chair', at: [5.9, 13.4], face: 'W' },
      { c: 'drinking-fountain', at: [20.6, 19.4], face: 'E' },
      { c: 'wheelbarrow', at: [3, 22] },
      { c: 'crate', at: [12.2, 23.4] },
      { c: 'crate-small', at: [13, 23.7] },
      { c: 'bush', at: [1.4, 18] },
      // The brook, with two ways over it besides wading
      { c: 'stone-bridge', at: [17, 14.6], face: 'E', w: 2.2, d: 5.4 },
      { c: 'wood-bridge', at: [16.9, 5.6], face: 'E', w: 1.8, d: 4.6, h: 1.3 },
      ...at([[15, 20.2], [19.4, 20.4], [15.2, 10.2], [18.9, 2.3]], { c: 'rock-small' }),
      // Square of the market
      { c: 'fountain', at: [38, 17.8] },
      { c: 'market-stall', at: [31, 15.6], face: 'S' },
      { c: 'market-stall', at: [45.4, 16.4], face: 'W', color: '#2f6fa8' },
      { c: 'market-stall', at: [32.4, 21.8], face: 'N', color: '#3f7f4a' },
      ...at([[32.8, 15.6], [32.8, 16.2], [45, 18.4], [34.2, 21.6]], { c: 'fruit-crate' }),
      { c: 'pumpkin', at: [32.8, 15.6], z: 0.32 },
      { c: 'watermelon', at: [45, 18.4], z: 0.32 },
      { c: 'tree', at: [43.6, 21.4], w: 3, d: 3, h: 4.8 },
      { c: 'tree', at: [28, 19], w: 2.8, d: 2.8, h: 4.6 },
      { c: 'park-bench', at: [38, 21], face: 'N' },
      { c: 'car', at: [33, 6], face: 'S', color: '#7a8f5a' },
      { c: 'moped', at: [35, 13] },
      { c: 'bicycle', at: [48.6, 20], face: 'E' },
      { c: 'planter-box', at: [40.9, 12] },
      // Lanes
      ...at([[14.6, 12.4], [25.9, 12.4], [34.6, 25.4], [14.6, 26], [48.8, 25]], { c: 'street-lamp' }),
      { c: 'woodpile', at: [17, 1], w: 2.4 },
      { c: 'crate', at: [33, 1.4] },
      { c: 'barrel', at: [1.2, 1.6], color: '#8d6748' },
      { c: 'cardboard-boxes', at: [49.2, 2] },
      { c: 'hay-bale', at: [14.8, 36.6] },
      { c: 'wine-barrel', at: [33, 36.8] },
      { c: 'dumpster', at: [35.4, 36.8] },
      { c: 'bush', at: [1.4, 36.4] },
      // Tavern
      { c: 'kitchen-island', at: [7.4, 6.8], w: 2.6, d: 0.7, h: 1.1, color: '#6b4a2e' },
      ...at([[6.8, 7.8], [8, 7.8]], { c: 'bar-stool' }),
      ...table(5.9, 9.6).slice(0, 2),
      { c: 'mug', at: [7, 6.8], z: 1.1 },
      { c: 'bottle', at: [8, 6.8], z: 1.1 },
      ...at([[13.3, 7.8], [13.3, 8.6], [11, 7.7]], { c: 'wine-barrel' }),
      { c: 'metal-shelf', at: [10.4, 10.6], wall: true },
      // Town hall
      { c: 'desk', at: [22.4, 7], face: 'E' },
      { c: 'office-chair', at: [21.4, 7], face: 'E' },
      { c: 'typewriter', at: [22.4, 7], z: 0.75, face: 'E' },
      { c: 'bench', at: [28.9, 7.6], face: 'E', w: 1.4 },
      { c: 'armour', at: [20.6, 10.4], wall: true },
      { c: 'planter', at: [29.4, 10.4] },
      { c: 'filing-cabinet', at: [20.4, 5.6], wall: true },
      { c: 'wall-clock', at: [27, 10.8] },
      // Shops
      { c: 'shop-shelf', at: [38.4, 6.4], face: 'E', d: 0.7 },
      { c: 'kitchen-counter', at: [39.4, 9.4], face: 'E', w: 1.6 },
      { c: 'cash-register', at: [39.4, 9.4], z: 0.9, face: 'E' },
      { c: 'bookshelf', at: [36.5, 9], wall: true },
      { c: 'can', at: [38.4, 6], z: 1.35 },
      { c: 'teapot', at: [38.4, 7], z: 1.35 },
      { c: 'oven', at: [45.5, 4], wall: true },
      { c: 'oven', at: [45.5, 4.8], wall: true },
      { c: 'kitchen-island', at: [43.6, 7.8], w: 2, d: 0.8 },
      { c: 'cooking-pot', at: [43.2, 7.8], z: 0.9 },
      { c: 'metal-shelf', at: [42.6, 3.4], wall: true },
      // Smithy
      { c: 'forge', at: [5.4, 34.3], wall: true },
      { c: 'anvil', at: [7.4, 32] },
      { c: 'workbench', at: [11.4, 34.5], wall: true },
      { c: 'toolbox', at: [11.4, 34.5], z: 0.9 },
      { c: 'weapon-rack', at: [5, 27.6], wall: true },
      { c: 'armour', at: [12.4, 28.2], wall: true },
      { c: 'barrel', at: [4.7, 30] },
      // Inn
      ...table(22.4, 32.2),
      { c: 'kitchen-island', at: [25.2, 31.2], w: 1.8, d: 0.6, h: 1.1, face: 'E', color: '#6b4a2e' },
      { c: 'fireplace', at: [19.5, 33.6], wall: true },
      { c: 'coat-rack', at: [30.4, 32] },
      { c: 'kitchen-counter', at: [29, 27.5], wall: true, w: 1.8 },
      { c: 'frying-pan', at: [28.8, 27.5], z: 0.9 },
      { c: 'fridge', at: [30.5, 30.4], wall: true },
      // School
      ...at([[40, 31.4], [42, 31.4], [44, 31.4], [41, 33], [43, 33]], { c: 'kids-desk' }),
      ...at([[40, 32.1], [42, 32.1], [44, 32.1]], { c: 'kids-chair', face: 'N' }),
      { c: 'corkboard', at: [46.8, 33.4], z: 1.2, wall: true },
      { c: 'globe', at: [40.2, 31.4], z: 0.6 },
      { c: 'bookshelf', at: [37.5, 34], wall: true },
    ],
    lights: ([[6, 8], [11.8, 9], [25, 8], [38.5, 7], [43.5, 7], [8.5, 31], [22, 31.4], [29, 29], [42, 32]] as P[]).map((p) => ({ at: p, lumens: 1500 })),
    roomFinishes: { Taberna: 'wood-h', Bodega: 'stone', Herrería: 'stone', Posada: 'wood-h', Panadería: 'tile-metro', Cocina: 'tile-green' },
  };
  ground.items.push(
    ...at([[21, 12.1], [29, 12.1], [37, 12.1], [46.6, 12.2], [21.6, 26.2], [44.6, 26.1]], { c: 'flower-bed', w: 1.9, d: 0.8 }),
    ...at([[1.6, 26.6], [48.8, 14.4], [33, 25.6]], { c: 'tree', w: 2.6, d: 2.6, h: 4.6 }),
  );
  ground.items.push(...weeds(9241, ground.items, [
    [[15.3, 2, 15.9, 24], 9],
    [[18.3, 7.4, 18.9, 24], 8],
    [[0.9, 12, 1.7, 26], 8, ['tall-grass', 'fern', 'bush']],
    [[1, 36, 46, 37.2], 16, ['tall-grass', 'fern', 'bush']],
    [[1, 0.9, 49, 1.7], 14],
    [[48.9, 12, 49.5, 26], 6],
  ]));
  const rail = (pts: P[]) => ({ pts, kind: 'railing' as const, h: 1.05 });
  const upper: FloorSpec = {
    outline: [...[TAVERN, HALL, SHOP, INN, SCHOOL].map(area), [1.9, 3.3, 2.1, 7.2], [30, 6, 6, 2.2], [46, 3.3, 2.1, 7.4], [25.4, 25.4, 5.6, 1.6], [47, 27.4, 2.1, 7.2]],
    facade: 'render',
    walls: [
      wallT(...TAVERN),
      wallT(...HALL),
      wallT(...INN),
      wallT(...SCHOOL),
      { ...rect(...SHOP), kind: 'parapet', t: 0.25 },
      rail([[4, 3.3], [1.9, 3.3], [1.9, 10.5], [4, 10.5]]),
      rail([[46, 3.3], [48.1, 3.3], [48.1, 10.7], [46, 10.7]]),
      rail([[47, 27.4], [49.1, 27.4], [49.1, 34.6], [47, 34.6]]),
      rail([[25.4, 27], [25.4, 25.4], [31, 25.4], [31, 27]]),
      { pts: [[30, 6], [36, 6]], kind: 'parapet', t: 0.2 },
      { pts: [[30, 8.2], [36, 8.2]], kind: 'parapet', t: 0.2 },
      { pts: [[4, 7.4], [14, 7.4]], t: 0.12 },
      { pts: [[27, 27], [27, 31.4], [31, 31.4]], t: 0.12 },
      { pts: [[41.6, 30.4], [41.6, 35]], t: 0.12 },
      { pts: [[37, 30.4], [47, 30.4]], t: 0.12 },
    ],
    rooms: [
      { at: [5, 6.6], name: 'Pasillo de la taberna', floor: 'parquet-walnut' },
      { at: [8, 9], name: 'Habitaciones', floor: 'parquet-walnut' },
      { at: [3, 4], name: 'Escalera de la taberna', kind: 'terrace', floor: 'deck' },
      { at: [25, 7], name: 'Salón de plenos', floor: 'herringbone' },
      { at: [33, 7], name: 'Pasadizo', kind: 'terrace', floor: 'deck' },
      { at: [41, 7], name: 'Azotea', kind: 'terrace', floor: 'outdoor-tile' },
      { at: [47, 4], name: 'Escalera de la azotea', kind: 'terrace', floor: 'deck' },
      { at: [22, 31], name: 'Pasillo de la posada', floor: 'parquet-oak' },
      { at: [29, 29], name: 'Habitación de la posada', floor: 'carpet' },
      { at: [28, 26], name: 'Balcón', kind: 'terrace', floor: 'deck' },
      { at: [38, 29.6], name: 'Pasillo de la escuela', floor: 'parquet-oak' },
      { at: [39, 33], name: 'Biblioteca', floor: 'carpet' },
      { at: [45, 33], name: 'Casa del maestro', floor: 'parquet-oak' },
      { at: [48, 28], name: 'Escalera de la escuela', kind: 'terrace', floor: 'deck' },
    ],
    openings: [
      way([4, 4.4], 1.2), way([6, 7.4], 1.2), way([12.4, 7.4], 1.2), pane([14, 5]), pane([8, 11]), pane([12, 11]), pane([4, 9]),
      way([30, 7.1], 1.4), way([36, 7.1], 1.6), pane([22, 11]), pane([25, 11]), pane([28, 11]), pane([20, 8]),
      way([46, 4.5], 1.5),
      way([26.15, 27], 1), way([29.2, 27], 1.2), way([27, 30.4], 1.1), way([28.4, 31.4], 1.1), pane([19, 31]), pane([22, 35]), pane([31, 29.4]), pane([31, 33]),
      way([47, 28.5], 1.2), way([39.4, 30.4], 1.2), way([45, 30.4], 1.2), way([41.6, 33], 1.1), pane([37, 33]), pane([39, 35]), pane([44.4, 35]), pane([47, 32.6]), pane([38.2, 27], 1),
    ],
    items: [
      flight(25, 9.92, 'E'),
      roof(TAVERN, '#a8553a'),
      roof(INN, '#9c5136'),
      roof(SCHOOL, '#b0603f'),
      { c: 'bed-single', at: [5, 10.5], wall: true },
      { c: 'bed-single', at: [10, 10.5], wall: true, color: '#8a3b2e' },
      { c: 'nightstand', at: [8.9, 10.6], wall: true },
      { c: 'wardrobe', at: [13.5, 9.6], wall: true },
      { c: 'chest', at: [12.6, 5.9] },
      { c: 'dining-table', at: [23.6, 7.2], w: 2.4, d: 1 },
      ...at([[22.9, 6.3], [24.3, 6.3]], { c: 'chair', face: 'S' }),
      { c: 'trophy', at: [23.6, 7.2], z: 0.75 },
      { c: 'bookshelf', at: [20.5, 5], wall: true },
      { c: 'wall-art', at: [20.2, 9.8] },
      { c: 'planter', at: [29.4, 3.7] },
      // Roof of the shop
      { c: 'clothes-airer', at: [39, 5] },
      { c: 'crate', at: [44.4, 9.4] },
      { c: 'planter-box', at: [40.4, 9], w: 2.2, d: 0.7, h: 1 },
      { c: 'lounger', at: [37.2, 9.4] },
      { c: 'barrel', at: [43.6, 4.4], color: '#8d6748' },
      // Inn
      { c: 'bed-double', at: [30.4, 30.2], wall: true },
      { c: 'dresser', at: [27.5, 28.4], wall: true },
      { c: 'sideboard', at: [21, 34.6], wall: true },
      { c: 'vase', at: [21, 34.6], z: 0.8 },
      { c: 'armchair', at: [20, 32.6], face: 'E' },
      // School
      { c: 'bookshelf', at: [38, 34.6], wall: true },
      { c: 'bookshelf', at: [40.4, 34.6], wall: true },
      { c: 'books', at: [39.2, 32.4] },
      { c: 'armchair', at: [37.8, 31.6], face: 'E' },
      { c: 'bed-single', at: [46, 34.5], wall: true },
      { c: 'desk', at: [42.4, 34.5], wall: true },
      { c: 'typewriter', at: [42.4, 34.5], z: 0.75, face: 'N' },
    ],
    lights: ([[9, 6.4], [9, 9.2], [25, 7], [22, 31], [29, 29.4], [38.6, 29], [45.6, 29.4], [39.4, 32.8], [44.4, 32.8]] as P[]).map((p) => ({ at: p, lumens: 1200 })),
    roomFinishes: { Habitaciones: 'wood-h', 'Habitación de la posada': 'wood-h' },
  };
  const attic: FloorSpec = {
    outline: [area(HALL)],
    facade: 'wood-v',
    walls: [wallT(...HALL)],
    rooms: [{ at: [25, 7], name: 'Buhardilla', floor: 'parquet-walnut' }],
    openings: [
      // One towards each square, others to both ends, and a hatch to jump out of.
      pane([22, 11], 0.9), pane([28, 11], 0.9), pane([20, 6.4], 0.9), pane([30, 7], 0.9), pane([25, 3], 0.9),
    ],
    items: [
      roof(HALL, '#8f4a33'),
      // Beams, as low as they can be without hitting one's head
      ...at([[22.4, 7], [25, 7], [27.6, 7]], { c: 'air-conditioner', wall: false, w: 0.16, d: 7.7, h: 0.18, z: 2.5, color: '#5d4630' }),
      { c: 'sandbags', at: [28.3, 10.4] },
      { c: 'weapon-crate', at: [29.3, 9.2], face: 'E' },
      { c: 'chest', at: [20.7, 3.8] },
      { c: 'armour', at: [29.4, 3.7], wall: true },
      { c: 'bed-single', at: [21, 5.2], face: 'E', color: '#7a5233' },
      { c: 'rug', at: [25, 6.4] },
      { c: 'globe', at: [27.4, 4] },
      { c: 'crate-small', at: [28.6, 5.4] },
      { c: 'lantern', at: [28.6, 5.4], z: 0.6 },
      { c: 'guitar', at: [23.4, 3.6] },
    ],
    lights: [{ at: [25, 7], lumens: 700 }],
    roomFinishes: { Buhardilla: 'wood-v' },
  };
  const plan = buildPlan('house', ground, [{ name: 'Primera', floor: upper }, { name: 'Buhardilla', floor: attic }], { wallHeight: 3, wallThickness: 0.25 });
  return { ...plan, relief };
}
