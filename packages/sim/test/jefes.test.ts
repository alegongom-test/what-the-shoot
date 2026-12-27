import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { chestAt, foeById, idleInput, KIN, Match, prepareMap, TICK, type FoeKind, type GameEvent, type Player, type Vec3 } from '../src';

/** The newest bosses: one that flies, one that leaves acid everywhere and one that turns into three. */
const maps = new Map(['warehouse', 'range'].map((id) => [id, prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build())]));
const loadout = { primary: 'rifle', secondary: 'pistol' };
function duel(kind: FoeKind, far: number, map = 'range') {
  const prepared = maps.get(map)!;
  const m = new Match(prepared, { mode: 'horde', seed: 8 });
  const me = m.add({ id: 'me', name: 'Yo', loadout });
  const { nav } = prepared;
  const from = nav.nodes[nav.mainNodes.find((n) => {
    const a = nav.nodes[n]!;
    return Array.from({ length: far + 2 }, (_, k) => k - 1).every((k) => nav.straight(a, { ...a, z: a.z - k })) && nav.straight(a, { ...a, x: a.x - 3 }) && nav.straight(a, { ...a, x: a.x + 3 });
  })!]!;
  m.horde!.phase = 'fight';
  m.horde!.round = 1;
  const put = (p: Player, at: Vec3) => Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: 0, vz: 0, protectedFor: 0 });
  const events: GameEvent[] = [];
  const run = (s: number, each?: () => void) => {
    for (let t = 0; t < s && !m.over; t += TICK) {
      each?.();
      m.step();
      events.push(...m.drain());
    }
  };
  const foe = m.brain!.bring(kind, { ...from, z: from.z - far });
  put(me, from);
  me.input = idleInput();
  return { m, me, foe, from, run, events, put };
}

describe('la Arpía', () => {
  it('vuela, lanza plumas y baja en picado; si falla, queda aturdida en el suelo', () => {
    const g = duel('harpy', 9);
    const acts = new Set<string>();
    let [high, feathers, low] = [0, 0, Infinity];
    g.run(25, () => {
      const f = g.foe.foe!;
      acts.add(f.act);
      const up = g.foe.y - g.from.y;
      high = Math.max(high, up);
      if (f.act === 'stunned' && f.t > 0.7) low = Math.min(low, up);
      feathers += g.m.projectiles.some((p) => p.weapon === 'feather') ? 1 : 0;
      g.me.health = 100;
      // Out of its way as soon as it comes down.
      g.put(g.me, f.act === 'dive' && f.t > 0.6 ? { ...g.from, x: g.from.x + 2.8 } : g.from);
    });
    // (As much as the roof there allows.)
    expect(high).toBeGreaterThan(1.5);
    expect(feathers).toBeGreaterThan(5);
    expect([...acts]).toEqual(expect.arrayContaining(['volley', 'dive', 'stunned']));
    expect(low).toBeLessThan(0.1);
    expect(g.events.some((e) => e.type === 'hit' && e.weapon === 'feather' && e.victim === 'me')).toBe(true);
  });
  it('da a quien no se aparta', () => {
    const g = duel('harpy', 9);
    g.run(20, () => {
      if (g.me.down <= 0) g.put(g.me, g.from);
      g.me.health = 100;
    });
    expect(g.events.some((e) => e.type === 'hit' && e.weapon === 'swoop')).toBe(true);
  });
  it('congelada se cae, y muerta también', () => {
    for (const how of ['ice', 'dead']) {
      const g = duel('harpy', 9);
      g.run(1.5, () => g.put(g.me, g.from));
      expect(g.foe.y - g.from.y).toBeGreaterThan(1);
      if (how === 'ice') g.foe.foe!.frozen = 1;
      else g.m.damage(g.me, g.foe, 1e5, 'rifle', false, chestAt(g.foe), { x: 0, y: 0, z: 0 });
      g.run(0.9);
      expect([how, g.foe.y - g.from.y < 0.1]).toEqual([how, true]);
    }
  });
  it('encuentra a cualquiera dentro de un mapa con puertas y pisos, sin salirse', () => {
    const prepared = maps.get('warehouse')!;
    const { nav } = prepared;
    const main = nav.mainNodes;
    let found = 0;
    for (let k = 0; k < 10; k++) {
      const g = duel('harpy', 1, 'warehouse');
      const me = nav.nodes[main[Math.floor(((k + 0.5) * main.length) / 10)]!]!;
      const it = nav.nodes[main[Math.floor(((((k + 5) % 10) + 0.2) * main.length) / 10)]!]!;
      g.put(g.foe, it);
      let near = Infinity;
      g.run(20, () => {
        if (g.me.down <= 0) g.put(g.me, me);
        g.me.health = 100;
        near = Math.min(near, Math.hypot(g.foe.x - me.x, g.foe.z - me.z) + Math.abs(g.foe.y - me.y));
        // Inside nothing solid.
        const q = g.m.world.resolve(g.foe.x, g.foe.z, g.foe.y + 0.35, g.foe.y + 1.6, 0.15);
        expect(Math.hypot(q.x - g.foe.x, q.z - g.foe.z)).toBeLessThan(0.1);
      });
      found += near < 9 ? 1 : 0;
    }
    expect(found).toBeGreaterThanOrEqual(9);
  });
});

describe('la Ponzoña', () => {
  it('llena el suelo de ácido, y pisarlo hace daño', () => {
    const g = duel('blight', 8);
    let most = 0;
    g.run(12, () => {
      if (g.me.down <= 0) g.put(g.me, g.from);
      g.me.health = 100;
      most = Math.max(most, g.m.gadgets.filter((x) => x.kind === 'acid').length);
    });
    expect(most).toBeGreaterThanOrEqual(3);
    expect(g.events.some((e) => e.type === 'hit' && e.weapon === 'acid')).toBe(true);
    // It dries up.
    g.m.remove(g.foe.id);
    g.run(9);
    expect(g.m.gadgets.filter((x) => x.kind === 'acid')).toHaveLength(0);
  });
  it('de cerca lo derrama a su alrededor', () => {
    const g = duel('blight', 3);
    g.foe.foe!.special = 0;
    g.run(1.6, () => (g.me.health = 100));
    expect(g.m.gadgets.filter((x) => x.kind === 'acid').length).toBeGreaterThanOrEqual(4);
  });
});

describe('la Quimera', () => {
  it('al morir se divide en tres, y la ronda no acaba hasta que caen todas', () => {
    const g = duel('chimera', 8);
    g.m.damage(g.me, g.foe, 1e5, 'rifle', false, chestAt(g.foe), { x: 0, y: 0, z: 0 });
    g.run(0.1);
    const kin = g.m.players.filter((p) => p.foe && p.alive);
    expect(kin.map((p) => p.foe!.kind).sort()).toEqual([...KIN].sort());
    expect(g.m.horde!.phase).toBe('fight');
    for (const p of kin) g.m.damage(g.me, p, 1e5, 'rifle', false, chestAt(p), { x: 0, y: 0, z: 0 });
    g.run(0.1);
    expect(g.m.players.some((p) => p.foe && p.alive)).toBe(false);
    expect(g.m.horde!.phase).toBe('break');
  });
  it.each([['cinder', 'burn'], ['venom', 'poison'], ['jolt', 'slow']] as const)('%s deja su efecto: %s', (kind, effect) => {
    expect(foeById(kind).boss).toBeFalsy();
    const g = duel(kind, 2);
    let worst = 0;
    g.run(6, () => {
      if (g.me.down <= 0) g.put(g.me, g.from);
      g.me.health = 100;
      worst = Math.max(worst, g.me[effect]);
    });
    expect(worst).toBeGreaterThan(1);
  });
});
