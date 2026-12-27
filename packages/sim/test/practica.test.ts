import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { chestAt, CRAZY, FOES, idleInput, LAB_FOES, Match, prepareMap, STREAKS, TICK, type FoeKind } from '../src';

/** Practice: everything from every mode, for free. */
const prepared = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'range')!.build());
const loadout = { primary: 'rifle', secondary: 'pistol' };
function game() {
  const m = new Match(prepared, { mode: 'practice', seed: 4 });
  const p = m.add({ id: 'p', name: 'P', loadout });
  const d = m.add({ id: 'd0', name: 'D', bot: 'dummy', loadout });
  const { nav } = prepared;
  const c = nav.nodes[nav.mainNodes.find((n) => [1, 2, 3, 4, 5, 6, 7, 8].every((k) => nav.straight(nav.nodes[n]!, { ...nav.nodes[n]!, z: nav.nodes[n]!.z - k })))!]!;
  Object.assign(p, { ...c, yaw: 0, protectedFor: 0, input: idleInput() });
  Object.assign(d, { x: c.x, y: c.y, z: c.z - 5, protectedFor: 0 });
  const run = (t: number, each?: () => void) => {
    for (let k = 0; k < t / TICK; k++) {
      each?.();
      m.step();
      m.drain();
    }
  };
  return { m, p, d, run };
}

describe('practice', () => {
  it('hands out crazy weapons, rewards, powers and turrets for free', () => {
    const { m, p } = game();
    for (const item of ['w:dragon@0', 'tough', 's:tornado', 'gun', 'b:sight', 'm:ember']) expect([item, m.buy(p, item)]).toEqual([item, true]);
    expect(p.weapons[0]!.id).toBe('dragon');
    expect([p.points, p.bank, p.powers, m.walls.length]).toEqual([0, ['tornado'], ['tough'], 1]);
    expect(m.buy(p, 's:chaos')).toBe(false);
    expect(m.buy(p, 's:nada')).toBe(false);
  });
  it('those things are not for sale anywhere else', () => {
    const m = new Match(prepared, { mode: 'horde', seed: 4 });
    const p = m.add({ id: 'p', name: 'P', loadout });
    p.points = 1e6;
    for (const item of ['s:drone', 'b:kill', 'z:walker', 'z:none']) expect(m.buy(p, item)).toBe(false);
    const f = new Match(prepared, { mode: 'ffa', seed: 4 });
    expect(f.buy(f.add({ id: 'p', name: 'P', loadout }), 'w:dragon')).toBe(false);
  });
  it.each(CRAZY.map((w) => w.id))('%s hurts a dummy and one of the undead', (id) => {
    for (const undead of [false, true]) {
      const { m, p, d, run } = game();
      if (undead) {
        m.remove('d0');
        m.buy(p, 'z:colossus');
      }
      const t = undead ? m.players.find((q) => q.foe)! : d;
      const at = { x: p.x, y: p.y, z: p.z - 5 };
      Object.assign(t, at);
      m.buy(p, `w:${id}@0`);
      p.input = idleInput();
      let hurt = 0;
      // The mirror ball only bursts after a good dance.
      run(id === 'discoteca' ? 9 : 5, () => {
        if (t.alive && !undead) Object.assign(t, at);
        const c = chestAt(t);
        p.input = { ...idleInput(), yaw: Math.atan2(-(c.x - p.x), -(c.z - p.z)), pitch: 0, fire: m.time % 0.5 < 0.25 };
        hurt = Math.max(hurt, t.alive ? (undead ? t.foe!.max : 100) - t.health : 100);
      });
      expect([undead, hurt > 5], id).toEqual([undead, true]);
    }
  });
  it.each(FOES.filter((f) => f.id !== 'egg').map((f) => f.id))('%s comes when called, and cannot kill', (kind: FoeKind) => {
    const { m, p, run } = game();
    // (Not behind the dummy.)
    m.remove('d0');
    expect(m.buy(p, `z:${kind}`)).toBe(true);
    run(1);
    expect(m.horde!.foes).toBe(1);
    run(14);
    expect([p.alive, m.over, p.deaths]).toEqual([true, false, 0]);
    expect(p.health).toBeLessThan(100);
    m.buy(p, 'z:none');
    run(0.1);
    // (Eggs included.)
    expect(m.players.some((q) => q.foe)).toBe(false);
  });
  it('there is a limit, and no rounds', () => {
    const { m, p, run } = game();
    for (let i = 0; i < 40; i++) {
      m.buy(p, 'z:walker');
      p.yaw += 0.7;
      run(TICK);
    }
    expect(m.players.filter((q) => q.foe).length).toBeLessThanOrEqual(LAB_FOES);
    m.buy(p, 'z:none');
    run(40);
    expect([m.horde!.round, m.players.length]).toEqual([0, 2]);
  });
  it('every reward can be used there', () => {
    for (const s of STREAKS.filter((x) => !x.teams)) {
      const { m, p, run } = game();
      expect(m.buy(p, `s:${s.id}`)).toBe(true);
      p.input = { ...idleInput(), power: true };
      run(3);
      expect(p.bank).toEqual([]);
    }
  });
});
