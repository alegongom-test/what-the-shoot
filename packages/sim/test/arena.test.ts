import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { ARENA, ARENA_LOOT, idleInput, lootBy, Match, MAX_ARMOR, prepareMap, STAGES, Tally, TICK, type GameEvent, type Loot, type Player } from '../src';

const build = (id: string) => prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build());
const big = build('arena');
/** Any other map will do for the rules, and it's quicker. */
const small = build('warehouse');
const loadout = { primary: 'rifle', secondary: 'pistol' };

function games(n: number, opts: { seed?: number; map?: typeof big; bots?: boolean } = {}) {
  const m = new Match(opts.map ?? big, { mode: 'arena', seed: opts.seed ?? 3 });
  const people = Array.from({ length: n }, (_, i) => m.add({ id: `p${i}`, name: `P${i}`, loadout, bot: opts.bots ? 'normal' : undefined }));
  const events: GameEvent[] = [];
  const run = (s: number) => {
    for (let t = 0; t < s - 1e-6 && !m.over; t += TICK) {
      m.step(TICK);
      events.push(...m.drain());
    }
  };
  return { m, people, events, run, all: <T extends GameEvent['type']>(t: T) => events.filter((e) => e.type === t) as Extract<GameEvent, { type: T }>[] };
}
const hurt = (m: Match, by: Player | null, to: Player, n: number) => m.damage(by, to, n, 'rifle', false, { x: to.x, y: to.y + 1, z: to.z }, { x: 1, y: 0, z: 0 });
const stand = (p: Player, l: { x: number; y: number; z: number }) => Object.assign(p, { x: l.x, y: l.y, z: l.z, vx: 0, vz: 0 });
const press = (p: Player) => void (p.input = { ...idleInput(), use: true, yaw: p.yaw });

describe('juegos del hambre', () => {
  it('todos empiezan en corro, con una pistola, quietos hasta la salida', () => {
    const { m, people, run, all } = games(16);
    expect(new Set(people.map((p) => `${p.x.toFixed(1)},${p.z.toFixed(1)}`)).size).toBe(16);
    for (const p of people) expect([p.weapons.map((w) => w.id), p.grenades]).toEqual([[ARENA_LOOT.basic], 0]);
    const at = people.map((p) => [p.x, p.z]);
    for (const p of people) p.input = { ...idleInput(), forward: 1, yaw: p.yaw };
    run(ARENA.count - 0.5);
    people.forEach((p, i) => expect(Math.hypot(p.x - at[i]![0]!, p.z - at[i]![1]!)).toBeLessThan(0.05));
    run(0.6);
    for (const p of people) p.input = { ...idleInput(), forward: 1, yaw: p.yaw };
    run(1.5);
    people.forEach((p, i) => expect(Math.hypot(p.x - at[i]![0]!, p.z - at[i]![1]!)).toBeGreaterThan(1));
    expect(all('arena').map((e) => e.phase)).toEqual(['peace']);
    expect(m.arena).toMatchObject({ phase: 'peace', alive: 16, total: 16 });
  });

  it('nadie se hace daño hasta que se abre, y quien cae no vuelve y deja lo suyo', () => {
    const { m, people: [a, b, c], run } = games(3);
    const told = new Tally(m, { id: 'arena', name: 'La Arena' });
    for (const p of m.people) told.enter(p.id);
    run(ARENA.count + 1);
    hurt(m, a!, b!, 500);
    expect(b!.alive).toBe(true);
    run(ARENA.peace);
    expect(m.arena!.phase).toBe('open');
    b!.weapons.push(m.fresh(b!, 'rifle'));
    b!.protectedFor = 0;
    hurt(m, a!, b!, 500);
    expect(b!.alive).toBe(false);
    run(1);
    expect(m.loot.some((l) => l.weapon === 'rifle' && Math.hypot(l.x - b!.x, l.z - b!.z) < 2.5)).toBe(true);
    run(20);
    expect([b!.alive, m.over, m.arena!.alive]).toEqual([false, false, 2]);
    c!.protectedFor = 0;
    hurt(m, a!, c!, 500);
    run(0.1);
    expect([m.over, m.winners(), m.arena!.won]).toEqual([true, ['p0'], 'p0']);
    expect(m.arena!.out).toEqual(['p1', 'p2']);
    expect(['p0', 'p1', 'p2'].map((id) => told.result(id, 1)?.place)).toEqual([1, 3, 2]);
  });

  it('en el centro hay la misma arma para todos, una cada uno y solo diez segundos', () => {
    const { m, people, run } = games(16);
    run(ARENA.count + 0.1);
    const id = m.arena!.offer!;
    expect(ARENA_LOOT.good).toContain(id);
    const stands = m.loot.filter((l) => l.kind === 'offer');
    expect([stands.length, new Set(stands.map((l) => l.weapon)).size]).toEqual([ARENA.stands, 1]);
    people.slice(0, 15).forEach((p, i) => stand(p, stands[i % stands.length]!));
    run(0.5);
    for (const p of people.slice(0, 15)) expect(p.weapons.map((w) => w.id)).toEqual([ARENA_LOOT.basic, id]);
    expect(m.loot.filter((l) => l.kind === 'offer')).toHaveLength(ARENA.stands);
    run(ARENA.offer);
    stand(people[15]!, stands[0]!);
    run(0.5);
    expect([people[15]!.weapons.length, m.arena!.offer, m.loot.some((l) => l.kind === 'offer')]).toEqual([1, null, false]);
  });

  it('en la tregua solo se hace daño dentro del centro, entre los que están en él y a la mitad', () => {
    const { m, people: [a, b, c], run } = games(3);
    run(ARENA.count + 2);
    const { core } = m.arena!;
    const at = (p: Player, d: number) => stand(p, { x: core.x + d, y: p.y, z: core.z });
    at(a!, 2);
    at(b!, -2);
    for (const p of [a!, b!, c!]) p.protectedFor = 0;
    hurt(m, a!, b!, 40);
    expect(b!.health).toBe(80);
    // From outside nobody hurts those inside, nor the other way round.
    hurt(m, c!, b!, 40);
    hurt(m, a!, c!, 40);
    expect([b!.health, c!.health]).toEqual([80, 100]);
    at(b!, core.r + 1);
    hurt(m, a!, b!, 40);
    expect(b!.health).toBe(80);
    run(ARENA.peace);
    Object.assign(b!, { protectedFor: 0, health: 100 });
    hurt(m, a!, b!, 40);
    expect([m.arena!.phase, b!.health]).toEqual(['open', 60]);
  });

  it.each([['easy', false], ['easy', true], ['normal', true], ['hard', true]] as const)('dos bots que se cruzan se disparan, sin esperar a una persona (%s, quedan pocos: %s)', (level, soon) => {
    // (Now and then one of them goes off after something else: most times will do.)
    let fights = 0;
    for (const seed of [5, 6, 7]) {
      const m = new Match(big, { mode: 'arena', seed });
      const [b1, b2] = ['b1', 'b2'].map((id) => m.add({ id, name: id, loadout, bot: level })) as [Player, Player];
      for (let i = 0; i < 9; i++) m.add({ id: `x${i}`, name: 'x', loadout });
      for (let t = 0; t < ARENA.count + ARENA.peace + 1; t += TICK) m.step(TICK);
      for (const p of m.people) p.protectedFor = 0;
      // (Fewer left than there should be by then: the time when they used to keep out of each other's way.)
      m.people.filter((p) => p.id[0] === 'x').slice(0, soon ? 8 : 0).forEach((p) => m.damage(null, p, 1e4, 'sea', false, p, { x: 0, y: 1, z: 0 }));
      m.step(TICK);
      expect(m.host!.soon).toBe(soon);
      const { core } = m.arena!;
      Object.assign(stand(b1, { x: core.x + 6, y: b1.y, z: core.z + 4 }), { yaw: 0, health: 100 });
      Object.assign(stand(b2, { x: core.x + 6, y: b1.y, z: core.z }), { yaw: Math.PI, health: 100 });
      b1.bot!.reset();
      b2.bot!.reset();
      const before = b1.shots + b2.shots;
      for (let t = 0; t < 3; t += TICK) m.step(TICK);
      if (b1.shots + b2.shots > before) fights++;
    }
    expect(fights).toBeGreaterThanOrEqual(2);
  });

  it('un cofre da un arma y dos cosas, una sola vez', () => {
    const { m, people: [a], run, all } = games(2);
    const chest = m.loot.find((l) => l.kind === 'chest')!;
    stand(a!, chest);
    expect(lootBy(m, a!)).toBeNull();
    run(ARENA.count + 0.1);
    stand(a!, chest);
    const before = m.loot.length;
    expect(lootBy(m, a!)).toBe(chest);
    press(a!);
    m.step(TICK);
    expect(chest.open).toBe(true);
    const made = m.loot.slice(before);
    expect(made.length + a!.weapons.length - 1).toBeGreaterThanOrEqual(1);
    expect(m.drain().filter((e) => e.type === 'open')).toHaveLength(1);
    expect(lootBy(m, a!)?.kind).not.toBe('chest');
    expect(all('open')).toHaveLength(0);
  });

  it('con tres armas se cambia la de la mano por la del suelo', () => {
    const { m, people: [a], run } = games(2);
    run(ARENA.count + 0.1);
    m.give(a!, [ARENA_LOOT.basic, 'smg', 'shotgun']);
    const l: Loot = { id: m.newId(), kind: 'weapon', weapon: 'rifle', mods: [], mag: 7, reserve: 11, yaw: 0, open: false, due: 0, x: a!.x, y: a!.y, z: a!.z };
    m.loot.push(l);
    run(0.5);
    expect(a!.weapons.map((w) => w.id)).toEqual([ARENA_LOOT.basic, 'smg', 'shotgun']);
    press(a!);
    m.step(TICK);
    expect(a!.weapons.map((w) => w.id)).toEqual(['rifle', 'smg', 'shotgun']);
    expect(a!.weapons[0]).toMatchObject({ mag: 7, reserve: 11 });
    expect(m.loot.includes(l)).toBe(false);
    expect(m.loot.some((x) => x.weapon === ARENA_LOOT.basic)).toBe(true);
  });

  it('cada cosa del suelo sirve una vez y solo si hace falta', () => {
    const { m, people: [a], run } = games(2);
    run(ARENA.count + 0.1);
    const put = (kind: Loot['kind']) => void m.loot.push({ id: m.newId(), kind, yaw: 0, open: false, due: 0, x: a!.x, y: a!.y, z: a!.z });
    const left = () => m.loot.filter((l) => Math.hypot(l.x - a!.x, l.z - a!.z) < 0.5).length;
    put('health');
    run(0.1);
    expect(left()).toBe(1);
    a!.health = 30;
    run(0.1);
    expect([left(), Math.round(a!.health)]).toEqual([0, 30 + ARENA.heal]);
    for (const k of ['armor', 'armor', 'armor'] as const) put(k);
    run(0.1);
    expect([left(), a!.armor]).toEqual([3 - Math.ceil(MAX_ARMOR / ARENA.vest), MAX_ARMOR]);
  });

  it('sin botiquín la vida solo vuelve hasta la mitad', () => {
    const { people: [a], run } = games(2);
    run(ARENA.count + 0.1);
    a!.health = 10;
    run(25);
    expect(a!.health).toBeCloseTo(ARENA.regen, 0);
  });

  it('el anillo espera, se cierra por partes dentro del anterior y fuera se pierde vida', () => {
    const { m, people, run, all } = games(2, { map: big });
    const s = m.arena!;
    for (const p of people) p.protectedFor = 1e9;
    const first = { ...s.ring };
    run(ARENA.count);
    run(s.timer - 5);
    expect(s.closing).toBe(false);
    expect(s.ring).toEqual(first);
    const next = { ...s.next! };
    expect(Math.hypot(next.x - first.x, next.z - first.z) + next.r).toBeLessThanOrEqual(first.r + 0.01);
    run(STAGES[0].close + 8);
    expect(s.ring.r).toBeCloseTo(first.r * STAGES[0].left, 1);
    expect(s.ring.x).toBeCloseTo(next.x, 1);
    expect(all('ring').map((e) => e.closing)).toEqual([true, false]);
    expect(all('supply').length).toBeGreaterThan(0);
    const [a, b] = people;
    const far = m.prepared.spots.reduce((p, q) => (Math.hypot(q.x - s.ring.x, q.z - s.ring.z) > Math.hypot(p.x - s.ring.x, p.z - s.ring.z) ? q : p));
    const safe = m.prepared.spots.find((q) => Math.hypot(q.x - s.ring.x, q.z - s.ring.z) < 10)!;
    Object.assign(stand(a!, far), { protectedFor: 0, health: 100, armor: 100 });
    Object.assign(stand(b!, safe), { protectedFor: 0, health: 100 });
    run(5);
    // (The vest is no use against it.)
    expect(a!.health).toBeLessThanOrEqual(100 - 4 * s.hurt);
    expect([a!.armor, b!.health]).toEqual([100, 100]);
  });

  it('aunque nadie se busque, el anillo acaba la partida', () => {
    const { m, run } = games(4, { map: small });
    run(900);
    expect([m.over, m.arena!.out.length >= 3, m.winners().length]).toEqual([true, true, 1]);
  });

  it('quien llega tarde mira, y no cuenta como participante', () => {
    const { m, run } = games(3);
    run(ARENA.count + 1);
    const late = m.add({ id: 'late', name: 'Tarde', loadout });
    expect(late.alive).toBe(false);
    run(1);
    expect(m.arena).toMatchObject({ alive: 3, total: 3, out: [] });
    m.remove('late');
    expect(m.arena!.out).toEqual([]);
    // Who leaves while playing, falls.
    m.remove('p1');
    expect(m.arena!.out).toEqual(['p1']);
  });

  it('las cosas están en otro sitio cada partida, y siempre donde se llega', () => {
    const where = [1, 2, 3].map((seed) => games(2, { seed }).m.loot);
    const key = (l: Loot[]) => l.filter((x) => x.kind === 'chest').map((x) => `${x.x},${x.z}`).join();
    expect(new Set(where.map(key)).size).toBe(3);
    for (const list of where) {
      expect(list.filter((l) => l.kind === 'chest')).toHaveLength(ARENA.chests);
      for (const l of list) expect([l.kind, big.nav.reachable(l)]).toEqual([l.kind, true]);
    }
  });

  it('dieciséis bots acaban una partida con un solo ganador', () => {
    const { m, run, all } = games(16, { bots: true, seed: 11 });
    run(900);
    expect([m.over, m.winners().length, m.arena!.out.length]).toEqual([true, 1, 15]);
    expect(m.time).toBeGreaterThan(150);
    expect(all('open').length).toBeGreaterThan(10);
  }, 120_000);
});
