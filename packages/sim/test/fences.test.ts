import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { idleInput, Match, prepareMap, TICK } from '../src';

const prepared = new Map(['house', 'village', 'curved-garden', 'freighter', 'tower', 'station'].map((id) => [id, prepareMap(BUILTIN_MAPS.find((m) => m.id === id)!.build())]));
/** Fences one is meant to jump over, by height. */
const low = (id: string) => prepared.get(id)!.world.rails.filter((r) => r.box.vault);

/** Runs at the middle of a fence, jumping when it's close. True: it ends up on the other side. */
function cross(id: string, mode: 'ffa' | 'horde', rail: ReturnType<typeof low>[number], side: number) {
  const m = new Match(prepared.get(id)!, { mode, seed: 3 });
  const p = m.add({ id: 'me', name: 'Yo', loadout: { primary: 'smg', secondary: 'pistol' } });
  const { box: b, floor } = rail;
  const n = { x: -b.uz * side, z: b.ux * side };
  const start = b.hz + 1.1;
  Object.assign(p, { x: b.cx + n.x * start, y: floor, z: b.cz + n.z * start, grounded: true, vx: 0, vz: 0 });
  for (let t = 0; t < 1.6; t += TICK) {
    const d = (p.x - b.cx) * n.x + (p.z - b.cz) * n.z;
    p.input = { ...idleInput(), forward: 1, yaw: Math.atan2(n.x, n.z), jump: d < b.hz + 0.9 && d > 0 };
    m.step();
    if ((p.x - b.cx) * n.x + (p.z - b.cz) * n.z < -b.hz - 0.3) return true;
  }
  return false;
}

describe('vallas bajas', () => {
  it('la valla blanca, la tapia y los setos se saltan', () => {
    expect(low('house').map((r) => +(r.top - r.floor).toFixed(2))).toEqual(expect.arrayContaining([0.95, 1.4]));
    expect(low('village').some((r) => Math.abs(r.top - r.floor - 1.3) < 0.01)).toBe(true);
    expect(low('curved-garden').length).toBeGreaterThan(0);
  });
  it('se pasan de un salto por los dos lados, también en No muertos', () => {
    let [all, done] = [0, 0];
    for (const id of ['house', 'village', 'curved-garden'])
      for (const rail of low(id).filter((r) => r.box.hx > 0.35))
        for (const side of [1, -1]) for (const mode of ['ffa', 'horde'] as const) {
          all++;
          if (cross(id, mode, rail, side)) done++;
        }
    expect(all).toBeGreaterThan(20);
    expect(done / all).toBeGreaterThan(0.9);
  });
  it('las barandillas de los pisos altos siguen cerradas en No muertos', () => {
    for (const id of ['freighter', 'tower', 'station']) {
      const { world } = prepared.get(id)!;
      const high = world.rails.filter((r) => r.floor > 1);
      expect(high.length).toBeGreaterThan(3);
      new Match(prepared.get(id)!, { mode: 'horde', seed: 1 });
      for (const r of high.filter((x) => !x.box.vault)) expect(r.box.y1 - r.box.y0).toBeGreaterThan(2.9);
      expect(high.filter((x) => x.box.vault).length / high.length, id).toBeLessThan(0.35);
    }
  });
});
