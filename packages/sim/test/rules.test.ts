import { loadMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { cleanRules, CRAZY, describeRules, fullHealth, Match, modeById, MODES, noSale, prepareMap, RULES, rulesFor, weaponById, type ModeId, type RuleChanges } from '../src';

const NONE = { getItem: () => null, setItem() {}, removeItem() {}, length: 0, key: () => null };
const start = (mode: ModeId, rules?: RuleChanges) => {
  const m = new Match(prepareMap(loadMap('warehouse', NONE)!), { mode, seed: 3, rules });
  const p = m.add({ id: 'me', name: 'Yo', loadout: { primary: 'rifle', secondary: 'pistol' } });
  return { m, p };
};

describe('modificadores', () => {
  it('sin cambios, una partida es como siempre', () => {
    const { m, p } = start('ffa');
    expect(p.weapons.map((w) => w.reserve)).toEqual([weaponById('rifle').reserve, weaponById('pistol').reserve]);
    expect([p.health, p.grenades]).toEqual([100, 2]);
    expect(describeRules(m.rules, m.mode)).toEqual([]);
  });
  it('cambian la munición, las granadas y la vida', () => {
    const { m, p } = start('ffa', { ammo: 50, nades: 4, health: 150 });
    expect(p.weapons[0]!.reserve).toBe(60);
    expect([p.health, fullHealth(p), p.grenades]).toEqual([150, 150, 4]);
    p.weapons[0]!.reserve = 0;
    p.grenades = 0;
    const u = { id: 'x', kind: 'ammo' as const, weapon: undefined, backIn: 0, spot: -1, home: { x: p.x, y: p.y, z: p.z }, x: p.x, y: p.y, z: p.z };
    m.pickups.push(u);
    m.step();
    expect(p.weapons[0]!.reserve).toBe(30);
    expect(p.grenades).toBe(4);
    expect(describeRules(m.rules, m.mode)).toEqual(['Munición al 50 %', '4 granadas', 'Vida al 150 %']);
  });
  it('en No muertos limitan lo que se compra', () => {
    const { m, p } = start('horde', { walls: 0, turrets: 1, crazy: 0, ammo: 25 });
    p.points = 1e6;
    expect(noSale(m, p, 'wall')).toBe('No disponible');
    for (const w of CRAZY) expect(m.buy(p, `w:${w.id}`)).toBe(false);
    expect(m.buy(p, 'w:rifle')).toBe(true);
    expect(p.weapons.find((w) => w.id === 'rifle')!.reserve).toBe(30);
    m.brain!.crate();
    expect(m.horde!.crate).toBeNull();
    const at = { x: p.x + 3, y: p.y, z: p.z, yaw: 0, half: 0.3, id: 99, health: 100, kind: 'gun' as const, aim: 0 };
    m.setWalls([at]);
    expect(noSale(m, p, 'gun')).toBe('Hay demasiadas');
  });
  it('lo que llega de fuera se comprueba', () => {
    expect(cleanRules({ ammo: 37, walls: 4, health: '50', otra: 1, turrets: 6 })).toEqual({ walls: 4 });
    expect(cleanRules({ walls: 4, health: 50 }, modeById('ffa'))).toEqual({ health: 50 });
    expect(cleanRules(null)).toEqual({});
    for (const r of RULES) expect(r.values, r.id).toContain(r.usual);
  });
  it('Objetos no se puede cambiar y los demás modos sí', () => {
    for (const m of MODES) expect(rulesFor(m).length > 0, m.id).toBe(m.id !== 'props');
  });
});
