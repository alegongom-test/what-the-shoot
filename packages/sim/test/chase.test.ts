import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { CHASE, CHASE_KIT, chestAt, eyeAt, HULLS, hullAt, idleInput, Match, prepareMap, skyOf, SMOKE, TICK, type ChaseRole, type GameEvent, type HullKind, type Player } from '../src';
import { veiled } from '../src/chase';

const valley = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'valley')!.build());
const quarry = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'quarry')!.build());
const loadout = { primary: 'rifle', secondary: 'pistol' };

function hunt(n: number, opts: { seed?: number; map?: typeof valley; wishes?: Record<string, ChaseRole>; been?: string[] } = {}) {
  const m = new Match(opts.map ?? valley, { mode: 'chase', seed: opts.seed ?? 3, wishes: new Map(Object.entries(opts.wishes ?? {})), been: new Set(opts.been) });
  const people = Array.from({ length: n }, (_, i) => m.add({ id: `p${i}`, name: `P${i}`, loadout }));
  const events: GameEvent[] = [];
  const run = (s: number, each?: () => void) => {
    for (let t = 0; t < s - 1e-6 && !m.over; t += TICK) {
      each?.();
      m.step(TICK);
      events.push(...m.drain());
    }
  };
  run(TICK);
  const driver = (kind: HullKind) => m.people.find((p) => p.ride?.kind === kind)!;
  /** Past the seconds to hide, with the zone wherever it suits. */
  const open = () => run(CHASE.ready + 0.1);
  return { m, people, events, run, open, heli: driver('heli'), jeep: driver('jeep'), prey: () => m.people.filter((p) => p.team === 'b'), all: <T extends GameEvent['type']>(t: T) => events.filter((e) => e.type === t) as Extract<GameEvent, { type: T }>[] };
}
const spec = (m: Match, id: string) => m.fresh(m.people[0]!, id) && m.weapon({ ...m.people[0]!, weapons: [m.fresh(m.people[0]!, id)], current: 0 } as Player).def.projectile!;
const shot = (m: Match, by: Player | null, to: Player, n: number) => m.damage(by, to, n, 'montero', false, chestAt(to), { x: 1, y: 0, z: 0 });
/** Everybody where they should be, so that nothing but what's being tried happens. */
const shelter = (m: Match) => void (m.chase!.out = {});

describe('caza del humano', () => {
  it('dos cazan y el resto va a pie, cada uno con lo suyo', () => {
    const { m, heli, jeep, prey } = hunt(12);
    expect([heli.team, jeep.team, prey().length]).toEqual(['a', 'a', 10]);
    for (const p of [heli, jeep]) expect([p.health, p.ride!.health, p.weapons.map((w) => [w.id, w.mag]), p.grenades]).toEqual([CHASE.health, 400, [[CHASE_KIT.hunter[0], 1]], 0]);
    for (const p of prey()) {
      expect([p.weapons.map((w) => w.id), p.throwable, p.grenades]).toEqual([[...CHASE_KIT.ground], SMOKE, 1]);
      // Three missiles of each, and a single magazine.
      expect(p.weapons.slice(0, 2).map((w) => w.mag + w.reserve)).toEqual([3, 3]);
      expect(p.weapons[2]!.reserve).toBe(0);
    }
    expect(new Set(prey().map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`)).size).toBe(10);
    expect(m.chase).toMatchObject({ phase: 'ready', alive: 10, total: 10 });
  });
  it('se es lo que se ha pedido, y en el sorteo van antes los que no han cazado', () => {
    for (let seed = 1; seed < 7; seed++) {
      const a = hunt(8, { seed, wishes: { p2: 'heli', p5: 'jeep', p6: 'ground' } });
      expect([a.heli.id, a.jeep.id]).toEqual(['p2', 'p5']);
      const b = hunt(6, { seed, been: ['p0', 'p1', 'p2', 'p3'], wishes: {} });
      expect([b.heli.id, b.jeep.id].sort()).toEqual(['p4', 'p5']);
      const c = hunt(6, { seed, wishes: { p0: 'ground', p1: 'ground', p2: 'ground', p3: 'ground' } });
      expect([c.heli.id, c.jeep.id].sort()).toEqual(['p4', 'p5']);
    }
  });
  it('con menos de cinco caza uno solo', () => {
    const a = hunt(4);
    expect([a.heli?.team, a.jeep, a.prey().length]).toEqual(['a', undefined, 3]);
    const b = hunt(3, { wishes: { p1: 'jeep' } });
    expect([b.heli, b.jeep?.id]).toEqual([undefined, 'p1']);
  });
  it('nadie se hace daño mientras se esconden', () => {
    const { m, heli, prey, open } = hunt(6);
    const [a] = prey();
    shot(m, heli, a!, 500);
    expect(a!.alive).toBe(true);
    open();
    expect(m.chase!.phase).toBe('open');
    shot(m, heli, a!, 500);
    expect(a!.alive).toBe(false);
  });

  it('cuatro misiles de los suyos derriban un vehículo, y quien lo lleva cae con él', () => {
    for (const [weapon, kind, other] of [['alcion', 'heli', 'jeep'], ['ariete', 'jeep', 'heli']] as const) {
      const t = hunt(8);
      t.open();
      const [by] = t.prey();
      const [right, wrong] = [t[kind], t[other]];
      t.m.chaser!.strike(by!, wrong, spec(t.m, weapon), chestAt(wrong));
      expect(wrong.ride!.health).toBe(400 - CHASE.missile.wrong);
      for (let i = 0; i < 3; i++) t.m.chaser!.strike(by!, right, spec(t.m, weapon), chestAt(right));
      expect([right.alive, right.ride!.health, right.health]).toEqual([true, 100, CHASE.health]);
      t.m.chaser!.strike(by!, right, spec(t.m, weapon), chestAt(right));
      t.run(TICK);
      expect([right.alive, right.ride, by!.kills, t.all('wreck').map((e) => e.kind), t.m.over]).toEqual([false, null, 1, [kind], false]);
    }
  });
  it('si cae el cazador, cae lo que lleva, y el otro sigue', () => {
    const t = hunt(8);
    t.open();
    const [by] = t.prey();
    shot(t.m, by!, t.heli, 100);
    expect([t.heli.alive, t.heli.ride!.health]).toEqual([true, 400]);
    shot(t.m, by!, t.heli, 100);
    t.run(1);
    expect([t.heli.alive, t.all('wreck').length, t.m.chase!.hulls.map((h) => h.kind), t.m.over]).toEqual([false, 1, ['jeep'], false]);
    shot(t.m, by!, t.jeep, 500);
    t.run(TICK * 2);
    expect([t.m.over, t.m.chase!.won]).toEqual([true, 'ground']);
  });
  it('acertar y eliminar cura al cazador y a su vehículo, sin pasarse', () => {
    const t = hunt(8);
    t.open();
    const [a, b] = t.prey();
    Object.assign(t.heli, { health: 60 });
    t.heli.ride!.health = 200;
    shot(t.m, t.heli, a!, 70);
    expect([t.heli.health, t.heli.ride!.health]).toEqual([60 + CHASE.fed.hit, 200 + CHASE.fed.hit]);
    shot(t.m, t.heli, a!, 70);
    expect([a!.alive, t.heli.health, t.heli.ride!.health]).toEqual([false, 60 + CHASE.fed.hit + CHASE.fed.kill, 200 + CHASE.fed.hit + CHASE.fed.kill]);
    t.heli.ride!.health = 390;
    t.heli.health = 140;
    shot(t.m, t.heli, b!, 500);
    expect([t.heli.health, t.heli.ride!.health]).toEqual([CHASE.health, 400]);
  });

  it('quien cae no vuelve, y ganan los cazadores si no queda nadie', () => {
    const t = hunt(6);
    t.open();
    const [a, ...rest] = t.prey();
    shot(t.m, t.jeep, a!, 500);
    t.run(25, () => {
      a!.input = { ...idleInput(), respawn: true };
      shelter(t.m);
    });
    expect([a!.alive, t.m.chase!.alive, t.m.over]).toEqual([false, 3, false]);
    for (const p of rest) shot(t.m, t.heli, p, 500);
    t.run(TICK * 2);
    expect([t.m.over, t.m.chase!.won]).toEqual([true, 'hunters']);
  });
  it('si alguien aguanta los diez minutos ganan los de a pie', () => {
    const t = hunt(6);
    t.open();
    t.m.chase!.left = 0.5;
    t.run(1);
    expect([t.m.over, t.m.chase!.won]).toEqual([true, 'ground']);
  });
  it('si se van los dos cazadores no se queda a medias', () => {
    const t = hunt(6);
    t.open();
    t.m.remove(t.heli.id);
    t.run(0.2, () => shelter(t.m));
    expect(t.m.over).toBe(false);
    t.m.remove(t.jeep.id);
    t.run(0.2);
    expect([t.m.over, t.m.chase!.won]).toEqual([true, 'ground']);
  });

  it('la zona cambia cada minuto y medio, y se avisa antes', () => {
    const t = hunt(6);
    t.open();
    const first = { ...t.m.chase!.zone };
    const keep = () => shelter(t.m);
    t.run(CHASE.zone.every - CHASE.zone.warn - 1, keep);
    expect(t.m.chase!.next).toBe(null);
    t.run(2, keep);
    const { next } = t.m.chase!;
    expect(next).toBeTruthy();
    expect(Math.hypot(next!.x - first.x, next!.z - first.z)).toBeGreaterThan(25);
    t.run(CHASE.zone.warn, keep);
    expect([t.m.chase!.zone, t.m.chase!.next]).toEqual([next, null]);
    expect(t.all('chase').map((e) => e.what)).toEqual(['open', 'next', 'moved']);
  });
  it('fuera de la zona se le ve a los cinco segundos y pierde vida a los diez', () => {
    const t = hunt(6);
    t.open();
    const [a, b] = t.prey();
    const { zone } = t.m.chase!;
    t.m.chase!.out = {};
    const put = () => {
      Object.assign(a!, { x: zone.x + zone.r + 3, z: zone.z, vx: 0, vz: 0 });
      Object.assign(b!, { x: zone.x, z: zone.z, vx: 0, vz: 0 });
    };
    t.run(CHASE.out.seen - 1, put);
    expect(t.m.chaser!.shown(a!)).toBe(false);
    t.run(2, put);
    expect([t.m.chaser!.shown(a!), t.m.chaser!.shown(b!), a!.health]).toEqual([true, false, 100]);
    t.run(CHASE.out.hurt - CHASE.out.seen + 2, put);
    expect(a!.health).toBeLessThan(100);
    expect(b!.health).toBe(100);
    Object.assign(a!, { x: zone.x, z: zone.z });
    t.run(TICK * 2);
    expect(t.m.chase!.out[a!.id]).toBe(undefined);
  });

  it('el humo tapa la vista y no deja fijar', () => {
    const t = hunt(6);
    t.open();
    const [a] = t.prey();
    const c = { x: t.m.chase!.zone.x, z: t.m.chase!.zone.z };
    a!.input = { ...idleInput(), grenade: true, pitch: -1.2 };
    t.run(0.3);
    a!.input = idleInput();
    t.run(4, () => shelter(t.m));
    const smoke = t.m.gadgets.find((g) => g.kind === 'smoke');
    expect([!!smoke, t.all('smoke').length, a!.grenades]).toEqual([true, 1, 0]);
    const far = { x: smoke!.x + 12, y: smoke!.y + 1, z: smoke!.z };
    expect(veiled(t.m, { ...far, x: smoke!.x - 12 }, far)).toBe(true);
    expect(veiled(t.m, { ...far, x: smoke!.x - 12, z: smoke!.z + 14 }, { ...far, z: smoke!.z + 14 })).toBe(false);
    t.run(CHASE.smoke + 1, () => shelter(t.m));
    expect(t.m.gadgets.some((g) => g.kind === 'smoke')).toBe(false);
    expect(Number.isFinite(c.x)).toBe(true);
  });

  /** Somebody in the open with the anti-air one, aiming at a helicopter that does whatever it's told. */
  const duel = (drive: (heli: Player, side: number) => void) => {
    const t = hunt(6, { map: quarry });
    t.open();
    const [a] = t.prey();
    const sky = skyOf(quarry.nav, t.m.world);
    const mid = { x: (sky.x0 + sky.x1) / 2, z: (sky.z0 + sky.z1) / 2 };
    const was = hullAt(t.heli);
    Object.assign(t.heli, { x: t.heli.x + mid.x - was.x, z: t.heli.z + mid.z - was.z, vx: 0, vy: 0, vz: 0 });
    // (From a place with nothing in between.)
    const spot = quarry.spots.filter((p) => { const d = Math.hypot(p.x - mid.x, p.z - mid.z); return d > 22 && d < 32 && t.m.world.sees({ x: p.x, y: p.y + 1.6, z: p.z }, hullAt(t.heli)) && Math.abs(p.y) < 0.5; })[0]!;
    let fired = 0, n = 0, locked = false;
    t.run(9, () => {
      shelter(t.m);
      Object.assign(a!, { x: spot.x, y: spot.y, z: spot.z, vx: 0, vz: 0, health: 100 });
      const h = t.m.heart(t.heli), e = eyeAt(a!);
      locked ||= !!a!.lock;
      a!.input = { ...idleInput(), ads: true, yaw: Math.atan2(-(h.x - e.x), -(h.z - e.z)), pitch: Math.atan2(h.y - e.y, Math.hypot(h.x - e.x, h.z - e.z)), fire: !!a!.lock && !fired };
      if (a!.weapons[0]!.mag === 0) fired ||= t.m.time;
      t.heli.input = { ...idleInput(), yaw: Math.atan2(-(a!.x - t.heli.x), -(a!.z - t.heli.z)) };
      if (fired) drive(t.heli, Math.floor(n++ / 70) % 2 ? 1 : -1);
    });
    return { ...t, a: a!, fired, locked };
  };
  it('el antiaéreo fija, avisa y alcanza a un helicóptero parado; al que se cruza puede fallarle', () => {
    const still = duel(() => {});
    expect([still.locked, still.fired > 0, still.heli.ride!.health]).toEqual([true, true, 300]);
    const quick = duel((h, side) => Object.assign(h.input, { right: side, jump: side > 0, crouch: side < 0 }));
    expect(quick.fired).toBeGreaterThan(0);
    expect(quick.heli.ride!.health).toBeGreaterThanOrEqual(300);
  });
  it('avisa a quien pilota mientras lo apuntan', () => {
    const t = hunt(6);
    t.open();
    const [a] = t.prey();
    Object.assign(a!, { homing: 1, aims: t.heli.id });
    t.m.projectiles.length = 0;
    t.m.chaser!.tick(TICK);
    expect(t.m.chase!.warned[t.heli.id]).toBe(1);
  });

  it('el helicóptero entra desde fuera, no vuelve a salir y se queda entre dos alturas', () => {
    for (const map of [valley, quarry]) {
      const t = hunt(6, { map });
      const sky = skyOf(map.nav, t.m.world);
      const inside = (p: Player) => { const c = hullAt(p); return c.x > sky.x0 - 0.1 && c.x < sky.x1 + 0.1 && c.z > sky.z0 - 0.1 && c.z < sky.z1 + 0.1; };
      expect(inside(t.heli)).toBe(false);
      t.run(CHASE.ready);
      expect(inside(t.heli)).toBe(true);
      for (const [yaw, up] of [[0, 1], [1.6, 0], [3.1, 1], [4.7, 0]] as const) {
        t.run(9, () => {
          shelter(t.m);
          t.heli.input = { ...idleInput(), forward: 1, yaw, jump: !!up, crouch: !up };
        });
        const c = hullAt(t.heli);
        expect([inside(t.heli), c.y >= sky.low - 0.1, c.y <= sky.high + 0.1]).toEqual([true, true, true]);
      }
    }
  }, 30_000);
  it('al apuntar frena poco a poco hasta quedarse quieto', () => {
    const t = hunt(6);
    t.open();
    const middle = { x: t.m.chase!.zone.x, z: t.m.chase!.zone.z };
    const yaw = Math.atan2(-(middle.x - t.heli.x), -(middle.z - t.heli.z));
    const go = { ...idleInput(), forward: 1, yaw };
    t.run(1.5, () => void (t.heli.input = { ...go }));
    const v = () => Math.hypot(t.heli.vx, t.heli.vz);
    expect(v()).toBeGreaterThan(6);
    t.run(0.3, () => void (t.heli.input = { ...go, ads: true }));
    expect(v()).toBeGreaterThan(1);
    t.run(3, () => void (t.heli.input = { ...go, ads: true }));
    expect(v()).toBeLessThan(0.5);
  });
  it('el todoterreno corre, no atraviesa nada y atropella sin eliminar de un golpe', () => {
    const t = hunt(6, { map: quarry });
    t.open();
    const roads = t.m.chaser!.roads;
    const c = hullAt(t.jeep);
    const ahead = { x: c.x - Math.sin(t.jeep.ride!.yaw) * 9, z: c.z - Math.cos(t.jeep.ride!.yaw) * 9 };
    expect(roads.size).toBeGreaterThan(300);
    const [a] = t.prey();
    let top = 0;
    t.run(2.5, () => {
      shelter(t.m);
      if (!a!.hurts.size) Object.assign(a!, { x: ahead.x, z: ahead.z, y: t.m.world.groundHeight(ahead.x, ahead.z, 2) });
      t.jeep.input = { ...idleInput(), forward: 1, yaw: t.jeep.ride!.yaw };
      top = Math.max(top, Math.hypot(t.jeep.vx, t.jeep.vz));
    });
    expect(top).toBeGreaterThan(CHASE.run.from);
    expect([a!.alive, a!.health]).toEqual([true, 100 - CHASE.run.damage]);
    expect(t.all('hit').filter((e) => e.weapon === 'tracks').length).toBe(1);
    expect(HULLS.jeep.seat[1]).toBe(0);
  });

  it('en una lección se vuelve, se cambia de vehículo y no se acaba', () => {
    const t = hunt(4, { wishes: { p0: 'heli' } });
    t.open();
    t.m.chaser!.held = true;
    for (const p of t.prey()) shot(t.m, t.heli, p, 500);
    t.run(1);
    expect(t.m.over).toBe(false);
    for (const p of t.prey()) t.m.chaser!.raise(p);
    t.run(TICK);
    expect([t.m.chase!.alive, t.m.chase!.fallen, t.prey().every((p) => p.weapons.length === 3)]).toEqual([3, [], true]);
    t.m.chaser!.hand(t.heli, 'jeep');
    t.run(TICK);
    expect(t.m.chase!.hulls.map((h) => h.kind)).toEqual(['jeep']);
  });
});
