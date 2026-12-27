import { BUILTIN_MAPS } from '@wts/maps';
import { expect, it } from 'vitest';
import { bossRound, foeById, gifts, Match, prepareMap, TICK, weaponById, WEAPONS, type RuleChanges } from '../src';

const map = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'warehouse')!.build());
const loadout = { primary: 'rifle', secondary: 'pistol' };
const game = (mode: 'horde' | 'bosses' | 'ffa' | 'zone' | 'gungame', rules: RuleChanges = {}, bots = 0) => {
  const m = new Match(map, { mode, rules, seed: 5 });
  const me = m.add({ id: 'me', name: 'Yo', loadout });
  for (let i = 0; i < bots; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'hard', loadout });
  return { m, me };
};
const run = (m: Match, s: number) => {
  for (let t = 0; t < s && !m.over; t += TICK) m.step();
};

it('en Solo jefes no aparece nada más, y cada vez vienen más', () => {
  const { m, me } = game('bosses');
  expect(me.points).toBe(2000);
  run(m, 26);
  expect(m.horde).toMatchObject({ round: 1, phase: 'fight', foes: 1 });
  run(m, 2);
  const foes = m.players.filter((p) => p.foe && p.foe.kind !== 'egg');
  expect(foes).toHaveLength(1);
  expect(foeById(foes[0]!.foe!.kind).boss).toBe(true);
  expect([1, 2, 3, 5, 30].map((r) => bossRound(r, 1).bosses.length)).toEqual([1, 1, 2, 3, 6]);
  // They take turns in a different order each time.
  const order = (seed: number) => {
    const o = new Match(map, { mode: 'bosses', seed });
    o.brain!.begin(11);
    return (o.brain as unknown as { queue: string[] }).queue.join();
  };
  expect(new Set([1, 2, 3, 4, 5, 6].map(order)).size).toBeGreaterThan(3);
  expect(bossRound(8, 1).again).toBeGreaterThan(bossRound(2, 1).again);
});

it('se empieza con el arma elegida y la pistola, y se puede cambiar', () => {
  const { m, me } = game('horde');
  expect(me.weapons.map((w) => w.id)).toEqual(['pistol']);
  me.loadout = { ...loadout, first: 'shotgun' };
  m.outfit(me);
  expect(me.weapons.map((w) => w.id)).toEqual(['shotgun', 'pistol']);
  // Neither crazy ones nor any if the rule says so.
  me.loadout = { ...loadout, first: 'sumidero' };
  m.outfit(me);
  expect(me.weapons.map((w) => w.id)).toEqual(['pistol']);
  const none = game('horde', { gift: 0 });
  none.me.loadout = { ...loadout, first: 'shotgun' };
  none.m.outfit(none.me);
  expect(none.me.weapons).toHaveLength(1);
});

it('se sortean tres armas distintas, normales y permitidas', () => {
  const usual = new Set(WEAPONS.map((w) => w.id));
  for (let k = 0; k < 200; k++) {
    const list = gifts(new Set(['rifle']));
    expect(new Set(list).size).toBe(3);
    for (const id of list) expect(usual.has(id) && id !== 'rifle' && weaponById(id).slot === 'primary' && !weaponById(id).crazy).toBe(true);
  }
  expect(gifts(new Set(usual))).toEqual([]);
});

it('la meta, la duración, los puntos y el descanso se pueden cambiar', () => {
  expect(game('ffa', { goal: 50, time: 3 }).m).toMatchObject({ scoreLimit: 10, timeLimit: 180 });
  expect(game('zone').m).toMatchObject({ scoreLimit: 100, timeLimit: 600 });
  // Each weapon of the race is one kill: there's nothing to multiply.
  expect(game('gungame', { goal: 50 }).m.scoreLimit).toBe(game('gungame').m.scoreLimit);
  expect(game('horde').m.timeLimit).toBe(0);
  expect(game('horde', { money: 0 }).me.points).toBe(0);
  const { m, me } = game('horde', { rest: 40 });
  run(m, 13);
  me.protectedFor = 1e9;
  while (m.horde!.phase === 'fight') {
    for (const p of m.players) if (p.foe) p.health = 0.01;
    m.brain!['queue'] = [];
    for (const p of m.players.filter((q) => q.foe && q.alive)) m.damage(me, p, 999, 'rifle', false, p, { x: 0, y: 0, z: 1 });
    m.step();
  }
  expect(m.horde!.left).toBeGreaterThan(38);
});
