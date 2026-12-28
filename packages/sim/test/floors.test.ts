import { listLevels } from '@wts/core';
import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { Bot, Match, prepareMap, TICK, type Vec3 } from '../src';

/** Maps with stairs between floors. */
const MAPS = BUILTIN_MAPS.map((m) => [m.id, m.build()] as const).filter(([, m]) => listLevels(m.plan).length > 1);
const flat = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);

describe.each(MAPS)('de una planta a otra en %s', (_id, map) => {
  const prepared = prepareMap(map);
  const { nav } = prepared;
  const floors = listLevels(map.plan).map((l) => nav.mainNodes.map((n) => nav.nodes[n]!).filter((p) => Math.abs(p.y - l.elevation) < 0.1));
  /** Well spread places of a floor, always the same ones. */
  const spots = (k: number, n: number) => Array.from({ length: n }, (_, i) => floors[k]![Math.floor(((i + 0.37) / n) * floors[k]!.length)]!);
  const trips = floors.flatMap((_, a) => floors.map((_, b) => [a, b] as const)).filter(([a, b]) => a !== b);

  it('los no muertos llegan', { timeout: 60_000 }, () => {
    const bad: string[] = [];
    for (const [a, b] of trips) {
      const m = new Match(prepared, { mode: 'horde', seed: 5 });
      // What's looked at is the way there, with every door paid.
      m.openGates(-1);
      const prey = m.add({ id: 'p', name: 'P', loadout: { primary: 'rifle', secondary: 'pistol' } });
      const to = spots(b, 5)[3]!;
      const horde = m.brain as unknown as { bring(k: string, at: Vec3): (typeof m.players)[number]; field: { runs: number } };
      const from = spots(a, 3);
      const foes: { p: (typeof m.players)[number]; from: Vec3 }[] = [];
      for (let t = 0; t < 75 && (foes.length < 3 || foes.some((f) => flat(f.p, to) > 2.5 || Math.abs(f.p.y - to.y) > 1)); t += TICK) {
        Object.assign(prey, { ...to, health: 100, down: 0, vx: 0, vz: 0 });
        m.brain!.state.left = 99;
        if (!foes.length && horde.field.runs > 1) for (const at of from) foes.push({ p: horde.bring('walker', at), from: at });
        m.step();
        m.drain();
      }
      for (const f of foes) if (flat(f.p, to) > 4 || Math.abs(f.p.y - to.y) > 1) bad.push(`${a}→${b}: de ${f.from.x.toFixed(1)}, ${(-f.from.z).toFixed(1)} se queda en ${f.p.x.toFixed(1)}, ${f.p.y.toFixed(1)}, ${(-f.p.z).toFixed(1)}`);
    }
    expect(bad).toEqual([]);
  });

  it('los bots llegan andando', { timeout: 60_000 }, () => {
    const bad: string[] = [];
    for (const [a, b] of trips) {
      const from = spots(a, 10);
      const ends = spots(b, 10);
      from.forEach((at, i) => {
        const m = new Match(prepared, { mode: 'practice', seed: 5 + i });
        const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });
        Object.assign(p, { ...at, vx: 0, vz: 0, grounded: true });
        const bot = new Bot(m, p, 'normal') as unknown as Pick<Bot, 'yaw' | 'follow'> & { noRides: number };
        bot.noRides = 1e9;
        const to = ends[(i * 7 + 3) % ends.length]!;
        const path = nav.path(at, to);
        if (!path) return void bad.push(`${a}→${b}: no hay camino`);
        const long = path.reduce((s, q, k) => s + flat(q, path[k - 1] ?? at), 0);
        let t = 0;
        for (; t < long / 3 + 4 && (flat(p, to) > 1 || Math.abs(p.y - to.y) > 1); t += TICK) {
          const i = { forward: 0, right: 0, yaw: bot.yaw, pitch: 0, fire: false, ads: false, jump: false, crouch: false, sprint: false, reload: false, grenade: false, knife: false, power: false, respawn: false, use: false, slot: null };
          bot.follow(to, TICK, i, false);
          i.yaw = bot.yaw;
          m.predict(p, i);
        }
        if (flat(p, to) > 1 || Math.abs(p.y - to.y) > 1) bad.push(`${a}→${b}: de ${at.x.toFixed(1)}, ${(-at.z).toFixed(1)} a ${to.x.toFixed(1)}, ${(-to.z).toFixed(1)}, se queda en ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${(-p.z).toFixed(1)}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
