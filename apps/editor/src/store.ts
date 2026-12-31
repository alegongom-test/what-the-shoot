import { addLevel, emptyPlanContent, levelExists, levelIndex, levelView, newId, removeLevel, renameLevel, type LevelId, type PlanContent, type WallKind } from '@wts/core';
import { BUILTIN_MAPS, deleteUserMap, loadMap, newMap, parseMapFile, saveUserMap, type GameMap, type Pickup, type Spawn } from '@wts/maps';
import { checkMap } from '@wts/sim';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import * as ops from './ops';

/** The map being edited, its history and what's selected. Every change goes through `edit`. */
export const map = shallowRef<GameMap | null>(null);
export const level = ref<LevelId>(null);
export const sel = ref<ops.Sel | null>(null);
/** The floor on screen, as a plan of its own. */
export const view = computed<PlanContent | null>(() => (map.value ? levelView(map.value.plan, level.value) : null));

export type Tool = 'select' | 'wall' | 'rect' | 'opening' | 'object' | 'light' | 'relief' | 'spot';
export const tool = ref<Tool>('select');
export const options = reactive({
  wall: 'wall' as WallKind,
  opening: 'door',
  object: 'crate',
  /** Angle of the next object, radians. */
  turn: 0,
  spot: { kind: 'spawns' as ops.SpotKind, team: undefined as Spawn['team'], pickup: 'health' as Pickup['kind'], weapon: 'shotgun', gate: 'Puerta 1', price: 750 },
  /** Hollows, mounds and rivers. */
  ground: { shape: 'area', height: -0.8, bank: 1.5, water: 0.5, width: 3 } as ops.Ground,
  grid: 0.1,
});
/** Messages at the bottom of the plan. */
export const message = ref('');
let messageTimer = 0;
export function say(t: string) {
  message.value = t;
  clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => (message.value = ''), 3500);
}

// ---------- history ----------
type Snap = { map: GameMap; level: LevelId };
const past = shallowRef<Snap[]>([]);
const future = shallowRef<Snap[]>([]);
export const canUndo = computed(() => past.value.length > 0);
export const canRedo = computed(() => future.value.length > 0);
let lastKey = '';
let lastAt = 0;

const push = () => {
  past.value = [...past.value.slice(-99), { map: map.value!, level: level.value }];
  future.value = [];
};
/** Call when a drag starts moving: the whole drag is one step back. Then edit with `live`. */
export function beginGesture() {
  if (map.value) push();
  lastKey = '';
}
/**
 * Applies a change. Repeated changes with the same `key` in a row (typing, sliders) count as one
 * step of the history.
 */
export function edit(fn: (m: GameMap) => GameMap, o: { live?: boolean; key?: string } = {}) {
  if (!map.value) return;
  const next = fn(map.value);
  if (next === map.value) return;
  if (!o.live) {
    const now = Date.now();
    if (!o.key || o.key !== lastKey || now - lastAt > 1200) push();
    lastKey = o.key ?? '';
    lastAt = now;
  }
  set(next);
}
export const editFloor = (fn: (c: PlanContent) => PlanContent, o?: { live?: boolean; key?: string }) => edit((m) => ops.editFloor(m, level.value, fn), o);

function set(next: GameMap) {
  map.value = next;
  if (!levelExists(next.plan, level.value)) level.value = null;
  if (sel.value && !ops.exists(next, level.value, sel.value)) sel.value = null;
  scheduleSave();
}
function travel(from: typeof past, to: typeof past) {
  const s = from.value.at(-1);
  if (!s || !map.value) return;
  to.value = [...to.value, { map: map.value, level: level.value }];
  from.value = from.value.slice(0, -1);
  lastKey = '';
  level.value = s.level;
  set(s.map);
}
export const undo = () => travel(past, future);
export const redo = () => travel(future, past);

// ---------- selection ----------
export const patch = (p: Record<string, unknown>, key = Object.keys(p).join()) => sel.value && edit((m) => ops.patch(m, level.value, sel.value!, p), { key: `${sel.value.id}.${key}` });
export function removeSelected() {
  const s = sel.value;
  if (!s) return;
  if (s.kind === 'room') return say('Una sala desaparece al borrar una de sus paredes.');
  edit((m) => ops.remove(m, level.value, s));
}
export function duplicateSelected() {
  const r = sel.value && map.value && ops.duplicate(map.value, level.value, sel.value);
  if (!r) return;
  edit(() => r.map);
  if (ops.exists(r.map, level.value, r.sel)) sel.value = r.sel;
  else say('No cabe otro igual al lado.');
}
export function rotateSelected(by: number) {
  const s = sel.value;
  if (s?.kind === 'furniture')
    editFloor((c) => {
      const f = c.furniture.find((x) => x.id === s.id)!;
      return ops.moveFurniture(c, s.id, [f.position[0], f.position[1]], f.rotationY + by);
    });
  if (s?.kind === 'lifts') edit((m) => ops.patch(m, level.value, s, { rot: m.lifts.find((x) => x.id === s.id)!.rot + by }));
  if (s?.kind === 'spawns') edit((m) => ops.patch(m, level.value, s, { yaw: m.spawns.find((x) => x.id === s.id)!.yaw + by }));
}
export function nudge(dx: number, dy: number) {
  const s = sel.value;
  if (!s) return;
  const key = `${s.id}.nudge`;
  if (ops.isSpot(s.kind)) {
    // It stays in its way through.
    if (s.kind === 'gates') return;
    const { p } = ops.spotOf(map.value!, s)!;
    return edit((m) => ops.patch(m, level.value, s, { p: [p[0] + dx, p[1] + dy] }), { key });
  }
  editFloor((c) => {
    if (s.kind === 'furniture') {
      const f = c.furniture.find((x) => x.id === s.id)!;
      return ops.moveFurniture(c, s.id, [f.position[0] + dx, f.position[1] + dy]);
    }
    if (s.kind === 'light') return { ...c, lights: c.lights.map((l) => (l.id === s.id ? { ...l, position: [l.position[0] + dx, l.position[1] + dy, l.position[2]] } : l)) };
    if (s.kind === 'wall') return ops.moveWallBy(c, s.id, [dx, dy]);
    if (s.kind === 'relief') return ops.moveRelief(c, s.id, [dx, dy]);
    if (s.kind === 'node') {
      const n = c.walls.nodes.find((x) => x.id === s.id)!;
      return ops.moveNodeTo(c, s.id, [n.p[0] + dx, n.p[1] + dy]);
    }
    return c;
  }, { key });
}

// ---------- floors ----------
export function newLevel() {
  const r = addLevel(map.value!.plan, { copyBelow: true });
  edit((m) => ({ ...m, plan: r.content }));
  goTo(r.id);
  say('Planta nueva con el contorno de la de abajo. Para subir, pon una escalera abajo o un ascensor por fuera.');
}
export function dropLevel(id: string) {
  edit((m) => ops.pruneSpots({ ...m, plan: removeLevel(m.plan, id) }));
}
export const nameLevel = (id: string, name: string) => edit((m) => ({ ...m, plan: renameLevel(m.plan, id, name) }), { key: id });
export function goTo(id: LevelId) {
  sel.value = null;
  level.value = id;
}

// ---------- files and storage ----------
export const saved = ref<'ok' | 'pending' | 'error'>('ok');
let saveTimer = 0;
function scheduleSave() {
  saved.value = 'pending';
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 500);
}
export function saveNow(): boolean {
  clearTimeout(saveTimer);
  if (!map.value || saved.value === 'ok') return true;
  try {
    saveUserMap(map.value);
    saved.value = 'ok';
    return true;
  } catch {
    saved.value = 'error';
    return false;
  }
}
addEventListener('pagehide', saveNow);

export function open(m: GameMap, store = false) {
  saveNow();
  past.value = [];
  future.value = [];
  sel.value = null;
  level.value = null;
  tool.value = 'select';
  map.value = m;
  if (store) scheduleSave();
}
export function close() {
  if (!saveNow()) return say('No se ha podido guardar: exporta el mapa a un fichero para no perderlo.');
  map.value = null;
}
/** A new map: empty, or a copy of one that ships with the game or of the player's. */
export function create(from?: string) {
  const id = newId();
  const base = from ? loadMap(from) : null;
  if (!base) return open(newMap(id, 'Mapa nuevo', emptyPlanContent()), true);
  open({ ...base, id, name: `${base.name} (copia)`.slice(0, 60), updatedAt: undefined }, true);
}
/** Opens a map for editing; the ones that ship with the game are copied first. */
export function openById(id: string) {
  if (BUILTIN_MAPS.some((b) => b.id === id)) return create(id);
  const m = loadMap(id);
  if (m) open(m);
}
export async function importFile(f: File) {
  const m = parseMapFile(await f.text(), newId);
  open({ ...m, id: newId() }, true);
}
export function exportFile(m: GameMap = map.value!) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/json' }));
  a.download = `${m.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.wts.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const deleteMap = (id: string) => deleteUserMap(id);

// ---------- is it playable? ----------
export const check = shallowRef<ReturnType<typeof checkMap> | null>(null);
let checkTimer = 0;
watch(map, (m) => {
  clearTimeout(checkTimer);
  if (!m) return void (check.value = null);
  checkTimer = window.setTimeout(() => (check.value = checkMap(m)), 450);
});
/** Colours of the parts doors divide the map into, by room, while they're being placed or looked at. */
export const zoneColors = computed<Map<string, string> | null>(() => {
  const gates = check.value?.prepared?.gates;
  const about = (k?: ops.SelKind) => k === 'gates' || k === 'depot';
  if (!gates || !view.value || !(about(sel.value?.kind) || (tool.value === 'spot' && about(options.spot.kind)))) return null;
  const at = levelIndex(map.value!.plan, level.value);
  return new Map(view.value.rooms.flatMap((r) => {
    const z = gates.zoneOfRoom(at, r.id);
    return z === undefined ? [] : [[r.id, z === gates.start ? '#dfe6ec' : ZONES[(z - +(z > gates.start)) % ZONES.length]!] as const];
  }));
});
const ZONES = ['#3aa0ff', '#ff7ac0', '#4fd07a', '#ff9a3a', '#a987ff', '#38d6d0', '#ff5f57', '#d9d04a'];
/** Writes down the spots the game would choose by itself, to adjust them from there. */
export function fillSpots() {
  const r = checkMap({ ...map.value!, spawns: [], pickups: [], zones: [] });
  if (!r.prepared || r.errors.length) return say(r.errors[0] ?? 'El mapa aún no se puede jugar.');
  const { spawns, pickups, zones } = r.prepared.map;
  const fresh = <T extends { id: string }>(l: T[]) => l.map((x) => ({ ...x, id: newId() }));
  sel.value = null;
  edit((m) => ({ ...m, spawns: fresh(spawns), pickups: fresh(pickups), zones: fresh(zones) }));
}
/** Saves and opens the game with this map. */
export function play() {
  if (!saveNow()) return say('No se ha podido guardar el mapa: no queda espacio en el navegador.');
  window.open(`../?map=${encodeURIComponent(map.value!.id)}`, 'wts-game');
}
