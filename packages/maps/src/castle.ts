import { buildPlan, type FloorSpec, type PlanContent, type Vec2 } from '@wts/core';
import { at, weeds, type Item, type P } from './big';

/**
 * A castle: four towers joined by walls one can walk inside and on top of, a gatehouse, a keep
 * with its great hall and, in the middle, the yard with a chapel and the stables.
 */
const [W, H] = [60, 48];
type Run = FloorSpec['walls'][number];
type Opening = FloorSpec['openings'][number];
const FLIP = { N: 'S', S: 'N', E: 'W', W: 'E' } as const;

/** What's drawn for the north-west tower, moved to each of the other three. */
const CORNERS = [[false, false], [true, false], [false, true], [true, true]] as const;
const turn = ([x, y]: P, [fx, fy]: readonly [boolean, boolean]): P => [fx ? W - x : x, fy ? H - y : y];
const towers = <T,>(f: (put: (p: P) => P, side: (face: 'N' | 'S' | 'E' | 'W') => 'N' | 'S' | 'E' | 'W') => T[]): T[] =>
  CORNERS.flatMap((c) => f((p) => turn(p, c), (face) => ((face === 'E' || face === 'W' ? c[0] : c[1]) ? FLIP[face] : face)));

/** Eight sides, the long ones where the walls arrive. */
const OCTAGON: P[] = [[3.5, 0], [8.5, 0], [12, 3.5], [12, 8.5], [8.5, 12], [3.5, 12], [0, 8.5], [0, 3.5]];
const octagons = (kind?: 'parapet'): Run[] => towers((put) => [{ pts: OCTAGON.map(put), closed: true, t: 0.4, ...(kind ? { kind, h: 1.1 } : {}) }]);

const STONE = '#a89c88';
/** Battlements along a line, on top of its parapet. */
const merlons = (a: P, b: P): Item[] => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.round(l / 2.1));
  const straight = Math.abs(b[0] - a[0]) < 0.01 ? 'E' : 'S';
  return Array.from({ length: n }, (_, i) => {
    const k = (i + 0.5) / n;
    return { c: 'column-square', at: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] as P, face: straight as 'E' | 'S', w: 0.95, d: 0.4, h: 0.75, z: 1.1, color: STONE };
  });
};
const hay = (x: number, y: number, face: 'S' | 'E' = 'S', z = 0): Item => ({ c: 'crate', at: [x, y], face, w: 1.7, d: 1, h: 1, z, color: '#d8b95a' });
const slits = (points: P[]): Opening[] => points.map((p) => ({ at: p, type: 'small-window', w: 0.5, h: 1.1 }));
const ways = (points: P[], w = 1.5, h = 2.3): Opening[] => points.map((p) => ({ at: p, type: 'balcony', w, h }));

export function castle(): PlanContent {
  /** Doors from the towers onto the walls, the same on both floors. */
  const TOWER_DOORS: P[] = towers((put) => [put([12, 6]), put([6, 12])]);
  const ground: FloorSpec = {
    outline: [[0, 0, W, H]],
    facade: 'ashlar',
    roomFinishes: Object.fromEntries(['Torre del halcón', 'Torre del vino', 'Torre del cuervo', 'Torre de la campana', 'Ronda oeste', 'Ronda este', 'Leñera', 'Despensa', 'Mazmorra', 'Bodega', 'Pasadizo', 'Guardia', 'Portería', 'Gran salón', 'Cocinas', 'Capilla', 'Caballerizas'].map((n) => [n, 'stone'])),
    walls: [
      ...octagons(),
      // Outer and inner walls, with a passage in between.
      ...([[[12, 4], [24, 4]], [[12, 8], [24, 8]], [[36, 4], [48, 4]], [[36, 8], [48, 8]], [[4, 12], [4, 36]], [[8, 12], [8, 36]], [[52, 12], [52, 36]], [[56, 12], [56, 36]], [[12, 40], [18, 40]], [[12, 44], [18, 44]], [[42, 40], [48, 40]], [[42, 44], [48, 44]]] as P[][]).map((pts) => ({ pts, t: 0.4 })),
      // Gatehouse
      { pts: [[24, 1], [36, 1], [36, 11], [24, 11]], closed: true, t: 0.4 },
      { pts: [[27.5, 1], [27.5, 11]], t: 0.3 },
      { pts: [[32.5, 1], [32.5, 11]], t: 0.3 },
      { pts: [[24, 1], [24, -7], [36, -7], [36, 1]], kind: 'stone-wall', h: 2.6 },
      // Keep
      { pts: [[18, 32], [42, 32], [42, 46], [18, 46]], closed: true, t: 0.4 },
      { pts: [[32, 32], [32, 46]], t: 0.3 },
      // In the yard: chapel and stables, leaning on the walls.
      { pts: [[8, 17], [17, 17], [17, 25], [8, 25]], t: 0.3 },
      { pts: [[52, 16], [43, 16], [43, 28], [52, 28]], t: 0.3 },
      { pts: [[46, 20], [52, 20]], kind: 'fence', h: 1.2 },
      { pts: [[46, 24], [52, 24]], kind: 'fence', h: 1.2 },
    ],
    rooms: [
      { at: [6, 6], name: 'Torre del halcón', floor: 'paving' },
      { at: [54, 6], name: 'Torre del vino', floor: 'paving' },
      { at: [6, 42], name: 'Torre del cuervo', floor: 'paving' },
      { at: [54, 42], name: 'Torre de la campana', floor: 'paving' },
      { at: [18, 6], name: 'Leñera', floor: 'paving' },
      { at: [42, 6], name: 'Despensa', floor: 'paving' },
      { at: [6, 24], name: 'Ronda oeste', floor: 'paving' },
      { at: [54, 24], name: 'Ronda este', floor: 'paving' },
      { at: [15, 42], name: 'Mazmorra', floor: 'concrete' },
      { at: [45, 42], name: 'Bodega', floor: 'concrete' },
      { at: [30, 6], name: 'Pasadizo', floor: 'paving' },
      { at: [25.7, 6], name: 'Guardia', floor: 'parquet-walnut' },
      { at: [34.3, 6], name: 'Portería', floor: 'parquet-walnut' },
      { at: [30, -3], name: 'Barbacana', kind: 'patio', floor: 'gravel' },
      { at: [25, 39], name: 'Gran salón', floor: 'hydraulic' },
      { at: [37, 39], name: 'Cocinas', floor: 'outdoor-tile' },
      { at: [12, 21], name: 'Capilla', floor: 'marble' },
      { at: [45, 22], name: 'Caballerizas', floor: 'gravel' },
      { at: [30, 20], name: 'Patio de armas', kind: 'patio', floor: 'paving' },
    ],
    openings: [
      ...ways(TOWER_DOORS),
      // From the towers straight to the yard.
      ...ways(towers((put) => [put([10.25, 10.25])]), 1.6),
      ...ways([[24, 6], [36, 6], [27.5, 3.4], [32.5, 3.4], [27.5, 8.6], [32.5, 8.6], [21.5, 8], [38.5, 8], [18, 42], [42, 42], [15, 40], [45, 40]]),
      ...ways([[30, 1], [30, 11]], 3.6, 2.8),
      ...ways([[25.7, 1], [34.3, 1]], 1.2),
      ...ways([[8, 14.5], [8, 30], [52, 14], [52, 30]], 1.5),
      ...ways([[8, 21], [52, 22]], 1.4),
      ...ways([[17, 21], [25, 32]], 2.6, 2.6),
      ...ways([[37, 32], [32, 35], [32, 43]], 1.7),
      ...ways([[43, 18], [43, 26]], 2.4, 2.6),
      ...slits([[16, 4], [20.5, 4], [39.5, 4], [44, 4], [4, 15], [4, 20], [4, 26], [4, 32], [56, 15], [56, 20], [56, 26], [56, 32], [15, 44], [45, 44], ...towers((put) => [put([6, 0]), put([0, 6])])]),
      { at: [12.5, 17], type: 'window', w: 1.4, h: 1.5 },
      { at: [12.5, 25], type: 'window', w: 1.4, h: 1.5 },
      { at: [21, 32], type: 'window', w: 1.6, h: 1.4 },
      { at: [29, 32], type: 'window', w: 1.6, h: 1.4 },
      { at: [43, 22], type: 'window', w: 2, h: 1.2 },
    ],
    items: [
      // Ways up: one in each tower, two from the yard to the walls and two in the keep.
      ...towers((put, side) => [{ c: 'stairs', at: put([2.2, 6]), w: 1.8, d: 4.6, face: side('S') } satisfies Item]),
      { c: 'stairs', at: [17, 10.8], w: 2, d: 4.4, face: 'N' },
      { c: 'stairs', at: [43, 10.8], w: 2, d: 4.4, face: 'N' },
      { c: 'stairs', at: [19.2, 36.5], w: 1.9, d: 4.8 },
      { c: 'stairs', at: [40.8, 36.5], w: 1.9, d: 4.8 },
      // Towers
      ...at([[8.6, 7.4], [51.6, 7.2], [8.4, 40.2]], { c: 'crate' }),
      ...at([[7, 2], [7.7, 2.2]], { c: 'barrel', color: '#7a5233' }),
      ...at([[52.6, 1.6], [53.3, 1.5], [53, 2.3]], { c: 'barrel', color: '#7a5233' }),
      { c: 'barrel', at: [53, 1.8], z: 0.9, color: '#8a5f3a' },
      { c: 'military-crate', at: [7, 45.8] },
      hay(52.6, 45.6),
      // Between walls
      ...at([[14.6, 4.8], [19, 4.8]], { c: 'pallet-goods', color: '#8a6238', h: 1.1 }),
      { c: 'crate-small', at: [17, 7.3] },
      ...at([[40.6, 4.8], [45.6, 4.8]], { c: 'metal-shelf', w: 1.8, color: '#6e4a2f' }),
      { c: 'barrel', at: [43, 7.3], color: '#7a5233' },
      ...at([[4.8, 17.6], [7.2, 26.6], [55.2, 18], [52.8, 26.8]], { c: 'crate' }),
      ...at([[7.2, 17], [4.8, 28.6], [55.2, 28.4]], { c: 'barrel', color: '#7a5233' }),
      { c: 'sandbags', at: [5.2, 23], w: 1.4 },
      { c: 'sandbags', at: [54.8, 23.4], w: 1.4 },
      { c: 'bunk-bed', at: [16.6, 43.2], face: 'E', color: '#6b6259' },
      { c: 'barrel', at: [43.6, 43.2], color: '#7a5233' },
      { c: 'barrel', at: [44.4, 43.3], color: '#7a5233' },
      // Gatehouse and what's before it
      { c: 'round-table', at: [25.7, 6.2] },
      { c: 'bench', at: [25.7, 9.6], w: 1.6 },
      { c: 'locker', at: [34.3, 10.4], wall: true, color: '#6e4a2f' },
      { c: 'desk', at: [34.6, 5.4], face: 'E' },
      { c: 'pallet-goods', at: [30, 6], h: 1.1, color: '#8a6238' },
      hay(26.4, -4.8),
      hay(33.6, -4.4),
      { c: 'moat', at: [30, -1.6], face: 'E', w: 1.8, d: 11.4 },
      { c: 'wood-bridge', at: [30, -1.6], w: 2.4, d: 3.4, h: 1.3 },
      { c: 'cannon', at: [32.8, -6], face: 'E' },
      { c: 'cannonballs', at: [28, -6.2] },
      { c: 'crate', at: [30, -4.6] },
      { c: 'crate-small', at: [31, -4.5] },
      { c: 'barrel', at: [35.2, -6], color: '#7a5233' },
      // Yard
      { c: 'column-round', at: [30, 21], w: 2.6, d: 2.6, h: 1, color: STONE },
      ...at([[28.95, 21], [31.05, 21]], { c: 'column-square', w: 0.16, d: 0.16, h: 1.5, z: 1, color: '#6e4a2f' }),
      { c: 'kitchen-island', at: [30, 21], w: 2.9, d: 1.7, h: 0.16, z: 2.5, color: '#7a3b2b' },
      ...at([[21.4, 27.6], [38.8, 13.6], [19, 14.4], [41.2, 30.4], [10, 33.2]], { c: 'tree', color: '#5d7f3a' }),
      // Where the horses drink
      ...at([[35.6, 20.4], [40.8, 19.9]], { c: 'rock' }),
      { c: 'wheelbarrow', at: [35.2, 16.6] },
      ...at([[20, 31.2], [29, 31.2], [19.4, 24.4], [41.6, 15]], { c: 'flower-bed', w: 2, d: 0.9 }),
      hay(24.4, 15.4),
      hay(24.4, 16.45),
      hay(24.5, 15.9, 'S', 1),
      hay(37.6, 22.4, 'E'),
      hay(38.7, 22.4, 'E'),
      { c: 'workbench', at: [22.4, 21.4], face: 'E', w: 3, d: 0.9, h: 1, color: '#7a5233' },
      ...at([[22.4, 20.4], [22.4, 21.6]], { c: 'fruit-bowl', z: 1 }),
      { c: 'parasol', at: [20.9, 21.4], color: '#b23a34', w: 3, d: 3 },
      { c: 'workbench', at: [35.4, 27.4], w: 3, d: 0.9, h: 1, color: '#7a5233' },
      { c: 'vase', at: [34.8, 27.4], z: 1 },
      { c: 'parasol', at: [35.4, 28.8], color: '#2f6f8f', w: 3, d: 3 },
      ...at([[27, 26.2], [33.4, 15]], { c: 'crate' }),
      { c: 'crate-small', at: [28, 26.4] },
      { c: 'crate-small', at: [33.4, 15], z: 1 },
      ...at([[13, 28.6], [13.7, 28.9], [47.6, 31.4]], { c: 'barrel', color: '#7a5233' }),
      { c: 'sandbags', at: [30.2, 14.6] },
      { c: 'pallet-goods', at: [12.4, 33.6], color: '#8a6238' },
      { c: 'pallet-goods', at: [47.4, 35.6], color: '#8a6238' },
      { c: 'target', at: [13.6, 14.6], face: 'E' },
      // Chapel
      ...[10.9, 12.5, 14.1].flatMap((x) => at([[x, 19], [x, 23]], { c: 'bench', face: 'E', w: 2 })),
      { c: 'kitchen-island', at: [9.6, 22.9], face: 'E', w: 2, d: 0.8, h: 1, color: '#d9cdb4' },
      { c: 'table-lamp', at: [9.6, 22.9], z: 1 },
      // Stables
      hay(50.4, 17.2),
      hay(50.6, 26.8),
      hay(47.6, 21, 'E'),
      ...at([[48.8, 17.2], [47.6, 26.9]], { c: 'hay-bale' }),
      { c: 'wheelbarrow', at: [45, 17], face: 'E' },
      { c: 'crate', at: [51, 25] },
      { c: 'barrel', at: [45, 27.3], color: '#7a5233' },
      // Great hall and kitchens
      ...at([[22.8, 45.3], [27.2, 45.3]], { c: 'armour' }),
      { c: 'wine-barrel', at: [33, 41.4] },
      { c: 'chest', at: [28.6, 45.3] },
      ...at([[36, 39.4], [26.6, 38.4]], { c: 'lantern', z: 0.9 }),
      { c: 'dining-table', at: [26.6, 38.6], face: 'E', w: 5.4, d: 1.3, color: '#6e4a2f' },
      ...at([[25.3, 38.6], [27.9, 38.6]], { c: 'bench', face: 'E', w: 4.6 }),
      ...at([[26.6, 37], [26.6, 40]], { c: 'fruit-bowl', z: 0.75 }),
      { c: 'fireplace', at: [25, 45.6], wall: true, w: 2.4 },
      ...at([[22.6, 34.4], [22.6, 42.8], [30.4, 34.4], [30.4, 42.8]], { c: 'column-round', w: 0.7, d: 0.7, color: STONE }),
      { c: 'kitchen-counter', at: [36, 45.6], wall: true, w: 4 },
      { c: 'cooking-pot', at: [35.4, 45.5], z: 0.9 },
      { c: 'kitchen-island', at: [36.2, 39.4], w: 3, d: 1.1, color: '#7a5233' },
      { c: 'fireplace', at: [41.6, 43.4], wall: true },
      { c: 'barrel', at: [33, 38.6], color: '#7a5233' },
      { c: 'barrel', at: [33, 39.4], color: '#7a5233' },
    ],
    lights: ([[6, 6], [54, 6], [6, 42], [54, 42], [18, 6], [42, 6], [6, 17], [6, 31], [54, 17], [54, 31], [15, 42], [45, 42], [30, 6], [25.7, 6], [34.3, 6], [23, 39], [29, 39], [37, 39], [12, 21], [46, 22]] as P[]).map((p) => ({ at: p, lumens: 1900 })),
  };

  /** Stairs from the yard: their own bit of floor, with a rail around. */
  const landing = (x: number): Run => ({ pts: [[x - 1.3, 8], [x - 1.3, 13.2], [x + 1.3, 13.2], [x + 1.3, 8]], kind: 'railing' });
  const OUTER: [P, P][] = [[[12, 4], [24, 4]], [[36, 4], [48, 4]], [[4, 12], [4, 36]], [[56, 12], [56, 36]], [[12, 44], [18, 44]], [[42, 44], [48, 44]]];
  const INNER: [P, P][] = [[[12, 8], [24, 8]], [[36, 8], [48, 8]], [[8, 12], [8, 36]], [[52, 12], [52, 36]], [[12, 40], [18, 40]], [[42, 40], [48, 40]]];
  const walls: FloorSpec = {
    outline: [[0, 0, W, H]],
    facade: 'ashlar',
    roomFinishes: Object.fromEntries(['Atalaya del halcón', 'Atalaya del vino', 'Atalaya del cuervo', 'Atalaya de la campana', 'Sala del rastrillo', 'Salón del trono', 'Armería'].map((n) => [n, 'stone']).concat([['Vacío del patio', 'ashlar']])),
    walls: [
      ...octagons(),
      ...OUTER.map((pts) => ({ pts, kind: 'parapet' as const, t: 0.4, h: 1.1 })),
      ...INNER.map((pts) => ({ pts, kind: 'parapet' as const, t: 0.3, h: 0.95 })),
      { pts: [[24, 1], [36, 1], [36, 11], [24, 11]], closed: true, t: 0.4 },
      { pts: [[18, 32], [42, 32], [42, 46], [18, 46]], closed: true, t: 0.4 },
      { pts: [[34, 32], [34, 46]], t: 0.3 },
      { pts: [[23, 35.5], [30, 35.5], [30, 41.5], [23, 41.5]], closed: true, kind: 'railing' },
      { pts: [[8, 17], [17, 17], [17, 25], [8, 25]], kind: 'parapet', h: 0.95 },
      { pts: [[52, 16], [43, 16], [43, 28], [52, 28]], kind: 'parapet', h: 0.95 },
      landing(17),
      landing(43),
    ],
    rooms: [
      { at: [6, 6], name: 'Atalaya del halcón', floor: 'parquet-walnut' },
      { at: [54, 6], name: 'Atalaya del vino', floor: 'parquet-walnut' },
      { at: [6, 42], name: 'Atalaya del cuervo', floor: 'parquet-walnut' },
      { at: [54, 42], name: 'Atalaya de la campana', floor: 'parquet-walnut' },
      { at: [18, 6], name: 'Adarve norte', kind: 'terrace', floor: 'paving' },
      { at: [42, 6], name: 'Adarve del vino', kind: 'terrace', floor: 'paving' },
      { at: [6, 24], name: 'Adarve oeste', kind: 'terrace', floor: 'paving' },
      { at: [54, 24], name: 'Adarve este', kind: 'terrace', floor: 'paving' },
      { at: [15, 42], name: 'Adarve del cuervo', kind: 'terrace', floor: 'paving' },
      { at: [45, 42], name: 'Adarve de la campana', kind: 'terrace', floor: 'paving' },
      { at: [30, 6], name: 'Sala del rastrillo', floor: 'parquet-walnut' },
      { at: [20.5, 44], name: 'Salón del trono', floor: 'herringbone' },
      { at: [38, 42], name: 'Armería', floor: 'parquet-walnut' },
      { at: [26, 38], name: 'Hueco del gran salón', kind: 'void' },
      { at: [12, 21], name: 'Tejado de la capilla', kind: 'terrace', floor: 'outdoor-tile' },
      { at: [47, 22], name: 'Tejado de las caballerizas', kind: 'terrace', floor: 'deck' },
      { at: [15.85, 10], name: 'Subida del oeste', kind: 'terrace', floor: 'paving' },
      { at: [41.85, 10], name: 'Subida del este', kind: 'terrace', floor: 'paving' },
      { at: [30, 20], name: 'Vacío del patio', kind: 'void' },
    ],
    openings: [
      ...ways(TOWER_DOORS),
      ...ways([[24, 6], [36, 6], [18, 42.4], [42, 42.4]], 1.7),
      ...ways([[34, 34.6], [34, 43.6]], 1.6),
      ...ways([[17, 8], [43, 8]], 2.4),
      ...ways([[8, 21], [52, 22]], 2.6),
      ...slits(towers((put) => [put([6, 0]), put([0, 6]), put([1.75, 1.75])])),
      ...([[27, 1], [33, 1], [27, 11], [33, 11], [30, 11]] as P[]).map((p) => ({ at: p, type: 'window' as const, w: 1.3, h: 1.4 })),
      ...([[21.5, 32], [26.5, 32], [31.5, 32], [38, 32], [22, 46], [32, 46], [38, 46]] as P[]).map((p) => ({ at: p, type: 'window' as const, w: 1.6, h: 1.5 })),
    ],
    items: [
      ...towers((put, side) => [{ c: 'stairs', at: put([6, 2]), w: 1.8, d: 4.6, face: side('E') } satisfies Item]),
      { c: 'stairs', at: [27, 44.85], w: 1.8, d: 4.8, face: 'W' },
      { c: 'stairs', at: [38, 33.15], w: 1.8, d: 4.8, face: 'W' },
      ...OUTER.flatMap(([a, b]) => merlons(a, b)),
      ...towers((put) => [{ c: 'crate-small', at: put([8.6, 9]) } satisfies Item, { c: 'barrel', at: put([9.6, 4.4]), color: '#7a5233' } satisfies Item]),
      // Things left on the walls, to stop long lines.
      ...at([[20.6, 5], [39.4, 5.1]], { c: 'crate' }),
      ...at([[5, 16.6], [7.2, 27.6], [55, 17], [52.9, 28.4]], { c: 'crate' }),
      ...at([[7.2, 33], [52.8, 33]], { c: 'barrel', color: '#7a5233' }),
      { c: 'sandbags', at: [5.1, 23.4], face: 'E' },
      { c: 'sandbags', at: [54.9, 24.6], face: 'E' },
      // Roofs
      hay(12.4, 18.6),
      { c: 'crate', at: [14.6, 23] },
      { c: 'crate', at: [46.4, 18.4] },
      { c: 'crate-small', at: [47.4, 18.5] },
      hay(47.4, 25.4),
      // Over the gate: the winch.
      { c: 'generator', at: [30, 5.4], w: 2.8, d: 1.2, h: 1.2, color: '#6e4a2f' },
      { c: 'military-crate', at: [26, 9.6] },
      { c: 'locker', at: [34.6, 1.7], wall: true, color: '#6e4a2f' },
      { c: 'barrel', at: [34.8, 9.8], color: '#7a5233' },
      // Throne room
      { c: 'armchair', at: [32.6, 38.5], face: 'W', w: 1.1, d: 0.9, h: 1.7, color: '#8a1f2a' },
      { c: 'rug', at: [31.4, 38.5], face: 'E', w: 3, d: 1.6, color: '#8a1f2a' },
      ...at([[22, 33.6], [31, 33.6]], { c: 'column-round', w: 0.6, d: 0.6, color: STONE }),
      { c: 'bench', at: [26.5, 33.2], w: 2.4 },
      { c: 'bookshelf', at: [18.5, 33.4], wall: true },
      ...at([[33.3, 40.2], [33.3, 36.8]], { c: 'armour', face: 'W' }),
      { c: 'chest', at: [20.6, 45.4] },
      // Armoury
      { c: 'weapon-rack', at: [34.4, 39.4], wall: true },
      { c: 'helmet', at: [36.6, 45.6], z: 0.9 },
      ...at([[36.6, 38.6], [36.6, 41]], { c: 'metal-shelf', w: 2, color: '#6e4a2f' }),
      ...at([[41.6, 45], [40.4, 45.6]], { c: 'locker', wall: true, color: '#6e4a2f' }),
      { c: 'military-crate', at: [39, 41.6] },
      { c: 'military-crate', at: [39, 41.6], z: 0.55, color: '#5d6a45' },
      { c: 'workbench', at: [36.6, 45.6], wall: true },
    ],
    lights: ([[6, 6], [54, 6], [6, 42], [54, 42], [30, 6], [21, 39], [32, 39], [38, 40]] as P[]).map((p) => ({ at: p, lumens: 1900 })),
  };

  const KEEP: P[] = [[18, 32], [42, 32], [42, 46], [18, 46]];
  const tops: FloorSpec = {
    outline: [[18, 32, 24, 14]],
    walls: [...octagons('parapet'), { pts: KEEP, closed: true, kind: 'parapet', t: 0.4, h: 1.1 }],
    rooms: [
      { at: [6, 7], name: 'Alto del halcón', kind: 'terrace', floor: 'paving' },
      { at: [54, 7], name: 'Alto del vino', kind: 'terrace', floor: 'paving' },
      { at: [6, 41], name: 'Alto del cuervo', kind: 'terrace', floor: 'paving' },
      { at: [54, 41], name: 'Alto de la campana', kind: 'terrace', floor: 'paving' },
      { at: [30, 39], name: 'Azotea del homenaje', kind: 'terrace', floor: 'paving' },
    ],
    openings: [],
    items: [
      ...KEEP.flatMap((p, i) => merlons(p, KEEP[(i + 1) % 4]!)),
      // Only the four sides that are square to the plan.
      ...towers((put) => [0, 2, 4, 6].flatMap((i) => merlons(put(OCTAGON[i]!), put(OCTAGON[i + 1]!)))),
      ...towers((put) => [{ c: 'crate', at: put([7.6, 7.6]) } satisfies Item]),
      { c: 'column-round', at: [30, 38.6], w: 0.3, d: 0.3, h: 5.4, color: '#6e4a2f' },
      { c: 'kitchen-island', at: [31.1, 38.6], w: 2, d: 0.06, h: 1.2, z: 4, color: '#8a1f2a' },
      ...at([[24, 36], [35.6, 41.4]], { c: 'sandbags' }),
      ...at([[21.4, 41], [30, 41.4], [36, 37]], { c: 'crate' }),
      { c: 'crate-small', at: [22.4, 41.1] },
      { c: 'barrel', at: [27, 35], color: '#7a5233' },
      { c: 'military-crate', at: [32.6, 35] },
      { c: 'cannon', at: [39.4, 38.4], face: 'E' },
      { c: 'cannonballs', at: [39.4, 36.8] },
    ],
  };
  ground.items.push(...weeds(3301, ground.items, [
    [[9, 26, 16.4, 27], 6, ['tall-grass', 'fern', 'bush']],
    [[9, 15, 16.4, 16.4], 6, ['tall-grass', 'fern', 'bush']],
    [[44, 29, 51, 30], 6, ['tall-grass', 'fern', 'bush']],
    [[44, 13.6, 51, 15.2], 6, ['tall-grass', 'fern']],
    [[18.6, 25.6, 23, 30.4], 5],
    [[35.4, 15.6, 41.4, 16], 4, ['tall-grass']],
    [[35.4, 20.6, 41.4, 21.2], 4, ['tall-grass']],
    [[24.8, -6.4, 35.4, -5.6], 5],
  ], 1.1));
  const plan = buildPlan('commercial', ground, [{ name: 'Adarves', floor: walls }, { name: 'Almenas', floor: tops }], { wallHeight: 3.4, wallThickness: 0.2 });
  const stone = (edges: PlanContent['walls']['edges']) => edges.map((e) => (e.kind === 'parapet' || e.kind === 'stone-wall' ? { ...e, materialLeft: { id: 'ashlar' }, materialRight: { id: 'ashlar' } } : e));
  // Nothing covers the yard.
  return {
    ...plan,
    relief: [{ id: 'abrevadero', ring: Array.from({ length: 18 }, (_, i): Vec2 => [38.2 + Math.cos((i / 9) * Math.PI) * 2.7, 18.3 + Math.sin((i / 9) * Math.PI) * 2]), height: -0.55, bank: 0.9, water: 0.36 }],
    walls: { ...plan.walls, edges: stone(plan.walls.edges) },
    levels: plan.levels.map((l) => ({ ...l, walls: { ...l.walls, edges: stone(l.walls.edges) }, rooms: l.rooms.map((r) => (r.name === 'Vacío del patio' ? { ...r, hasCeiling: false } : r)) })),
  };
}
