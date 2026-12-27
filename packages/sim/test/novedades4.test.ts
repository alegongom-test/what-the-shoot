import { detectRooms, emptyPlanContent, footprintToWalls, rectFootprint } from '@wts/core';
import { newMap } from '@wts/maps';
import { beforeEach, describe, expect, it } from 'vitest';
import { chestAt, DEARER, idleInput, Match, prepareMap, priceOf, STUFFING, TICK, unseen, VEIL, type FoeKind, type GameEvent, type Player } from '../src';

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
