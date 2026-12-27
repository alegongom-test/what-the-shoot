import { detectRooms, emptyPlanContent, footprintToWalls, rectFootprint } from '@wts/core';
import { newMap } from '@wts/maps';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEARER, idleInput, Match, prepareMap, priceOf, TICK, type FoeKind, type GameEvent, type Player } from '../src';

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
