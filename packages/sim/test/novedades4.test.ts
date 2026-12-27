import { detectRooms, emptyPlanContent, footprintToWalls, rectFootprint } from '@wts/core';
import { BUILTIN_MAPS, newMap } from '@wts/maps';
import { beforeEach, describe, expect, it } from 'vitest';
import { chestAt, DEARER, idleInput, Match, portalAt, prepareMap, priceOf, STUFFING, TICK, unseen, VEIL, type FoeKind, type GameEvent, type Player } from '../src';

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

describe('precios que suben', () => {
  it('cada arma encarece las siguientes, y cada mejora las siguientes mejoras', () => {
    me.points = 100_000;
    const [rifle, tough] = [priceOf('w:rifle')!, priceOf('tough')!];
    expect(priceOf('w:rifle', me)).toBe(rifle);
    expect(m.buy(me, 'w:smg')).toBe(true);
    expect(priceOf('w:rifle', me)).toBe(rifle + DEARER);
    expect(priceOf('tough', me)).toBe(tough);
    expect(m.buy(me, 'w:shotgun@0')).toBe(true);
    expect(priceOf('w:rifle', me)).toBe(rifle + 2 * DEARER);
    const before = me.points;
    expect(m.buy(me, 'deft')).toBe(true);
    expect(before - me.points).toBe(priceOf('deft')!);
    expect(priceOf('tough', me)).toBe(tough + DEARER);
    expect(priceOf('w:rifle', me)).toBe(rifle + 2 * DEARER);
    // Without enough for what it costs now, there's no sale.
    me.points = tough;
    expect(m.buy(me, 'tough')).toBe(false);
    // Nobody else pays for it.
    const other = m.add({ id: 'o', name: 'Otro', loadout: { primary: 'rifle', secondary: 'pistol' } });
    expect(priceOf('w:rifle', other)).toBe(rifle);
  });
  it('lo del baúl cuesta lo de siempre y no cuenta', () => {
    me.points = 100_000;
    m.buy(me, 'w:smg');
    const price = priceOf('x:crate', me);
    m.brain!.crate(undefined, { x: 4.5, y: 0, z: -6 });
    expect(m.buy(me, 'x:crate')).toBe(true);
    expect(price).toBe(priceOf('x:crate'));
    expect(me.bought).toBe(1);
  });
});

const kill = (f: Player) => m.damage(me, f, 1e5, 'rifle', false, chestAt(f), { x: 1, y: 0, z: 0 });
const alive = (kind: FoeKind) => m.players.filter((p) => p.alive && p.foe?.kind === kind);

describe('el relleno', () => {
  it('suelta tres pequeños, que ya no sueltan nada', () => {
    kill(m.brain!.bring('stuffed', { x: 15, y: 0, z: -6 }));
    const minis = alive('mini');
    expect(minis).toHaveLength(STUFFING.count);
    expect(new Set(minis.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`)).size).toBe(3);
    for (const p of minis) expect(p.size).toBeLessThan(0.6);
    minis.forEach(kill);
    run(TICK);
    expect(m.players.filter((p) => p.foe && p.alive)).toHaveLength(0);
  });
  it('con el mapa a rebosar no salen más', () => {
    for (let i = 0; i < STUFFING.most; i++) m.brain!.bring('walker', { x: 20, y: 0, z: -6 });
    kill(m.brain!.bring('stuffed', { x: 15, y: 0, z: -6 }));
    expect(alive('mini')).toHaveLength(0);
  });
});

describe('el camaleón', () => {
  it('cada poco se vuelve invisible, y un golpe lo descubre', () => {
    const f = m.brain!.bring('chameleon', { x: 26, y: 0, z: -6 });
    let seen = 0;
    let hidden = 0;
    // (Always far away from whom it's after.)
    run(VEIL.every * 2 + 6, () => {
      f.x = 26;
      if (unseen(f)) hidden += TICK;
      else seen += TICK;
    });
    expect(hidden).toBeGreaterThan(VEIL.time * 1.9);
    expect(seen).toBeGreaterThan(VEIL.time * 1.9);
    f.foe!.veiled = 3;
    expect(m.tells(me, f)).toBe(false);
    m.damage(me, f, 5, 'rifle', false, chestAt(f), { x: 1, y: 0, z: 0 });
    expect(unseen(f)).toBe(false);
    expect(m.tells(me, f)).toBe(true);
  });
  it('se ve cuando ataca', () => {
    const f = m.brain!.bring('chameleon', { x: 5, y: 0, z: -6 });
    f.foe!.veiled = 3;
    f.foe!.special = 9;
    let hurt = false;
    run(3, () => {
      hurt ||= me.health < 100;
    });
    expect(hurt).toBe(true);
    expect(unseen(f)).toBe(false);
  });
});

describe('los recogibles', () => {
  const house = prepareMap(BUILTIN_MAPS.find((x) => x.id === 'warehouse')!.build());
  const places = (g: Match) => g.pickups.map((u) => `${u.x.toFixed(2)},${u.y.toFixed(2)},${u.z.toFixed(2)}`);
  it('salen en sitios distintos en cada partida, a los que se llega; las armas, donde dice el mapa', () => {
    const games = [1, 2, 3].map((seed) => new Match(house, { mode: 'ffa', seed }));
    for (const g of games) {
      expect(g.pickups.length).toBeGreaterThan(3);
      for (const u of g.pickups) {
        expect(house.nav.reachable(u)).toBe(true);
        if (u.kind === 'weapon') expect({ x: u.x, y: u.y, z: u.z }).toEqual(u.home);
        for (const o of g.pickups) if (o !== u && o.kind !== 'weapon') expect(Math.hypot(o.x - u.x, o.z - u.z)).toBeGreaterThan(1.5);
      }
    }
    const moved = games[0]!.pickups.map((u, i) => i).filter((i) => games[0]!.pickups[i]!.kind !== 'weapon');
    expect(moved.length).toBeGreaterThan(1);
    for (const i of moved) expect(new Set(games.map((g) => places(g)[i])).size).toBe(3);
  });
  it('al volver están en otra parte, y no encima de nadie', () => {
    const g = new Match(house, { mode: 'ffa', seed: 4 });
    const p = g.add({ id: 'p', name: 'P', loadout: { primary: 'rifle', secondary: 'pistol' } });
    const u = g.pickups.find((x) => x.kind === 'health')!;
    const seen = new Set<string>();
    for (let k = 0; k < 5; k++) {
      Object.assign(p, { alive: true, health: 20, x: u.x, y: u.y, z: u.z, vx: 0, vz: 0, input: idleInput() });
      const was = { x: u.x, z: u.z };
      g.step();
      expect(u.backIn).toBeGreaterThan(0);
      Object.assign(p, { x: u.x, y: u.y, z: u.z });
      for (let t = 0; t < 21; t += TICK) g.step();
      expect(u.backIn).toBe(0);
      expect(Math.hypot(u.x - was.x, u.z - was.z)).toBeGreaterThan(3);
      seen.add(`${u.x},${u.z}`);
    }
    expect(seen.size).toBeGreaterThan(3);
  });
});

describe('el arma de portales', () => {
  // Two rooms with a thin wall between them, and a door far from where the shots go.
  const plan = emptyPlanContent();
  plan.footprint = rectFootprint(20, 10);
  plan.walls = footprintToWalls(plan.footprint, plan.walls, { thickness: 0.2 });
  const [top, bottom] = [{ id: 'top', p: [10, 0] as [number, number] }, { id: 'bottom', p: [10, 7.5] as [number, number] }];
  plan.walls = { nodes: [...plan.walls.nodes, top, bottom], edges: [...plan.walls.edges, { id: 'mid', a: 'top', b: 'bottom', thickness: 0.15 }] };
  plan.rooms = detectRooms(plan.walls);
  const two = prepareMap(newMap('dos', 'Dos', plan));
  let g: Match;
  let p: Player;
  let got: GameEvent[];
  const step = (s: number, each?: () => void) => {
    for (let t = 0; t < s; t += TICK) {
      g.brain!.state.left = 99;
      each?.();
      g.step();
      got.push(...g.drain());
    }
  };
  const shootAt = (yaw: number) => {
    p.input = { ...idleInput(), yaw, ads: true, fire: true };
    p.ads = 1;
    p.cooldown = p.reloading = p.swapping = 0;
    p.prevFire = false;
    step(TICK);
    p.input = { ...idleInput(), yaw };
    step(TICK);
  };
  const EAST = -Math.PI / 2;
  const portals = () => g.gadgets.filter((x) => x.kind === 'portal');
  beforeEach(() => {
    g = new Match(two, { mode: 'horde', seed: 3 });
    p = g.add({ id: 'p', name: 'P', loadout: { primary: 'rifle', secondary: 'pistol' } });
    got = [];
    g.give(p, []);
    Object.assign(p, { weapons: [g.fresh(p, 'portales')], current: 0, x: 6, y: 0, z: -3, vx: 0, vz: 0, protectedFor: 0 });
  });
  it('abre un paso de diez segundos, de ida y de vuelta', () => {
    shootAt(EAST);
    expect(portals()).toHaveLength(1);
    expect(p.weapons[0]!.mag).toBe(1);
    step(1.6, () => Object.assign(p.input, { forward: 1 }));
    expect(p.x).toBeGreaterThan(10.3);
    expect(got.filter((e) => e.type === 'warp')).toHaveLength(1);
    // Standing still, or walking away, nobody goes back.
    step(0.5, () => Object.assign(p.input, { forward: 0 }));
    expect(p.x).toBeGreaterThan(10.3);
    step(1.8, () => Object.assign(p.input, { forward: 1, yaw: Math.PI / 2 }));
    expect(p.x).toBeLessThan(9.7);
    expect(got.filter((e) => e.type === 'warp')).toHaveLength(2);
    step(7);
    expect(portals()).toHaveLength(0);
    step(2, () => Object.assign(p.input, { forward: 1, yaw: EAST }));
    expect(p.x).toBeLessThan(9.8);
  });
  it('los no muertos no pasan, y a quien pille en medio le duele poco', () => {
    const f = g.brain!.bring('walker', { x: 8, y: 0, z: -3 });
    f.foe!.frozen = 0.5;
    const { health } = f;
    f.foe!.frozen = 0;
    shootAt(EAST);
    expect(health - f.health).toBeGreaterThan(10);
    expect(health - f.health).toBeLessThan(35);
    expect(portals()).toHaveLength(1);
    // Pushed right against it for a while.
    p.x = 14;
    step(3, () => (f.vx = 3));
    expect(got.some((e) => e.type === 'warp')).toBe(false);
  });
  it('hacia fuera del mapa no se abre, ni se gasta el tiro', () => {
    shootAt(Math.PI / 2);
    expect(portals()).toHaveLength(0);
    expect(p.weapons[0]!.mag).toBe(2);
    expect(got.some((e) => e.type === 'fizzle')).toBe(true);
  });
  it('como mucho dos a la vez por persona', () => {
    p.weapons[0]!.mag = 9;
    for (const z of [-2, -4, -6]) {
      p.z = z;
      shootAt(EAST);
    }
    expect(portals()).toHaveLength(2);
    expect(portals().map((x) => Math.round(x.z))).toEqual([-4, -6]);
  });
  it('en todos los mapas lleva siempre a un sitio al que se puede llegar andando', () => {
    for (const { build } of BUILTIN_MAPS.filter((x) => ['submarine', 'castle', 'flat', 'freighter'].includes(x.id))) {
      const prepared = prepareMap(build());
      const m = new Match(prepared, { mode: 'horde', seed: 1 });
      let n = 0;
      for (let i = 0; i < prepared.nav.mainNodes.length; i += 41) {
        const o = prepared.nav.nodes[prepared.nav.mainNodes[i]!]!;
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          const way = portalAt(m, { x: o.x, y: o.y + 1.6, z: o.z }, { x: Math.sin(a), y: 0, z: Math.cos(a) }, 26);
          if (!way) continue;
          n++;
          const out = { x: way.b.x - Math.sin(way.yaw) * 0.38, y: way.b.y, z: way.b.z - Math.cos(way.yaw) * 0.38 };
          expect(prepared.nav.reachable(out)).toBe(true);
          expect(m.world.fits(out.x, out.z, out.y, 1.8)).toBe(true);
        }
      }
      expect(n).toBeGreaterThan(10);
    }
  }, 60_000);
});
