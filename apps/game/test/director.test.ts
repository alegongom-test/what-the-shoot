import { BUILTIN_MAPS } from '@wts/maps';
import { chestAt, Match, prepareMap, TICK, type Player } from '@wts/sim';
import { describe, expect, it } from 'vitest';
import { choose, OPEN, openness, Operator, rehearse, skyAbove } from '../src/film/director';

const map = BUILTIN_MAPS.find((m) => m.id === 'village')!.build();
const make = (seed = 3, of = map) => {
  const m = new Match(prepareMap(of), { mode: 'tdm', seed });
  for (let i = 0; i < 8; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'hard', loadout: { primary: 'rifle', secondary: 'pistol' }, team: i % 2 ? 'b' : 'a' });
  return m;
};

describe('el director de las tomas', () => {
  const plan = make();
  const story = rehearse(plan, 90);
  const takes = choose(plan, story, 6, 4, 1);

  it('salen las que se piden, en orden, sin pisarse, y la primera es el mapa', () => {
    expect(takes).toHaveLength(6);
    expect(['sky', 'walk']).toContain(takes[0]!.kind);
    takes.forEach((t, i) => {
      expect(t.to - t.from).toBeCloseTo(4);
      expect(t.from).toBeGreaterThan(i ? takes[i - 1]!.to : 0);
      expect(t.to).toBeLessThan(story.length);
      if (t.hit) expect(t.hit).toBeGreaterThan(t.from);
    });
  });

  it('la partida se repite igual: cada baja elegida vuelve a pasar en su segundo', () => {
    const m = make();
    const kills: string[] = [];
    while (m.time < 90) {
      m.step(TICK);
      for (const e of m.drain()) if (e.type === 'kill') kills.push(`${m.time.toFixed(2)} ${e.killer} ${e.victim}`);
    }
    const fights = takes.filter((t) => t.hit);
    expect(fights.length).toBeGreaterThanOrEqual(3);
    for (const t of fights) expect(kills).toContain(`${t.hit!.toFixed(2)} ${t.who} ${t.victim}`);
  });

  it('la cámara no se mete en las paredes y se ve a quien toca', () => {
    const m = make();
    const { world } = m.prepared;
    const bumps: string[] = [];
    for (const t of takes) {
      while (m.time < t.from - 1) (m.step(TICK), m.drain());
      const op = new Operator(m, t);
      let [seen, n] = [0, 0];
      while (m.time < t.to) {
        m.step(TICK);
        m.drain();
        const v = op.view((m.time - t.from) / (t.to - t.from), TICK);
        for (const q of [v.at, v.look]) for (const k of ['x', 'y', 'z'] as const) expect(Number.isFinite(q[k])).toBe(true);
        expect(v.fov).toBeGreaterThan(20);
        if (m.time < t.from) continue;
        if (t.kind !== 'sky' && world.resolve(v.at.x, v.at.z, v.at.y - 0.05, v.at.y + 0.05, 0.06).hit) bumps.push(`${t.kind} ${t.who} ${m.time.toFixed(2)}`);
        const p: Player | undefined = m.player(t.who);
        if (!p?.alive) continue;
        n++;
        if (world.sees(v.at, chestAt(p))) seen++;
      }
      if (n) expect(seen / n).toBeGreaterThan(0.5);
    }
    expect(bumps).toEqual([]);
  });

  it('con techo en todas partes no se enseña el mapa desde arriba', () => {
    const m = make(1, BUILTIN_MAPS.find((x) => x.id === 'flat')!.build());
    const s = rehearse(m, 60);
    expect(openness(m, s)).toBeLessThan(OPEN);
    expect(choose(m, s, 5).some((t) => t.kind === 'sky')).toBe(false);
    expect(openness(plan, story)).toBeGreaterThan(OPEN);
  });

  it.each(['house', 'office', 'flat'])('en un mapa pequeño (%s) los paseos van por dentro y no repiten', (id) => {
    const m = make(1, BUILTIN_MAPS.find((x) => x.id === id)!.build());
    const walks = choose(m, rehearse(m, 90), 6).filter((t) => t.path);
    expect(walks.length).toBeGreaterThan(0);
    const sky = skyAbove(m);
    for (const t of walks) expect(t.path!.filter((p) => sky({ ...p, y: p.y - 1.65 })).length / t.path!.length).toBeLessThan(0.05);
    expect(new Set(walks.map((t) => JSON.stringify(t.path))).size).toBe(walks.length);
  });
});
