import { emptyPlanContent } from '@wts/core';
import { describe, expect, it } from 'vitest';
import { BUILTIN_MAPS, deleteUserMap, GameMap, listMaps, listUserMaps, loadMap, newMap, parseMapFile, saveUserMap } from '../src';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
};
const id = () => 'nuevo';

describe('map files', () => {
  it.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('%s survives being exported and read back', (_id, m) => {
    const map = GameMap.parse(m.build());
    expect(JSON.stringify(parseMapFile(JSON.stringify(map), id))).toBe(JSON.stringify(map));
  });

  it('reads a Walk Your Place plan as a map without game spots', () => {
    const m = parseMapFile(JSON.stringify({ format: 'walk-your-place', version: 1, name: 'Mi piso', content: BUILTIN_MAPS[0]!.build().plan }), id);
    expect(m).toMatchObject({ id: 'nuevo', name: 'Mi piso', spawns: [], pickups: [], zones: [] });
    expect(m.plan.walls.edges.length).toBeGreaterThan(3);
  });

  it('explains what is wrong with a bad file', () => {
    expect(() => parseMapFile('hola', id)).toThrow('JSON válido');
    expect(() => parseMapFile('{"a":1}', id)).toThrow('No es un mapa');
    expect(() => parseMapFile('null', id)).toThrow('No es un mapa');
    expect(() => parseMapFile('{"format":"wts-map","version":99}', id)).toThrow('más nueva');
    expect(() => parseMapFile('{"format":"wts-map","version":1}', id)).toThrow('dañado');
  });
});

describe('saved maps', () => {
  it('saves, lists, loads and deletes', () => {
    const s = memory();
    saveUserMap(newMap('mio', 'Mío', emptyPlanContent()), s);
    expect(listUserMaps(s).map((m) => m.id)).toEqual(['mio']);
    expect(loadMap('mio', s)?.updatedAt).toBeTruthy();
    expect(listMaps(s)).toHaveLength(BUILTIN_MAPS.length + 1);
    deleteUserMap('mio', s);
    expect(loadMap('mio', s)).toBeNull();
  });

  it('skips damaged entries and still finds the built-in maps', () => {
    const s = memory();
    s.setItem('wts:map:roto', '{');
    s.setItem('otra-app', '1');
    expect(listUserMaps(s)).toEqual([]);
    expect(loadMap(BUILTIN_MAPS[0]!.id, s)?.name).toBe(BUILTIN_MAPS[0]!.build().name);
  });
});
