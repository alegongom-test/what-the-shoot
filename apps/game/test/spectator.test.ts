import { BUILTIN_MAPS } from '@wts/maps';
import { eyeOf, Match, prepareMap, TICK, type Player } from '@wts/sim';
import { describe, expect, it } from 'vitest';
import { pick, Spectator, watchable } from '../src/engine/spectator';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const target = (p: Player) => ({ id: p.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, eye: eyeOf(p) });
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(([x, y, z]) => ({ x: x!, y: y!, z: z! }));
const STILL = { x: 0, y: 0 };

describe('la cámara de quien ha caído', () => {
  it.each(['castle', 'village', 'flat', 'tower', 'submarine'])('%s: sigue a un compañero sin atravesar nada y sin sacudidas', (id) => {
    const m = new Match(prepareMap(BUILTIN_MAPS.find((x) => x.id === id)!.build()), { mode: 'tdm', seed: 5 });
    for (let i = 0; i < 6; i++) m.add({ id: `b${i}`, name: `B${i}`, bot: 'hard', loadout: { primary: 'rifle', secondary: 'pistol' }, team: i % 2 ? 'b' : 'a' });
    const { world } = m.prepared;
    const p = m.player('b0')!;
    const cam = new Spectator();
    let [n, bumps, hidden, jerk, near] = [0, 0, 0, 0, 0];
    let last: { yaw: number; spin: number | null } | null = null;
    while (m.time < 40) {
      m.step(TICK);
      m.drain();
      if (!p.alive) {
        last = null;
        continue;
      }
      const s = cam.behind(world, target(p), STILL, TICK);
      n++;
      // Nothing touches the lens, nor is there anything visible between it and the head it hangs from.
      if (SIDES.some((d) => world.raycast(s, d, 0.06, 'throw', (b) => !!b.loose, false))) bumps++;
      if (!world.sees(s, { x: p.x, y: p.y + eyeOf(p), z: p.z })) hidden++;
      if (cam.boom < 0.7) near++;
      const spin: number | null = last ? wrap(s.yaw - last.yaw) / TICK : null;
      if (spin !== null && last!.spin !== null) jerk = Math.max(jerk, Math.abs(spin - last!.spin));
      last = { yaw: s.yaw, spin };
    }
    expect(n).toBeGreaterThan(500);
    // (The edge of some piece of furniture, for an instant.)
    expect(bumps / n).toBeLessThan(0.005);
    expect(hidden / n).toBeLessThan(0.01);
    expect(jerk).toBeLessThan(1.2);
    // In a small flat there's seldom room behind.
    expect(near / n).toBeLessThan(id === 'flat' ? 0.45 : 0.3);
  }, 30_000);

  it('se puede girar a mano, y al rato vuelve a ponerse detrás', () => {
    const m = new Match(prepareMap(BUILTIN_MAPS.find((x) => x.id === 'village')!.build()), { mode: 'tdm', seed: 1 });
    const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' }, team: 'a' });
    const cam = new Spectator();
    const see = (turn = STILL) => cam.behind(m.prepared.world, target(p), turn, TICK);
    // Where it settles, wherever there's room.
    for (let i = 0; i < 6 / TICK; i++) see();
    const rest = see().yaw;
    for (let i = 0; i < 20; i++) see({ x: 0.05, y: 0 });
    expect(wrap(see().yaw - rest)).toBeCloseTo(-1, 1);
    for (let i = 0; i < 6 / TICK; i++) see();
    expect(Math.abs(wrap(see().yaw - rest))).toBeLessThan(0.7);
    const eyes = cam.through(target(p), TICK);
    expect(eyes.y).toBeCloseTo(p.y + eyeOf(p), 1);
  });

  it('se pasa de uno a otro, y a quien cae se le deja si queda alguien en pie', () => {
    const who = (id: string, alive = true, down = 0) => ({ id, alive, down }) as Player;
    const [me, a, b, c] = [who('me', false), who('a'), who('b', true, 12), who('c')];
    expect(watchable([me, a, b, c], me).map((p) => p.id)).toEqual(['a', 'c']);
    expect(watchable([me, who('d', false), b], me)).toEqual([b]);
    const list = [a, b, c];
    expect(pick(list, 'a', 1)).toBe(b);
    expect(pick(list, 'a', -1)).toBe(c);
    expect(pick(list, 'c', 1)).toBe(a);
    expect(pick(list, 'b')).toBe(b);
    expect(pick(list, 'nadie')).toBe(a);
    expect(pick([], 'a', 1)).toBeUndefined();
  });
});
