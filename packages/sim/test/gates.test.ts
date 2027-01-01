import { buildPlan, rect, type FloorSpec } from '@wts/core';
import { BUILTIN_MAPS, newMap, type GameMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { checkMap, giftById, idleInput, Match, noSale, portalAt, prepareMap, Rng, TICK, useOf, type GameEvent, type Input, type ModeId, type PreparedMap, type Vec3 } from '../src';
import { tower } from './tower';

/** Doors to pay for, against the undead. */
const lunar = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'lunar')!.build());
const loadout = { primary: 'rifle', secondary: 'pistol' };
const [HABITAT, GREENHOUSE, LAB, HANGAR] = [0, 1, 2, 3];
const at = (x: number, y: number, h = 0): Vec3 => ({ x, y: h, z: -y });

function game(prepared: PreparedMap = lunar, people = 1, mode: ModeId = 'horde') {
  const m = new Match(prepared, { mode, seed: 6, rules: { breaks: 2 } });
  const list = Array.from({ length: people }, (_, i) => m.add({ id: `p${i}`, name: `P${i}`, loadout }));
  const me = list[0]!;
  for (const p of list) p.points = 20000;
  const events: GameEvent[] = [];
  const run = (s: number, input: Partial<Input> = {}, each?: () => void) => {
    for (let t = 0; t < s && !m.over; t += TICK) {
      if (m.horde) m.horde.left = 99;
      me.input = { ...idleInput(), yaw: me.yaw, pitch: me.pitch, ...input };
      each?.();
      m.step();
      events.push(...m.drain());
    }
  };
  const put = (x: number, y: number, yaw = 0, h = 0) => Object.assign(me, at(x, y, h), { yaw, pitch: 0, vx: 0, vy: 0, vz: 0, grounded: true });
  return { m, me, list, events, run, put, gates: m.gates! };
}

/** Two rooms and a yard: a door and a window between the rooms, and a low fence around the yard. */
function house(over: Partial<GameMap> = {}): GameMap {
  const floor: FloorSpec = {
    outline: [[0, 0, 16, 8]],
    walls: [rect(0, 0, 16, 8), { pts: [[8, 0], [8, 8]] }, { pts: [[16, 0], [24, 0], [24, 8], [16, 8]], kind: 'fence', h: 1 }, { pts: [[20, 0], [20, 8]], kind: 'fence', h: 1 }],
    rooms: [{ at: [4, 4], name: 'Salón' }, { at: [12, 4], name: 'Cocina' }, { at: [18, 4], name: 'Patio', kind: 'patio' }, { at: [22, 4], name: 'Corral', kind: 'patio' }],
    openings: [{ at: [8, 4], type: 'door', w: 1.2 }, { at: [8, 6.5], type: 'window', w: 1.4 }, { at: [16, 4], type: 'door', w: 1.2 }, { at: [20, 4], type: 'balcony', w: 1.4 }],
    items: [],
  };
  return { ...newMap('casa', 'Casa', buildPlan('house', floor, [], { wallHeight: 2.8 })), border: 'none', ...over };
}
const gate = (x: number, y: number, name: string, price = 750, level: string | null = null) => ({ id: `${x}-${y}`, p: [x, y] as [number, number], level, price, name });

describe('las zonas', () => {
  it('en la Base Lunar son cinco: el centro con el cráter y los cuatro módulos', () => {
    const { gates } = game();
    expect(gates.zones).toBe(5);
    expect(gates.list.map((g) => [g.name, g.price])).toEqual([['Hábitat', 750], ['Invernadero', 750], ['Laboratorio', 1250], ['Refuerzos', 2000]]);
    expect([at(24, 14), at(24, 14, 3), at(3, 10), at(14, 18), at(34, 18)].map((p) => gates.closedAt(p))).toEqual(Array(5).fill(false));
    expect([at(8, 18), at(40, 18), at(24, 30), at(14, 4)].map((p) => gates.closedAt(p))).toEqual(Array(4).fill(true));
    // Each side of a wall is of its own, however thin it is.
    expect([gates.closedAt(at(3.7, 18)), gates.closedAt(at(4.3, 18))]).toEqual([false, true]);
  });
  it('solo en No muertos: en los demás modos está todo abierto', () => {
    game();
    for (const mode of ['tdm', 'bosses', 'practice', 'props'] as const) {
      const m = new Match(lunar, { mode });
      expect([m.gates, m.depot, lunar.nav.shut]).toEqual([null, null, null]);
      expect(lunar.nav.path(at(24, 14), at(8, 18))).not.toBeNull();
      expect(lunar.world.shutters.every((b) => b.gone)).toBe(true);
    }
  });
  it('quien aparece lo hace en una zona abierta', () => {
    const { m, me, gates } = game();
    for (let i = 0; i < 40; i++) {
      m.spawn(me);
      expect(gates.closedAt(me)).toBe(false);
    }
  });
});

describe('pagar', () => {
  it('abre las tres puertas de un módulo de una vez, y para siempre', () => {
    const g = game();
    g.put(14, 18, Math.PI / 2);
    g.run(0.1);
    expect(useOf(g.m, g.me)).toBeNull();
    g.run(0.6, { forward: 1 });
    expect(useOf(g.m, g.me)).toMatchObject({ kind: 'gate', gate: { name: 'Hábitat', price: 750 } });
    g.me.points = 749;
    g.run(0.1, { use: true });
    expect(g.gates.isOpen(HABITAT)).toBe(false);
    g.me.points = 1000;
    g.run(0.1);
    g.run(0.1, { use: true });
    expect([g.gates.isOpen(HABITAT), g.me.points, g.m.horde!.gates]).toEqual([true, 250, 1]);
    expect(g.events.filter((e) => e.type === 'gate')).toMatchObject([{ gate: HABITAT, name: 'Hábitat', player: 'p0' }]);
    expect(g.gates.shutters.filter((s) => s.gate === HABITAT).every((s) => s.box.gone)).toBe(true);
    // Its window opens too, and nobody else's.
    expect(g.gates.shutters.filter((s) => s.gate === null && s.open)).toHaveLength(1);
    g.run(1.2, { forward: 1 });
    expect(g.me.x).toBeLessThan(11);
    expect(noSale(g.m, g.me, `g:${HABITAT}`)).toBe('Ya está abierta');
    (g.m.brain as unknown as { cleared(): void }).cleared();
    expect(g.gates.isOpen(HABITAT)).toBe(true);
  });
  it('de dos a la vez solo paga uno, y desde lejos no se puede', () => {
    const g = game(lunar, 2);
    g.put(24, 18);
    expect(g.m.buy(g.me, `g:${LAB}`)).toBe(false);
    for (const p of g.list) Object.assign(p, at(35.2, 18));
    expect([g.m.buy(g.list[0]!, `g:${LAB}`), g.m.buy(g.list[1]!, `g:${LAB}`)]).toEqual([true, false]);
    expect(g.list.map((p) => p.points)).toEqual([18750, 20000]);
    for (const id of ['g:9', 'g:x', 'g:', 'g:-1']) expect(g.m.buy(g.me, id)).toBe(false);
  });
  it('no encarece las armas, y cada partida empieza cerrada', () => {
    const g = game();
    g.put(35.2, 18);
    g.m.buy(g.me, `g:${LAB}`);
    expect(g.me.bought).toBe(0);
    expect(game().gates.open.filter(Boolean)).toHaveLength(1);
  });
  it('los no muertos la usan en cuanto se abre', () => {
    const g = game();
    Object.assign(g.me, at(35.2, 18));
    g.m.buy(g.me, `g:${LAB}`);
    g.put(41.5, 21);
    g.m.brain!.begin(3);
    let hits = 0;
    g.run(40, {}, () => {
      if (g.me.health < 100) hits++;
      g.me.health = 100;
    });
    expect(hits).toBeGreaterThan(5);
  }, 30000);
});

describe('nadie entra sin pagar', () => {
  it('ni gente que corre, salta, dispara y vuela, ni los no muertos', () => {
    const g = game(lunar, 6);
    const rng = new Rng(3);
    g.m.brain!.begin(12);
    const inputs = g.list.map(() => ({ ...idleInput() }));
    const spots = g.gates.shutters.flatMap((s) => [1, -1].map((k) => ({ x: s.box.cx - s.box.uz * 0.8 * k, y: 0, z: s.box.cz + s.box.ux * 0.8 * k }))).filter((p) => !g.gates.closedAt(p));
    expect(spots.length).toBeGreaterThanOrEqual(g.gates.shutters.length);
    let k = 0;
    for (let t = 0; t < 50; t += TICK) {
      k++;
      g.list.forEach((p, i) => {
        if (k % 20 === i) inputs[i] = { ...idleInput(), yaw: rng.next() * 6.28, pitch: rng.next() - 0.5, forward: 1, right: rng.next() * 2 - 1, sprint: rng.next() < 0.5, jump: rng.next() < 0.6, fire: rng.next() < 0.3, grenade: rng.next() < 0.1, crouch: rng.next() < 0.2 };
        // From time to time, right in front of something closed.
        if (k % 180 === i * 30 && !p.ride) Object.assign(p, spots[Math.floor(rng.next() * spots.length)]);
        if (i === 0 && k % 1200 === 300) (g.m.horde!.aid = { x: p.x, y: p.y, z: p.z, gift: 'drone' }), g.m.buy(p, 'x:aid');
        Object.assign(p, { health: 100, down: 0, grenades: 2 });
        p.input = { ...inputs[i]!, ...(p.ride ? { crouch: false } : {}) };
      });
      g.m.step();
      g.m.drain();
      for (const p of g.m.players) if (p.alive && g.gates.closedAt(p)) throw new Error(`${p.name} está en ${g.gates.nameOf(g.gates.zoneAt(p))}: ${p.x.toFixed(1)}, ${(-p.z).toFixed(1)}, ${p.y.toFixed(1)}`);
    }
    expect(g.m.players.filter((p) => p.foe).length).toBeGreaterThan(3);
  }, 60000);
  it('las persianas paran balas y miradas, y las paredes de al lado no se agujerean', () => {
    const g = game();
    for (const s of g.gates.shutters) {
      const { box: b } = s;
      const o = { x: b.cx - b.uz * 1.2, y: 1.4, z: b.cz + b.ux * 1.2 };
      for (const mode of ['shot', 'see', 'throw'] as const) expect(lunar.world.raycast(o, { x: b.uz, y: 0, z: -b.ux }, 2.4, mode)?.box?.shutter).toBe(true);
    }
    g.m.shatter(at(12.6, 20.2, 1.3), 6, 900);
    g.m.shatter(at(8, 23.6, 1.3), 6, 900);
    for (const n of g.m.world.breaks!.list().cells) {
      const { at: p, n: out } = g.m.world.breaks!.place(n >> 2);
      for (const k of [0.4, -0.4]) expect(g.gates.closedAt({ x: p.x + out.x * k, y: p.y, z: p.z + out.z * k })).toBe(false);
    }
  });
  it('un portal no se abre hacia una sala cerrada, y sí al abrirla', () => {
    const g = game();
    const [from, aim] = [at(8, 12, 1.4), { x: 0, y: 0, z: -1 }];
    const side = { ...from, x: 6.7 };
    expect(portalAt(g.m, side, aim, 6)).toBeNull();
    g.m.openGates(1 << HABITAT);
    expect(portalAt(g.m, side, aim, 6)).not.toBeNull();
  });
  it('los ascensores no paran en una planta cerrada', () => {
    const map = tower();
    const level = map.plan.levels[0]!.id;
    // The way out of the lift upstairs is what's closed.
    const prepared = prepareMap({ ...map, gates: [gate(6, 0, 'Arriba', 750, level)], spawns: [{ id: 's', p: [6, 5], level: null, yaw: 0 }] });
    expect(prepared.gates!.astray).toEqual([]);
    const g = game(prepared);
    expect([g.gates.start, g.gates.zoneAt(at(6, 5))]).toEqual([g.gates.zoneAt(at(6, 5)), g.gates.start]);
    const lift = g.m.world.lifts[0]!;
    const y = lift.floors;
    expect(g.gates.closedAt(at(6, 5, y[1]))).toBe(true);
    expect(g.gates.closedAt(at(6, 5, y[2]))).toBe(false);
    expect(lift.barred).toEqual([false, true, false]);
    Object.assign(g.me, { x: lift.x, y: lift.y, z: lift.z });
    lift.press(g.me, 0);
    expect(lift.state.pick).toBe(2);
    lift.press(g.me, 0);
    expect(lift.state.pick).toBe(2);
  });
});

describe('desde fuera no se usa nada de dentro', () => {
  it('ni objetos, ni baúles, ni defensas, ni se rompe nada', () => {
    const g = game();
    const { m, me } = g;
    // Outside, against the wall of the hangar: the box is on the other side.
    const near = { x: 20, y: 0, z: -28.25 };
    g.put(20, 27.55);
    const u = m.pickups.find((x) => x.kind === 'health')!;
    Object.assign(u, near, { backIn: 0 });
    me.health = 50;
    me.sinceHurt = 0;
    g.run(0.1);
    expect(u.backIn).toBe(0);
    m.horde!.crate = null;
    expect(m.shut(near)).toBe(true);
    // The big box, as if it were right behind the wall.
    Object.assign(g.gates.depot!, near);
    expect([useOf(m, me), noSale(m, me, 'd:tank'), m.buy(me, 'd:tank')]).toEqual([null, 'Está lejos', false]);
    m.openGates(1 << HANGAR);
    expect(useOf(m, me)?.kind).toBe('depot');
    g.run(0.1);
    expect(u.backIn).toBeGreaterThan(0);
    Object.assign(g.gates.depot!, at(24, 31));
  });
  it('las cosas que se reponen, los baúles y los no muertos salen en lo abierto', () => {
    const g = game();
    const { m } = g;
    for (let i = 0; i < 25; i++) {
      m.brain!.crate();
      expect(m.shut(m.horde!.crate!)).toBe(false);
      for (const u of m.pickups) expect(m.shut(u)).toBe(false);
      for (const u of m.pickups) u.backIn = TICK / 2;
      m.step();
    }
    m.openGates(15);
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      for (const u of m.pickups) u.backIn = TICK / 2;
      m.step();
      for (const u of m.pickups) seen.add(g.gates.zoneAt(u));
    }
    expect(seen.size).toBeGreaterThan(3);
  });
  it('una explosión pegada al cristal no rompe el de una sala cerrada', () => {
    const g = game();
    const blast = () => g.m.explode({ id: 1, owner: 'p0', weapon: 'rocket-launcher', spec: { speed: 1, gravity: 0, radius: 5, damage: 100, life: 1 }, x: 14.5, y: 1, z: -2.2, vx: 0, vy: 0, vz: 0, age: 1, target: null }, null);
    const { world } = g.m;
    const broken = () => world.boxes.filter((b) => b.pane && b.gone && -b.cz < 9 && b.cx < 21).length;
    for (const b of world.boxes) if (b.pane) b.gone = false;
    blast();
    expect(broken()).toBe(0);
    g.m.openGates(1 << GREENHOUSE);
    blast();
    expect(broken()).toBeGreaterThan(0);
  });
});

describe('el baúl fijo', () => {
  const hangar = () => {
    const g = game(lunar, 2);
    g.m.openGates(1 << HANGAR);
    for (const p of g.list) Object.assign(p, at(24, 29.8), { yaw: 0 });
    return g;
  };
  it('deja elegir entre los tres, y vende una vez por ronda para todos', () => {
    const { m, list: [a, b], run } = hangar();
    expect(useOf(m, a!)?.kind).toBe('depot');
    expect(['d:drone', 'd:tank', 'd:squad'].map((id) => noSale(m, a!, id))).toEqual([null, null, null]);
    expect(noSale(m, a!, 'd:nada')).toBe('No disponible');
    expect(m.buy(a!, 'd:squad')).toBe(true);
    expect([a!.points, m.hired.length, m.horde!.sold]).toEqual([20000 - giftById('squad')!.price, 2, true]);
    expect(noSale(m, b!, 'd:tank')).toBe('Vuelve en el próximo descanso');
    expect(m.buy(b!, 'd:tank')).toBe(false);
    m.brain!.begin(1);
    expect(m.buy(b!, 'd:tank')).toBe(false);
    (m.brain as unknown as { cleared(): void }).cleared();
    expect(m.buy(b!, 'd:tank')).toBe(true);
    expect(b!.ride?.kind).toBe('tank');
    run(0.1);
  });
  it('con él no sale la caja al azar', () => {
    const { m } = hangar();
    for (let r = 1; r < 25; r++) {
      m.brain!.begin(r);
      (m.brain as unknown as { cleared(): void }).cleared();
      expect(m.horde!.aid).toBeNull();
    }
  });
});

describe('los bots', () => {
  const opened = (human: boolean) => {
    // (One of its own: what bots build in another match would still be in the way.)
    const m = new Match(prepareMap(BUILTIN_MAPS.find((x) => x.id === 'lunar')!.build()), { mode: 'horde', seed: 4 });
    if (human) m.add({ id: 'p', name: 'P', loadout }).points = 20000;
    for (let i = 0; i < 3; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'hard', loadout }).points = 6000;
    for (let t = 0; t < 45 && !m.horde!.gates; t += TICK) {
      m.horde!.left = 99;
      m.step();
    }
    return m.horde!.gates;
  };
  it('abren solo si no queda ninguna persona en pie', () => {
    expect(opened(true)).toBe(0);
    expect(opened(false)).toBeGreaterThan(0);
  }, 60000);

  /** Somebody next to the laboratory with some bots that have these points; what's answered, and by whom. */
  const asking = (...points: number[]) => {
    const m = new Match(prepareMap(BUILTIN_MAPS.find((x) => x.id === 'lunar')!.build()), { mode: 'horde', seed: 4 });
    const p = m.add({ id: 'p', name: 'P', loadout });
    points.forEach((n, i) => (m.add({ id: `b${i}`, name: `B${i}`, bot: 'hard', loadout }).points = n));
    m.drain();
    Object.assign(p, m.gates!.before(LAB)!);
    const said: string[] = [];
    const run = (s: number, until = () => false) => {
      for (let t = 0; t < s && !until(); t += TICK) {
        if (m.horde!.phase === 'break') m.horde!.left = 99;
        m.step();
        for (const e of m.drain()) if (e.type === 'say') said.push(`${e.player} ${e.phrase}`);
      }
    };
    return { m, p, said, run };
  };
  it('si se lo piden, uno al que le llega para toda la puerta va y abre la más cercana', () => {
    const { m, p, said, run } = asking(100, 1300, 700);
    expect(m.gates!.closest(p)!.gate.index).toBe(LAB);
    expect(m.chat.say(p, 'gate')).toBe(true);
    run(40, () => m.gates!.isOpen(LAB));
    expect(said.slice(0, 2)).toEqual(['p gate', 'b1 gate-yes']);
    expect(m.gates!.bits).toBe(1 << LAB);
    expect(m.player('b1')!.points).toBe(1300 - m.gates!.list[LAB]!.price);
  }, 60000);
  it('entre varios no juntan: si a ninguno le llega, dicen que no, y durante la ronda, que luego', () => {
    const { m, p, said, run } = asking(1000, 1000, 1000);
    m.chat.say(p, 'gate');
    run(20);
    expect(said.filter((s) => s.includes('gate-'))).toEqual([expect.stringMatching(/gate-no$/)]);
    expect(m.gates!.bits).toBe(0);
    m.player('b0')!.points = 9000;
    m.brain!.begin(1);
    m.chat.say(p, 'gate');
    run(3);
    expect(said.filter((s) => s.includes('gate-')).at(-1)).toMatch(/gate-later$/);
  }, 60000);
});

describe('el comprobador de mapas', () => {
  const said = (over: Partial<GameMap>) => {
    const { errors, warnings } = checkMap(house(over));
    return [...errors, ...warnings].join('\n');
  };
  it('avisa de una puerta sin hueco, de una que se rodea y de una zona que se puede saltar', () => {
    expect(checkMap(house({ gates: [gate(4, 4, 'Nada')] })).errors).toEqual(['La puerta de pago «Nada» no está sobre ningún hueco de puerta.']);
    expect(said({ gates: [gate(8, 4, 'Cocina')] })).not.toMatch(/sin pagar|no cierra|ningún hueco/);
    expect(said({ gates: [gate(20, 4, 'Corral')] })).toMatch(/Se puede entrar sin pagar.*«Corral»/);
    expect(said({ gates: [gate(8, 4, 'Cocina')], depot: { p: [2, 2], level: null }, spawns: [{ id: 's', p: [3, 3], level: null, yaw: 0 }] })).toMatch(/zona inicial/);
    expect(said({ depot: { p: [2, 2], level: null } })).toMatch(/solo sale en mapas con puertas/);
  });
  it('la Base Lunar está bien cerrada', () => {
    const { errors, warnings } = checkMap(BUILTIN_MAPS.find((m) => m.id === 'lunar')!.build());
    expect(errors).toEqual([]);
    expect(warnings.filter((w) => /pago|baúl/.test(w))).toEqual([]);
  });
});

describe('los mapas del juego con puertas', () => {
  it.each(BUILTIN_MAPS.filter((m) => m.build().gates.length).map((m) => [m.name, m] as const))('%s: se cierran bien, sin sitios por donde colarse, y el baúl queda dentro', (_, m) => {
    const { errors, warnings, prepared } = checkMap(m.build());
    expect(errors).toEqual([]);
    expect(warnings.filter((w) => /puerta|pagar|baúl/i.test(w))).toEqual([]);
    const gates = prepared!.gates!;
    expect(gates.list.length).toBeGreaterThanOrEqual(3);
    expect(gates.nameOf(gates.zoneAt(gates.depot!))).toBe('Refuerzos');
    // All of them can be paid from the start, or once others are open.
    gates.reset(true);
    for (const g of gates.list) {
      expect(gates.before(g.index)).not.toBeNull();
      gates.set(gates.bits | (1 << g.index));
    }
    gates.reset(false);
  });
});
