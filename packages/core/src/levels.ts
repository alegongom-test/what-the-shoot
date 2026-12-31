import { footprintToWalls, newId } from './wallGraph';
import { detectRooms } from './rooms';
import { groundOf, settle } from './relief';
import type { Level, PlanContent } from './schema';

/**
 * Multiple floors. The ground floor lives in the plan content itself; upper floors in
 * `content.levels`. Editors work on a *level view*: a PlanContent whose geometry fields are those
 * of one floor, so every tool, collision and builder works unchanged on any floor.
 * `null` is the ground floor's id.
 */
export type LevelId = string | null;

/** Fields that belong to a floor (the rest — settings, custom models… — are shared). */
const LEVEL_FIELDS = ['footprint', 'walls', 'rooms', 'openings', 'furniture', 'lights', 'backgroundImage'] as const;
type LevelData = Pick<PlanContent, (typeof LEVEL_FIELDS)[number]>;

/** Thickness of the slab between floors, metres. */
export const SLAB_THICKNESS = 0.3;
export const GROUND_LEVEL_NAME = 'Planta baja';

/** Floor-to-floor height. */
export const levelHeight = (c: PlanContent) => c.settings.wallHeight + SLAB_THICKNESS;

export interface LevelInfo {
  id: LevelId;
  name: string;
  index: number;
  /** Height of this floor's finished floor above the ground floor, metres. */
  elevation: number;
}

export function listLevels(c: PlanContent): LevelInfo[] {
  const h = levelHeight(c);
  return [
    { id: null, name: GROUND_LEVEL_NAME, index: 0, elevation: 0 },
    ...(c.levels ?? []).map((l, i) => ({ id: l.id, name: l.name, index: i + 1, elevation: (i + 1) * h })),
  ];
}

export const levelIndex = (c: PlanContent, id: LevelId) => (id === null ? 0 : (c.levels ?? []).findIndex((l) => l.id === id) + 1);
export const levelExists = (c: PlanContent, id: LevelId) => id === null || (c.levels ?? []).some((l) => l.id === id);
export const levelElevation = (c: PlanContent, id: LevelId) => Math.max(0, levelIndex(c, id)) * levelHeight(c);

function pick(src: LevelData): LevelData {
  return {
    footprint: src.footprint,
    walls: src.walls,
    rooms: src.rooms,
    openings: src.openings,
    furniture: src.furniture,
    lights: src.lights,
    backgroundImage: src.backgroundImage,
  };
}

/**
 * The plan as seen when editing one floor. Upper floors have no entrance or walk start of their
 * own (those belong to the ground floor and are kept when the view is merged back).
 * Unknown ids fall back to the ground floor.
 */
export function levelView(c: PlanContent, id: LevelId): PlanContent {
  if (id === null) return c;
  const l = (c.levels ?? []).find((x) => x.id === id);
  if (!l) return c;
  return { ...c, ...pick(l), relief: undefined, entrance: undefined, startPoint: undefined };
}

/** Write an edited level view back into the full plan. */
export function mergeLevelView(full: PlanContent, id: LevelId, view: PlanContent): PlanContent {
  if (id === null || !(full.levels ?? []).some((l) => l.id === id)) return { ...view, levels: full.levels };
  return {
    ...full,
    propertyType: view.propertyType,
    settings: view.settings,
    customModels: view.customModels,
    ...(view.photos ? { photos: view.photos } : {}),
    levels: full.levels.map((l) => (l.id === id ? { ...l, ...pick(view) } : l)),
  };
}

/**
 * Add a floor on top. With `copyBelow`, the new floor starts with the outline of the floor
 * below: its footprint and perimeter walls (or, without a footprint, a copy of its walls).
 */
export function addLevel(c: PlanContent, opts: { name?: string; copyBelow?: boolean } = {}): { content: PlanContent; id: string } {
  const levels = c.levels ?? [];
  const below: LevelData = levels.length ? levels[levels.length - 1]! : c;
  const id = newId('lv_');
  let level: Level = {
    id,
    name: opts.name ?? `Planta ${levels.length + 1}`,
    footprint: [],
    walls: { nodes: [], edges: [] },
    rooms: [],
    openings: [],
    furniture: [],
    lights: [],
  };
  if (opts.copyBelow) {
    if (below.footprint.length) {
      const walls = footprintToWalls(below.footprint, { nodes: [], edges: [] }, { thickness: c.settings.wallThickness });
      level = { ...level, footprint: below.footprint, walls };
    } else if (below.walls.edges.length) {
      level = { ...level, walls: copyWalls(below.walls) };
    }
    level = { ...level, rooms: detectRooms(level.walls) };
  }
  return { content: { ...c, levels: [...levels, level] }, id };
}

/** Same graph with fresh ids (ids must be unique across floors for exports and selections). */
function copyWalls(g: PlanContent['walls']): PlanContent['walls'] {
  const ids = new Map(g.nodes.map((n) => [n.id, newId('n_')]));
  return {
    nodes: g.nodes.map((n) => ({ ...n, id: ids.get(n.id)! })),
    edges: g.edges.map((e) => ({ ...e, id: newId('w_'), a: ids.get(e.a)!, b: ids.get(e.b)! })),
  };
}

export const removeLevel = (c: PlanContent, id: string): PlanContent => ({ ...c, levels: (c.levels ?? []).filter((l) => l.id !== id) });
export const renameLevel = (c: PlanContent, id: string, name: string): PlanContent => ({
  ...c,
  levels: (c.levels ?? []).map((l) => (l.id === id ? { ...l, name } : l)),
});

/** Every floor as a level view with its elevation (ground first), and what's on the ground at the height of the ground. */
export function allLevelViews(c: PlanContent): { info: LevelInfo; content: PlanContent }[] {
  const ground = groundOf(c);
  return listLevels(c).map((info) => {
    const content = levelView(c, info.id);
    return { info, content: ground && info.id === null ? { ...content, furniture: content.furniture.map((f) => settle(f, ground)) } : content };
  });
}
