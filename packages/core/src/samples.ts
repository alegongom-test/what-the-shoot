import { catalogById, catalogPlacement } from './catalog';
import { snapToNearestWall } from './collision';
import { addShape } from './footprint';
import { projectOnWall, sagittaThrough, wallLength, wallPoint } from './curves';
import { area, centroid, interiorPoint, pointInRing, rectRing } from './geometry';
import { detectRooms, roomAt } from './rooms';
import {
  DEFAULT_SETTINGS,
  emptyPlanContent,
  ENTRANCE_DOOR,
  isOutdoor,
  STANDARD_DOOR_HEIGHT,
  wallKindInfo,
  type FurnitureItem,
  type Level,
  type Light,
  type MultiPolygon,
  type Opening,
  type PlanContent,
  type PlanSettings,
  type PropertyType,
  type Room,
  type RoomKind,
  type Vec2,
  type WallGraph,
  type WallKind,
} from './schema';
import { addArcWall, addWall, newId, nodeMap } from './wallGraph';

/**
 * Sample plans, ready to open, walk and export: a test bed for every feature (rooms, doors and
 * windows, furniture, lights, terraces and patios, several floors with a staircase, diagonal walls,
 * columns). They are described in a compact form and built with the same functions the editor
 * uses, so walls, rooms and ids are exactly what the editor would produce. Each call returns a
 * fresh copy with new ids.
 */

/** Direction an item's front faces (its back, local +y, points the other way). */
type Face = 'N' | 'S' | 'E' | 'W';
const FACE_ROT: Record<Face, number> = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };

interface WallRun {
  /** Centre-line polyline. */
  pts: Vec2[];
  closed?: boolean;
  /** Thickness; default: the kind's for low barriers, else 0.1 (partition). */
  t?: number;
  kind?: WallKind;
  /** Height, metres (default: the plan's wall height, or the kind's). */
  h?: number;
}

/** A curved wall: the arc from `arc[0]` to `arc[1]` passing through `via`. */
interface ArcRun {
  arc: [Vec2, Vec2];
  via: Vec2;
  t?: number;
  kind?: WallKind;
}

/** Point at fraction `f` (0..1) along the arc from a to b through `via` (to place openings). */
function onArc(a: Vec2, b: Vec2, via: Vec2, f: number): Vec2 {
  const k = sagittaThrough(a, b, via);
  return wallPoint(a, b, k, f * wallLength(a, b, k));
}

interface RoomSpec {
  /** Any point inside the room. */
  at: Vec2;
  name: string;
  /** Floor finish (FLOOR_TYPES id). */
  floor?: string;
  kind?: RoomKind;
  /** Height of its ceiling, when it's lower than the rest. */
  h?: number;
}

type OpeningType = 'door' | 'entrance' | 'balcony' | 'window' | 'small-window';
interface OpeningSpec {
  /** Point on the wall centre line where the opening is centred. */
  at: Vec2;
  type: OpeningType;
  w?: number;
  h?: number;
}

interface ItemSpec {
  /** Catalog id. */
  c: string;
  at: Vec2;
  face?: Face;
  /** Degrees more, for what goes across. */
  turn?: number;
  /** Push against the nearest wall, back to it (default for wall-mounted catalog items). */
  wall?: boolean;
  /** Sit on the previous item (TV on its unit, cooktop on the counter): same centre and rotation, shifted `dx` along it. */
  onPrev?: boolean;
  dx?: number;
  w?: number;
  d?: number;
  h?: number;
  /** Elevation override, metres. */
  z?: number;
  color?: string;
}

interface LightSpec {
  at: Vec2;
  kind?: Light['kind'];
  lumens?: number;
}

export interface FloorSpec {
  /** Footprint pieces as [x, y, width, depth] rectangles (unioned). */
  outline: [number, number, number, number][];
  walls: (WallRun | ArcRun)[];
  rooms: RoomSpec[];
  openings: OpeningSpec[];
  items: ItemSpec[];
  /** Explicit lights; interior rooms without a ceiling light get one at their centre. */
  lights?: LightSpec[];
  /** Finish (WALL_FINISHES id) on every outside face of the full walls (façade). */
  facade?: string;
  /** Finish on the faces of full walls looking into a room, by room name (tiled bathrooms…). */
  roomFinishes?: Record<string, string>;
}

const OPENING_DEFAULTS: Record<OpeningType, Omit<Opening, 'id' | 'edgeId' | 'offset'>> = {
  door: { kind: 'door', width: 0.8, height: STANDARD_DOOR_HEIGHT, sillHeight: 0 },
  entrance: { kind: 'door', width: ENTRANCE_DOOR.width, height: ENTRANCE_DOOR.height, sillHeight: 0 },
  balcony: { kind: 'door', width: 1.6, height: 2.1, sillHeight: 0 },
  window: { kind: 'window', width: 1.2, height: 1.2, sillHeight: 0.9 },
  'small-window': { kind: 'window', width: 0.6, height: 0.6, sillHeight: 1.5 },
};

const EXT = 0.25;
const fmt = (p: Vec2) => `(${p[0]}, ${p[1]})`;

function buildWalls(runs: (WallRun | ArcRun)[]): WallGraph {
  let g: WallGraph = { nodes: [], edges: [] };
  for (const r of runs) {
    const thickness = r.t ?? (r.kind && r.kind !== 'wall' ? wallKindInfo(r.kind).thickness! : 0.1);
    if ('arc' in r) {
      const [a, b] = r.arc;
      g = addArcWall(g, a, b, sagittaThrough(a, b, r.via), { thickness, kind: r.kind }).graph;
      continue;
    }
    const pts = r.closed ? [...r.pts, r.pts[0]!] : r.pts;
    for (let i = 0; i + 1 < pts.length; i++) g = addWall(g, pts[i]!, pts[i + 1]!, { thickness, kind: r.kind, height: r.h }).graph;
  }
  return g;
}

function nameRooms(walls: WallGraph, specs: RoomSpec[]): Room[] {
  const rooms = detectRooms(walls);
  const used = new Set<RoomSpec>();
  const named = rooms.map((r) => {
    const s = specs.find((x) => pointInRing(x.at, r.polygon));
    if (!s) throw new Error(`Sample plan: room without a name around ${fmt(interiorPoint(r.polygon))}`);
    used.add(s);
    return {
      ...r,
      name: s.name,
      ...(s.kind ?? r.kind ? { kind: s.kind ?? r.kind } : {}),
      ...(s.floor ? { floorMaterial: { id: s.floor } } : {}),
      ...(s.h ? { ceilingHeight: s.h } : {}),
    };
  });
  const missing = specs.find((s) => !used.has(s));
  if (missing) throw new Error(`Sample plan: no room found at ${fmt(missing.at)} (${missing.name})`);
  return named;
}

function placeOpenings(walls: WallGraph, specs: OpeningSpec[]): { openings: Opening[]; entrance?: string } {
  const pos = nodeMap(walls);
  let entrance: string | undefined;
  const openings = specs.map((s) => {
    const edge = walls.edges.find((e) => {
      const pr = projectOnWall(s.at, pos.get(e.a)!, pos.get(e.b)!, e.sagitta);
      return pr.d < 1e-6 && pr.u > 0 && pr.u < 1;
    });
    if (!edge) throw new Error(`Sample plan: no wall under the ${s.type} at ${fmt(s.at)}`);
    const a = pos.get(edge.a)!;
    const b = pos.get(edge.b)!;
    const offset = projectOnWall(s.at, a, b, edge.sagitta).t;
    const len = wallLength(a, b, edge.sagitta);
    const o: Opening = { id: newId('o_'), edgeId: edge.id, offset, ...OPENING_DEFAULTS[s.type], ...(s.w ? { width: s.w } : {}), ...(s.h ? { height: s.h } : {}) };
    if (offset - o.width / 2 < 0 || offset + o.width / 2 > len) throw new Error(`Sample plan: the ${s.type} at ${fmt(s.at)} doesn't fit its wall`);
    if (s.type === 'entrance') entrance = o.id;
    return o;
  });
  return { openings, entrance };
}

function placeItems(view: PlanContent, specs: ItemSpec[]): FurnitureItem[] {
  const out: FurnitureItem[] = [];
  for (const s of specs) {
    const item = catalogById(s.c);
    if (!item) throw new Error(`Sample plan: unknown catalog item ${s.c}`);
    const pl = catalogPlacement(item, view.settings.wallHeight);
    const size = { w: s.w ?? pl.size.w, d: s.d ?? pl.size.d, h: s.h ?? pl.size.h };
    let p: Vec2 = s.at;
    let rotationY = FACE_ROT[s.face ?? 'S'] + ((s.turn ?? 0) * Math.PI) / 180;
    const prev = out[out.length - 1];
    if (s.onPrev && prev) {
      const dx = s.dx ?? 0;
      rotationY = prev.rotationY;
      p = [prev.position[0] + dx * Math.cos(rotationY), prev.position[1] + dx * Math.sin(rotationY)];
    } else if (s.wall ?? item.wallMounted) {
      const snap = snapToNearestWall(view, s.at, size.d, 0.8);
      if (!snap) throw new Error(`Sample plan: no wall near ${s.c} at ${fmt(s.at)}`);
      p = snap.p;
      rotationY = snap.rotationY;
    }
    out.push({
      id: newId('f_'),
      catalogId: s.c,
      position: [p[0], p[1], s.z ?? pl.elevation],
      rotationY,
      size,
      color: s.color ?? item.color,
      roomId: roomAt(view.rooms, p)?.id,
    });
  }
  return out;
}

function placeLights(view: PlanContent, specs: LightSpec[]): Light[] {
  const make = (at: Vec2, kind: Light['kind'], lumens: number): Light => {
    const room = roomAt(view.rooms, at);
    const ceiling = room?.ceilingHeight ?? view.settings.wallHeight;
    return {
      id: newId('l_'),
      kind,
      position: [at[0], at[1], kind === 'ceiling' ? ceiling - 0.05 : 1.5],
      color: '#fff1d6',
      intensity: 1,
      lumens,
      on: true,
      roomId: room?.id,
    };
  };
  const lights = specs.map((s) => make(s.at, s.kind ?? 'ceiling', s.lumens ?? 800));
  for (const r of view.rooms) {
    if (isOutdoor(r) || r.kind === 'void' || lights.some((l) => l.kind === 'ceiling' && l.roomId === r.id)) continue;
    const c = centroid(r.polygon);
    // About 150 lm per m², within the range of a single fixture.
    const lumens = Math.min(2500, Math.max(500, Math.round((area(r.polygon) * 150) / 100) * 100));
    lights.push(make(pointInRing(c, r.polygon) ? c : interiorPoint(r.polygon), 'ceiling', lumens));
  }
  return lights;
}

/** Sets the façade / room finishes on the faces of full walls (probing each side at mid-wall, like the 3D builder). */
function applyFinishes(walls: WallGraph, rooms: Room[], spec: FloorSpec) {
  const pos = nodeMap(walls);
  walls.edges = walls.edges.map((e) => {
    if (e.kind && e.kind !== 'wall') return e;
    const a = pos.get(e.a)!;
    const b = pos.get(e.b)!;
    const mid = wallLength(a, b, e.sagitta) / 2;
    const probe = e.thickness / 2 + 0.05;
    const next = { ...e };
    for (const [key, off] of [['materialLeft', probe], ['materialRight', -probe]] as const) {
      const room = roomAt(rooms, wallPoint(a, b, e.sagitta, mid, off));
      const id = !room || isOutdoor(room) ? spec.facade : spec.roomFinishes?.[room.name];
      if (id) next[key] = { id };
    }
    return next;
  });
}

function buildFloor(spec: FloorSpec, settings: PlanSettings) {
  let footprint: MultiPolygon = [];
  for (const [x, y, w, d] of spec.outline) footprint = addShape(footprint, rectRing(x, y, w, d));
  const walls = buildWalls(spec.walls);
  const rooms = nameRooms(walls, spec.rooms);
  if (spec.facade || spec.roomFinishes) applyFinishes(walls, rooms, spec);
  const { openings, entrance } = placeOpenings(walls, spec.openings);
  const view: PlanContent = { ...emptyPlanContent(), settings, footprint, walls, rooms, openings };
  const furniture = placeItems(view, spec.items);
  const lights = placeLights(view, spec.lights ?? []);
  return { level: { footprint, walls, rooms, openings, furniture, lights }, entrance };
}

export function buildPlan(propertyType: PropertyType, ground: FloorSpec, upper: { name: string; floor: FloorSpec }[] = [], settings: Partial<PlanSettings> = {}): PlanContent {
  const s: PlanSettings = { ...DEFAULT_SETTINGS, ...settings };
  const g = buildFloor(ground, s);
  const levels: Level[] = upper.map((u) => ({ id: newId('lv_'), name: u.name, ...buildFloor(u.floor, s).level }));
  return {
    ...emptyPlanContent(),
    propertyType,
    settings: s,
    ...g.level,
    ...(g.entrance ? { entrance: { kind: 'opening' as const, id: g.entrance } } : {}),
    levels,
  };
}

export const rect = (x0: number, y0: number, x1: number, y1: number): WallRun => ({
  pts: [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ],
  closed: true,
  t: EXT,
});
export const wall = (...pts: Vec2[]): WallRun => ({ pts });

// ---------------------------------------------------------------- the plans

/** 70 m² flat: living-dining room, kitchen, two bedrooms, bathroom and an entrance hall. */
function flat(): PlanContent {
  return buildPlan('apartment', {
    outline: [[0, 0, 10, 7]],
    walls: [
      rect(0, 0, 10, 7),
      wall([0, 4.2], [10, 4.2]),
      wall([3.6, 4.2], [3.6, 7]),
      wall([5.8, 4.2], [5.8, 7]),
      wall([2.6, 3], [10, 3]),
      wall([2.6, 3], [2.6, 4.2]),
      wall([6.5, 0], [6.5, 3]),
    ],
    rooms: [
      { at: [1.5, 1.5], name: 'Salón-comedor', floor: 'parquet-oak' },
      { at: [6, 3.6], name: 'Recibidor', floor: 'parquet-oak' },
      { at: [8, 1.5], name: 'Cocina', floor: 'tile-white' },
      { at: [1.5, 5.5], name: 'Dormitorio principal', floor: 'parquet-oak' },
      { at: [4.7, 5.5], name: 'Baño', floor: 'hydraulic' },
      { at: [8, 5.5], name: 'Dormitorio 2', floor: 'parquet-oak' },
    ],
    openings: [
      { at: [10, 3.6], type: 'entrance' },
      { at: [2.6, 3.6], type: 'door' },
      { at: [3.1, 4.2], type: 'door' },
      { at: [4.7, 4.2], type: 'door', w: 0.7 },
      { at: [6.5, 4.2], type: 'door' },
      { at: [8.2, 3], type: 'door' },
      { at: [1.6, 0], type: 'window', w: 1.4 },
      { at: [4.6, 0], type: 'window', w: 1.4 },
      { at: [8.2, 0], type: 'window' },
      { at: [0, 3.3], type: 'window', w: 1 },
      { at: [1.8, 7], type: 'window' },
      { at: [4.7, 7], type: 'small-window' },
      { at: [7.9, 7], type: 'window', w: 1.4 },
    ],
    items: [
      // Salón-comedor
      { c: 'tv-unit', at: [0.3, 1.6], wall: true },
      { c: 'tv', at: [0, 0], onPrev: true },
      { c: 'sofa', at: [2.65, 1.6], face: 'W' },
      { c: 'coffee-table', at: [1.45, 1.6], face: 'W' },
      { c: 'rug', at: [1.5, 1.6], face: 'W' },
      { c: 'dining-table', at: [4.8, 1.55] },
      { c: 'chair', at: [4.4, 2.3] },
      { c: 'chair', at: [5.2, 2.3] },
      { c: 'chair', at: [4.4, 0.8], face: 'N' },
      { c: 'chair', at: [5.2, 0.8], face: 'N' },
      { c: 'sideboard', at: [6.3, 1.6], wall: true },
      { c: 'bookshelf', at: [1.3, 4], wall: true },
      { c: 'plant', at: [0.45, 0.45] },
      { c: 'radiator', at: [1.6, 0.2] },
      // Recibidor
      { c: 'doormat', at: [9.45, 3.6], face: 'W' },
      { c: 'wall-hooks', at: [9.3, 4.05] },
      { c: 'shoe-cabinet', at: [9.2, 3.1], wall: true },
      // Cocina
      { c: 'fridge', at: [9.7, 2.6], wall: true },
      { c: 'kitchen-counter', at: [9.7, 1.6], wall: true, w: 1.3 },
      { c: 'cooktop', at: [0, 0], onPrev: true },
      { c: 'hood', at: [9.8, 1.6] },
      { c: 'kitchen-sink', at: [9.7, 0.53], wall: true },
      { c: 'wall-cabinet', at: [9.8, 0.53] },
      { c: 'washer', at: [6.9, 0.2], wall: true },
      { c: 'round-table', at: [7.7, 1.7], w: 0.9, d: 0.9 },
      { c: 'chair', at: [6.95, 1.7], face: 'E' },
      { c: 'chair', at: [7.7, 0.95], face: 'N' },
      // Dormitorio principal
      { c: 'bed-double', at: [0.3, 5.55], wall: true },
      { c: 'nightstand', at: [0.3, 6.6], wall: true },
      { c: 'table-lamp', at: [0, 0], onPrev: true },
      { c: 'nightstand', at: [0.25, 4.52], wall: true },
      { c: 'wardrobe', at: [3.4, 6.1], wall: true },
      { c: 'curtains', at: [1.8, 6.8] },
      // Baño
      { c: 'bathtub', at: [4.7, 6.75], wall: true },
      { c: 'toilet', at: [3.8, 5.3], wall: true },
      { c: 'vanity', at: [5.6, 5.3], wall: true },
      { c: 'bath-mirror', at: [5.7, 5.3] },
      { c: 'towel-radiator', at: [3.8, 4.75] },
      { c: 'bath-mat', at: [4.7, 5.8] },
      // Dormitorio 2
      { c: 'bed-single', at: [9.7, 5.2], wall: true },
      { c: 'nightstand', at: [9.7, 6], wall: true },
      { c: 'desk', at: [7.4, 6.75], wall: true },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [7.4, 5.7], face: 'N' },
      { c: 'bookshelf', at: [6, 6.2], wall: true },
    ],
    lights: [
      { at: [1.45, 1.6], lumens: 1200 },
      { at: [4.8, 1.55], lumens: 1200 },
      { at: [2.9, 2.75], kind: 'floor' },
    ],
  });
}

/** Penthouse: open-plan living room and kitchen, one bedroom and a large terrace with a glass railing. */
function penthouse(): PlanContent {
  return buildPlan('apartment', {
    outline: [[0, 0, 9.5, 9.5]],
    walls: [
      rect(0, 3, 9.5, 9.5),
      { pts: [[0, 0], [9.5, 0]], kind: 'glass' },
      { pts: [[0, 3], [0, 0]], kind: 'parapet' },
      { pts: [[9.5, 0], [9.5, 3]], kind: 'parapet' },
      wall([5.5, 3], [5.5, 9.5]),
      wall([0, 7.5], [5.5, 7.5]),
      wall([5.5, 7], [9.5, 7]),
    ],
    rooms: [
      { at: [2, 5], name: 'Salón-cocina', floor: 'herringbone' },
      { at: [2, 8.5], name: 'Recibidor', floor: 'parquet-oak' },
      { at: [7.5, 5], name: 'Dormitorio', floor: 'parquet-oak' },
      { at: [7.5, 8.2], name: 'Baño', floor: 'marble' },
      { at: [4, 1.5], name: 'Terraza', floor: 'deck', kind: 'terrace' },
    ],
    openings: [
      { at: [1.2, 9.5], type: 'entrance' },
      { at: [3.5, 7.5], type: 'door', w: 0.9 },
      { at: [5.5, 6.6], type: 'door' },
      { at: [5.5, 8.5], type: 'door', w: 0.7 },
      { at: [1.5, 3], type: 'balcony' },
      { at: [7.5, 3], type: 'balcony', w: 0.9 },
      { at: [0, 4], type: 'window', w: 0.8 },
      { at: [3.8, 3], type: 'window' },
      { at: [9.5, 6.45], type: 'window', w: 0.8 },
      { at: [6.5, 9.5], type: 'small-window' },
    ],
    items: [
      // Salón-cocina
      { c: 'fridge', at: [0.3, 7.1], wall: true },
      { c: 'kitchen-counter', at: [0.3, 5.99], wall: true, w: 1.6 },
      { c: 'cooktop', at: [0, 0], onPrev: true },
      { c: 'hood', at: [0.2, 5.99] },
      { c: 'wall-cabinet', at: [0.2, 6.6] },
      { c: 'kitchen-sink', at: [0.3, 4.78], wall: true },
      { c: 'dishwasher', at: [0.3, 3.9], wall: true },
      { c: 'round-table', at: [2.1, 6.3] },
      { c: 'chair', at: [2.95, 6.3], face: 'W' },
      { c: 'chair', at: [2.1, 5.45], face: 'N' },
      { c: 'chair', at: [1.25, 6.3], face: 'E' },
      { c: 'tv-unit', at: [5.3, 4.6], wall: true },
      { c: 'tv', at: [0, 0], onPrev: true },
      { c: 'sofa', at: [3.4, 4.6], face: 'E' },
      { c: 'coffee-table', at: [4.4, 4.6], face: 'E' },
      { c: 'rug', at: [3.9, 4.6], face: 'E' },
      { c: 'plant', at: [5.1, 3.45] },
      // Recibidor
      { c: 'shoe-cabinet', at: [0.3, 8.5], wall: true },
      { c: 'coat-rack', at: [0.45, 7.85] },
      { c: 'console', at: [3.2, 9.25], wall: true },
      { c: 'wall-mirror', at: [3.2, 9.3] },
      { c: 'doormat', at: [1.2, 9.05] },
      // Dormitorio
      { c: 'bed-double', at: [9.2, 5], wall: true },
      { c: 'nightstand', at: [9.2, 6.15], wall: true },
      { c: 'table-lamp', at: [0, 0], onPrev: true },
      { c: 'nightstand', at: [9.2, 3.85], wall: true },
      { c: 'table-lamp', at: [0, 0], onPrev: true },
      { c: 'wardrobe', at: [5.7, 4.3], wall: true },
      // Baño
      { c: 'bathtub', at: [8.4, 9.2], wall: true },
      { c: 'toilet', at: [9.2, 7.8], wall: true },
      { c: 'vanity', at: [6.8, 7.2], wall: true },
      { c: 'bath-mirror', at: [6.8, 7.1] },
      { c: 'towel-radiator', at: [5.65, 7.6] },
      // Terraza
      { c: 'outdoor-rug', at: [3.2, 1.5] },
      { c: 'outdoor-table', at: [3.2, 1.5] },
      { c: 'outdoor-chair', at: [2.85, 2.25] },
      { c: 'outdoor-chair', at: [3.55, 2.25] },
      { c: 'outdoor-chair', at: [2.85, 0.75], face: 'N' },
      { c: 'outdoor-chair', at: [3.55, 0.75], face: 'N' },
      { c: 'parasol', at: [3.2, 1.5] },
      { c: 'lounger', at: [5.3, 1.4] },
      { c: 'lounger', at: [6.1, 1.4] },
      { c: 'planter', at: [0.4, 0.4] },
      { c: 'planter', at: [9.1, 0.4] },
      { c: 'planter-box', at: [9.3, 1.6], wall: true },
      { c: 'string-lights', at: [4.5, 2.85] },
    ],
    lights: [
      { at: [2.1, 6.3], lumens: 1000 },
      { at: [3.9, 4.6], lumens: 1200 },
      { at: [8.5, 2.5], kind: 'floor' },
    ],
  });
}

/** Two-storey house with a back garden: living areas downstairs, three bedrooms and two bathrooms upstairs. */
function house(): PlanContent {
  const ground: FloorSpec = {
    outline: [[0, 0, 11, 15]],
    facade: 'render',
    roomFinishes: { Aseo: 'tile-metro' },
    walls: [
      rect(0, 0, 11, 9),
      { pts: [[0, 15], [11, 15]], kind: 'picket' },
      { pts: [[0, 9], [0, 15]], kind: 'brick-wall' },
      { pts: [[11, 9], [11, 15]], kind: 'reed' },
      wall([3.5, 0], [3.5, 4.5]),
      wall([6.5, 0], [6.5, 4.5]),
      wall([0, 4.5], [11, 4.5]),
      wall([0, 2.2], [3.5, 2.2]),
      wall([7, 4.5], [7, 9]),
    ],
    rooms: [
      { at: [1.7, 1.1], name: 'Lavadero', floor: 'tile-grey' },
      { at: [1.7, 3.3], name: 'Aseo', floor: 'tile-white' },
      { at: [5, 1], name: 'Recibidor', floor: 'parquet-oak' },
      { at: [8.7, 2.2], name: 'Despacho', floor: 'parquet-walnut' },
      { at: [3.5, 6.7], name: 'Salón-comedor', floor: 'parquet-oak' },
      { at: [9, 6.7], name: 'Cocina', floor: 'hydraulic' },
      { at: [5.5, 12], name: 'Jardín', floor: 'grass', kind: 'patio' },
    ],
    openings: [
      { at: [5.5, 0], type: 'entrance' },
      { at: [3.5, 0.6], type: 'door', w: 0.7 },
      { at: [1.5, 4.5], type: 'door', w: 0.7 },
      { at: [5.6, 4.5], type: 'door' },
      { at: [6.5, 2.4], type: 'door' },
      { at: [7, 6.5], type: 'door', w: 1.4 },
      { at: [4.6, 9], type: 'balcony', w: 2 },
      { at: [9.6, 9], type: 'balcony', w: 0.9 },
      { at: [0, 5.5], type: 'window', w: 1.4 },
      { at: [0, 1.1], type: 'small-window' },
      { at: [0, 3.3], type: 'small-window' },
      { at: [8.75, 0], type: 'window', w: 1.4 },
      { at: [11, 2.2], type: 'window', w: 1 },
      { at: [11, 6.8], type: 'window' },
    ],
    items: [
      // Recibidor: the staircase climbs north along the wall of the laundry and the toilet.
      { c: 'stairs', at: [4.055, 2.8] },
      { c: 'doormat', at: [5.5, 0.45] },
      { c: 'console', at: [6.3, 3.6], wall: true },
      { c: 'shoe-cabinet', at: [6.3, 1], wall: true },
      { c: 'plant', at: [5, 3.9] },
      // Lavadero
      { c: 'washer', at: [0.3, 1.6], wall: true },
      { c: 'dryer', at: [0.3, 0.68], wall: true },
      { c: 'utility-sink', at: [1.5, 2], wall: true },
      { c: 'cleaning-cabinet', at: [2.6, 2], wall: true },
      { c: 'laundry-basket', at: [1.6, 0.5] },
      // Aseo
      { c: 'toilet', at: [0.3, 3.3], wall: true },
      { c: 'sink', at: [2.4, 2.4], wall: true },
      { c: 'bath-mirror', at: [2.4, 2.3] },
      // Despacho
      { c: 'desk', at: [8.75, 0.3], wall: true },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [8.75, 1.3] },
      { c: 'bookshelf', at: [10.7, 3.7], wall: true },
      { c: 'filing-cabinet', at: [6.8, 0.5], wall: true },
      { c: 'armchair', at: [8, 3.6] },
      // Salón-comedor
      { c: 'tv-unit', at: [0.3, 7.6], wall: true },
      { c: 'tv', at: [0, 0], onPrev: true },
      { c: 'sofa', at: [2.9, 7.6], face: 'W' },
      { c: 'coffee-table', at: [1.7, 7.6], face: 'W' },
      { c: 'rug', at: [1.8, 7.6], face: 'W' },
      { c: 'armchair', at: [2.6, 5.5], face: 'N' },
      { c: 'dining-table', at: [5, 6.6] },
      { c: 'chair', at: [4.6, 7.4] },
      { c: 'chair', at: [5.4, 7.4] },
      { c: 'chair', at: [4.6, 5.8], face: 'N' },
      { c: 'chair', at: [5.4, 5.8], face: 'N' },
      { c: 'bookshelf', at: [6.8, 8.2], wall: true },
      { c: 'plant', at: [0.45, 4.95] },
      // Cocina
      { c: 'kitchen-counter', at: [8.5, 4.75], wall: true },
      { c: 'cooktop', at: [0, 0], onPrev: true },
      { c: 'hood', at: [8.5, 4.65] },
      { c: 'wall-cabinet', at: [7.7, 4.65] },
      { c: 'wall-cabinet', at: [9.3, 4.65] },
      { c: 'kitchen-sink', at: [10.1, 4.75], wall: true },
      { c: 'fridge', at: [10.7, 8.4], wall: true },
      { c: 'kitchen-island', at: [8.6, 6.8] },
      { c: 'bar-stool', at: [8.2, 7.6] },
      { c: 'bar-stool', at: [9, 7.6] },
      // Jardín
      { c: 'tree', at: [1.8, 13.2] },
      { c: 'bbq', at: [9.8, 14.8], wall: true },
      { c: 'outdoor-table', at: [6, 11.5] },
      { c: 'outdoor-chair', at: [5.65, 12.25] },
      { c: 'outdoor-chair', at: [6.35, 12.25] },
      { c: 'outdoor-chair', at: [5.65, 10.75], face: 'N' },
      { c: 'outdoor-chair', at: [6.35, 10.75], face: 'N' },
      { c: 'parasol', at: [6, 11.5] },
      { c: 'outdoor-sofa', at: [1.6, 9.3], wall: true },
      { c: 'lounger', at: [8.5, 12] },
      { c: 'lounger', at: [9.3, 12] },
      { c: 'planter-box', at: [10.6, 10.5], wall: true },
      { c: 'garden-hose', at: [10.7, 9.5], wall: true },
      { c: 'planter', at: [6.8, 9.5] },
      { c: 'gnome', at: [0.6, 11.6] },
      { c: 'pram', at: [8.2, 9.8], face: 'E' },
      { c: 'thick-book', at: [1.7, 7.4], z: 0.42 },
      { c: 'teapot', at: [5, 6.6], z: 0.75 },
      { c: 'puddle', at: [4, 13.4], w: 1.4, d: 1 },
    ],
    lights: [
      { at: [1.8, 7.6], lumens: 1200 },
      { at: [5, 6.6], lumens: 1200 },
      { at: [3.2, 9.8], kind: 'floor' },
    ],
  };
  const upper: FloorSpec = {
    outline: [[0, 0, 11, 9]],
    facade: 'render',
    roomFinishes: { 'Baño': 'tile-white', 'Baño en suite': 'tile-green' },
    walls: [
      rect(0, 0, 11, 9),
      wall([3.5, 0], [3.5, 9]),
      wall([6.5, 0], [6.5, 9]),
      wall([0, 4], [3.5, 4]),
      wall([3.5, 6.5], [6.5, 6.5]),
      wall([6.5, 3.5], [11, 3.5]),
    ],
    rooms: [
      { at: [1.7, 2], name: 'Dormitorio 3', floor: 'parquet-oak' },
      { at: [1.7, 6.5], name: 'Dormitorio 2', floor: 'parquet-oak' },
      { at: [5, 3], name: 'Distribuidor', floor: 'parquet-oak' },
      { at: [5, 7.7], name: 'Baño', floor: 'tile-white' },
      { at: [8.7, 6.2], name: 'Dormitorio principal', floor: 'parquet-walnut' },
      { at: [8.7, 1.7], name: 'Baño en suite', floor: 'marble' },
    ],
    openings: [
      { at: [3.5, 5.3], type: 'door' },
      { at: [3.5, 0.6], type: 'door', w: 0.7 },
      { at: [5, 6.5], type: 'door', w: 0.7 },
      { at: [6.5, 5], type: 'door' },
      { at: [9.5, 3.5], type: 'door', w: 0.7 },
      { at: [0, 6.5], type: 'window', w: 1.4 },
      { at: [1.75, 9], type: 'window' },
      { at: [1.75, 0], type: 'window' },
      { at: [8.75, 9], type: 'window', w: 1.6 },
      { at: [11, 6.2], type: 'window' },
      { at: [11, 1.75], type: 'small-window' },
      { at: [5, 9], type: 'small-window' },
      { at: [5.5, 0], type: 'window', w: 1 },
    ],
    items: [
      // Dormitorio 3
      { c: 'bed-single', at: [0.3, 2.6], wall: true },
      { c: 'nightstand', at: [0.3, 3.55], wall: true },
      { c: 'desk', at: [1, 0.3], wall: true },
      { c: 'laptop', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [1, 1.3] },
      { c: 'wardrobe', at: [3.3, 2.6], wall: true },
      // Dormitorio 2
      { c: 'bed-double', at: [1.75, 8.7], wall: true },
      { c: 'nightstand', at: [0.5, 8.7], wall: true },
      { c: 'nightstand', at: [3, 8.7], wall: true },
      { c: 'wardrobe', at: [1.2, 4.2], wall: true },
      { c: 'dresser', at: [3.3, 6.3], wall: true },
      // Distribuidor
      { c: 'console', at: [6.3, 2], wall: true },
      { c: 'plant', at: [6, 0.5] },
      { c: 'wall-art', at: [6.4, 4] },
      // Baño
      { c: 'bathtub', at: [5, 8.7], wall: true },
      { c: 'toilet', at: [3.7, 7.4], wall: true },
      { c: 'vanity', at: [6.3, 7.3], wall: true },
      { c: 'bath-mirror', at: [6.4, 7.3] },
      // Dormitorio principal
      { c: 'bed-double', at: [8.75, 8.7], wall: true },
      { c: 'nightstand', at: [7.5, 8.7], wall: true },
      { c: 'table-lamp', at: [0, 0], onPrev: true },
      { c: 'nightstand', at: [10, 8.7], wall: true },
      { c: 'table-lamp', at: [0, 0], onPrev: true },
      { c: 'wardrobe', at: [6.7, 7], wall: true, w: 2 },
      { c: 'armchair', at: [10.35, 4.5], face: 'N' },
      { c: 'dresser', at: [10.7, 7.6], wall: true },
      { c: 'rug', at: [8.75, 6.3] },
      // Baño en suite
      { c: 'shower', at: [10.4, 0.6] },
      { c: 'shower-screen', at: [10.4, 1.07] },
      { c: 'toilet', at: [7, 3.2], wall: true },
      { c: 'vanity', at: [8.2, 0.3], wall: true, w: 1.2 },
      { c: 'bath-mirror', at: [8.2, 0.2] },
      { c: 'towel-radiator', at: [6.7, 1.5] },
    ],
  };
  return buildPlan('house', ground, [{ name: 'Planta 1', floor: upper }], { wallHeight: 2.6 });
}

/** Studio with a chamfered corner (a diagonal wall), a structural column and a small bathroom. */
function studio(): PlanContent {
  return buildPlan('apartment', {
    outline: [[0, 0, 7, 6]],
    walls: [
      {
        pts: [
          [0, 0],
          [7, 0],
          [7, 4.5],
          [5.5, 6],
          [0, 6],
        ],
        closed: true,
        t: EXT,
      },
      wall([0, 3.6], [2.4, 3.6]),
      wall([2.4, 3.6], [2.4, 6]),
    ],
    rooms: [
      { at: [4, 2], name: 'Estudio', floor: 'concrete' },
      { at: [1.2, 4.8], name: 'Baño', floor: 'hydraulic' },
    ],
    openings: [
      { at: [1.2, 0], type: 'entrance' },
      { at: [2.4, 4.2], type: 'door', w: 0.7 },
      { at: [6.25, 5.25], type: 'window' },
      { at: [7, 2.2], type: 'window', w: 1.4 },
      { at: [4, 6], type: 'window' },
      { at: [0, 4.8], type: 'small-window' },
    ],
    items: [
      { c: 'bed-double', at: [4, 5.8], wall: true },
      { c: 'nightstand', at: [2.9, 5.8], wall: true },
      { c: 'table-lamp', at: [0, 0], onPrev: true },
      { c: 'sofa', at: [6.8, 2.2], wall: true },
      { c: 'coffee-table', at: [5.3, 2.2], face: 'W' },
      { c: 'kitchen-counter', at: [3.6, 0.2], wall: true, w: 1.8 },
      { c: 'cooktop', at: [0, 0], onPrev: true },
      { c: 'hood', at: [3.6, 0.15] },
      { c: 'kitchen-sink', at: [4.9, 0.2], wall: true },
      { c: 'fridge', at: [5.65, 0.25], wall: true },
      { c: 'round-table', at: [3.6, 1.9], w: 0.8, d: 0.8 },
      { c: 'chair', at: [2.95, 1.9], face: 'E' },
      { c: 'chair', at: [4.25, 1.9], face: 'W' },
      { c: 'desk', at: [0.3, 2.4], wall: true },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [1.2, 2.4], face: 'W' },
      { c: 'column-round', at: [5.4, 3.6] },
      { c: 'plant', at: [6.4, 4] },
      { c: 'shower', at: [0.6, 5.4] },
      { c: 'shower-screen', at: [1.07, 5.4], face: 'E' },
      { c: 'toilet', at: [1.8, 5.7], wall: true },
      { c: 'sink', at: [0.9, 3.8], wall: true },
      { c: 'bath-mirror', at: [0.9, 3.7] },
    ],
    lights: [
      { at: [3.6, 1.9] },
      { at: [5.3, 2.2] },
      { at: [4, 4.8] },
    ],
  });
}

/** Small office: open-plan work area with columns and a reception, meeting room, manager's office, toilet and kitchenette. */
function office(): PlanContent {
  return buildPlan('office', {
    outline: [[0, 0, 14, 9]],
    walls: [
      rect(0, 0, 14, 9),
      wall([0, 6], [14, 6]),
      wall([5, 6], [5, 9]),
      wall([8.5, 6], [8.5, 9]),
      wall([10.5, 6], [10.5, 9]),
    ],
    rooms: [
      { at: [2, 2], name: 'Zona de trabajo', floor: 'carpet' },
      { at: [2.5, 7.5], name: 'Sala de reuniones', floor: 'parquet-oak' },
      { at: [6.75, 7.5], name: 'Despacho', floor: 'parquet-oak' },
      { at: [9.5, 7.5], name: 'Aseo', floor: 'tile-white' },
      { at: [12.25, 7.5], name: 'Office', floor: 'tile-grey' },
    ],
    openings: [
      { at: [12.5, 0], type: 'entrance' },
      { at: [4.2, 6], type: 'door', w: 0.9 },
      { at: [6, 6], type: 'door' },
      { at: [9.5, 6], type: 'door', w: 0.7 },
      { at: [11.3, 6], type: 'door', w: 0.9 },
      { at: [2, 0], type: 'window', w: 1.6 },
      { at: [5.5, 0], type: 'window', w: 1.6 },
      { at: [9, 0], type: 'window', w: 1.6 },
      { at: [0, 3], type: 'window', w: 1.4 },
      { at: [14, 3], type: 'window', w: 1.4 },
      { at: [2.5, 9], type: 'window', w: 1.6 },
      { at: [6.75, 9], type: 'window' },
      { at: [12.25, 9], type: 'window' },
    ],
    items: [
      // Zona de trabajo
      { c: 'column-square', at: [4.67, 3] },
      { c: 'column-square', at: [9.33, 3] },
      { c: 'desk', at: [1.4, 0.3], wall: true },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [1.4, 1.3] },
      { c: 'desk', at: [2.9, 0.3], wall: true },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [2.9, 1.3] },
      { c: 'desk', at: [6, 0.3], wall: true },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [6, 1.3] },
      { c: 'desk', at: [7.5, 0.3], wall: true },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [7.5, 1.3] },
      { c: 'desk', at: [2.5, 3.35] },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [2.5, 2.6], face: 'N' },
      { c: 'desk', at: [2.5, 4.05], face: 'N' },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [2.5, 4.8] },
      { c: 'desk', at: [7, 3.35] },
      { c: 'laptop', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [7, 2.6], face: 'N' },
      { c: 'desk', at: [7, 4.05], face: 'N' },
      { c: 'laptop', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [7, 4.8] },
      { c: 'desk', at: [12.5, 2], face: 'N' },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [12.5, 2.8] },
      { c: 'sofa', at: [13.7, 4.6], wall: true },
      { c: 'coffee-table', at: [12.3, 4.6], face: 'W' },
      { c: 'plant', at: [0.5, 5.5] },
      { c: 'plant', at: [13.5, 0.5] },
      { c: 'photocopier', at: [10.7, 0.35], wall: true },
      { c: 'water-cooler', at: [10.25, 5.75], wall: true },
      { c: 'trophy', at: [6.3, 7.6], z: 0.75 },
      { c: 'filing-cabinet', at: [0.3, 4.8], wall: true },
      { c: 'filing-cabinet', at: [0.3, 1.6], wall: true },
      // Sala de reuniones
      { c: 'dining-table', at: [2.3, 7.45], w: 2.4, d: 1.1 },
      { c: 'chair', at: [1.5, 8.35], color: '#2b2d31' },
      { c: 'chair', at: [2.3, 8.35], color: '#2b2d31' },
      { c: 'chair', at: [3.1, 8.35], color: '#2b2d31' },
      { c: 'chair', at: [1.5, 6.55], face: 'N', color: '#2b2d31' },
      { c: 'chair', at: [2.3, 6.55], face: 'N', color: '#2b2d31' },
      { c: 'chair', at: [3.1, 6.55], face: 'N', color: '#2b2d31' },
      { c: 'tv', at: [4.85, 7.45], wall: true, z: 1 },
      // Despacho
      { c: 'desk', at: [6.75, 7.6], face: 'N' },
      { c: 'monitor', at: [0, 0], onPrev: true },
      { c: 'office-chair', at: [6.75, 8.35] },
      { c: 'chair', at: [6.4, 6.85], face: 'N' },
      { c: 'chair', at: [7.1, 6.85], face: 'N' },
      { c: 'bookshelf', at: [5.2, 7.8], wall: true },
      // Aseo
      { c: 'toilet', at: [9.5, 8.7], wall: true },
      { c: 'sink', at: [8.7, 7.2], wall: true },
      { c: 'bath-mirror', at: [8.6, 7.2] },
      // Office
      { c: 'kitchen-counter', at: [12.6, 8.7], wall: true },
      { c: 'microwave', at: [0, 0], onPrev: true, dx: 0.7 },
      { c: 'coffee-maker', at: [0, 0], onPrev: true, dx: -0.8 },
      { c: 'fridge', at: [10.8, 8.5], wall: true },
      { c: 'round-table', at: [12.5, 7.1] },
      { c: 'chair', at: [13.35, 7.1], face: 'W' },
      { c: 'chair', at: [11.65, 7.1], face: 'E' },
    ],
    lights: [
      { at: [2.5, 1.6], lumens: 1500 },
      { at: [7, 1.6], lumens: 1500 },
      { at: [11.5, 1.6], lumens: 1500 },
      { at: [2.5, 4.4], lumens: 1500 },
      { at: [7, 4.4], lumens: 1500 },
      { at: [11.5, 4.4], lumens: 1500 },
    ],
  });
}

/**
 * Flat whose living room ends in a curved bay with three windows, and a bathroom closed by a
 * curved partition with its door on the curve.
 */
function bayFlat(): PlanContent {
  const bay: [Vec2, Vec2, Vec2] = [[7, 8], [2, 8], [4.5, 10.2]];
  const bath: [Vec2, Vec2, Vec2] = [[4, 2.2], [6.8, 0], [6.1, 2]];
  return buildPlan('apartment', {
    outline: [[0, 0, 10, 8], [2, 8, 5, 2.2]],
    walls: [
      { pts: [[2, 8], [0, 8], [0, 0], [10, 0], [10, 8], [7, 8]], t: EXT },
      { arc: [bay[0], bay[1]], via: bay[2], t: EXT },
      wall([0, 4.5], [10, 4.5]),
      wall([4, 0], [4, 4.5]),
      { arc: [bath[0], bath[1]], via: bath[2] },
    ],
    rooms: [
      { at: [5, 6.5], name: 'Salón-cocina', floor: 'parquet-oak' },
      { at: [2, 2], name: 'Dormitorio', floor: 'parquet-oak' },
      { at: [8, 2.5], name: 'Recibidor', floor: 'parquet-oak' },
      { at: [4.6, 0.6], name: 'Baño', floor: 'tile-white' },
    ],
    openings: [
      { at: [8.4, 0], type: 'entrance' },
      { at: [7, 4.5], type: 'door', w: 0.9 },
      { at: [2.2, 4.5], type: 'door' },
      { at: onArc(...bath, 0.5), type: 'door', w: 0.7 },
      { at: onArc(...bay, 0.2), type: 'window', w: 1 },
      { at: onArc(...bay, 0.5), type: 'window', w: 1.2 },
      { at: onArc(...bay, 0.8), type: 'window', w: 1 },
      { at: [0, 2.2], type: 'window' },
      { at: [10, 6.4], type: 'window' },
    ],
    items: [
      // Salón-cocina: the dining table sits in the bay
      { c: 'round-table', at: [4.5, 8.6] },
      { c: 'chair', at: [3.8, 8.6], face: 'E' },
      { c: 'chair', at: [5.2, 8.6], face: 'W' },
      { c: 'sofa', at: [5.6, 5.4], face: 'N' },
      { c: 'coffee-table', at: [5.6, 6.5] },
      { c: 'kitchen-counter', at: [9.6, 6.4], wall: true, w: 2.4 },
      { c: 'cooktop', at: [0, 0], onPrev: true },
      { c: 'fridge', at: [9.6, 4.95], wall: true },
      // Dormitorio
      { c: 'bed-double', at: [0.4, 2.2], wall: true },
      { c: 'wardrobe', at: [3.6, 3.2], wall: true },
      // Recibidor
      { c: 'console', at: [9.8, 2.4], wall: true },
      { c: 'plant', at: [9.5, 4.1] },
      // Baño
      { c: 'toilet', at: [4.35, 1.2], wall: true },
      { c: 'sink', at: [5.2, 0.3], wall: true },
    ],
  });
}

/**
 * Office with a rounded building corner and a round meeting room in the middle, splitting the
 * floor into two open areas.
 */
function roundOffice(): PlanContent {
  const corner: [Vec2, Vec2, Vec2] = [[14, 3], [11, 0], [11 + 3 * Math.SQRT1_2, 3 - 3 * Math.SQRT1_2]];
  const west: [Vec2, Vec2, Vec2] = [[7, 3], [7, 7], [5, 5]];
  const east: [Vec2, Vec2, Vec2] = [[7, 7], [7, 3], [9, 5]];
  return buildPlan('office', {
    outline: [[0, 0, 14, 10]],
    walls: [
      { pts: [[11, 0], [0, 0], [0, 10], [14, 10], [14, 3]], t: EXT },
      { arc: [corner[0], corner[1]], via: corner[2], t: EXT },
      { arc: [west[0], west[1]], via: west[2], t: 0.12 },
      { arc: [east[0], east[1]], via: east[2], t: 0.12 },
      wall([7, 7], [7, 10]),
      wall([7, 0], [7, 3]),
    ],
    rooms: [
      { at: [2, 5], name: 'Zona de trabajo', floor: 'carpet' },
      { at: [11, 6], name: 'Zona abierta', floor: 'parquet-oak' },
      { at: [7, 5], name: 'Sala de reuniones', floor: 'parquet-walnut' },
    ],
    openings: [
      { at: [9.5, 0], type: 'entrance' },
      { at: [7, 1.5], type: 'door', w: 0.9 },
      { at: [7, 8.5], type: 'door', w: 0.9 },
      { at: onArc(...west, 0.5), type: 'door', w: 0.9 },
      { at: onArc(...east, 0.5), type: 'window', w: 1.2 },
      { at: onArc(...corner, 0.5), type: 'window', w: 1.4 },
      { at: [0, 5], type: 'window', w: 2 },
      { at: [3.5, 10], type: 'window', w: 2 },
      { at: [10.5, 10], type: 'window', w: 2 },
      { at: [14, 6.5], type: 'window', w: 1.6 },
    ],
    items: [
      // Zona de trabajo
      { c: 'desk', at: [0.4, 2.2], wall: true },
      { c: 'office-chair', at: [1.3, 2.2] },
      { c: 'desk', at: [0.4, 7.8], wall: true },
      { c: 'office-chair', at: [1.3, 7.8] },
      { c: 'desk', at: [3.5, 9.6], wall: true },
      { c: 'office-chair', at: [3.5, 8.8], face: 'N' },
      { c: 'filing-cabinet', at: [3.5, 0.3], wall: true },
      // Sala de reuniones
      { c: 'round-table', at: [7, 5] },
      { c: 'chair', at: [7, 5.8] },
      { c: 'chair', at: [7, 4.2], face: 'N' },
      { c: 'chair', at: [6.2, 5], face: 'E' },
      { c: 'chair', at: [7.8, 5], face: 'W' },
      // Zona abierta
      { c: 'sofa', at: [11.5, 9.6], wall: true },
      { c: 'coffee-table', at: [11.5, 8.4] },
      { c: 'desk', at: [9.5, 2.2] },
      { c: 'office-chair', at: [9.5, 3], face: 'S' },
      { c: 'plant', at: [13.4, 9.4] },
    ],
  });
}

/**
 * Single-storey house with a half-round terrace behind a curved glass railing and a garden closed
 * by a curved hedge with a gate; the bathroom is closed by a curved wall.
 */
function curvedGarden(): PlanContent {
  const terrace: [Vec2, Vec2, Vec2] = [[3, 0], [9, 0], [6, -3]];
  const hedge: [Vec2, Vec2, Vec2] = [[0, 8], [12, 8], [6, 13]];
  const bath: [Vec2, Vec2, Vec2] = [[8, 4], [8, 8], [7.3, 6]];
  return buildPlan('house', {
    outline: [[0, 0, 12, 8]],
    facade: 'brick',
    roomFinishes: { 'Baño': 'tile-metro', 'Cocina': 'tile-white' },
    walls: [
      { ...rect(0, 0, 12, 8), t: EXT },
      wall([0, 4], [8, 4]),
      wall([8, 4], [12, 4]),
      wall([4, 0], [4, 4]),
      { arc: [bath[0], bath[1]], via: bath[2] },
      { arc: [terrace[0], terrace[1]], via: terrace[2], kind: 'glass' },
      { arc: [hedge[0], hedge[1]], via: hedge[2], kind: 'hedge' },
    ],
    rooms: [
      { at: [8, 2], name: 'Salón-comedor', floor: 'herringbone' },
      { at: [2, 2], name: 'Recibidor', floor: 'parquet-oak' },
      { at: [4, 6], name: 'Cocina', floor: 'hydraulic' },
      { at: [10, 6], name: 'Baño', floor: 'marble' },
      { at: [6, -1.5], name: 'Terraza', floor: 'deck', kind: 'terrace' },
      { at: [6, 10], name: 'Jardín', floor: 'grass', kind: 'patio' },
    ],
    openings: [
      { at: [0, 2], type: 'entrance' },
      { at: [4, 2], type: 'door' },
      { at: [2, 4], type: 'door' },
      { at: onArc(...bath, 0.5), type: 'door', w: 0.7 },
      { at: [4, 8], type: 'balcony', w: 1.6 },
      { at: [6, 0], type: 'balcony', w: 1.6 },
      { at: [12, 2], type: 'window', w: 1.4 },
      { at: [10.5, 0], type: 'window' },
      { at: [12, 6], type: 'small-window' },
      { at: onArc(...hedge, 0.5), type: 'door', w: 1 },
    ],
    items: [
      // Salón-comedor
      { c: 'sofa', at: [9.5, 3.6], wall: true },
      { c: 'coffee-table', at: [9.5, 2.5] },
      { c: 'dining-table', at: [6, 2.6] },
      // Recibidor
      { c: 'console', at: [3.7, 1], wall: true },
      // Cocina
      { c: 'kitchen-counter', at: [2, 7.7], wall: true, w: 2.4 },
      { c: 'cooktop', at: [0, 0], onPrev: true },
      { c: 'fridge', at: [0.4, 6], wall: true },
      { c: 'kitchen-island', at: [4.5, 5.8] },
      // Baño
      { c: 'toilet', at: [11.7, 5], wall: true },
      { c: 'shower', at: [11.4, 7.4] },
      { c: 'sink', at: [10, 7.7], wall: true },
      // Terraza
      { c: 'outdoor-table', at: [6, -1.6] },
      { c: 'outdoor-chair', at: [5.3, -1.6], face: 'E' },
      { c: 'outdoor-chair', at: [6.7, -1.6], face: 'W' },
      // Jardín
      { c: 'tree', at: [3.5, 10] },
      { c: 'lounger', at: [9, 10] },
      { c: 'planter', at: [6, 8.6] },
      // A brook, with its bridge on the way to the gate.
      { c: 'stream', at: [6, 11.1], face: 'E', w: 1.2, d: 6.2 },
      { c: 'wood-bridge', at: [6, 11.1], w: 1.4, d: 2.6, h: 1.2 },
      { c: 'rock-small', at: [2.4, 9] },
      { c: 'rock-small', at: [7.6, 9.6], face: 'E' },
      { c: 'fern', at: [1.4, 8.9] },
      { c: 'tall-grass', at: [10.6, 9] },
      { c: 'gnome', at: [4.6, 12.1] },
    ],
  });
}

export interface SamplePlan {
  id: string;
  name: string;
  description: string;
  build: () => PlanContent;
}

export const SAMPLE_PLANS: SamplePlan[] = [
  { id: 'flat', name: 'Piso de 2 dormitorios', description: 'Apartamento de 70 m² con salón-comedor, cocina, dos dormitorios y baño.', build: flat },
  { id: 'penthouse', name: 'Ático con terraza', description: 'Salón-cocina abierto, un dormitorio y una gran terraza con barandilla de cristal.', build: penthouse },
  { id: 'house', name: 'Casa de dos plantas con jardín', description: 'Planta baja con salón, cocina, despacho y jardín (valla blanca, tapia de ladrillo y cañizo); arriba tres dormitorios y dos baños alicatados, unidos por una escalera. Fachada de monocapa.', build: house },
  { id: 'studio', name: 'Estudio con chaflán', description: 'Estudio de 40 m² con una esquina en diagonal, columna y baño.', build: studio },
  { id: 'office', name: 'Oficina', description: 'Zona de trabajo diáfana con columnas y recepción, sala de reuniones, despacho, aseo y office.', build: office },
  { id: 'bay-flat', name: 'Piso con mirador curvo', description: 'Salón con un mirador redondeado de tres ventanas y un baño cerrado por un tabique curvo con puerta.', build: bayFlat },
  { id: 'round-office', name: 'Oficina con sala redonda', description: 'Esquina del edificio redondeada y una sala de reuniones circular con puerta y ventana en sus muros curvos.', build: roundOffice },
  { id: 'curved-garden', name: 'Casa con terraza y jardín curvos', description: 'Fachada de ladrillo visto, terraza semicircular con barandilla de cristal, jardín cerrado por un seto curvo con cancela y baño alicatado con pared curva.', build: curvedGarden },
];
