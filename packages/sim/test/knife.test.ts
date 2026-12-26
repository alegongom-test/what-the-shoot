import { addWall, detectRooms, emptyPlanContent, footprintToWalls, rectFootprint } from '@wts/core';
import { newMap } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { idleInput, KNIFE_SPEC, Match, prepareMap, RESPAWN, TICK, type GameEvent, type Input, type Player } from '../src';

const loadout = { primary: 'rifle', secondary: 'pistol' };
/** Two players `gap` metres apart in a 12 × 8 m room, the first one looking at the second. */
function duel(gap: number, wall = false, mode: 'ffa' | 'tdm' = 'ffa') {
  const c = emptyPlanContent();
  c.footprint = rectFootprint(12, 8);
  c.walls = footprintToWalls(c.footprint, c.walls, { thickness: 0.2 });
  if (wall) c.walls = addWall(c.walls, [2 + gap / 2, 0], [2 + gap / 2, 8], { thickness: 0.1 }).graph;
  c.rooms = detectRooms(c.walls);
  const m = new Match(prepareMap(newMap('a', 'A', c)), { mode, seed: 4 });
  const [a, b] = ['a', 'b'].map((id) => m.add({ id, name: id, loadout, team: 'a' })) as [Player, Player];
  const put = () => {
    Object.assign(a, { x: 2, y: 0, z: -4, yaw: -Math.PI / 2, vx: 0, vz: 0 });
    Object.assign(b, { x: 2 + gap, y: 0, z: -4, vx: 0, vz: 0 });
  };
  put();
  a.protectedFor = b.protectedFor = 0;
  const run = (seconds: number, i: Partial<Input> = {}) => {
    const out: GameEvent[] = [];
    a.input = { ...idleInput(), yaw: -Math.PI / 2, ...i };
    for (let t = 0; t < seconds; t += TICK) {
      m.step();
      out.push(...m.drain());
    }
    return out;
  };
  return { m, a, b, run };
}
const hits = (e: GameEvent[]) => e.filter((x) => x.type === 'hit');

describe('knife', () => {
  it('takes 50 and two blows kill, 1.67 s apart, without changing weapons', () => {
    const { a, b, run } = duel(1.2);
    expect(hits(run(1.6, { knife: true }))).toMatchObject([{ damage: 50, victim: 'b' }]);
    expect(b.health).toBe(50);
    const ev = run(0.3, { knife: true });
    expect(ev.find((e) => e.type === 'kill')).toMatchObject({ weapon: 'knife', killer: 'a' });
    expect(a.current).toBe(0);
  });
  it('holding the key never goes faster than 0.6 blows a second', () => {
    const { run } = duel(8);
    expect(run(10, { knife: true }).filter((e) => e.type === 'stab')).toHaveLength(6);
  });
  it('does not reach far, through walls or teammates', () => {
    expect(hits(duel(2.4).run(1, { knife: true }))).toHaveLength(0);
    expect(hits(duel(1.2, true).run(1, { knife: true }))).toHaveLength(0);
    expect(hits(duel(1.2, false, 'tdm').run(1, { knife: true }))).toHaveLength(0);
  });
  it('reaches somebody crouching', () => {
    const { m, b, run } = duel(1);
    b.input = { ...idleInput(), crouch: true };
    for (let i = 0; i < 30; i++) m.step();
    m.drain();
    expect(hits(run(0.5, { knife: true }))).toHaveLength(1);
  });
  it('cannot shoot meanwhile, and shoots again afterwards', () => {
    const { a, run } = duel(8);
    run(0.6);
    run(TICK, { knife: true });
    run(KNIFE_SPEC.busy - 0.1, { fire: true });
    expect(a.weapons[0]!.mag).toBe(30);
    run(0.4, { fire: true });
    expect(a.weapons[0]!.mag).toBeLessThan(30);
  });
});

describe('coming back', () => {
  const fall = (dummy = false) => {
    const d = duel(5);
    const v = dummy ? d.m.add({ id: 'c', name: 'c', bot: 'normal', loadout }) : d.a;
    v.protectedFor = 0;
    d.m.damage(d.b, v, 500, 'rifle', false, v, { x: 1, y: 0, z: 0 });
    d.m.drain();
    return { ...d, v };
  };
  const wait = (d: ReturnType<typeof fall>, i: Partial<Input> = {}) => {
    let t = 0;
    while (!d.v.alive && t < 20) {
      d.run(TICK, i);
      t += TICK;
    }
    return t;
  };
  it('alone after 10 s; asking for it, after 3 s and not before', () => {
    expect(wait(fall())).toBeCloseTo(RESPAWN.auto, 1);
    expect(wait(fall(), { respawn: true })).toBeCloseTo(RESPAWN.least, 1);
  });
  it('with the weapons chosen while waiting', () => {
    const d = fall();
    d.run(1);
    d.v.loadout.primary = 'sniper';
    wait(d, { respawn: true });
    expect(d.v.weapons[0]!.id).toBe('sniper');
  });
  it('bots take from 3 to 6 s', () => {
    const t = wait(fall(true));
    expect(t).toBeGreaterThan(RESPAWN.bots[0] - 0.1);
    expect(t).toBeLessThan(RESPAWN.bots[1] + 0.1);
  });
  it('nobody can be hurt for 1.5 s, unless they attack; whoever shoots them is told', () => {
    const d = fall();
    wait(d, { respawn: true });
    const hurt = () => {
      d.m.damage(d.b, d.v, 10, 'rifle', false, d.v, { x: 1, y: 0, z: 0 });
      return d.m.drain().filter((e) => e.type === 'hit' || e.type === 'block').map((e) => e.type);
    };
    expect(hurt()).toEqual(['block']);
    d.run(1.4);
    expect(hurt()).toEqual(['block']);
    d.run(0.2);
    expect(hurt()).toEqual(['hit']);
    d.v.protectedFor = 1.5;
    d.run(TICK * 2, { knife: true });
    expect(hurt()).toEqual(['hit']);
  });
});
