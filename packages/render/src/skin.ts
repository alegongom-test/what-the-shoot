import { z } from 'zod';

/**
 * What a character wears: for each piece of the body, a model (mesh) and a paint job (pattern,
 * colours, scale and finish). Plain data without graphics, so it can be saved, shared as text or
 * sent to a server.
 */
export type Side = 'L' | 'R';

/** Models per kind of piece; the first one is the default. */
export const PIECE_KINDS = {
  head: { name: 'Cabeza', models: { face: 'Descubierta', balaclava: 'Pasamontañas', respirator: 'Máscara de gas', skull: 'Máscara rígida' } },
  headgear: { name: 'Casco', models: { helmet: 'Casco táctico', none: 'Nada', cap: 'Gorra', beret: 'Boina', full: 'Casco integral', bucket: 'Sombrero de ala' } },
  torso: { name: 'Torso', models: { vest: 'Chaleco táctico', shirt: 'Camiseta', jacket: 'Cazadora', armor: 'Coraza' } },
  back: { name: 'Espalda', models: { none: 'Nada', pack: 'Mochila', radio: 'Radio' } },
  hips: { name: 'Cintura', models: { pouches: 'Cinturón con bolsas', belt: 'Cinturón', plates: 'Faldón blindado' } },
  arm: { name: 'Brazo', models: { sleeve: 'Manga', short: 'Manga corta', pad: 'Hombrera' } },
  forearm: { name: 'Antebrazo', models: { sleeve: 'Manga', bare: 'Descubierto', bracer: 'Brazal' } },
  hand: { name: 'Mano', models: { glove: 'Guante', fingerless: 'Guante sin dedos', bare: 'Descubierta' } },
  thigh: { name: 'Muslo', models: { trousers: 'Pantalón', holster: 'Pantalón con funda', plate: 'Placa' } },
  shin: { name: 'Pierna', models: { kneepad: 'Rodillera', trousers: 'Pantalón', shorts: 'Pantalón corto', greave: 'Espinillera' } },
  foot: { name: 'Pie', models: { boot: 'Bota', trainer: 'Zapatilla' } },
} as const;
export type PieceKind = keyof typeof PIECE_KINDS;

const SIDED = ['arm', 'forearm', 'hand', 'thigh', 'shin', 'foot'] as const;
type Sided = (typeof SIDED)[number];
export type PieceId = Exclude<PieceKind, Sided> | `${Sided}${Side}`;

export const PIECES: PieceId[] = [
  'headgear', 'head', 'torso', 'back', 'armL', 'armR', 'forearmL', 'forearmR', 'handL', 'handR', 'hips', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR',
];
export const sideOf = (p: PieceId): Side | null => ((SIDED as readonly string[]).includes(p.slice(0, -1)) ? (p.slice(-1) as Side) : null);
export const kindOf = (p: PieceId): PieceKind => (sideOf(p) ? p.slice(0, -1) : p) as PieceKind;
/** The same piece on the other side, if it has one. */
export const twinOf = (p: PieceId): PieceId | null => {
  const s = sideOf(p);
  return s ? (`${kindOf(p)}${s === 'L' ? 'R' : 'L'}` as PieceId) : null;
};
export const pieceName = (p: PieceId): string => {
  const s = sideOf(p);
  const k = PIECE_KINDS[kindOf(p)];
  if (!s) return k.name;
  const end = ['hand', 'shin'].includes(kindOf(p)) ? 'a' : 'o';
  return `${k.name} ${s === 'L' ? 'izquierd' : 'derech'}${end}`;
};

/** `colors`: how many of the four colours the pattern uses. */
export const PATTERNS = {
  solid: { name: 'Liso', colors: 1 },
  woodland: { name: 'Bosque', colors: 4 },
  digital: { name: 'Pixelado', colors: 4 },
  desert: { name: 'Desierto', colors: 3 },
  tiger: { name: 'Tigre', colors: 3 },
  splinter: { name: 'Astillas', colors: 4 },
  urban: { name: 'Urbano', colors: 4 },
  hex: { name: 'Hexágonos', colors: 3 },
  leopard: { name: 'Leopardo', colors: 3 },
  stripes: { name: 'Rayas', colors: 2 },
  checks: { name: 'Cuadros', colors: 2 },
  carbon: { name: 'Carbono', colors: 2 },
} as const;
export type PatternId = keyof typeof PATTERNS;

export const FINISHES = { matte: 'Mate', satin: 'Satinado', metal: 'Metalizado' } as const;
export type FinishId = keyof typeof FINISHES;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const keys = <T extends object>(o: T) => Object.keys(o) as [Extract<keyof T, string>, ...Extract<keyof T, string>[]];

export const Paint = z.object({
  pattern: z.enum(keys(PATTERNS)),
  colors: z.tuple([hex, hex, hex, hex]),
  /** Pattern size multiplier. */
  scale: z.number().min(0.3).max(3).default(1),
  finish: z.enum(keys(FINISHES)).default('matte'),
});
export type Paint = z.infer<typeof Paint>;

export const PieceSkin = Paint.extend({ model: z.string() });
export type PieceSkin = z.infer<typeof PieceSkin>;

export const CharacterSkin = z.object({
  name: z.string().max(40).default('Personaje'),
  skinTone: hex,
  pieces: z.object(Object.fromEntries(PIECES.map((p) => [p, PieceSkin])) as Record<PieceId, typeof PieceSkin>),
  /** Paint for the weapons; null: their own colours. */
  weapon: Paint.nullable().default(null),
});
export type CharacterSkin = z.infer<typeof CharacterSkin>;

export const SKIN_TONES = ['#f1c9a5', '#dba67c', '#b9825a', '#8d5a3a', '#5e3a26'];

type Colors = Paint['colors'];
/** Ready-made colour sets, to start from. */
export const PALETTES: { name: string; colors: Colors }[] = [
  { name: 'Bosque', colors: ['#5b6239', '#3a4527', '#6d5537', '#23251c'] },
  { name: 'Desierto', colors: ['#c9ad82', '#a58557', '#7d6243', '#e0cda8'] },
  { name: 'Ciudad', colors: ['#8b9197', '#5d646b', '#363b40', '#c3c8cc'] },
  { name: 'Nieve', colors: ['#eef1f3', '#c3cbd1', '#97a2ab', '#6b767f'] },
  { name: 'Noche', colors: ['#22262d', '#14171c', '#333a45', '#0b0d10'] },
  { name: 'Marina', colors: ['#33506e', '#1f334a', '#5d7d99', '#121e2c'] },
  { name: 'Neón', colors: ['#1a1b26', '#ff2e88', '#19e3d2', '#f8e71c'] },
  { name: 'Lava', colors: ['#2a1512', '#d5401b', '#f39a1f', '#5f1f15'] },
];
const pal = (n: string) => PALETTES.find((p) => p.name === n)!.colors;

const paint = (pattern: PatternId, colors: Colors, scale = 1, finish: FinishId = 'matte'): Paint => ({ pattern, colors: [...colors], scale, finish });
const plain = (c: string, finish: FinishId = 'matte') => paint('solid', [c, c, c, c], 1, finish);

interface Recipe {
  name: string;
  tone: string;
  cloth: Paint;
  gear: Paint;
  boots: Paint;
  gloves: Paint;
  hair?: string;
  models?: Partial<Record<PieceKind, string>>;
  extra?: Partial<Record<PieceId, Partial<PieceSkin>>>;
}

const defaultModel = (k: PieceKind) => Object.keys(PIECE_KINDS[k].models)[0]!;

function make(r: Recipe): CharacterSkin {
  const base: Record<PieceKind, Paint> = {
    head: plain(r.hair ?? '#3a2a1e'),
    headgear: r.gear, torso: r.gear, back: r.gear, hips: r.gear,
    arm: r.cloth, forearm: r.cloth, hand: r.gloves, thigh: r.cloth, shin: r.cloth, foot: r.boots,
  };
  const pieces = Object.fromEntries(
    PIECES.map((p) => {
      const k = kindOf(p);
      return [p, { ...structuredClone(base[k]), model: r.models?.[k] ?? defaultModel(k), ...r.extra?.[p] }];
    }),
  ) as Record<PieceId, PieceSkin>;
  return { name: r.name, skinTone: r.tone, pieces, weapon: null };
}

const T = SKIN_TONES as [string, string, string, string, string];
export const PRESETS: CharacterSkin[] = [
  make({
    name: 'Guarda forestal', tone: T[1], cloth: paint('woodland', pal('Bosque')), gear: plain('#4a4f35'), boots: plain('#3b2d20', 'satin'), gloves: plain('#2d2f26'),
    models: { back: 'pack' },
  }),
  make({
    name: 'Tormenta de arena', tone: T[2], cloth: paint('desert', pal('Desierto')), gear: plain('#a08a63'), boots: plain('#8a6b45'), gloves: plain('#5f4c33'),
    models: { head: 'balaclava', headgear: 'cap', shin: 'trousers' }, extra: { head: plain('#c2a77c') },
  }),
  make({
    name: 'Asfalto', tone: T[0], cloth: paint('digital', pal('Ciudad')), gear: plain('#2f3439'), boots: plain('#1c1e20', 'satin'), gloves: plain('#1c1e20'),
    models: { arm: 'pad' },
  }),
  make({
    name: 'Ventisca', tone: T[0], cloth: paint('splinter', pal('Nieve')), gear: plain('#dfe5e9'), boots: plain('#7c868e'), gloves: plain('#5a646c'),
    models: { head: 'balaclava', torso: 'jacket', back: 'radio' }, extra: { head: plain('#eef1f3') },
  }),
  make({
    name: 'Medianoche', tone: T[3], cloth: paint('hex', pal('Noche')), gear: paint('carbon', ['#1b1f25', '#2b313a', '#0b0d10', '#0b0d10'], 1, 'satin'), boots: plain('#0f1114', 'satin'),
    gloves: plain('#0f1114'), models: { headgear: 'full', torso: 'armor', forearm: 'bracer', shin: 'greave' },
  }),
  make({
    name: 'Neón', tone: T[1], cloth: paint('stripes', pal('Neón'), 0.7, 'satin'), gear: plain('#19e3d2', 'metal'), boots: plain('#f8e71c'), gloves: plain('#ff2e88'), hair: '#ff2e88',
    models: { headgear: 'none', torso: 'armor', foot: 'trainer', arm: 'pad', thigh: 'plate' },
  }),
  make({
    name: 'Domingo', tone: T[4], cloth: plain('#3f5f8a'), gear: paint('checks', ['#c33d32', '#8e2b23', '#c33d32', '#8e2b23']), boots: plain('#e8e6df'), gloves: plain('#333333'),
    models: { headgear: 'cap', torso: 'shirt', arm: 'short', forearm: 'bare', hand: 'bare', hips: 'belt', shin: 'trousers', foot: 'trainer' },
  }),
  make({
    name: 'Marina', tone: T[2], cloth: paint('tiger', pal('Marina')), gear: plain('#1f334a'), boots: plain('#1a1d22', 'satin'), gloves: plain('#20262e'),
    models: { headgear: 'beret', thigh: 'holster' },
  }),
];
export const DEFAULT_SKIN = PRESETS[0]!;

export const TEAM_COLORS = { a: '#2f7de1', b: '#e0402f' } as const;

/** The same outfit with the team's colour where it's best seen. */
export function teamSkin(s: CharacterSkin, team: 'a' | 'b'): CharacterSkin {
  const pieces = structuredClone(s.pieces);
  for (const p of ['headgear', 'torso', 'back', 'armL', 'armR'] as const) pieces[p] = { ...plain(TEAM_COLORS[team]), model: pieces[p].model };
  if (pieces.headgear.model === 'none') pieces.headgear.model = 'cap';
  return { ...s, pieces };
}

/** Models that leave skin in sight, and what covers it. The face isn't one of them. */
const COVERED: Partial<Record<PieceKind, Record<string, string>>> = {
  arm: { short: 'sleeve' },
  forearm: { bare: 'sleeve' },
  hand: { bare: 'glove', fingerless: 'glove' },
  shin: { shorts: 'trousers' },
};
/**
 * The same paint job on everything. `cloth`: only on the clothes, leaving the head, gloves and boots
 * as they are; `body`: from head to toe, covering bare arms, hands and legs. An uncovered face keeps
 * its hair.
 */
export function paintAll(s: CharacterSkin, { pattern, colors, scale, finish }: Paint, what: 'cloth' | 'body'): CharacterSkin {
  const pieces = structuredClone(s.pieces);
  for (const p of PIECES) {
    const k = kindOf(p);
    const own = pieces[p];
    if (what === 'cloth' ? k === 'head' || k === 'hand' || k === 'foot' : k === 'head' && own.model === 'face') continue;
    const model = what === 'body' ? (COVERED[k]?.[own.model] ?? own.model) : own.model;
    pieces[p] = { pattern, colors: [...colors], scale, finish, model };
  }
  return { ...s, pieces };
}

/** Random mix of models, patterns and palettes. */
export function randomSkin(rnd: () => number = Math.random): CharacterSkin {
  const pick = <V>(a: readonly V[]) => a[Math.floor(rnd() * a.length)]!;
  const patterns = Object.keys(PATTERNS) as PatternId[];
  const p = pick(PALETTES).colors;
  const q = rnd() < 0.7 ? p : pick(PALETTES).colors;
  const cloth = paint(pick(patterns), p, 0.7 + rnd() * 0.8);
  const gear = rnd() < 0.6 ? plain(q[1], pick(['matte', 'satin'] as const)) : paint(pick(patterns), q, 0.8);
  const models = Object.fromEntries((Object.keys(PIECE_KINDS) as PieceKind[]).map((k) => [k, pick(Object.keys(PIECE_KINDS[k].models))]));
  const hair = pick(['#1d1713', '#3a2a1e', '#7a4d28', '#c49a5a', '#8c8c8c', p[1]]);
  return make({ name: 'Al azar', tone: pick(SKIN_TONES), cloth, gear, boots: plain(q[2]), gloves: plain(p[2]), hair, models });
}

/** Reads a skin from storage or a file; null if it isn't one. */
export function parseSkin(data: unknown): CharacterSkin | null {
  const r = CharacterSkin.safeParse(data);
  if (!r.success) return null;
  // Models from another version fall back to the default one.
  for (const p of PIECES) {
    const s = r.data.pieces[p];
    if (!Object.hasOwn(PIECE_KINDS[kindOf(p)].models, s.model)) s.model = defaultModel(kindOf(p));
  }
  return r.data;
}
