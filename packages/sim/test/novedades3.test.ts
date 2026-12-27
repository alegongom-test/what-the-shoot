import { detectRooms, emptyPlanContent, footprintToWalls, rectFootprint } from '@wts/core';
import { newMap } from '@wts/maps';
import { beforeEach, describe, expect, it } from 'vitest';
import { idleInput, Match, prepareMap, priceOf, Tally, TICK, useOf, type FoeKind, type GameEvent, type Player } from '../src';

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
  f.foe!.frozen = 99;
  return f;
};

describe('puntería', () => {
  it('cada disparo acierta una vez como mucho, y ni el fuego ni las torretas cuentan', () => {
    const tally = new Tally(m, { id: 'sala', name: 'Sala' });
    tally.enter('me');
    for (let i = 0; i < 5; i++) foe('walker', 8 + i * 0.7);
    m.give(me, ['shotgun']);
    for (let i = 0; i < 30; i++) {
      Object.assign(me.weapons[0]!, { mag: 5 });
      run(0.2, () => {
        me.input.fire = !me.prevFire;
        me.burn = 1;
      });
      for (const f of m.players) if (f.foe) Object.assign(f, { burn: 2, harmBy: 'me' });
    }
    tally.feed(events);
    const r = tally.result('me', 1)!;
    expect(r.shots).toBeGreaterThan(3);
    expect(r.landed).toBeGreaterThan(0);
    expect(r.landed).toBeLessThanOrEqual(r.shots);
    expect(events.filter((e) => e.type === 'hit').length).toBeGreaterThan(r.shots);
  });
  it('un cohete que alcanza a varios es un acierto', () => {
    const tally = new Tally(m, { id: 'sala', name: 'Sala' });
    tally.enter('me');
    for (let i = 0; i < 4; i++) foe('walker', 16 + i * 0.7);
    m.give(me, ['traca']);
    me.swapping = 0;
    run(TICK * 2, () => (me.input.fire = true));
    me.input.fire = false;
    run(3);
    tally.feed(events);
    expect(tally.result('me', 1)).toMatchObject({ shots: 1, landed: 1 });
  });
});

it('la Traca vale 25.000 y nunca sale en la caja', () => {
  expect(priceOf('w:traca')).toBe(25_000);
  expect(priceOf('w:dragon')).toBe(5000);
  for (let i = 0; i < 300; i++) {
    m.brain!.crate(undefined, { x: 5, y: 0, z: -6 });
    expect(m.horde!.crate!.weapon).not.toBe('traca');
  }
});

describe('lo que construye otro', () => {
  const press = () => {
    me.input.use = true;
    run(TICK);
    me.input.use = false;
    run(TICK);
  };
  const build = (by: Player) => {
    Object.assign(by, { points: 5000 });
    expect(m.buy(by, 'gun')).toBe(true);
    Object.assign(me, { x: 4, z: -6 });
    return m.walls[0]!;
  };
  it('no se puede quitar: se le pide, y sin dar la lata', () => {
    const mate = m.add({ id: 'otro', name: 'Otro', loadout: { primary: 'rifle', secondary: 'pistol' } });
    Object.assign(mate, { x: 4, y: 0, z: -6, yaw: -Math.PI / 2 });
    Object.assign(me, { x: 1, z: -2 });
    build(mate);
    Object.assign(mate, { x: 1, z: -2 });
    expect(useOf(m, me)).toMatchObject({ kind: 'built', whose: { id: 'otro' } });
    const points = mate.points;
    press();
    press();
    expect(m.walls).toHaveLength(1);
    expect(mate.points).toBe(points);
    expect(events.filter((e) => e.type === 'ask')).toMatchObject([{ player: 'me', owner: 'otro', kind: 'gun' }]);
    // Once they leave, it belongs to nobody.
    m.remove('otro');
    press();
    expect(m.walls).toHaveLength(0);
  });
  it('lo propio sí, y vuelve parte de lo que costó', () => {
    build(me);
    const { points } = me;
    press();
    expect(m.walls).toHaveLength(0);
    expect(me.points).toBeGreaterThan(points);
  });
});

it('un saltarín aparta a quien le estorba', () => {
  const f = m.brain!.bring('leaper', { x: 9, y: 0, z: -6 });
  Object.assign(f.foe!, { act: 'leap', t: 0.3, done: false, to: { x: 3, y: 0, z: -6 } });
  let most = 0;
  run(0.9, () => (most = Math.max(most, -me.vx)));
  expect(most).toBeGreaterThan(3);
});
