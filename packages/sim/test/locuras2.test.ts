import { detectRooms, emptyPlanContent, footprintToWalls, rectFootprint } from '@wts/core';
import { newMap } from '@wts/maps';
import { beforeEach, describe, expect, it } from 'vitest';
import { ALL_WEAPONS, foeById, idleInput, Match, prepareMap, ROLLS, SHRUNK, TICK, weaponById, weaponName, type FoeKind, type GameEvent, type Player } from '../src';

const c = emptyPlanContent();
c.footprint = rectFootprint(30, 12);
c.walls = footprintToWalls(c.footprint, c.walls, { thickness: 0.2 });
c.rooms = detectRooms(c.walls);
const prepared = prepareMap(newMap('sala', 'Sala', c));

let m: Match;
let me: Player;
let events: GameEvent[];
beforeEach(() => {
  m = new Match(prepared, { mode: 'horde', seed: 5 });
  me = m.add({ id: 'me', name: 'Yo', loadout: { primary: 'rifle', secondary: 'pistol' } });
  Object.assign(me, { x: 4, y: 0, z: -6, yaw: -Math.PI / 2, protectedFor: 0 });
  me.input = { ...idleInput(), yaw: me.yaw };
  events = [];
});
const run = (s: number, each?: () => void) => {
  for (let t = 0; t < s; t += TICK) {
    m.brain!.state.left = 99;
    each?.();
    m.step();
    events.push(...m.drain());
  }
};
const foe = (kind: FoeKind, x: number, z = -6) => {
  const f = m.brain!.bring(kind, { x, y: 0, z });
  Object.assign(f, { health: 1e4 });
  f.foe!.max = 1e4;
  f.foe!.frozen = 99;
  return f;
};
const hold = (id: string) => m.give(me, []) ?? Object.assign(me, { weapons: [m.fresh(me, id)], current: 0, swapping: 0, ads: 1 });
const shoot = () => {
  me.input.ads = true;
  me.input.fire = true;
  run(TICK * 2);
  me.input.fire = false;
};

describe('armas locas nuevas', () => {
  it('todas tienen nombre y su sitio en la lista', () => {
    expect(new Set(ALL_WEAPONS.map((w) => w.id)).size).toBe(56);
    expect(weaponName('petardo')).toBe('Traca');
    expect(ROLLS.reduce((n, r) => n + r.chance, 0)).toBeCloseTo(1);
  });
  it('Pulgarcito encoge, y a los encogidos se los pisa', () => {
    const f = foe('walker', 9);
    f.foe!.frozen = 0;
    hold('pulgarcito');
    shoot();
    expect(f.foe!.shrunk).toBeGreaterThan(7);
    run(0.1);
    expect(f.size).toBeCloseTo(SHRUNK.size);
    me.yaw = -Math.PI / 2;
    run(3, () => Object.assign(me.input, { forward: 1, fire: false, yaw: Math.atan2(-(f.x - me.x), -(f.z - me.z)) }));
    expect(f.alive).toBe(false);
    expect(events.some((e) => e.type === 'squash')).toBe(true);
  });
  it('se les pasa, y a un jefe apenas le afecta', () => {
    const f = foe('butcher', 9);
    hold('pulgarcito');
    shoot();
    run(0.1);
    expect(f.size).toBeCloseTo(foeById('butcher').size * SHRUNK.boss);
    run(8.2);
    expect(f.size).toBeCloseTo(foeById('butcher').size);
  });
  it('la Tragaperras da de todo, y el premio gordo da puntos', () => {
    const seen = new Set<number>();
    for (let i = 0; i < 90; i++) {
      const f = foe('walker', 7);
      hold('tragaperras');
      const before = me.points;
      const from = events.length;
      shoot();
      const e = events.slice(from).find((x) => x.type === 'slots') as Extract<GameEvent, { type: 'slots' }>;
      seen.add(e.roll);
      if (e.roll === 3) expect(me.points - before).toBeGreaterThan(300);
      m.remove(f.id);
      me.cooldown = 0;
      run(TICK);
    }
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });
  it('el Ensartador los atraviesa a todos, cada vez más fuerte', () => {
    const list = [8, 11, 14].map((x) => foe('walker', x));
    hold('aguja');
    run(0.4, () => (me.input.ads = true));
    shoot();
    const hurt = list.map((f) => 1e4 - f.health);
    expect(hurt[0]).toBeGreaterThan(200);
    expect(hurt[1]).toBeGreaterThan(hurt[0]!);
    expect(hurt[2]).toBeGreaterThan(hurt[1]!);
  });
  it('la Traca suelta siete petardos que buscan a los demás, y a quien dispara no le hace nada', () => {
    const list = [[16, -3], [18, -9], [21, -6]].map(([x, z]) => foe('walker', x!, z));
    hold('traca');
    shoot();
    let most = 0;
    run(3, () => (most = Math.max(most, m.projectiles.filter((p) => p.weapon === 'petardo').length)));
    expect(most).toBe(weaponById('traca').crazy!.power);
    for (const f of list) expect(f.health).toBeLessThan(1e4 - 40);
    expect(me.health).toBe(100);
    expect(m.projectiles).toHaveLength(0);
  });
});
