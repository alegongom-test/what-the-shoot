import { catalogById } from './catalog';
import { furnitureObb, type Obb } from './collision';
import { listLevels, type LevelId, levelView } from './levels';
import { area, pointInRing } from './geometry';
import { isOutdoor, type FurnitureItem, type PlanContent, type Ring, type Room, type Vec2 } from './schema';

/**
 * Staircases between floors. A staircase placed on a floor leads to the floor above: it opens a
 * stairwell in that floor's slab (and in the ceiling of its own floor). A straight flight rises
 * towards the item's back (local +y in plan); spiral stairs are walked with a button.
 */
export const isStair = (f: Pick<FurnitureItem, 'catalogId'>) => !!catalogById(f.catalogId)?.toNextFloor;
/** Straight flights can be walked up and down (a ramp under the steps). */
export const isStraightStair = (f: Pick<FurnitureItem, 'catalogId'>) => f.catalogId === 'stairs' || f.catalogId === 'ramp';
export const stairsOf = (c: Pick<PlanContent, 'furniture'>) => c.furniture.filter(isStair);

/** Plan direction a staircase climbs towards (its back). */
export const stairUp = (f: Pick<FurnitureItem, 'rotationY'>): Vec2 => [-Math.sin(f.rotationY), Math.cos(f.rotationY)];

/**
 * Corners of an oriented box, counter-clockwise: front-left, front-right, back-right, back-left
 * (front = local -y, the foot of a staircase; back = local +y, its top).
 */
export function obbCorners(o: Obb): Ring {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const at = (x: number, y: number): Vec2 => [o.c[0] + x * c - y * s, o.c[1] + x * s + y * c];
  return [at(-o.hw, -o.hd), at(o.hw, -o.hd), at(o.hw, o.hd), at(-o.hw, o.hd)];
}

export const stairRing = (f: Pick<FurnitureItem, 'position' | 'size' | 'rotationY'>) => obbCorners(furnitureObb(f));

/** Outlines without a floor: on a floor itself, and on the one above (they open its ceilings). */
export interface LevelVoids {
  own: Ring[];
  above: Ring[];
}
export function levelVoids(doc: PlanContent, id: LevelId): LevelVoids {
  const levels = listLevels(doc);
  const i = levels.findIndex((l) => l.id === id);
  // The ground is always there.
  const on = (k: number) => (k > 0 && levels[k] ? levelView(doc, levels[k].id).rooms.filter((r) => r.kind === 'void').map((r) => r.polygon) : []);
  return { own: on(i), above: on(i + 1) };
}
/** Nothing above: a room outside, or a void in the floor of one. */
export function openAbove(c: Pick<PlanContent, 'rooms'>, r: Room): boolean {
  if (r.hasCeiling === false || isOutdoor(r)) return true;
  if (r.kind !== 'void') return false;
  const around = c.rooms.filter((o) => o !== r && r.polygon.every((p) => pointInRing(p, o.polygon) || onRing(p, o.polygon)));
  const size = (o: Room) => area(o.polygon);
  const own = around.sort((a, b) => size(a) - size(b))[0];
  return !!own && isOutdoor(own);
}
const onRing = (p: Vec2, ring: Ring) => ring.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01);
/** A room with a ceiling of its own, lower than the floor's: what's above doesn't open it. */
export const isLow = (c: Pick<PlanContent, 'settings'>, r: Pick<Room, 'ceilingHeight'>) => !!r.ceilingHeight && r.ceilingHeight < c.settings.wallHeight - 0.2;

export interface LevelStairs {
  /** Staircases of the floor below, which arrive on this floor through a stairwell in its slab. */
  arriving: FurnitureItem[];
  /** Staircases of this floor that lead to the floor above (they cut this floor's ceiling). */
  leaving: FurnitureItem[];
}

export function levelStairs(doc: PlanContent, id: LevelId): LevelStairs {
  const levels = listLevels(doc);
  const i = levels.findIndex((l) => l.id === id);
  if (i < 0) return { arriving: [], leaving: [] };
  const below = levels[i - 1];
  return {
    arriving: below ? stairsOf(levelView(doc, below.id)) : [],
    leaving: levels[i + 1] ? stairsOf(levelView(doc, id)) : [],
  };
}
