import { allLevelViews, isStraightStair, levelStairs } from '@wts/core';
import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { BODY_RADIUS, idleInput, Match, prepareMap, TICK, type Player, type Vec3 } from '../src';

/** Every straight flight of a map with what's needed to walk it. */
function flights(map: ReturnType<(typeof BUILTIN_MAPS)[number]['build']>) {
  return allLevelViews(map.plan).flatMap(({ info, content }) =>
    levelStairs(map.plan, info.id)
      .leaving.filter(isStraightStair)
      .map((f) => ({ name: `${info.name} (${f.position[0].toFixed(1)}, ${f.position[1].toFixed(1)})`, f, y: info.elevation, content })),
  );
}

describe.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('escaleras de %s', (_id, def) => {
  const prepared = prepareMap(def.build());
  const { world: w, nav } = prepared;
  const all = flights(prepared.map);
  if (!all.length) return it('no tiene', () => undefined);
  const m = new Match(prepared, { mode: 'practice', seed: 1 });
  const p = m.add({ id: 'a', name: 'A', loadout: { primary: 'rifle', secondary: 'pistol' } });

  it.each(all.map((s) => [s.name, s] as const))('%s se sube y se baja', (_n, { f, y }) => {
    const ramp = w.ramps.find((r) => Math.abs(r.y0 - y) < 0.01 && Math.abs(r.x + (r.ux * r.len) / 2 - f.position[0]) < 0.01 && Math.abs(r.z + (r.uz * r.len) / 2 + f.position[1]) < 0.01)!;
    const at = (t: number, s: number, h: number): Vec3 => ({ x: ramp.x + ramp.ux * t + ramp.uz * s, y: h, z: ramp.z + ramp.uz * t - ramp.ux * s });
    const bad: string[] = [];
    const wide = ramp.hw - BODY_RADIUS - 0.05;
    // Room to stand in front of the first step and past the last one, all across.
    for (const [name, t, h] of [['pie', -0.45, ramp.y0], ['pie', -0.6, ramp.y0], ['llegada', ramp.len + 0.4, ramp.y1], ['llegada', ramp.len + 0.9, ramp.y1]] as const)
      for (const s of [-wide, 0, wide]) {
        const q = at(t, s, h);
        if (!w.fits(q.x, q.z, h, 1.8) || Math.abs(w.groundHeight(q.x, q.z, h + 0.3) - h) > 0.02) bad.push(`${name}: no cabe a ${Math.abs(t < 0 ? t : t - ramp.len).toFixed(1)} m, lado ${s.toFixed(1)}`);
      }
    const walk = (from: Vec3, yaw: number, i: Partial<ReturnType<typeof idleInput>>, done: (p: Player) => boolean) => {
      Object.assign(p, { ...from, yaw, vx: 0, vy: 0, vz: 0, grounded: true, crouch: 0 });
      for (let t = 0; t < 4; t += TICK) {
        m.predict(p, { ...idleInput(), yaw, forward: 1, ...i });
        const top = w.ceilingHeight(p.x, p.z, p.y + 0.9);
        if (top < p.y + 1.75 && p.crouch < 0.1) return `la cabeza se mete ${(p.y + 1.8 - top).toFixed(2)} m en el techo`;
        const r = w.resolve(p.x, p.z, p.y + 0.43, p.y + 1.7, 0.2);
        if (Math.hypot(r.x - p.x, r.z - p.z) > 0.03) return 'queda dentro de algo';
        if (done(p)) return '';
      }
      return `se queda en ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${(-p.z).toFixed(1)}`;
    };
    const up = Math.atan2(-ramp.ux, -ramp.uz);
    for (const s of [-wide, 0, wide])
      for (const turn of [0, 0.35, -0.35])
        for (const how of [{}, { sprint: true }, { jump: true }]) {
          const label = `lado ${s.toFixed(1)}, giro ${turn}, ${Object.keys(how)[0] ?? 'andando'}`;
          // Pushing sideways slides along the edge of the well; from the sides below one may step off the flight.
          const a = walk(at(-0.4, s, ramp.y0), up + (turn && s * turn > 0 ? 0 : turn * 0.3), how, (q) => q.y > ramp.y1 - 0.03 && q.grounded);
          if (a) bad.push(`subir, ${label}: ${a}`);
          const b = walk(at(ramp.len + 0.4, s, ramp.y1), up + Math.PI + turn * 0.3, how, (q) => q.y < ramp.y0 + 0.05 && q.grounded);
          if (b) bad.push(`bajar, ${label}: ${b}`);
        }
    // On foot, bots take this flight too.
    const [a, b] = [at(-0.7, 0, ramp.y0), at(ramp.len + 0.7, 0, ramp.y1)];
    for (const [from, to] of [[a, b], [b, a]] as const) {
      const path = nav.path(from, to);
      const long = path?.reduce((sum, q, i) => sum + Math.hypot(q.x - (path[i - 1] ?? from).x, q.z - (path[i - 1] ?? from).z), 0) ?? Infinity;
      if (long > ramp.len + 4) bad.push(`los bots dan un rodeo de ${long.toFixed(1)} m`);
    }
    expect(bad).toEqual([]);
  });
});
