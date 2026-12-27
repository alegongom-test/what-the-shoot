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

/** Points of a body to look for, across (m) and up (parts of its height), so that the first ones already say a lot. */
const SPOTS: readonly (readonly [number, number])[] = [
  [0, 0.98], [0, 0.55], [0.8, 0.8], [-0.8, 0.8], [0, 0.08], [0.3, 0.3], [-0.3, 0.3], [0, 1.25], [0.3, 0.75], [-0.3, 0.75], [0, -0.2],
  [0.3, 0.05], [-0.3, 0.05], [0.3, 0.98], [-0.3, 0.98], [0, 0.3], [0.8, 0.2], [-0.8, 0.2], [0, 0.75], [0.3, 0.5], [-0.3, 0.5],
];
const FLAT: typeof SPOTS = [[0, 0.22], [1.2, 0.22], [-1.2, 0.22], [0.6, 0.22], [-0.6, 0.22], [0, 0.6]];
const AT_ONCE = 3;

/**
 * Whether any of a body can be seen. A few points each frame: it shows as soon as one is in sight, and
 * hides only after all of them have been behind something. Through the gap of a staircase there may be
 * just a pair of legs.
 */
export class Sight {
  hidden = false;
  private next = 0;
  private misses = 0;

  look(world: World, eye: Vec3, s: Vec3, height: number, standing: boolean): boolean {
    const [dx, dz] = [s.x - eye.x, s.z - eye.z];
    const l = Math.hypot(dx, dz) || 1;
    const spots = standing ? SPOTS : FLAT;
    for (let k = 0; k < AT_ONCE; k++) {
      const [side, up] = spots[this.next % spots.length]!;
      if (world.sees(eye, { x: s.x - (dz / l) * side, y: s.y + up * height, z: s.z + (dx / l) * side })) {
        this.misses = 0;
        // The same point first next time: it'll most likely still be in sight.
        return (this.hidden = false);
      }
      this.next++;
      this.misses++;
    }
    if (this.misses >= spots.length + AT_ONCE) this.hidden = true;
    return this.hidden;
  }
}
