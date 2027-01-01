import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { Bot, idleInput, Match, prepareMap, TICK, type Player, type Vec3 } from '../src';

const ship = prepareMap(BUILTIN_MAPS.find((m) => m.id === 'freighter')!.build());
const { nav, world } = ship;
const ends = [...nav.climbs].flatMap(([a, list]) => list.map((b) => [nav.nodes[a]!, nav.nodes[b]!] as const)).filter(([a, b]) => b.y > a.y);

function body(at: Vec3) {
  const m = new Match(ship, { mode: 'practice', seed: 3 });
  const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });
  Object.assign(p, { ...at, vx: 0, vz: 0, grounded: true });
  return { m, p };
}
const press = (m: Match, p: Player, forward: number, yaw: number, seconds: number, jump = false) => {
  for (let t = 0; t < seconds; t += TICK) m.predict(p, { ...idleInput(), forward, yaw, jump });
};

describe('escaleras de mano', () => {
  it('las dos del carguero unen el suelo con la cubierta', () => {
    expect(world.ladders.length).toBe(2);
    expect(ends.length).toBe(2);
    for (const [foot, top] of ends) expect(top.y - foot.y).toBeCloseTo(3.3, 1);
  });

  it('se suben andando hacia ellas, se queda uno agarrado al soltar y se bajan hacia atrás', () => {
    for (const l of world.ladders) {
      const { m, p } = body({ x: l.x + l.nx * 0.5, y: l.y0, z: l.z + l.nz * 0.5 });
      const yaw = Math.atan2(l.nx, l.nz);
      press(m, p, 1, yaw, 0.7);
      expect(p.y).toBeGreaterThan(1);
      const y = p.y;
      press(m, p, 0, yaw, 0.5);
      expect(p.y).toBeCloseTo(y, 1);
      press(m, p, -1, yaw, 0.3);
      expect(p.y).toBeLessThan(y - 0.5);
      press(m, p, 1, yaw, 1.8);
      expect(p.grounded).toBe(true);
      expect(p.y).toBeCloseTo(l.y1, 1);
    }
  });

  it('un salto suelta la escalera', () => {
    const l = world.ladders[0]!;
    const { m, p } = body({ x: l.x + l.nx * 0.5, y: l.y0, z: l.z + l.nz * 0.5 });
    const yaw = Math.atan2(l.nx, l.nz);
    press(m, p, 1, yaw, 0.7);
    press(m, p, 0, yaw, TICK * 1.5, true);
    press(m, p, 0, yaw, 1.2);
    expect(p.y).toBeLessThan(0.1);
    expect((p.x - l.x) * l.nx + (p.z - l.z) * l.nz).toBeGreaterThan(0.75);
  });

  it('los bots las suben y las bajan', () => {
    for (const [foot, top] of ends)
      for (const [from, to] of [[foot, top], [top, foot]] as const) {
        const path = nav.path(from, to)!;
        expect(path.some((w) => w.climb)).toBe(true);
        const { m, p } = body(from);
        const bot = new Bot(m, p, 'normal');
        let there = false;
        for (let t = 0; t < 6 && !there; t += TICK) {
          const i = idleInput();
          bot.follow(to, TICK, i, false);
          m.predict(p, { ...i, yaw: bot.yaw });
          there = p.grounded && Math.hypot(p.x - to.x, p.z - to.z) < 0.5 && Math.abs(p.y - to.y) < 0.2;
        }
        expect(there, JSON.stringify([from, to, p.x, p.y, p.z])).toBe(true);
      }
  });

  it('los no muertos no suben por ellas: se acercan y esperan abajo', () => {
    for (const [foot, top] of ends) {
      const m = new Match(ship, { mode: 'horde', seed: 5 });
      const me = m.add({ id: 'me', name: 'Yo', loadout: { primary: 'smg', secondary: 'pistol' } });
      for (let t = 0; t < 1; t += TICK) m.step();
      const foes = (['walker', 'runner', 'leaper'] as const).map((k) => m.brain!.bring(k, foot));
      let held = false;
      for (let t = 0; t < 9; t += TICK) {
        Object.assign(me, { x: top.x, y: top.y, z: top.z, vx: 0, vz: 0, health: 100 });
        m.step();
        for (const f of foes) if (f.y > foot.y + 0.7 && f.y < top.y - 0.3 && world.ladderAt(f)) held = true;
      }
      expect(held).toBe(false);
    }
  });
});
