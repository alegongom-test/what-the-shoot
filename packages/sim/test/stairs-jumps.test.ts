import { BUILTIN_MAPS } from '@wts/maps';
import { expect, it } from 'vitest';
import { idleInput, Match, prepareMap } from '../src';

/** Running and jumping up, down and across every staircase: nobody is thrown aside nor goes through a wall. */
it.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('saltar en las escaleras de %s no lleva a ningún sitio raro', (_id, def) => {
  const prepared = prepareMap(def.build());
  const w = prepared.world;
  const m = new Match(prepared, { mode: 'practice', seed: 3 });
  const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const bad: string[] = [];
  for (const [n, r] of w.ramps.entries())
    for (let k = 0; k < 24; k++) {
      const [t, side] = [rnd() * r.len, (rnd() - 0.5) * 2 * Math.max(0, r.hw - 0.3)];
      Object.assign(p, { x: r.x + r.ux * t + r.uz * side, y: r.y0 + ((r.y1 - r.y0) * t) / r.len, z: r.z + r.uz * t - r.ux * side, vx: 0, vy: 0, vz: 0, grounded: true, crouch: 0, health: 1e6 });
      const along = Math.atan2(-r.ux, -r.uz) + (rnd() < 0.5 ? Math.PI : 0) + (rnd() - 0.5) * 0.8;
      const yaw = rnd() < 0.7 ? along : rnd() * 6.28;
      for (let i = 0; i < 70; i++) {
        const [x, y, z] = [p.x, p.y, p.z];
        p.input = { ...idleInput(), forward: 1, sprint: true, yaw, jump: i % 3 === 0 };
        m.step();
        // Overboard: the sea gives it back somewhere else.
        if (m.drain().some((e) => e.type === 'splash')) break;
        const d = Math.hypot(p.x - x, p.z - z);
        const wall = d > 0.01 && w.raycast({ x, y: Math.max(y, p.y) + 1, z }, { x: (p.x - x) / d, y: 0, z: (p.z - z) / d }, d, 'see');
        if (d > 0.3 || (wall && wall.surface === 'wall')) bad.push(`tramo ${n}: ${d.toFixed(2)} m de ${[x, y, z].map((v) => v.toFixed(2))} a ${[p.x, p.y, p.z].map((v) => v.toFixed(2))}`);
      }
    }
  expect(bad).toEqual([]);
});
