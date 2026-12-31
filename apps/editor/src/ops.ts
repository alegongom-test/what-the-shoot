import {
  addArcWall, area, catalogById, catalogPlacement, constrainObjects, constrainOpenings, detectRooms, dist, furnitureObb, levelExists, mergeLevelView, levelView, newId, nodeMap, pointInRing, projectOnWall, removeWall, riverRing, roomAt, sagittaThrough, snapToNearestWall, stairRing, updateWall, wallKindInfo, wallLength, wallPoint, clampSagitta,
  type FurnitureItem, type Light, type LevelId, type Opening, type PlanContent, type Relief, type Vec2, type WallGraph, type WallKind,
} from '@wts/core';
import { liftRing, type GameMap, type Gate, type Lift, type Pickup, type Spawn, type Zone } from '@wts/maps';

/**
 * Everything the editor can do to a map, as functions from one map (or one floor of its plan) to
 * the next. No state and no screen here: the store keeps the history, the canvas draws.
 */
export type SelKind = 'wall' | 'node' | 'room' | 'furniture' | 'light' | 'opening' | 'relief' | 'spawns' | 'pickups' | 'zones' | 'lifts' | 'gates' | 'depot';
export type Sel = { kind: SelKind; id: string };
/** Things of the map itself, not of its plan. Lifts belong to every floor. */
export type SpotKind = 'spawns' | 'pickups' | 'zones' | 'lifts' | 'gates' | 'depot';
const SPOTS: readonly SelKind[] = ['spawns', 'pickups', 'zones', 'lifts', 'gates', 'depot'];
export const isSpot = (k: SelKind): k is SpotKind => SPOTS.includes(k);
interface Placed {
  id: string;
  p: Vec2;
  level?: LevelId;
}
/** The things of a kind there are. There's a single box of reinforcements, so it goes without an id of its own. */
export const spotsOf = (map: GameMap, kind: SpotKind): readonly Placed[] => (kind === 'depot' ? (map.depot ? [{ ...map.depot, id: 'depot' }] : []) : map[kind]);
export const spotOf = (map: GameMap, s: Sel): Placed | undefined => (isSpot(s.kind) ? spotsOf(map, s.kind).find((x) => x.id === s.id) : undefined);

const round = (v: number, k = 1000) => Math.round(v * k) / k;

/** Applies a change to one floor, keeping rooms, doors and furniture consistent. */
export function editFloor(map: GameMap, level: LevelId, fn: (c: PlanContent) => PlanContent): GameMap {
  const prev = levelView(map.plan, level);
  let next = fn(prev);
  if (next === prev) return map;
  if (next.walls !== prev.walls) {
    next = { ...next, openings: next.openings === prev.openings ? moveOpenings(prev, next.walls) : next.openings };
    next = { ...next, rooms: detectRooms(next.walls, prev.rooms) };
  }
  next = constrainObjects(prev, constrainOpenings(prev, next));
  return { ...map, gates: moveGates(map.gates, level, prev, next), plan: mergeLevelView(map.plan, level, next) };
}

/** Whether people walk through it. */
const isWay = (o: Opening) => o.kind !== 'window' && o.sillHeight < 0.36;
const centres = (c: PlanContent): Map<string, Vec2> => {
  const pos = nodeMap(c.walls);
  const edges = new Map(c.walls.edges.map((e) => [e.id, e]));
  return new Map(c.openings.filter(isWay).flatMap((o) => {
    const e = edges.get(o.edgeId);
    return e ? [[o.id, wallPoint(pos.get(e.a)!, pos.get(e.b)!, e.sagitta, o.offset)] as const] : [];
  }));
};
/** Doors to pay for go wherever the way they close goes, and away with it. */
function moveGates(gates: Gate[], level: LevelId, prev: PlanContent, next: PlanContent): Gate[] {
  if (!gates.some((g) => g.level === level) || (prev.walls === next.walls && prev.openings === next.openings)) return gates;
  const [was, now] = [centres(prev), centres(next)];
  return gates.flatMap((g) => {
    const id = g.level === level && [...was].filter(([, p]) => dist(p, g.p) < 0.3).sort((a, b) => dist(a[1], g.p) - dist(b[1], g.p))[0]?.[0];
    if (!id) return [g];
    const p = now.get(id);
    return p ? [{ ...g, p: [round(p[0]), round(p[1])] as Vec2 }] : [];
  });
}
/** The middle of the way through closest to a point, to put a door there. */
export function wayAt(c: PlanContent, p: Vec2, reach = 1): Vec2 | null {
  const best = [...centres(c).values()].filter((q) => dist(p, q) < reach).sort((a, b) => dist(a, p) - dist(b, p))[0];
  return best ? [round(best[0]), round(best[1])] : null;
}
/** One more door to pay for; those with the same name are paid together, so they cost the same. */
export function addGate(map: GameMap, level: LevelId, p: Vec2, name: string, price: number): { map: GameMap; sel: Sel } | null {
  if (map.gates.some((g) => g.level === level && dist(g.p, p) < 0.3)) return null;
  const id = newId();
  return { map: { ...map, gates: [...map.gates.map((g) => (g.name === name ? { ...g, price } : g)), { id, p, level, name, price }] }, sel: { kind: 'gates', id } };
}
export function patchGate(map: GameMap, id: string, p: { name?: string; price?: number }): GameMap {
  const g = map.gates.find((x) => x.id === id);
  if (!g) return map;
  const name = p.name ?? g.name;
  const price = p.price ?? map.gates.find((x) => x.id !== id && x.name === name)?.price ?? g.price;
  return { ...map, gates: map.gates.map((x) => (x.id === id ? { ...x, name, price } : x.name === name ? { ...x, price } : x)) };
}

/** Doors and windows after their walls change: they stay where they were, on whatever piece is there now. */
export function moveOpenings(prev: PlanContent, walls: WallGraph): Opening[] {
  const before = nodeMap(prev.walls);
  const after = nodeMap(walls);
  const old = new Map(prev.walls.edges.map((e) => [e.id, e]));
  const now = new Map(walls.edges.map((e) => [e.id, e]));
  const same = (id: string) => {
    const [o, n] = [old.get(id), now.get(id)];
    return !!o && !!n && o.a === n.a && o.b === n.b;
  };
  return prev.openings.flatMap((o) => {
    // The wall moved or bent as a whole: the opening goes with it.
    if (same(o.edgeId)) return [o];
    const e = old.get(o.edgeId);
    if (!e) return [];
    // It was split: look for the piece under the centre of the opening.
    const at = wallPoint(before.get(e.a)!, before.get(e.b)!, e.sagitta, o.offset);
    let best: { id: string; t: number; d: number } | null = null;
    for (const n of walls.edges) {
      const [a, b] = [after.get(n.a)!, after.get(n.b)!];
      const p = projectOnWall(at, a, b, n.sagitta);
      if (p.d < 0.05 && wallLength(a, b, n.sagitta) >= o.width && (!best || p.d < best.d)) best = { id: n.id, t: p.t, d: p.d };
    }
    return best ? [{ ...o, edgeId: best.id, offset: best.t }] : [];
  });
}

const TOL = 0.02;
const wallOptions = (c: PlanContent, kind: WallKind) => ({ thickness: wallKindInfo(kind).thickness ?? c.settings.wallThickness, tol: TOL, kind });

export const drawWall = (c: PlanContent, a: Vec2, b: Vec2, kind: WallKind, sagitta = 0): PlanContent => ({ ...c, walls: addArcWall(c.walls, a, b, sagitta, wallOptions(c, kind)).graph });

/** Four walls between two opposite corners. */
export function drawRect(c: PlanContent, p: Vec2, q: Vec2, kind: WallKind): PlanContent {
  if (Math.abs(p[0] - q[0]) < 0.2 || Math.abs(p[1] - q[1]) < 0.2) return c;
  const pts: Vec2[] = [p, [q[0], p[1]], q, [p[0], q[1]]];
  return pts.reduce((x, a, i) => drawWall(x, a, pts[(i + 1) % 4]!, kind), c);
}

export const setWallKind = (c: PlanContent, id: string, kind: WallKind): PlanContent => ({
  ...c,
  walls: updateWall(c.walls, id, { kind: kind === 'wall' ? undefined : kind, thickness: wallKindInfo(kind).thickness ?? c.settings.wallThickness, height: undefined }),
});

const ends = (c: PlanContent, id: string) => {
  const e = c.walls.edges.find((x) => x.id === id);
  const pos = nodeMap(c.walls);
  return e ? { e, a: pos.get(e.a)!, b: pos.get(e.b)! } : null;
};

/** Curves a wall; 0 makes it straight. */
export function bendWall(c: PlanContent, id: string, sagitta: number): PlanContent {
  const w = ends(c, id);
  if (!w) return c;
  const s = clampSagitta(w.a, w.b, sagitta);
  return { ...c, walls: updateWall(c.walls, id, { sagitta: s ? round(s) : undefined }) };
}
export function bendWallTo(c: PlanContent, id: string, p: Vec2): PlanContent {
  const w = ends(c, id);
  if (!w) return c;
  const s = sagittaThrough(w.a, w.b, p);
  return bendWall(c, id, Math.abs(s) < 0.08 ? 0 : s);
}

export const moveNodeTo = (c: PlanContent, id: string, p: Vec2): PlanContent => ({ ...c, walls: { ...c.walls, nodes: c.walls.nodes.map((n) => (n.id === id ? { ...n, p } : n)) } });

export function moveWallBy(c: PlanContent, id: string, [dx, dy]: Vec2): PlanContent {
  const w = ends(c, id);
  if (!w || (!dx && !dy)) return c;
  return { ...c, walls: { ...c.walls, nodes: c.walls.nodes.map((n) => (n.id === w.e.a || n.id === w.e.b ? { ...n, p: [n.p[0] + dx, n.p[1] + dy] as Vec2 } : n)) } };
}

/**
 * After dragging corners: corners dropped on another corner become one, and the ones dropped on a
 * wall join it. Without this the walls would only look connected and wouldn't enclose a room.
 */
export function weld(c: PlanContent): PlanContent {
  const nodes = c.walls.nodes;
  const to = new Map<string, string>();
  nodes.forEach((n, i) => {
    const twin = nodes.slice(0, i).find((m) => !to.has(m.id) && dist(m.p, n.p) <= TOL);
    if (twin) to.set(n.id, twin.id);
  });
  let edges = c.walls.edges;
  if (to.size) {
    const seen = new Set<string>();
    edges = edges
      .map((e) => ({ ...e, a: to.get(e.a) ?? e.a, b: to.get(e.b) ?? e.b }))
      .filter((e) => {
        const key = [e.a, e.b].sort().join() + round(Math.abs(e.sagitta ?? 0), 100);
        return e.a !== e.b && !seen.has(key) && seen.add(key);
      });
  }
  const left = nodes.filter((n) => !to.has(n.id));
  const pos = new Map(left.map((n) => [n.id, n.p]));
  let changed = to.size > 0;
  for (const n of left) {
    const e = edges.find((x) => {
      if (x.a === n.id || x.b === n.id) return false;
      const p = projectOnWall(n.p, pos.get(x.a)!, pos.get(x.b)!, x.sagitta);
      return p.d <= TOL && p.u > 1e-3 && p.u < 1 - 1e-3;
    });
    if (!e || e.sagitta) continue;
    changed = true;
    edges = edges.flatMap((x) => (x === e ? [{ ...e, b: n.id }, { ...e, id: newId('w_'), a: n.id }] : [x]));
  }
  return changed ? { ...c, walls: { nodes: left, edges } } : c;
}

export interface OpeningSize {
  width: number;
  height: number;
  sillHeight: number;
}
/** Kinds of opening offered by the editor. Anything with its sill low enough can be walked through. */
export const OPENINGS: { id: string; name: string; kind: Opening['kind']; size: OpeningSize }[] = [
  { id: 'door', name: 'Puerta', kind: 'door', size: { width: 0.95, height: 2.1, sillHeight: 0 } },
  { id: 'wide', name: 'Puerta doble', kind: 'door', size: { width: 1.8, height: 2.2, sillHeight: 0 } },
  { id: 'gate', name: 'Portón', kind: 'door', size: { width: 3.2, height: 2.4, sillHeight: 0 } },
  { id: 'window', name: 'Ventana', kind: 'window', size: { width: 1.4, height: 1.2, sillHeight: 0.95 } },
  { id: 'large', name: 'Ventanal', kind: 'window', size: { width: 2.4, height: 1.7, sillHeight: 0.5 } },
];

export function addOpening(c: PlanContent, edgeId: string, at: Vec2, kind: Opening['kind'], size: OpeningSize): { content: PlanContent; id: string } | null {
  const w = ends(c, edgeId);
  if (!w || wallLength(w.a, w.b, w.e.sagitta) < size.width + 0.1) return null;
  const o: Opening = { id: newId('o_'), edgeId, kind, offset: round(projectOnWall(at, w.a, w.b, w.e.sagitta).t, 20), ...size, height: Math.min(size.height, c.settings.wallHeight - 0.05 - size.sillHeight) };
  return { content: { ...c, openings: [...c.openings, o] }, id: o.id };
}

/** Top of the piece of furniture under a small object, so that it rests on it (0: the floor). */
export function restingHeight(c: PlanContent, f: Pick<FurnitureItem, 'position' | 'size' | 'rotationY'> & { id?: string }): number {
  let top = 0;
  const size = f.size.w * f.size.d;
  for (const s of c.furniture) {
    if (s.id === f.id || s.size.h < 0.12 || s.size.w * s.size.d < size * 0.9) continue;
    const item = catalogById(s.catalogId);
    // Rugs, trees, stairs and wall units aren't tables.
    if (!item || item.soft || item.toNextFloor || (item.solidFrac ?? 1) < 0.9) continue;
    const y = s.position[2] + s.size.h;
    if (y > 2.2 || y <= top) continue;
    if (pointInRing([f.position[0], f.position[1]], stairRing(s))) top = y;
  }
  return round(top);
}

/** A new piece of furniture at a point: against the wall if it hangs from one, on top of what's there. */
export function makeFurniture(c: PlanContent, catalogId: string, at: Vec2, rotationY = 0): FurnitureItem | null {
  const item = catalogById(catalogId);
  if (!item) return null;
  const { size, elevation } = catalogPlacement(item, c.settings.wallHeight);
  const snap = item.wallMounted ? snapToNearestWall(c, at, size.d) : null;
  const p = snap?.p ?? at;
  const f: FurnitureItem = { id: newId('f_'), catalogId, position: [round(p[0]), round(p[1]), elevation], rotationY: snap?.rotationY ?? rotationY, size, color: item.color, roomId: roomAt(c.rooms, p)?.id };
  if (!item.elevation && !item.wallMounted && !item.fullHeight && !item.toNextFloor) f.position[2] = restingHeight(c, f);
  return f;
}

export const addFurniture = (c: PlanContent, f: FurnitureItem): PlanContent => ({ ...c, furniture: [...c.furniture, f] });

/** Moves a piece; whatever rests on it goes along. */
export function moveFurniture(c: PlanContent, id: string, at: Vec2, rotationY?: number): PlanContent {
  const f = c.furniture.find((x) => x.id === id);
  if (!f) return c;
  const turn = (rotationY ?? f.rotationY) - f.rotationY;
  // Where the walls let it be: what it carries has to follow that, not the pointer.
  const alone = constrainObjects(c, { ...c, furniture: c.furniture.map((x) => (x === f ? { ...f, position: [at[0], at[1], f.position[2]], rotationY: f.rotationY + turn } : x)) });
  const got = alone.furniture.find((x) => x.id === id)!;
  if (got === f) return c;
  const to: Vec2 = [got.position[0], got.position[1]];
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const top = f.position[2] + f.size.h;
  const ring = stairRing(f);
  const riders = new Set(c.furniture.filter((x) => x.id !== id && x.position[2] >= Math.max(0.1, top - 0.02) && x.position[2] < top + 1.6 && pointInRing([x.position[0], x.position[1]], ring) && x.size.w * x.size.d <= f.size.w * f.size.d * 1.1).map((x) => x.id));
  return {
    ...c,
    furniture: c.furniture.map((x) => {
      if (x.id === id) return { ...x, position: [to[0], to[1], x.position[2]], rotationY: x.rotationY + turn };
      if (!riders.has(x.id)) return x;
      const [rx, ry] = [x.position[0] - f.position[0], x.position[1] - f.position[1]];
      return { ...x, position: [to[0] + rx * cos - ry * sin, to[1] + rx * sin + ry * cos, x.position[2]], rotationY: x.rotationY + turn };
    }),
  };
}

export function makeLight(c: PlanContent, at: Vec2): Light {
  const room = roomAt(c.rooms, at);
  return { id: newId('l_'), kind: 'ceiling', position: [at[0], at[1], (room?.ceilingHeight ?? c.settings.wallHeight) - 0.05], color: '#fff1d6', intensity: 1, lumens: 1000, on: true, roomId: room?.id };
}

/** The most hollows and mounds a plan may have. */
export const MOST_RELIEF = 40;
/** How the ground is about to change. `water`: how deep, or 0; `width`: of a river. */
export interface Ground {
  shape: 'area' | 'river';
  height: number;
  bank: number;
  water: number;
  width: number;
}
/** What the chosen points enclose, or the river that runs through them. */
export function reliefRing(points: Vec2[], g: Pick<Ground, 'shape' | 'width'>): Vec2[] | null {
  const pts = points.filter((p, i) => !i || dist(p, points[i - 1]!) > 0.05);
  if (g.shape === 'river') return pts.length > 1 ? riverRing(pts, g.width).map((p) => [round(p[0]), round(p[1])] as Vec2) : null;
  if (pts.length > 2 && dist(pts[0]!, pts.at(-1)!) < 0.05) pts.pop();
  return pts.length > 2 && area(pts) > 0.5 ? pts : null;
}
export function addRelief(c: PlanContent, points: Vec2[], g: Ground): { content: PlanContent; sel: Sel } | null {
  const ring = reliefRing(points, g);
  if (!ring || (c.relief?.length ?? 0) >= MOST_RELIEF) return null;
  const r: Relief = { id: newId('t_'), ring, height: g.height, bank: g.bank, ...(g.height < 0 && g.water > 0 ? { water: g.water } : {}) };
  return { content: { ...c, relief: [...(c.relief ?? []), r] }, sel: { kind: 'relief', id: r.id } };
}
/** Moves it whole, or only one of its corners. */
export const moveRelief = (c: PlanContent, id: string, by: Vec2, corner?: number): PlanContent => ({
  ...c,
  relief: c.relief?.map((r) => (r.id === id ? { ...r, ring: r.ring.map((p, i) => (corner === undefined || i === corner ? ([round(p[0] + by[0]), round(p[1] + by[1])] as Vec2) : p)) } : r)),
});
/** The one on top at a point: the smallest. */
export const reliefAt = (c: PlanContent, p: Vec2): Relief | undefined => c.relief?.filter((r) => pointInRing(p, r.ring)).sort((a, b) => area(a.ring) - area(b.ring))[0];

const patchIn = <T extends { id: string }>(list: T[], id: string, patch: Partial<T>) => list.map((x) => (x.id === id ? { ...x, ...patch } : x));

/** Changes the fields of the selected thing. */
export function patch(map: GameMap, level: LevelId, sel: Sel, p: Record<string, unknown>): GameMap {
  if (sel.kind === 'depot') return map.depot ? { ...map, depot: { ...map.depot, ...p } } : map;
  if (isSpot(sel.kind)) return { ...map, [sel.kind]: patchIn(map[sel.kind] as (Spawn | Pickup | Zone | Lift | Gate)[], sel.id, p) };
  return editFloor(map, level, (c) => {
    switch (sel.kind) {
      case 'wall':
        return { ...c, walls: updateWall(c.walls, sel.id, p) };
      case 'room':
        return { ...c, rooms: patchIn(c.rooms, sel.id, p) };
      case 'furniture':
        return { ...c, furniture: patchIn(c.furniture, sel.id, p) };
      case 'light':
        return { ...c, lights: patchIn(c.lights, sel.id, p) };
      case 'opening':
        return { ...c, openings: patchIn(c.openings, sel.id, p) };
      case 'relief':
        return { ...c, relief: patchIn(c.relief ?? [], sel.id, p) };
      default:
        return c;
    }
  });
}

export function remove(map: GameMap, level: LevelId, sel: Sel): GameMap {
  if (sel.kind === 'depot') return { ...map, depot: null };
  if (isSpot(sel.kind)) return { ...map, [sel.kind]: (map[sel.kind] as { id: string }[]).filter((x) => x.id !== sel.id) };
  const without = <T extends { id: string }>(l: T[]) => l.filter((x) => x.id !== sel.id);
  return editFloor(map, level, (c) => {
    switch (sel.kind) {
      case 'wall':
        return { ...c, walls: removeWall(c.walls, sel.id) };
      case 'node':
        return { ...c, walls: c.walls.edges.filter((e) => e.a === sel.id || e.b === sel.id).reduce((g, e) => removeWall(g, e.id), c.walls) };
      case 'furniture':
        return { ...c, furniture: without(c.furniture) };
      case 'light':
        return { ...c, lights: without(c.lights) };
      case 'opening':
        return { ...c, openings: without(c.openings) };
      case 'relief':
        return { ...c, relief: without(c.relief ?? []) };
      default:
        return c;
    }
  });
}

export function duplicate(map: GameMap, level: LevelId, sel: Sel): { map: GameMap; sel: Sel } | null {
  const id = newId();
  // There's one box, and a door closes one way.
  if (sel.kind === 'gates' || sel.kind === 'depot') return null;
  if (isSpot(sel.kind)) {
    const s = map[sel.kind].find((x) => x.id === sel.id);
    return s ? { map: { ...map, [sel.kind]: [...map[sel.kind], { ...s, id, p: [s.p[0] + (sel.kind === 'lifts' ? 3 : 0.8), s.p[1]] }] }, sel: { ...sel, id } } : null;
  }
  if (sel.kind === 'relief') {
    const next = editFloor(map, level, (c) => {
      const r = c.relief?.find((x) => x.id === sel.id);
      return r && c.relief!.length < MOST_RELIEF ? moveRelief({ ...c, relief: [...c.relief!, { ...r, id }] }, id, [1, 1]) : c;
    });
    return next === map ? null : { map: next, sel: { ...sel, id } };
  }
  if (sel.kind !== 'furniture' && sel.kind !== 'light') return null;
  const key = sel.kind === 'furniture' ? 'furniture' : 'lights';
  const next = editFloor(map, level, (c) => {
    const x = c[key].find((y) => y.id === sel.id);
    if (!x) return c;
    // Next to the original, along its width.
    const w = 'size' in x ? x.size.w + 0.02 : 1.5;
    const r = 'rotationY' in x ? x.rotationY : 0;
    return { ...c, [key]: [...c[key], { ...x, id, position: [x.position[0] + Math.cos(r) * w, x.position[1] + Math.sin(r) * w, x.position[2]] }] };
  });
  return next === map ? null : { map: next, sel: { ...sel, id } };
}

export function addSpot(map: GameMap, level: LevelId, kind: Exclude<SpotKind, 'lifts' | 'gates' | 'depot'>, p: Vec2, extra: Partial<Spawn & Pickup & Zone>): { map: GameMap; sel: Sel } {
  const id = newId();
  const base = { id, p, level };
  const made = kind === 'spawns' ? { ...base, yaw: extra.yaw ?? 0, ...(extra.team ? { team: extra.team } : {}) } : kind === 'zones' ? { ...base, r: extra.r ?? 2 } : { ...base, kind: extra.kind ?? 'health', ...(extra.weapon ? { weapon: extra.weapon } : {}) };
  return { map: { ...map, [kind]: [...map[kind], made] }, sel: { kind, id } };
}

/** A lift at a point: against the closest wall, on the side the pointer is, with its doors towards it. */
export function makeLift(c: PlanContent, at: Vec2, rot = 0, size: Partial<Lift> = {}): Lift {
  const l: Lift = { id: newId(), p: at, rot, w: 2, d: 2, speed: 2.5, ...size };
  const pos = nodeMap(c.walls);
  const best = c.walls.edges
    .filter((e) => !e.sagitta)
    .map((e) => ({ e, a: pos.get(e.a)!, b: pos.get(e.b)!, ...projectOnWall(at, pos.get(e.a)!, pos.get(e.b)!) }))
    .sort((x, y) => x.d - y.d)[0];
  if (!best || best.d > 2.5 || best.d < 0.02) return l;
  const { a, b, t, e } = best;
  const len = dist(a, b);
  const on: Vec2 = [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len];
  let n: Vec2 = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  if ((at[0] - on[0]) * n[0] + (at[1] - on[1]) * n[1] < 0) n = [-n[0], -n[1]];
  const out = e.thickness / 2 + l.d / 2;
  return { ...l, p: [round(on[0] + n[0] * out), round(on[1] + n[1] * out)], rot: Math.atan2(-n[0], n[1]) };
}
/** Opens a way through the wall in front of a lift, on the floors that don't have one. */
export function openForLift(map: GameMap, l: Lift): GameMap {
  const door: Vec2 = [l.p[0] + (Math.sin(l.rot) * l.d) / 2, l.p[1] - (Math.cos(l.rot) * l.d) / 2];
  const size = OPENINGS.find((o) => o.id === 'wide')!;
  return [null, ...map.plan.levels.map((x) => x.id)].reduce<GameMap>((m, level) => {
    const c = levelView(m.plan, level);
    const pos = nodeMap(c.walls);
    const near = c.walls.edges.map((e) => ({ e, ...projectOnWall(door, pos.get(e.a)!, pos.get(e.b)!, e.sagitta) })).sort((a, b) => a.d - b.d)[0];
    if (!near || near.d > 0.6) return m;
    if (c.openings.some((o) => o.edgeId === near.e.id && o.kind === 'door' && Math.abs(o.offset - near.t) < o.width / 2)) return m;
    // Windows there give way.
    const clear = { ...c, openings: c.openings.filter((o) => o.edgeId !== near.e.id || Math.abs(o.offset - near.t) > (o.width + size.size.width) / 2) };
    return editFloor(m, level, () => addOpening(clear, near.e.id, door, size.kind, size.size)?.content ?? c);
  }, map);
}
export function addLift(map: GameMap, l: Lift): { map: GameMap; sel: Sel } {
  return { map: openForLift({ ...map, lifts: [...map.lifts, l] }, l), sel: { kind: 'lifts', id: l.id } };
}
export const inLift = (l: Lift, p: Vec2) => pointInRing(p, liftRing(l));

/** Drops the spots of floors that no longer exist. */
export function pruneSpots(map: GameMap): GameMap {
  const ok = (s: { level: string | null }) => levelExists(map.plan, s.level);
  return { ...map, spawns: map.spawns.filter(ok), pickups: map.pickups.filter(ok), zones: map.zones.filter(ok), gates: map.gates.filter(ok), depot: map.depot && ok(map.depot) ? map.depot : null };
}

export function exists(map: GameMap, level: LevelId, sel: Sel): boolean {
  if (sel.kind === 'lifts') return map.lifts.some((x) => x.id === sel.id);
  if (isSpot(sel.kind)) return spotOf(map, sel)?.level === level;
  const c = levelView(map.plan, level);
  const list = { wall: c.walls.edges, node: c.walls.nodes, room: c.rooms, furniture: c.furniture, light: c.lights, opening: c.openings, relief: c.relief ?? [] }[sel.kind as 'wall'];
  return list.some((x) => x.id === sel.id);
}

/** Does a circle around `p` touch the piece? Used to pick it on the plan. */
export function inFurniture(f: FurnitureItem, p: Vec2, margin = 0): boolean {
  const o = furnitureObb(f);
  const [dx, dy] = [p[0] - o.c[0], p[1] - o.c[1]];
  const [cos, sin] = [Math.cos(o.rot), Math.sin(o.rot)];
  return Math.abs(dx * cos + dy * sin) <= o.hw + margin && Math.abs(-dx * sin + dy * cos) <= o.hd + margin;
}
