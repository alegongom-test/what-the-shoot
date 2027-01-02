import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { bitsToPowers, chestAt, idleInput, Match, MINES, prepareMap, streakById, STREAK_LEVELS, STREAKS, TICK, type GameEvent, type ModeId } from '../src';

/** The second batch of rewards. */
const prepared = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'range')!.build());
const loadout = { primary: 'rifle', secondary: 'pistol' };
function game(mode: ModeId = 'ffa', rivals = 2) {
  const m = new Match(prepared, { mode, seed: 5 });
  const p = m.add({ id: 'p', name: 'P', loadout });
  const c = prepared.nav.nodes[prepared.nav.mainNodes.find((n) => [1, 2, 3, 4, 5, 6].every((d) => prepared.nav.straight(prepared.nav.nodes[n]!, { ...prepared.nav.nodes[n]!, x: prepared.nav.nodes[n]!.x + d })))!]!;
  const place = (q: typeof p, dx: number) => Object.assign(q, { x: c.x + dx, y: c.y, z: c.z, vx: 0, vy: 0, vz: 0, grounded: true, protectedFor: 0, yaw: 0, input: idleInput() });
  place(p, 0);
  const list = Array.from({ length: rivals }, (_, i) => place(m.add({ id: `r${i}`, name: `R${i}`, loadout }), 4 + i * 1.6));
  m.drain();
  const events: GameEvent[] = [];
  const run = (t: number, each?: () => void) => {
    for (let k = 0; k < t / TICK; k++) {
      m.step();
      each?.();
      events.push(...m.drain());
    }
  };
  const use = (id: string) => {
    p.bank.push(id);
    p.input = { ...p.input, power: true };
    run(TICK);
    p.input = { ...p.input, power: false };
  };
  const hit = (q: typeof p, n: number, weapon = 'rifle') => m.damage(p, q, n, weapon, false, chestAt(q), { x: 1, y: 0, z: 0 });
  return { m, p, list, events, run, use, hit, place };
}

describe('second batch of rewards', () => {
  it('gives six to choose from at each level', () => {
    for (const l of STREAK_LEVELS) expect(STREAKS.filter((s) => s.level === l)).toHaveLength(l === 8 ? 7 : 6);
    expect(new Set(STREAKS.map((s) => s.id)).size).toBe(19);
    expect(bitsToPowers(0)).toEqual([]);
  });
  it('each mode asks for its own kills in a row, and starts over after the last one', () => {
    const runs = (mode: ModeId, rewards?: readonly [number, number, number]) => {
      const m = new Match(prepareMap(BUILTIN_MAPS.find((x) => x.id === 'office')!.build()), { mode, rewards });
      const p = m.add({ id: 'p', name: 'P', loadout });
      m.drain();
      const out: number[] = [];
      for (let n = 1; n <= 60; n++) {
        (m as unknown as { reward(p: unknown): void }).reward(p);
        if (m.drain().some((e) => e.type === 'earned')) out.push(n);
      }
      return out;
    };
    expect(runs('horde')).toEqual([15, 25, 40, 55]);
    expect(runs('bosses').slice(0, 4)).toEqual([3, 5, 8, 11]);
    expect(runs('ffa').slice(0, 4)).toEqual([3, 5, 8, 11]);
    expect(runs('horde', [10, 20, 50])).toEqual([10, 20, 50, 60]);
  });
  it("owl's eyes are for the whole team, and only for oneself without teams", () => {
    for (const mode of ['tdm', 'ffa'] as const) {
      const { m, p, list, run, use, place } = game(mode, 3);
      if (mode === 'tdm') list.forEach((q, i) => (q.team = i ? (p.team === 'a' ? 'b' : 'a') : p.team));
      const fallen = place(m.add({ id: 'x', name: 'X', loadout }), -3);
      Object.assign(fallen, { team: p.team, alive: false });
      use('owl');
      expect(p.pulse).toBeGreaterThan(14);
      expect(list.map((q) => q.pulse > 0)).toEqual([mode === 'tdm', false, false]);
      expect(fallen.pulse).toBe(0);
      run(15.1);
      expect(p.pulse).toBe(0);
    }
  });
  it('turbo runs faster, and wears off', () => {
    const go = (on: boolean) => {
      const { p, run, use } = game();
      if (on) use('turbo');
      p.input = { ...idleInput(), yaw: -Math.PI / 2, forward: 1 };
      run(0.7);
      return Math.hypot(p.vx, p.vz);
    };
    expect(go(true) / go(false)).toBeCloseTo(1.35, 1);
    const { p, run, use } = game();
    use('turbo');
    run(streakById('turbo')!.time + 0.1);
    expect(p.perk).toBeNull();
  });
  it('the leech heals, never over the top', () => {
    const { p, list, hit, use } = game();
    use('leech');
    p.health = 40;
    hit(list[0]!, 60);
    expect(p.health).toBeCloseTo(70, 0);
    hit(list[1]!, 90);
    expect(p.health).toBe(100);
  });
  it('a cannon shot goes on to the next one, once', () => {
    const { list, hit, use, m } = game('ffa', 3);
    use('carom');
    hit(list[0]!, 50);
    expect(list.map((q) => Math.round(q.health))).toEqual([50, 70, 100]);
    expect(m.events.filter((e) => e.type === 'arc')).toHaveLength(1);
  });
  it('a golden bullet is enough, whatever else is not', () => {
    const { list, hit, use } = game();
    use('gold');
    hit(list[0]!, 1);
    hit(list[1]!, 1, 'burn');
    expect(list.map((q) => q.alive)).toEqual([false, true]);
  });
  it('bots lose sight of whoever is camouflaged, until they shoot', () => {
    const { m, p, use, run, place } = game('ffa', 0);
    const b = place(m.add({ id: 'b', name: 'B', bot: 'hard', loadout }), 6);
    place(b, 6);
    const sees = () => {
      let n = 0;
      run(0.6, () => {
        place(b, 6);
        b.yaw = b.bot!.yaw = Math.PI / 2;
        p.health = 100;
        p.alive = true;
        n += +b.bot!.visible;
      });
      return n > 5;
    };
    expect(sees()).toBe(true);
    use('cloak');
    run(0.3);
    expect(sees()).toBe(false);
  });
  it('mines wait for a rival, and spare whoever walks away', () => {
    const { m, p, list, use, run, place, events } = game('ffa', 1);
    use('mines');
    const mines = m.gadgets.filter((g) => g.kind === 'mine');
    expect(mines).toHaveLength(MINES.count);
    run(1.2);
    expect(m.gadgets).toHaveLength(MINES.count);
    const g = mines[0]!;
    place(p, -9);
    Object.assign(list[0]!, { x: g.x, y: g.y, z: g.z });
    run(0.1);
    expect(events.some((e) => e.type === 'explosion' && e.weapon === 'mine')).toBe(true);
    expect(list[0]!.health).toBeLessThan(40);
  });
  it('wasps find them', () => {
    const { list, use, run, events, p } = game();
    use('wasps');
    run(3);
    expect(events.filter((e) => e.type === 'explosion' && e.weapon === 'wasp').length).toBeGreaterThan(4);
    expect(list.every((q) => q.health < 100 || !q.alive)).toBe(true);
    expect(p.health).toBe(100);
  });
  it('the earthquake only shakes those on the ground', () => {
    const { list, use, run } = game();
    use('quake');
    const [a, b] = list as [typeof list[0], typeof list[0]];
    run(2.8, () => Object.assign(b!, { y: Math.max(b!.y, 1), vy: 0.5, grounded: false }));
    expect(a!.health).toBeLessThan(75);
    expect(b!.health).toBe(100);
  });
  it.each(['ffa', 'horde'] as const)('the tornado goes after them and lifts them: %s', (mode) => {
    const { m, p, list, use, run } = game(mode, mode === 'ffa' ? 1 : 0);
    const q = list[0] ?? m.brain!.bring('walker', { x: p.x + 5, y: p.y, z: p.z });
    use('tornado');
    let top = 0;
    run(5, () => (top = Math.max(top, q.y - p.y)));
    expect(top).toBeGreaterThan(1.2);
    expect(q.health).toBeLessThan(80);
  });
  it.each([undefined, 'gun'] as const)('the tornado goes through what people have put up: %s', (kind) => {
    const { m, p, use, run } = game('horde', 0);
    const q = m.brain!.bring('walker', { x: p.x + 5, y: p.y, z: p.z });
    // From side to side of the way, and it holds.
    for (let k = -3; k <= 3; k++) (m as unknown as { putWall(w: object): void }).putWall({ x: p.x + 2.2, y: p.y, z: p.z + k * 0.6, yaw: Math.PI / 2, half: 0.3, kind, aim: 0, id: m.newId(), health: 1e6, owner: p.id });
    const pin = { x: q.x, z: q.z };
    use('tornado');
    let near = Infinity;
    run(4, () => {
      const g = m.gadgets.find((x) => x.kind === 'tornado');
      if (g) near = Math.min(near, Math.hypot(g.x - pin.x, g.z - pin.z));
      if (q.alive) Object.assign(q, pin, { health: Math.max(q.health, 50) });
    });
    expect(near).toBeLessThan(1);
    expect(m.walls).toHaveLength(7);
  });
});
