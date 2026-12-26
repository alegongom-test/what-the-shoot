import { heightOf, type Vec3, type World } from '@wts/sim';

/**
 * Room around a character, so that its model stays on its side of the walls. The simulation only
 * knows a narrow cylinder; elbows, backpacks, weapons and fallen bodies take more than that.
 */
const BODY = 0.42;
export const REACH = 1.6;

/** Where to draw a body that's at `p`: a little away from whatever it's leaning on. */
export function drawnAt(world: World, p: Vec3 & { crouch: number }): { x: number; z: number } {
  const [y0, y1] = [p.y + 0.45, p.y + heightOf(p) - 0.1];
  const a = world.resolve(p.x, p.z, y0, y1, BODY);
  if (!a.hit) return a;
  // Squeezed between two things: stay in the middle.
  const l = Math.hypot(a.x - p.x, a.z - p.z);
  if (l < 1e-4) return p;
  const [ux, uz] = [(a.x - p.x) / l, (a.z - p.z) / l];
  const y = (y0 + y1) / 2;
  const [on, back] = [free(world, p.x, y, p.z, ux, uz, BODY * 2), free(world, p.x, y, p.z, -ux, -uz, BODY * 2)];
  const k = on + back < BODY * 2 ? (on - back) / 2 : l;
  return { x: p.x + ux * k, z: p.z + uz * k };
}

/** Free distance from a point in a horizontal direction, up to `max`. */
export function free(world: World, x: number, y: number, z: number, dx: number, dz: number, max: number): number {
  const l = Math.hypot(dx, dz) || 1;
  return world.raycast({ x, y, z }, { x: dx / l, y: 0, z: dz / l }, max, 'shot', (b) => !!b.loose)?.t ?? max;
}

/** Free distance ahead of and behind a character, at the height of its weapon. */
export function roomFor(world: World, p: Vec3 & { yaw: number; crouch: number }): { ahead: number; behind: number } {
  const [fx, fz] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
  const y = p.y + heightOf(p) * 0.75;
  // The weapon goes on the right side.
  const side = 0.14;
  const [rx, rz] = [p.x - fz * side, p.z + fx * side];
  return {
    ahead: Math.min(free(world, p.x, y, p.z, fx, fz, REACH), free(world, rx, y, rz, fx, fz, REACH)),
    behind: free(world, rx, y, rz, -fx, -fz, REACH),
  };
}

/** Free distance for a body falling from `p` in a direction, arms included. */
export function fallRoom(world: World, p: Vec3, dx: number, dz: number): number {
  let best = 2.2;
  for (const a of [0, -0.35, 0.35]) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    for (const h of [0.2, 0.9]) best = Math.min(best, free(world, p.x, p.y + h, p.z, dx * c - dz * s, dx * s + dz * c, best) * (a ? 1 / c : 1));
  }
  return best;
}
