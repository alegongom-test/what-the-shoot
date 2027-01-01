import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { AID, giftById, idleInput, leastGift, Match, noSale, prepareMap, RIDES, TICK, useOf, type GameEvent, type Input, type PreparedMap } from '../src';

/** The box of reinforcements: a drone and a little tank to drive, and two people to help. */
const maps = new Map<string, PreparedMap>();
const map = (id: string) => {
  if (!maps.has(id)) maps.set(id, prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build()));
  return maps.get(id)!;
};
const loadout = { primary: 'rifle', secondary: 'pistol' };
function game(id = 'warehouse', people = 1) {
  const m = new Match(map(id), { mode: 'horde', seed: 6 });
  const list = Array.from({ length: people }, (_, i) => m.add({ id: `p${i}`, name: `P${i}`, loadout }));
  const me = list[0]!;
  me.points = 20000;
  const events: GameEvent[] = [];
  const run = (s: number, input: Partial<Input> = {}, each?: () => void) => {
    for (let t = 0; t < s && !m.over; t += TICK) {
      m.horde!.left = 99;
      me.input = { ...idleInput(), yaw: me.yaw, ...input };
      each?.();
      m.step();
      events.push(...m.drain());
    }
  };
  run(1);
  return { m, me, list, events, run };
}
const box = (g: ReturnType<typeof game>, gift: 'drone' | 'tank' | 'squad') => g.m.brain!.aid(gift, { x: g.me.x, y: g.me.y, z: g.me.z });

describe('la caja', () => {
  it('se compra una vez, de cerca y con puntos', () => {
    const g = game();
    expect(g.m.buy(g.me, 'x:aid')).toBe(false);
    box(g, 'tank');
    expect(useOf(g.m, g.me)?.kind).toBe('aid');
    g.me.points = giftById('tank')!.price - 1;
    expect(g.m.buy(g.me, 'x:aid')).toBe(false);
    g.me.points = giftById('tank')!.price;
    g.run(TICK, { use: true });
    expect([g.me.points, g.me.ride?.kind, g.m.horde!.aid]).toEqual([0, 'tank', null]);
  });
  it('cada cosa tiene su precio', () => {
    expect((['tank', 'drone', 'squad'] as const).map((id) => giftById(id)!.price)).toEqual([2000, 2500, 5000]);
    expect(leastGift()).toBe(2000);
    const g = game();
    box(g, 'squad');
    g.me.points = 4999;
    expect(g.m.buy(g.me, 'x:aid')).toBe(false);
    g.me.points = 5000;
    expect(g.m.buy(g.me, 'x:aid')).toBe(true);
    expect([g.me.points, g.m.hired.length]).toEqual([0, 2]);
  });
  it('aparece entre rondas, y se va', () => {
    const m = new Match(map('warehouse'), { mode: 'horde', seed: 2 });
    m.add({ id: 'p', name: 'P', loadout });
    let seen = 0;
    for (let r = 1; r < 30; r++) {
      m.brain!.begin(r);
      (m.brain as unknown as { cleared(): void }).cleared();
      if (m.horde!.aid) seen++;
      if (r + 1 < AID.from) expect(m.horde!.aid).toBeNull();
    }
    expect(seen).toBeGreaterThan(3);
    expect(seen).toBeLessThan(20);
  });
});

describe('el dron', () => {
  it('vuela, dispara y vuelve a dejar a cada uno donde estaba y con lo suyo', () => {
    const g = game();
    const was = { x: g.me.x, y: g.me.y, z: g.me.z };
    const mine = g.me.weapons.map((w) => w.id);
    box(g, 'drone');
    g.m.buy(g.me, 'x:aid');
    g.run(1, { jump: true });
    expect(g.me.y).toBeGreaterThan(was.y + 1.1);
    g.run(1.5, { forward: 1, fire: true });
    expect(g.events.some((e) => e.type === 'shot' && e.weapon === 'drone-gun')).toBe(true);
    expect(Math.hypot(g.me.x - was.x, g.me.z - was.z)).toBeGreaterThan(1);
    expect(noSale(g.m, g.me, 'ammo')).toBe('Ahora no');
    g.run(TICK, { use: true });
    expect(g.me.ride).toBeNull();
    expect([g.me.x, g.me.y, g.me.z]).toEqual([was.x, was.y, was.z]);
    expect(g.me.weapons.map((w) => w.id)).toEqual(mine);
    expect(g.me.size).toBe(1);
    g.run(0.1);
    expect(g.m.gadgets).toHaveLength(0);
  });
  it('se acaba con el tiempo, y si lo rompen no pierde vida quien lo lleva', () => {
    const g = game();
    box(g, 'drone');
    g.m.buy(g.me, 'x:aid');
    g.run(RIDES.drone.time + 0.2);
    expect(g.me.ride).toBeNull();
    box(g, 'drone');
    g.m.buy(g.me, 'x:aid');
    g.me.protectedFor = 0;
    g.m.damage(null, g.me, 1000, 'spit', false, g.me, { x: 0, y: 1, z: 0 });
    expect([g.me.ride, g.me.health, g.me.alive, g.me.down]).toEqual([null, 100, true, 0]);
  });
  it('no se sale de ningún mapa ni se mete en las paredes', () => {
    for (const { id } of BUILTIN_MAPS) {
      const g = game(id);
      g.m.brain!.aid('drone', { x: g.me.x, y: g.me.y, z: g.me.z });
      g.m.buy(g.me, 'x:aid');
      const { bounds } = g.m.world;
      let t = 0;
      g.run(25, {}, () => {
        t += TICK;
        const turn = Math.floor(t / 1.7);
        g.me.input = { ...idleInput(), yaw: turn * 2.1, forward: 1, jump: turn % 3 !== 2, crouch: turn % 3 === 2 };
        expect(g.me.x > bounds.minX && g.me.x < bounds.maxX && g.me.z > bounds.minZ && g.me.z < bounds.maxZ, id).toBe(true);
        const q = g.m.world.resolve(g.me.x, g.me.z, g.me.y + 0.05, g.me.y + 0.4, 0.15);
        expect(Math.hypot(q.x - g.me.x, q.z - g.me.z), id).toBeLessThan(0.1);
      });
    }
  }, 60000);
});

describe('el tanque', () => {
  it('atropella, y su cañón no hace daño a los demás', () => {
    const g = game('range', 2);
    const { nav } = g.m.prepared;
    const c = nav.nodes[nav.mainNodes.find((n) => [1, 2, 3, 4, 5, 6, 7, 8].every((k) => nav.straight(nav.nodes[n]!, { ...nav.nodes[n]!, z: nav.nodes[n]!.z - k })))!]!;
    Object.assign(g.me, { ...c, yaw: 0 });
    Object.assign(g.list[1]!, { x: c.x, y: c.y, z: c.z - 6, protectedFor: 0 });
    box(g, 'tank');
    g.m.buy(g.me, 'x:aid');
    g.run(0.6);
    g.run(1.2, { fire: true, yaw: 0, pitch: -0.05 });
    expect(g.events.some((e) => e.type === 'explosion' && e.weapon === 'tank-cannon')).toBe(true);
    expect(g.list[1]!.health).toBe(100);
    g.m.remove('p1');
    g.m.horde!.phase = 'fight';
    const foe = g.m.brain!.bring('walker', { ...c, z: c.z - 3 });
    g.run(1.2, { forward: 1, yaw: 0 });
    expect(foe.health).toBeLessThan(foe.foe!.max);
    expect(g.events.some((e) => e.type === 'hit' && e.weapon === 'tracks')).toBe(true);
    // The second weapon.
    g.run(0.1, { slot: 1 });
    expect(g.m.weapon(g.me).def.id).toBe('tank-gun');
  });
});

describe('los refuerzos', () => {
  it('vienen de dos en dos, como mucho cuatro, luchan y no cuentan como jugadores', () => {
    const g = game();
    for (const n of [2, 4, 4]) {
      box(g, 'squad');
      g.m.buy(g.me, 'x:aid');
      expect(g.m.hired).toHaveLength(n);
    }
    expect(noSale(g.m, g.me, 'x:aid')).toContain('Ya hay 4');
    expect([g.m.people.length, g.m.ranking().length]).toEqual([1, 1]);
    g.m.horde!.phase = 'fight';
    const foes = [0, 1, 2].map(() => g.m.brain!.bring('walker', g.m.prepared.nav.nodes[g.m.prepared.nav.mainNodes[40]!]!));
    g.run(25, {}, () => (g.me.health = 100));
    expect(foes.filter((f) => !f.alive).length).toBeGreaterThan(0);
  });
  it('al caer desaparecen, y sin nadie más en pie se acaba la partida', () => {
    const g = game();
    box(g, 'squad');
    g.m.buy(g.me, 'x:aid');
    const [a] = g.m.hired;
    g.m.damage(null, a!, 1e4, 'claw', false, a!, { x: 0, y: 1, z: 0 });
    g.run(0.1);
    expect(g.m.hired).toHaveLength(1);
    expect(g.m.player(a!.id)).toBeUndefined();
    g.me.protectedFor = 0;
    g.m.damage(null, g.me, 1e4, 'claw', false, g.me, { x: 0, y: 1, z: 0 });
    g.run(0.1);
    expect(g.m.over).toBe(true);
  });
  it('en práctica también, sin pelearse con nadie', () => {
    const m = new Match(map('range'), { mode: 'practice', seed: 4 });
    const p = m.add({ id: 'p', name: 'P', loadout });
    m.add({ id: 'd0', name: 'D', bot: 'dummy', loadout });
    expect([m.buy(p, 'a:squad'), m.buy(p, 'a:tank')]).toEqual([true, true]);
    for (let t = 0; t < 5; t += TICK) m.step();
    expect([p.ride!.health, m.hired.length, m.player('d0')!.health]).toEqual([RIDES.tank.health, 2, 100]);
  });
});
