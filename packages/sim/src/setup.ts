import { catalogById, groundOf, isOutdoor, listLevels, levelElevation, levelView, pointInRing, type FurnitureItem } from '@wts/core';
import { liftRing, type GameMap, type Pickup, type Spawn, type Zone } from '@wts/maps';
import { Gates } from './gates';
import { modeById, type ModeId } from './modes';
import { Nav } from './nav';
import { roomAtPoint, spotToWorld } from './rooms';
import { World, type Vec3 } from './world';

/**
 * Makes any plan playable: fills in the spawns, pickups and zones a map doesn't define, spread
 * over the reachable area. Deterministic, so every client of a match gets the same ones.
 */
export interface PreparedMap {
  map: GameMap;
  world: World;
  nav: Nav;
  /** Where something can be left on the floor: with room around, and within reach. */
  spots: Vec3[];
  /** Doors to pay for, if the map has any. They're open until a match closes them. */
  gates: Gates | null;
}

/** Against the undead there are already many things moving: how many loose objects and how many on wheels a map keeps. */
const CLUTTER = { loose: 20, wheels: 4 };
/**
 * The map as a mode plays it. Against the undead, those full of small things (a hypermarket) keep only a few,
 * spread all over. Whoever prepares a match does it once, and everybody gets the same one.
 */
export function mapFor(map: GameMap, mode: ModeId): GameMap {
  if (!modeById(mode).coop) return map;
  const had = lighter.get(map);
  if (had) return had;
  const { plan } = map;
  const all = [plan, ...plan.levels].flatMap((l) => l.furniture);
  const gone = new Set<string>();
  const trim = (ids: string[], most: number) => ids.forEach((id, i) => Math.floor((i * most) / ids.length) === Math.floor(((i - 1) * most) / ids.length) && ids.length > most && gone.add(id));
  trim(all.filter((f) => catalogById(f.catalogId)?.loose).map((f) => f.id), CLUTTER.loose);
  trim(all.filter((f) => catalogById(f.catalogId)?.wheels).map((f) => f.id), CLUTTER.wheels);
  if (!gone.size) return map;
  const less = <T extends { furniture: FurnitureItem[] }>(l: T): T => ({ ...l, furniture: l.furniture.filter((f) => !gone.has(f.id)) });
  const made = { ...map, plan: { ...less(plan), levels: plan.levels.map(less) } };
  lighter.set(map, made);
  return made;
}
const lighter = new WeakMap<GameMap, GameMap>();

export function prepareMap(map: GameMap): PreparedMap {
  const had = ready.get(map);
  const made = had ? again(map, had) : prepare(map);
  if (!had) ready.set(map, made);
  return made;
}
/** What has been worked out of each map, for its next match. */
const ready = new WeakMap<GameMap, PreparedMap>();
function again(map: GameMap, had: PreparedMap): PreparedMap {
  const world = worldOf(map);
  const nav = had.nav.over(world);
  for (const l of world.lifts) l.seal(false);
  return { map: had.map, world, nav, spots: had.spots, gates: gatesOf(had.map, world, nav) };
}
const worldOf = (map: GameMap) => new World(map.plan, map.border, map.lifts, map.sealed, map.border === 'sea' ? map.sea : null);
const gatesOf = (map: GameMap, world: World, nav: Nav) => (map.gates?.length ? new Gates(map, world, nav) : null);

function prepare(map: GameMap): PreparedMap {
  const world = worldOf(map);
  const nav = new Nav(world);
  for (const l of world.lifts) l.seal(false);
  const auto = autoSpots(map, nav);
  const full: GameMap = {
    ...map,
    spawns: map.spawns.length ? map.spawns : auto.spawns,
    pickups: map.pickups.length ? map.pickups : auto.pickups,
    zones: map.zones.length ? map.zones : auto.zones,
  };
  const spots = roomy(nav);
  return { map: full, world, nav, spots, gates: gatesOf(full, world, nav) };
}

const roomyOf = new WeakMap<Nav, Vec3[]>();
function roomy(nav: Nav): Vec3[] {
  let list = roomyOf.get(nav);
  if (!list) roomyOf.set(nav, (list = nav.mainNodes.map((i) => nav.nodes[i]!).filter((p) => onFloor(nav, p) && open(nav, p))));
  return list;
}

/** Points far from each other among the reachable nodes (farthest-point sampling). */
function spread(nav: Nav, n: number, taken: Vec3[] = []): Vec3[] {
  const nodes = roomy(nav);
  const pool = nodes.length ? nodes : nav.mainNodes.map((i) => nav.nodes[i]!);
  if (!pool.length) return [];
  const out: Vec3[] = [];
  const d = pool.map(() => Infinity);
  const visit = (q: Vec3) => pool.forEach((p, i) => (d[i] = Math.min(d[i]!, Math.hypot(p.x - q.x, p.z - q.z) + Math.abs(p.y - q.y) * 3)));
  taken.forEach(visit);
  if (!taken.length) {
    // Start at a corner of the map.
    let k = 0;
    pool.forEach((p, i) => p.x + p.z < pool[k]!.x + pool[k]!.z && (k = i));
    out.push(pool[k]!);
    visit(pool[k]!);
  }
  while (out.length < n) {
    let k = 0;
    d.forEach((v, i) => v > d[k]! && (k = i));
    if (d[k]! < 0.6) break;
    out.push(pool[k]!);
    visit(pool[k]!);
  }
  return out;
}

/** In a room and on its floor: not halfway up a staircase. */
const onFloor = (nav: Nav, p: Vec3) => {
  const at = roomAtPoint(nav.world.plan, p);
  const base = at?.level === null ? (groundOf(nav.world.plan)?.at(p.x, -p.z) ?? 0) : 0;
  // (Nor in the water.)
  return !!at && Math.abs(p.y - levelElevation(nav.world.plan, at.level) - base) < 0.3 && !nav.world.depth(p);
};
/** Some room around: not wedged in a corner. */
const open = (nav: Nav, p: Vec3) => {
  const r = nav.world.resolve(p.x, p.z, p.y + 0.42, p.y + 1.7, 0.45);
  return Math.hypot(r.x - p.x, r.z - p.z) < 0.02;
};

function spot(nav: Nav, p: Vec3, id: string) {
  const at = roomAtPoint(nav.world.plan, p);
  return { id, p: [p.x, -p.z] as [number, number], level: at?.level ?? null };
}

/** Yaw with the longest clear view of the map itself (not of the fields beyond a low fence). */
function bestYaw(nav: Nav, p: Vec3): { yaw: number; clear: boolean } {
  const fits = (x: number, z: number) => {
    const r = nav.world.resolve(x, z, p.y + 0.42, p.y + 1.7, 0.34);
    return Math.hypot(r.x - x, r.z - z) < 0.02;
  };
  let best = 0;
  let far = -1;
  for (let i = 0; i < 16; i++) {
    const yaw = (i * Math.PI) / 8;
    const d = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
    const clear = nav.world.raycast({ x: p.x, y: p.y + 1.6, z: p.z }, d, 40, 'see')?.t ?? 40;
    let t = 0;
    while (t < clear && roomAtPoint(nav.world.plan, { x: p.x + d.x * (t + 0.5), y: p.y, z: p.z + d.z * (t + 0.5) })) t += 0.5;
    t = Math.min(t, clear);
    // One sees over a crate, but doesn't walk through it.
    let walk = 0;
    while (walk < 1.8 && fits(p.x + d.x * (walk + 0.15), p.z + d.z * (walk + 0.15))) walk += 0.15;
    if (walk < 1.8 || t < 2) t /= 1000;
    if (t > far) {
      far = t;
      best = yaw;
    }
  }
  return { yaw: best, clear: far >= 2 };
}

/** The point itself or, if it's boxed in, the nearest one with a way out ahead. */
function facing(nav: Nav, p: Vec3): { at: Vec3; yaw: number } {
  const here = bestYaw(nav, p);
  if (here.clear) return { at: p, yaw: here.yaw };
  const near = nav.mainNodes
    .map((i) => nav.nodes[i]!)
    .map((n) => ({ n, d: Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - p.y) * 4 }))
    .filter((x) => x.d < 4)
    .sort((a, b) => a.d - b.d);
  for (const { n } of near) {
    if (!open(nav, n)) continue;
    const y = bestYaw(nav, n);
    if (y.clear) return { at: n, yaw: y.yaw };
  }
  return { at: p, yaw: here.yaw };
}

export function autoSpots(map: GameMap, nav: Nav): { spawns: Spawn[]; pickups: Pickup[]; zones: Zone[] } {
  const size = nav.mainNodes.length * 0.09; // m² walkable
  const spawnsAt = spread(nav, Math.min(map.max, Math.max(6, Math.round(size / 12))));
  // Teams: split along the longest axis of the map.
  const xs = spawnsAt.map((p) => p.x);
  const zs = spawnsAt.map((p) => p.z);
  const alongX = Math.max(...xs) - Math.min(...xs) >= Math.max(...zs) - Math.min(...zs);
  const order = [...spawnsAt].sort((a, b) => (alongX ? a.x - b.x : a.z - b.z));
  const spawns: Spawn[] = spawnsAt.map((p, i) => {
    const r = order.indexOf(p) / Math.max(1, order.length - 1);
    const { at, yaw } = facing(nav, p);
    return { ...spot(nav, at, `spawn-${i}`), yaw, ...(r < 0.4 ? { team: 'a' as const } : r > 0.6 ? { team: 'b' as const } : {}) };
  });
  const bag: Omit<Pickup, 'id' | 'p' | 'level'>[] = [
    { kind: 'weapon', weapon: 'rocket-launcher' },
    { kind: 'health' },
    { kind: 'armor' },
    { kind: 'ammo' },
    { kind: 'weapon', weapon: 'shotgun' },
    { kind: 'health' },
    { kind: 'weapon', weapon: 'missile-launcher' },
    { kind: 'ammo' },
    { kind: 'weapon', weapon: 'grenade-launcher' },
    { kind: 'health' },
    { kind: 'weapon', weapon: 'sniper' },
    { kind: 'armor' },
  ];
  const world = (s: { p: [number, number]; level: string | null }) => spotToWorld(map.plan, s);
  const pickAt = spread(nav, Math.min(bag.length, Math.max(4, Math.round(size / 18))), (map.spawns.length ? map.spawns : spawns).map(world));
  const pickups: Pickup[] = pickAt.map((p, i) => ({ ...spot(nav, p, `pickup-${i}`), ...bag[i]! }));
  const zoneAt = spread(nav, 3, (map.spawns.length ? map.spawns : spawns).map(world).slice(0, 4));
  const zones: Zone[] = zoneAt.map((p, i) => ({ ...spot(nav, p, `zone-${i}`), r: 2 }));
  return { spawns, pickups, zones };
}

/** What stops a map from being played, in words for the editor. Empty: it's fine. */
export function checkMap(map: GameMap): { errors: string[]; warnings: string[]; prepared: PreparedMap | null } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!map.plan.walls.edges.length) return { errors: ['El mapa está vacío: dibuja al menos una sala cerrada.'], warnings, prepared: null };
  if (!map.plan.rooms.length) errors.push('No hay ninguna sala cerrada: las paredes tienen que formar un recinto.');
  const prepared = prepareMap(map);
  const { nav } = prepared;
  const area = nav.mainNodes.length * 0.09;
  if (area < 8) errors.push('Casi no queda suelo libre por el que moverse.');
  else if (area < 35) warnings.push(`El mapa es pequeño (${Math.round(area)} m² libres): mejor con pocos bots.`);
  const bad = (list: { p: [number, number]; level: string | null }[]) => list.filter((s) => !nav.reachable(spotToWorld(map.plan, s))).length;
  const say = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
  const s = bad(map.spawns);
  if (s && s === map.spawns.length) errors.push('Ningún punto de aparición está en una zona accesible.');
  else if (s) warnings.push(`${say(s, 'punto de aparición está', 'puntos de aparición están')} en un sitio inaccesible y no se usará.`);
  const k = bad(map.pickups);
  if (k) warnings.push(`${say(k, 'objeto recogible está', 'objetos recogibles están')} en un sitio inaccesible.`);
  const z = bad(map.zones);
  if (z) warnings.push(`${say(z, 'zona de control está', 'zonas de control están')} en un sitio inaccesible.`);
  const floors = listLevels(map.plan);
  if (map.lifts.length && floors.length < 2) warnings.push('Los ascensores necesitan al menos dos plantas.');
  prepared.world.lifts.forEach((l, i) => {
    const closed = floors.filter((_, k) => nav.stops[i]![k]! < 0);
    if (closed.length) warnings.push(`El ascensor ${i + 1} no tiene salida en ${closed.map((f) => f.name.toLowerCase()).join(' ni en ')}: hace falta un hueco en la pared, justo delante.`);
    const ring = liftRing(l.spec);
    const inside = floors.some((f, k) => levelView(map.plan, f.id).rooms.some((r) => r.kind !== 'void' && (k > 0 || !isOutdoor(r)) && ring.some((p) => pointInRing([p[0] * 0.9 + l.spec.p[0] * 0.1, p[1] * 0.9 + l.spec.p[1] * 0.1], r.polygon))));
    if (inside) warnings.push(`El ascensor ${i + 1} atraviesa una sala: tiene que ir por fuera, pegado a la pared exterior.`);
  });
  const { gates } = prepared;
  if (gates) {
    const quote = (names: string[]) => [...new Set(names)].map((n) => `«${n}»`).join(', ');
    if (gates.astray.length) errors.push(`La puerta de pago ${quote(gates.astray)} no está sobre ningún hueco de puerta.`);
    const idle = gates.idle();
    if (idle.length) warnings.push(`La puerta de pago ${quote(idle)} no cierra nada: se puede rodear.`);
    if (gates.lost()) warnings.push('Hay una parte del mapa a la que no se llega ni abriendo todas las puertas de pago.');
    const leaks = gates.leaks();
    if (leaks.length) warnings.push(`Se puede entrar sin pagar, saltando o dejándose caer, en ${quote(leaks)}. En la partida lo impedirá una pared invisible.`);
    if (map.depot && !gates.depot) warnings.push('El baúl de refuerzos está en un sitio inaccesible.');
    else if (gates.depot && gates.zoneAt(gates.depot) === gates.start) warnings.push('El baúl de refuerzos está en la zona inicial: lo suyo es ponerlo tras una puerta.');
  } else if (map.depot) warnings.push('El baúl de refuerzos solo sale en mapas con puertas de pago.');
  if (!map.spawns.length) warnings.push('Sin puntos de aparición: el juego los repartirá automáticamente.');
  return { errors, warnings, prepared };
}
