import { buildPlan, rect, type FloorSpec, type PlanContent, type Relief, type Vec2 } from '@wts/core';
import { at, weeds, type Item, type P } from './big';

/**
 * A park in town. A square with its bandstand in the middle; round it, a café with a terrace on its roof,
 * the playground, a rose garden and a pond with a pergola by it, as in the old parks of the south of Spain.
 */
type Opening = FloorSpec['openings'][number];
const way = (p: P, w: number, h = 2.3): Opening => ({ at: p, type: 'balcony', w, h });
const round = ([x, y]: P, rx: number, ry: number, n = 18): Vec2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * rx, y + Math.sin((i / n) * Math.PI * 2) * ry]);

const relief: Relief[] = [
  { id: 'estanque', ring: round([42.5, 30.4], 6.6, 4.6), height: -0.95, bank: 1.5, water: 0.55 },
  { id: 'loma', ring: round([9.4, 29.6], 5.6, 5), height: 1.5, bank: 3.6 },
];

export function park(): PlanContent {
  const low = { kind: 'stone-wall' as const, t: 0.4, h: 0.55 };
  const ground: FloorSpec = {
    outline: [[4, 4, 11, 7]],
    facade: 'brick-light',
    walls: [
      // Railings on the two streets, hedges on the sides.
      { pts: [[0, 0], [54, 0]], kind: 'railing', h: 2.4 },
      { pts: [[54, 40], [0, 40]], kind: 'railing', h: 2.4 },
      { pts: [[0, 0], [0, 40]], kind: 'hedge', h: 2.4, t: 0.7 },
      { pts: [[54, 0], [54, 40]], kind: 'hedge', h: 2.4, t: 0.7 },
      // Café
      rect(4, 4, 15, 11),
      { pts: [[11.6, 4], [11.6, 11]], t: 0.12 },
      // Square, playground and rose garden
      { pts: [[19, 12], [35, 12], [35, 26], [19, 26]], closed: true, ...low },
      { pts: [[36.5, 2.6], [51.5, 2.6], [51.5, 17], [36.5, 17]], closed: true, kind: 'picket' },
      { pts: [[19, 28.4], [34, 28.4], [34, 38], [19, 38]], closed: true, kind: 'hedge', h: 0.95, t: 0.5 },
    ],
    rooms: [
      { at: [26, 4], name: 'Pradera', kind: 'patio', floor: 'grass' },
      { at: [8, 8], name: 'Cafetería', floor: 'hydraulic' },
      { at: [13, 8], name: 'Aseos', floor: 'tile-white' },
      { at: [21, 14], name: 'Plaza de la música', kind: 'patio', floor: 'paving' },
      { at: [39, 5], name: 'Zona infantil', kind: 'patio', floor: 'gravel' },
      { at: [21, 30], name: 'Rosaleda', kind: 'patio', floor: 'gravel' },
    ],
    openings: [
      way([10.4, 11], 1.8),
      way([4, 7], 1.4),
      way([11.6, 6], 1.1),
      way([13.4, 4], 1.2),
      { at: [8, 4], type: 'window', w: 3 },
      ...([[27, 12], [27, 26], [19, 19], [35, 19]] as P[]).map((p) => way(p, 4)),
      ...([[21, 12], [33, 26]] as P[]).map((p) => way(p, 1.6)),
      ...([[36.5, 8], [51.5, 10], [44, 17]] as P[]).map((p) => way(p, 2.4)),
      way([40, 2.6], 1.8),
      ...([[26.5, 28.4], [26.5, 38], [19, 33], [34, 33]] as P[]).map((p) => way(p, 2)),
    ],
    items: [
      // Ways in
      ...at([[27, 1], [14, 39], [44, 39]], { c: 'park-gate' }),
      // Up to the terrace: steps on one side, a slope on the other
      { c: 'stairs', at: [6.8, 12.08], w: 1.8, d: 4.4, face: 'W' },
      { c: 'ramp', at: [16.15, 9], w: 1.9, d: 7, face: 'N' },
      // Café
      { c: 'kitchen-counter', at: [8, 4.5], wall: true },
      { c: 'coffee-maker', at: [7.4, 4.5], z: 0.9 },
      { c: 'cash-register', at: [8.6, 4.5], z: 0.9 },
      { c: 'kitchen-island', at: [8, 6.1], w: 2.6, d: 0.6, h: 1.1 },
      { c: 'fridge', at: [11.1, 4.6], wall: true },
      { c: 'round-table', at: [5.4, 9.6] },
      { c: 'chair', at: [5.4, 8.7], face: 'S' },
      { c: 'round-table', at: [8.6, 9.6] },
      { c: 'mug', at: [8.6, 9.6], z: 0.75 },
      { c: 'chair', at: [7.7, 9.6], face: 'E' },
      { c: 'toilet', at: [14.4, 9.8], wall: true },
      { c: 'toilet', at: [14.4, 8.4], wall: true },
      { c: 'vanity', at: [12.1, 9.4], wall: true },
      { c: 'bin', at: [12, 10.6] },
      ...([[5.4, 15.4], [9.8, 15.8]] as P[]).flatMap(([x, y]): Item[] => [
        { c: 'outdoor-table', at: [x, y] },
        { c: 'parasol', at: [x, y], color: '#c8402f' },
        { c: 'outdoor-chair', at: [x - 1.1, y], face: 'E' },
        { c: 'outdoor-chair', at: [x + 1.1, y], face: 'W' },
      ]),
      // Square
      { c: 'bandstand', at: [27, 19] },
      { c: 'guitar', at: [27.6, 18.4], z: 0.6 },
      { c: 'chair', at: [26.4, 18.4], z: 0.6 },
      ...at([[21, 15.4], [33, 15.4], [21, 22.6], [33, 22.6]], { c: 'street-lamp' }),
      ...at([[23, 13], [31, 13], [23, 25], [31, 25]], { c: 'topiary' }),
      ...at([[20.4, 16.4], [20.4, 21.6]], { c: 'park-bench', face: 'E' }),
      ...at([[33.6, 16.4], [33.6, 21.6]], { c: 'park-bench', face: 'W' }),
      { c: 'drinking-fountain', at: [20.4, 24.6], face: 'E' },
      { c: 'litter-bin', at: [33.9, 13.2] },
      { c: 'litter-bin', at: [20.2, 13.2] },
      // Playground: the slide goes up to its tower, and there's another way down.
      { c: 'play-tower', at: [43.2, 7] },
      { c: 'slide', at: [43.2, 9.35], face: 'N' },
      { c: 'wood-ramp', at: [43.2, 4.8], face: 'S', w: 1.1, d: 2.6, h: 1.5 },
      { c: 'swings', at: [48.4, 6], face: 'E' },
      { c: 'swings', at: [39.4, 13.4], color: '#c8402f' },
      { c: 'seesaw', at: [47.4, 13.4], face: 'E' },
      { c: 'seesaw', at: [47.4, 15], face: 'E', color: '#d9a441' },
      { c: 'merry-go-round', at: [44.4, 13.4] },
      { c: 'climbing-frame', at: [39, 5.2] },
      { c: 'sandpit', at: [39.6, 9.4] },
      { c: 'spring-horse', at: [46, 9.6] },
      { c: 'spring-horse', at: [47.4, 10], color: '#2f8f9d' },
      { c: 'teddy', at: [39, 9], z: 0.12 },
      { c: 'rubber-duck', at: [40.4, 9.8], z: 0.12 },
      { c: 'football', at: [42, 15.4] },
      { c: 'park-bench', at: [50.6, 14.4], face: 'W' },
      { c: 'pram', at: [50.4, 12.8], face: 'W' },
      // Rose garden
      { c: 'fountain', at: [26.5, 33] },
      ...at([[22.4, 30.6], [30.6, 30.6], [22.4, 35.8], [30.6, 35.8]], { c: 'flower-bed', w: 3.4, d: 1.5 }),
      ...at([[20.2, 29.6], [32.8, 29.6], [20.2, 36.8], [32.8, 36.8], [24, 33.1], [29, 33.1]], { c: 'topiary', w: 0.85, d: 0.85 }),
      ...at([[22.2, 33], [30.8, 33]], { c: 'park-bench' }),
      // Pond, with its bridge and the pergola
      { c: 'wood-bridge', at: [42.5, 30.4], w: 2.2, d: 11.6 },
      { c: 'pergola', at: [42.4, 21.4], face: 'E', d: 9 },
      ...at([[40, 21.4], [44.8, 21.4]], { c: 'park-bench' }),
      ...at([[36.2, 34.6], [49.6, 27], [48.9, 34.6], [36.2, 26.6]], { c: 'rock' }),
      ...at([[35.9, 29], [49.8, 31], [38.4, 35.8], [47, 25.4]], { c: 'tall-grass' }),
      { c: 'rubber-duck', at: [39.8, 30.6] },
      { c: 'lifebuoy', at: [52.9, 30], wall: false, z: 0.1, face: 'W' },
      // The hill, with somebody important on top
      { c: 'statue', at: [9.4, 29.6] },
      ...at([[6.4, 27.4], [12.6, 32]], { c: 'rock' }),
      { c: 'fallen-log', at: [13.4, 26.4], face: 'E' },
      { c: 'sandbags', at: [10.6, 25.6] },
      // Lawns
      ...at([[3, 20], [15.6, 20.6], [3.4, 36.6], [16.4, 35.4], [17, 2.6], [31.6, 6], [22, 7.8], [37, 20], [51.6, 20.4], [36.4, 37], [51.6, 37.2], [2, 2.2], [16.2, 27.4]], { c: 'tree', w: 3.2, d: 3.2, h: 5.2 }),
      ...at([[2, 13.4], [17.4, 14.6], [24, 3], [34.2, 9.6], [2, 25], [17.4, 31.2], [35.4, 24.4], [52, 24.6], [30, 39]], { c: 'bush' }),
      { c: 'picnic-table', at: [26.6, 6.8] },
      { c: 'picnic-table', at: [29, 9.2], face: 'E' },
      { c: 'pizza-box', at: [26.6, 6.8], z: 0.76 },
      { c: 'watermelon', at: [29, 9.2], z: 0.76 },
      { c: 'ping-pong', at: [20.4, 4.6], face: 'E' },
      { c: 'ping-pong', at: [8, 21.4], face: 'E', color: '#3f7f4a' },
      { c: 'market-stall', at: [32, 2.6], face: 'S' },
      ...at([[17.4, 22.6], [36.2, 10.8], [25, 27.2], [3, 31]], { c: 'litter-bin' }),
      ...at([[17.6, 17], [36.2, 18.4], [17.6, 37.6], [35.4, 37.6], [47.4, 19], [12.8, 18.2]], { c: 'street-lamp' }),
      ...at([[12.4, 21.6], [30, 1.4], [5, 24.2]], { c: 'park-bench' }),
      { c: 'bicycle', at: [18, 10.6] },
      { c: 'skateboard', at: [16.4, 24.4] },
      { c: 'crate', at: [52.6, 1.4] },
      { c: 'dumpster', at: [2.2, 9.4], face: 'E' },
      { c: 'drinking-fountain', at: [35.6, 4.6], face: 'W' },
      { c: 'gnome', at: [20.8, 37.2] },
    ],
    lights: [{ at: [8, 7.5], lumens: 2000 }, { at: [13.3, 7.5], lumens: 900 }],
    roomFinishes: { Aseos: 'tile-white' },
  };
  ground.items.push(
    ...at([[23, 11.1], [31, 11.1], [44, 18.2], [49.4, 18.2], [9.4, 1.6], [12.6, 23.4]], { c: 'flower-bed', w: 2.4, d: 1 }),
    ...at([[36, 31.4], [46.4, 35.3]], { c: 'mangrove', w: 2.6, d: 2.6, h: 3.4 }),
  );
  ground.items.push(...weeds(8807, ground.items, [
    [[35.2, 25.4, 49.8, 26.6], 9],
    [[35.4, 34.4, 49.6, 36], 9],
    [[49.2, 27, 51.4, 34], 5],
    [[3.6, 24.6, 15, 34.8], 12],
    [[0.9, 12, 2.6, 39], 12, ['tall-grass', 'bush', 'fern']],
    [[52, 3, 53.2, 39], 12, ['tall-grass', 'bush', 'fern']],
    [[19, 0.9, 35, 2], 8],
  ], 1.5));
  const rail = (pts: P[]) => ({ pts, kind: 'railing' as const, h: 1.05 });
  const roof: FloorSpec = {
    outline: [[4, 4, 11, 7], [4, 11, 11, 2.2], [15, 4, 2.3, 9.2]],
    facade: 'brick-light',
    walls: [
      { pts: [[4, 4], [15, 4], [15, 11], [4, 11]], closed: true, kind: 'parapet', t: 0.25 },
      rail([[4, 11], [4, 13.2], [15, 13.2], [15, 11]]),
      rail([[15, 4], [17.3, 4], [17.3, 13.2], [15, 13.2]]),
    ],
    rooms: [
      { at: [9, 8], name: 'Mirador', kind: 'terrace', floor: 'outdoor-tile' },
      { at: [13, 12], name: 'Escalinata', kind: 'terrace', floor: 'paving' },
      { at: [16, 4.6], name: 'Rampa', kind: 'terrace', floor: 'paving' },
    ],
    openings: [way([12.2, 11], 2.4), way([15, 5], 1.4)],
    items: [
      { c: 'outdoor-table', at: [6.6, 6.4] },
      { c: 'outdoor-chair', at: [5.5, 6.4], face: 'E' },
      { c: 'outdoor-chair', at: [7.7, 6.4], face: 'W' },
      { c: 'parasol', at: [6.6, 6.4], color: '#2f6fa8' },
      { c: 'planter-box', at: [10.4, 8.8], w: 2.2, d: 0.7, h: 1 },
      { c: 'air-conditioner', at: [13.6, 8.6], wall: false, w: 1.2, d: 0.9, h: 1.1, z: 0 },
      { c: 'crate-small', at: [4.8, 9.8] },
      { c: 'string-lights', at: [9, 4.3], wall: false, z: 2.2 },
    ],
  };
  const plan = buildPlan('house', ground, [{ name: 'Mirador', floor: roof }], { wallHeight: 3, wallThickness: 0.2 });
  return { ...plan, relief };
}
