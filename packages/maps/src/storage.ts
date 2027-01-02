import { BUILTIN_MAPS, TRAINING, type BuiltinMap } from './builtin';
import { GameMap } from './schema';

/** Instead of a map: each match, a different one of those that ship with the game. */
export const RANDOM_MAP = 'random';
/** One of them, other than `not`, with room for so many. (The firing range is for trying things out.) */
export function randomMap(not = '', people = 1): BuiltinMap {
  const list = BUILTIN_MAPS.filter((m) => m.id !== not && m.id !== 'range' && m.max >= people);
  return list[Math.floor(Math.random() * list.length)] ?? BUILTIN_MAPS[0]!;
}

/**
 * Maps made by the player, kept in the browser. The editor writes them and the game reads them:
 * both are served from the same origin, so they share this storage.
 */
const PREFIX = 'wts:map:';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;
const store = (): Store => localStorage;

export interface MapInfo {
  id: string;
  name: string;
  description: string;
  updatedAt?: string;
  builtin: boolean;
  /** The most who may play at once. */
  max: number;
}

export function listUserMaps(s: Store = store()): GameMap[] {
  const out: GameMap[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (!k?.startsWith(PREFIX)) continue;
    const m = read(s, k);
    if (m) out.push(m);
  }
  return out.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

function read(s: Store, key: string): GameMap | null {
  try {
    const r = GameMap.safeParse(JSON.parse(s.getItem(key) ?? 'null'));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

/** Throws when the browser has no room left. */
export function saveUserMap(m: GameMap, s: Store = store()): GameMap {
  const saved = { ...m, updatedAt: new Date().toISOString() };
  s.setItem(PREFIX + m.id, JSON.stringify(saved));
  return saved;
}

export const deleteUserMap = (id: string, s: Store = store()) => s.removeItem(PREFIX + id);

/** A map by id: the player's own or one that ships with the game. */
export function loadMap(id: string, s: Store = store()): GameMap | null {
  return read(s, PREFIX + id) ?? [...BUILTIN_MAPS, TRAINING].find((m) => m.id === id)?.build() ?? null;
}

export function listMaps(s: Store = store()): MapInfo[] {
  return [
    ...BUILTIN_MAPS.map(({ id, name, description, max }) => ({ id, name, description, max, builtin: true })),
    ...listUserMaps(s).map(({ id, name, description, updatedAt, max }) => ({ id, name, description, updatedAt, max, builtin: false })),
  ];
}
