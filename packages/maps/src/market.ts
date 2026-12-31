import { buildPlan, rect, type FloorSpec, type PlanContent } from '@wts/core';
import { at, table, type Item, type P } from './big';

/**
 * A hypermarket, for the sake of its things: shelves and stalls full of them, trolleys to push
 * around, a storeroom, and upstairs an exhibition of furniture where nobody would notice one more.
 */
const door = (p: P, w = 1.6, h = 2.3): FloorSpec['openings'][number] => ({ at: p, type: 'balcony', w, h });
const pane = (p: P, w: number, h = 1.9): FloorSpec['openings'][number] => ({ at: p, type: 'window', w, h });
const COLORS = ['#c8402f', '#2f6fa8', '#3f7f4a', '#d9a441', '#7a4f8c', '#2f8f9d'];

/** Things in a row on top of something, along y. */
const row = (x: number, y0: number, y1: number, z: number, things: string[]): Item[] =>
  things.map((c, i) => ({ c, at: [x, y0 + ((y1 - y0) * (i + 0.5)) / things.length], z, face: 'E' as const, ...(['can', 'mug', 'books', 'backpack', 'vase', 'cap'].includes(c) ? { color: COLORS[(i * 5 + Math.round(x)) % COLORS.length] } : {}) }));
/** A stand of shelves with a way through its middle. */
const SHELF = 1.35;
const stand = (x: number, color: string, near: string[], far: string[]): Item[] => [
  { c: 'shop-shelf', at: [x, 15.2], face: 'E', h: SHELF, color },
  { c: 'shop-shelf', at: [x, 19.3], face: 'E', h: SHELF, color },
  ...row(x, 13.9, 16.5, SHELF, near),
  ...row(x, 18, 20.6, SHELF, far),
];
/** A till, with its belt. */
const till = (x: number, i: number): Item[] => [
  { c: 'kitchen-island', at: [x, 11.4], face: 'E', w: 2.2, d: 0.7, h: 0.9, color: '#3c4650' },
  { c: 'cash-register', at: [x, 10.7], z: 0.9 },
  { c: ['watermelon', 'cooking-pot', 'teddy', 'football', 'toaster'][i]!, at: [x, 11.7], z: 0.9 },
];
/** A stall of the greengrocer's. */
const stall = (x: number, y: number, color: string, fruit: string): Item[] => [
  { c: 'market-stall', at: [x, y], face: 'E', color },
  ...at([[x + 1.05, y - 0.45], [x + 1.05, y + 0.45]], { c: 'fruit-crate', face: 'E' }),
  { c: fruit, at: [x + 1.05, y - 0.45], z: 0.32 },
];

export function market(): PlanContent {
  const shell = rect(0, 8, 44, 34);
  const ground: FloorSpec = {
    outline: [[0, 8, 44, 26]],
    facade: 'metal',
    walls: [
      shell,
      { pts: [[0, 8], [0, 0], [44, 0], [44, 8]], kind: 'brick-wall', h: 1.8 },
      { pts: [[0, 26.6], [44, 26.6]], t: 0.2 },
      { pts: [[18, 26.6], [18, 34]], t: 0.15 },
      { pts: [[27, 26.6], [27, 34]], t: 0.15 },
    ],
    rooms: [
      { at: [20, 14], name: 'Tienda', floor: 'tile-white' },
      { at: [9, 30], name: 'Almacén', floor: 'concrete' },
      { at: [22, 30], name: 'Personal', floor: 'tile-grey' },
      { at: [36, 30], name: 'Cafetería', floor: 'parquet-oak' },
      { at: [20, 4], name: 'Aparcamiento', kind: 'patio', floor: 'concrete' },
    ],
    openings: [
      door([10, 8], 3, 2.5),
      door([34, 8], 3, 2.5),
      door([22, 8], 2.4, 2.5),
      ...([[4, 8], [16, 8], [28, 8], [40, 8]] as P[]).map((p) => pane(p, 3.4)),
      ...([[0, 14], [0, 20], [44, 14], [44, 20]] as P[]).map((p) => pane(p, 3)),
      door([5, 26.6], 2.4),
      door([14, 26.6], 2),
      door([22.5, 26.6], 1.4),
      door([31, 26.6], 2),
      door([39, 26.6], 2.4),
      door([18, 30.4], 1.4),
      door([27, 30.4], 1.4),
      ...([[5, 34], [13, 34], [22.5, 34], [32, 34], [39, 34]] as P[]).map((p) => pane(p, 2, 1.2)),
    ],
    items: [
      { c: 'stairs', at: [9.6, 24.1], w: 1.9, d: 5, face: 'E' },
      { c: 'stairs', at: [34.4, 24.1], w: 1.9, d: 5, face: 'W' },
      ...at([[14, 22.4], [22, 22.4], [30, 22.4]], { c: 'column-square', w: 0.4, d: 0.4, h: 3.2 }),
      ...[14.4, 17.6, 25.6, 28.8].flatMap((x, i) => till(x, i)),
      // Aisles
      ...stand(12, '#c8402f', ['cooking-pot', 'frying-pan', 'teapot', 'mug', 'toaster'], ['coffee-maker', 'plate', 'microwave', 'fruit-bowl']),
      ...stand(16, '#2f6fa8', ['water-bottle', 'can', 'bottle', 'can', 'water-bottle', 'pizza-box'], ['can', 'bottle', 'can', 'fruit-bowl', 'bottle']),
      ...stand(20, '#3f7f4a', ['books', 'thick-book', 'globe', 'book-row', 'photo-frame'], ['typewriter', 'books', 'desk-lamp', 'alarm-clock', 'thick-book']),
      ...stand(24, '#d9a441', ['teddy', 'toy-robot', 'rubber-duck', 'teddy', 'football'], ['toy-robot', 'basketball', 'rubber-duck', 'trophy', 'gnome']),
      ...stand(28, '#7a4f8c', ['headphones', 'radio', 'game-console', 'phone', 'radio'], ['laptop', 'keyboard', 'headphones', 'game-console']),
      ...stand(32, '#2f8f9d', ['sneakers', 'cap', 'boots', 'backpack', 'handbag'], ['helmet', 'sneakers', 'slippers', 'handbag', 'cap']),
      // Greengrocer's
      ...stall(3, 12.4, '#3f7f4a', 'watermelon'),
      ...stall(3, 16.4, '#c8402f', 'pumpkin'),
      ...stall(3, 20.4, '#d9a441', 'watermelon'),
      { c: 'round-table', at: [7.6, 14.6] },
      { c: 'pumpkin', at: [7.4, 14.5], z: 0.75 },
      { c: 'watermelon', at: [7.9, 14.8], z: 0.75 },
      { c: 'round-table', at: [7.6, 19] },
      { c: 'cactus', at: [7.4, 19.1], z: 0.75 },
      { c: 'vase', at: [7.8, 18.8], z: 0.75 },
      ...at([[8.8, 12.4], [8.8, 21]], { c: 'plant' }),
      // Sports and garden
      { c: 'bicycle', at: [37, 12.6] },
      { c: 'bicycle', at: [37, 13.8], color: '#3f7f4a' },
      { c: 'scooter', at: [40.4, 12.8] },
      { c: 'coffee-table', at: [37.4, 16.4], color: '#e9ebee' },
      { c: 'dumbbells', at: [37.1, 16.4], z: 0.42 },
      { c: 'basketball', at: [37.7, 16.4], z: 0.42 },
      { c: 'skateboard', at: [38.8, 16.4], face: 'E' },
      { c: 'camp-tent', at: [41.6, 17], color: '#2f8f9d' },
      { c: 'parasol', at: [37.6, 20] },
      { c: 'outdoor-table', at: [37.6, 20] },
      { c: 'outdoor-chair', at: [36.4, 20], face: 'E' },
      { c: 'outdoor-chair', at: [38.8, 20], face: 'W' },
      { c: 'bbq', at: [41.6, 20.4] },
      ...at([[40.4, 22], [40.9, 22.1], [41.4, 21.9]], { c: 'gnome' }),
      { c: 'christmas-tree', at: [42.8, 10] },
      { c: 'guitar', at: [35, 21.8] },
      // Under the exhibition: fridges, machines and prams.
      ...at([[17, 26.2], [17.7, 26.2], [18.4, 26.2], [19.1, 26.2]], { c: 'fridge', wall: true }),
      ...at([[25.4, 26.1], [26.4, 26.1], [27.4, 26.1]], { c: 'vending-machine', wall: true }),
      { c: 'arcade', at: [28.6, 26.1], wall: true },
      { c: 'photocopier', at: [36.2, 26.2], wall: true },
      { c: 'ticket-machine', at: [12, 26.2], wall: true },
      // Those with wheels
      ...at([[6.4, 9.6], [7.3, 9.6], [18.2, 13], [26, 21.4]], { c: 'shopping-cart' }),
      ...at([[14, 17.2], [30.2, 14.6]], { c: 'shopping-cart', face: 'E' }),
      { c: 'pram', at: [35.6, 10.4] },
      { c: 'shelf-cart', at: [22, 24.4] },
      { c: 'shelf-cart', at: [11, 30.6], face: 'E' },
      { c: 'wheelbarrow', at: [42.2, 23.4] },
      { c: 'office-chair', at: [20.2, 32], face: 'N' },
      { c: 'shopping-cart', at: [31, 5.6], face: 'E' },
      // Storeroom
      { c: 'metal-shelf', at: [2.4, 33.6], wall: true, w: 2 },
      { c: 'metal-shelf', at: [9, 33.6], wall: true, w: 2 },
      { c: 'metal-shelf', at: [16, 33.6], wall: true, w: 2 },
      ...at([[2.1, 33.6], [8.7, 33.6], [15.8, 33.6]], { c: 'storage-box', z: 1.8 }),
      { c: 'pallet-goods', at: [3, 30] },
      { c: 'pallet-goods', at: [7.4, 30.6] },
      { c: 'pallet', at: [14.4, 31] },
      { c: 'crate', at: [14.4, 31], z: 0.15 },
      { c: 'cardboard-boxes', at: [0.7, 28], wall: true },
      { c: 'cardboard-boxes', at: [16.8, 28.4] },
      { c: 'crate-small', at: [9.4, 28] },
      { c: 'hand-truck', at: [11.6, 33.2] },
      { c: 'fire-extinguisher', at: [17.6, 32.2] },
      // Staff
      { c: 'desk', at: [20.2, 33.3], color: '#3c4650' },
      { c: 'monitor', at: [20, 33.4], z: 0.75 },
      { c: 'mug', at: [20.6, 33.2], z: 0.75 },
      { c: 'locker', at: [26.6, 28.4], wall: true },
      { c: 'locker', at: [26.6, 33], wall: true, w: 1 },
      { c: 'sofa', at: [23.4, 33.2], wall: true, color: '#8a4a35' },
      { c: 'water-cooler', at: [18.4, 28.4], wall: true },
      { c: 'mop-bucket', at: [18.6, 33.4] },
      // Café
      { c: 'kitchen-counter', at: [35.4, 33.6], wall: true, w: 4 },
      { c: 'coffee-maker', at: [34.6, 33.5], z: 0.9 },
      { c: 'cooking-pot', at: [36.4, 33.5], z: 0.9 },
      { c: 'kitchen-island', at: [35.4, 31.8], w: 3.6, d: 0.7, h: 1.05, color: '#5a3d2b' },
      ...at([[34.2, 30.9], [35.4, 30.9], [36.6, 30.9]], { c: 'bar-stool' }),
      ...table(29.8, 28.8),
      ...table(30.4, 32),
      ...table(41, 29),
      ...table(41, 32),
      { c: 'pizza-box', at: [41, 29], z: 0.75 },
      { c: 'teapot', at: [30.4, 32], z: 0.75 },
      // Car park
      { c: 'car', at: [5, 3.2], color: '#2f6fa8' },
      { c: 'car', at: [15.4, 3.2], color: '#b3232f' },
      { c: 'car', at: [27.6, 3.2], color: '#e9ebee' },
      { c: 'car', at: [38.6, 3.2], color: '#3f7f4a' },
      { c: 'moped', at: [19.4, 2] },
      { c: 'motorbike', at: [24, 2] },
      ...at([[10.4, 1.4], [33.4, 1.4]], { c: 'street-lamp' }),
      { c: 'dumpster', at: [42.6, 6.6], face: 'W' },
      { c: 'park-bench', at: [28.4, 7.2], face: 'S' },
      { c: 'planter-box', at: [16, 7.2], w: 2.4, d: 0.7, h: 0.9 },
      { c: 'concrete-barrier', at: [22, 3.6] },
      ...at([[1.6, 1.4], [8.6, 5.6], [24.4, 5.4], [36.2, 6.4]], { c: 'traffic-cone' }),
      { c: 'puddle', at: [12, 4.4] },
      { c: 'fruit-crate', at: [1.4, 6.6] },
    ],
    lights: ([[5, 12], [14, 12], [22, 12], [30, 12], [39, 12], [5, 19], [14, 18], [22, 18], [30, 18], [39, 19], [22, 24.4], [5, 24.6], [39.6, 24.6], [5, 30], [13, 30], [22.5, 30], [31, 30], [40, 30]] as P[]).map((p) => ({ at: p, lumens: 2400 })),
  };
  const upper: FloorSpec = {
    outline: [[0, 8, 44, 26]],
    facade: 'metal',
    walls: [shell, { pts: [[0, 22], [44, 22]], kind: 'glass' }, { pts: [[14, 34], [14, 29]], t: 0.12 }, { pts: [[29, 34], [29, 29]], t: 0.12 }],
    rooms: [
      { at: [22, 15], name: 'Hueco de la tienda', kind: 'void' },
      { at: [22, 24], name: 'Exposición', kind: 'interior', floor: 'parquet-oak' },
    ],
    openings: [
      ...([[6, 8], [17, 8], [27, 8], [38, 8], [5, 34], [10.6, 34], [18, 34], [25, 34], [33, 34], [39, 34]] as P[]).map((p) => pane(p, 3)),
      ...([[0, 15], [44, 15], [0, 30], [44, 30]] as P[]).map((p) => pane(p, 3)),
    ],
    items: [
      // Bedrooms
      { c: 'bed-double', at: [3, 33.2], wall: true, color: '#34608a' },
      { c: 'nightstand', at: [4.4, 33.6], wall: true },
      { c: 'table-lamp', at: [4.4, 33.6], z: 0.5 },
      { c: 'bed-double', at: [8, 33.2], wall: true, color: '#9c3d54' },
      { c: 'alarm-clock', at: [9.4, 33.6], z: 0.5 },
      { c: 'nightstand', at: [9.4, 33.6], wall: true },
      { c: 'wardrobe', at: [13.5, 32], wall: true },
      { c: 'dresser', at: [0.5, 27], wall: true },
      { c: 'photo-frame', at: [0.5, 27], z: 0.85 },
      { c: 'floor-mirror', at: [13.4, 29.8], face: 'W' },
      { c: 'crib', at: [4, 28.4] },
      { c: 'toy-chest', at: [8.2, 28.4] },
      { c: 'teddy', at: [8.2, 28.4], z: 0.5 },
      // Sitting rooms
      ...[17.6, 24.6].flatMap((x, i): Item[] => [
        { c: 'rug', at: [x, 31], w: 2.8, d: 2 },
        { c: 'sofa', at: [x, 32.8], color: COLORS[i * 3 + 1] },
        { c: 'coffee-table', at: [x, 31.2] },
        { c: ['vase', 'game-console'][i]!, at: [x, 31.2], z: 0.42 },
        { c: 'armchair', at: [x + 2, 31.2], face: 'W', color: COLORS[i * 3 + 1] },
        { c: 'tv-unit', at: [x, 28.6], face: 'N' },
        { c: 'tv', at: [x, 28.6], face: 'N', z: 0.5 },
      ]),
      { c: 'bookshelf', at: [21.2, 33.6], wall: true },
      { c: 'plant', at: [27.6, 33.2] },
      // Kitchens and dining rooms
      { c: 'kitchen-counter', at: [35.4, 33.6], wall: true, w: 3 },
      { c: 'toaster', at: [34.8, 33.5], z: 0.9 },
      { c: 'mug', at: [35.6, 33.5], z: 0.9 },
      { c: 'fridge', at: [37.4, 33.6], wall: true },
      { c: 'kitchen-island', at: [35.4, 31.4] },
      { c: 'fruit-bowl', at: [35.4, 31.4], z: 0.9 },
      { c: 'dining-table', at: [40.8, 30], face: 'E' },
      ...at([[39.8, 29.6], [39.8, 30.4]], { c: 'chair', face: 'E' }),
      ...at([[41.8, 29.6], [41.8, 30.4]], { c: 'chair', face: 'W' }),
      { c: 'teapot', at: [40.8, 30], z: 0.75 },
      { c: 'washer', at: [30, 33.5], wall: true },
      { c: 'dryer', at: [30.8, 33.5], wall: true },
      { c: 'bathtub', at: [31.6, 29.4] },
      { c: 'rubber-duck', at: [33, 29.4] },
      // By the rail
      { c: 'armchair', at: [19, 23.6], face: 'N', color: '#3f7f4a' },
      { c: 'armchair', at: [25, 23.6], face: 'N', color: '#d9a441' },
      { c: 'desk', at: [22, 25.4], color: '#8d6748' },
      { c: 'laptop', at: [22, 25.4], z: 0.75 },
      { c: 'fan', at: [16.6, 25.4] },
      { c: 'coat-rack', at: [27.6, 25.6] },
      { c: 'planter-box', at: [14.6, 23.2], w: 2, h: 0.9 },
      { c: 'planter-box', at: [29.4, 23.2], w: 2, h: 0.9 },
    ],
    lights: ([[4, 24.5], [16, 24.5], [28, 24.5], [40, 25], [7, 30.5], [21, 30], [36, 29], [41, 32]] as P[]).map((p) => ({ at: p, lumens: 2200 })),
  };
  return buildPlan('commercial', ground, [{ name: 'Exposición', floor: upper }], { wallHeight: 3.2, wallThickness: 0.2 });
}
