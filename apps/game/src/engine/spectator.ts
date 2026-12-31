import { forwardOf, type Player, type Vec3, type World } from '@wts/sim';

/** Those one can look at after falling: the ones on their feet or, if there are none, the ones waiting for help. */
export function watchable(people: readonly Player[], me: Player): Player[] {
  const alive = people.filter((p) => p !== me && p.alive);
  const up = alive.filter((p) => p.down <= 0);
  return up.length ? up : alive;
}
/** Who to look at: the same one while it can be, or the next one in a direction. */
export function pick(list: readonly Player[], now: string, step = 0): Player | undefined {
  const at = list.findIndex((p) => p.id === now);
  if (at < 0) return list[0];
  return list[(at + step + list.length) % list.length];
}

export interface Target extends Vec3 {
  id: string;
  yaw: number;
  pitch: number;
  /** Height of its eyes over its feet. */
  eye: number;
}
export interface Shot extends Vec3 {
  yaw: number;
  pitch: number;
}

const FAR = 2.7;
const PITCH = -0.26;
/** Free space kept around the camera. */
const MARGIN = 0.16;
/** Seconds that the camera stays where one has turned it. */
const HOLD = 2.5;
/** Ways of looking from the side, when there's no room behind. */
const ASIDE = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9];
/** Turning: what somebody may look around without the camera following (rad), how eagerly it follows and how fast at most (rad/s). */
const TURN = { free: 0.35, pull: 1.9, most: 1.5 };
/** Coming closer and going back, m/s at most: quick changes are what makes one dizzy. */
const ZOOM = { in: 5, out: 2.4, /** How fast those change, m/s². */ ease: 30, /** With something in between, and with something solid on top of it. */ past: 8, rush: 12 };
/** Around the line to the camera: what's there will soon be in the way, and brings it closer little by little. Metres allowed for each radian aside. */
const AHEAD = { angles: [0.15, 0.3, 0.5, 0.75], slope: 4 };
const CENTRE = [[0, 0]] as const;
const AROUND = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * The camera of whoever is out: behind somebody else, or through their eyes. It hangs from the head of that person, which
 * is never inside a wall, so whatever it does between there and its place can't go through anything.
 */
export class Spectator {
  private id = '';
  private yaw = 0;
  private pitch = PITCH;
  private spin = 0;
  private x = 0;
  private y = 0;
  private z = 0;
  private eye = 0;
  private idle = HOLD;
  /** How far from right behind it's looking from, because there there's a wall, and until when that's settled. */
  private aside = 0;
  private wait = 0;
  private look = { yaw: 0, pitch: 0 };
  /** How far behind it is, and how fast that's changing. */
  boom = 0;
  private zoom = 0;

  /** Another one, or somebody who has just appeared somewhere else: nothing to ease from. */
  private meet(t: Target) {
    if (t.id === this.id && Math.abs(t.y - this.y) < 1.5 && Math.hypot(t.x - this.x, t.z - this.z) < 2) return;
    if (t.id !== this.id) Object.assign(this, { yaw: t.yaw, pitch: PITCH, spin: 0, idle: HOLD, aside: 0, wait: 0, look: { yaw: t.yaw, pitch: t.pitch } });
    Object.assign(this, { id: t.id, x: t.x, y: t.y, z: t.z, eye: t.eye, boom: 0, zoom: 0 });
  }
  /** Steps, kerbs and crouching, little by little and without falling behind. */
  private settle(t: Target, dt: number) {
    this.meet(t);
    const k = 1 - Math.exp(-dt * 12);
    this.y = clamp(this.y + (t.y - this.y) * k, t.y - 0.2, t.y + 0.2);
    this.eye += (t.eye - this.eye) * k;
    return { x: t.x, y: this.y + this.eye, z: t.z };
  }
  /** The point it hangs from: a bit behind the head, so that neither the network nor a change of mind are felt. */
  private pivot(world: World, t: Target, dt: number): Vec3 {
    const head = this.settle(t, dt);
    const k = 1 - Math.exp(-dt * 13);
    this.x += (t.x - this.x) * k;
    this.z += (t.z - this.z) * k;
    // Pushed out of the walls it brushes past, which is gradual; behind one, back to the head.
    const r = world.resolve(this.x, this.z, head.y - MARGIN, head.y + MARGIN, MARGIN * 1.5);
    const at = { x: r.x, y: head.y, z: r.z };
    if (Math.hypot(at.x - head.x, at.z - head.z) > 0.02 && !world.sees(head, at)) [at.x, at.z] = [head.x, head.z];
    [this.x, this.z] = [at.x, at.z];
    return at;
  }

  /** From behind. `turn`: how much the player turns it, in radians. */
  behind(world: World, t: Target, turn: { x: number; y: number }, dt: number): Shot {
    const from = this.pivot(world, t, dt);
    this.idle = turn.x || turn.y ? 0 : this.idle + dt;
    this.yaw = wrap(this.yaw - turn.x);
    this.pitch = clamp(this.pitch - turn.y, -1.1, 0.5);
    if (this.idle >= HOLD) {
      if ((this.wait -= dt) <= 0) {
        this.wait = this.boom < 0.9 ? 0.25 : 0.5;
        const worth = (a: number) => Math.min(2.2, this.room(world, from, t.yaw + a, true)) - Math.abs(a) * 0.4 - Math.abs(wrap(t.yaw + a - this.yaw)) * 0.3 + (a === this.aside ? 0.6 : 0);
        this.aside = ASIDE.reduce((a, b) => (worth(b) > worth(a) ? b : a), this.aside);
      }
      // A spring that doesn't bounce, and lets them look around: following every glance is what shakes it.
      // Squeezed against a wall, it hurries to a better place.
      const tight = this.boom < 0.9;
      const [w, most] = tight ? [TURN.pull * 1.5, TURN.most * 1.4] : [TURN.pull, TURN.most];
      for (let left = dt; left > 1e-6; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60);
        const off = wrap(t.yaw + this.aside - this.yaw);
        const pull = tight ? off : off - clamp(off, -TURN.free, TURN.free);
        this.spin = clamp(this.spin + (w * w * pull - 2 * w * this.spin) * h, -most, most);
        this.yaw = wrap(this.yaw + this.spin * h);
      }
      this.pitch += (PITCH - this.pitch) * (1 - Math.exp(-dt * 2));
    } else this.spin = 0;
    this.reach(world, from, dt);
    const f = forwardOf(this.yaw, this.pitch);
    return { x: from.x - f.x * this.boom, y: from.y - f.y * this.boom, z: from.z - f.z * this.boom, yaw: this.yaw, pitch: this.pitch };
  }

  /** Moves the camera towards how far it may be, without jolts. */
  private reach(world: World, from: Vec3, dt: number) {
    const room = this.room(world, from, this.yaw);
    let goal = Math.min(FAR, room);
    for (const a of AHEAD.angles) for (const s of [a, -a]) goal = Math.min(goal, Math.max(0.9, this.room(world, from, this.yaw + s, true)) + a * AHEAD.slope);
    // Something has come between. If it's thin, it'll be gone in a moment; if the camera is in it, out of there soon.
    const stuck = this.boom > room && this.inside(world, from);
    const want = stuck ? -ZOOM.rush : this.boom > room ? -ZOOM.past : clamp((goal - this.boom) * 5, -ZOOM.in, ZOOM.out);
    const ease = ZOOM.ease * (stuck ? 6 : this.boom > room ? 3 : 1) * dt;
    this.zoom += clamp(want - this.zoom, -ease, ease);
    const next = this.boom + this.zoom * dt;
    // Never past where there's room, neither going back (it would bounce) nor on the way in.
    this.boom = clamp(next, Math.min(this.boom, room), this.zoom > 0 ? Math.max(this.boom, Math.min(FAR, room)) : FAR);
    if (this.boom === room) this.zoom = Math.min(0, this.zoom);
  }
  /** Whether the camera would be in something solid. */
  private inside(world: World, o: Vec3): boolean {
    const f = forwardOf(this.yaw, this.pitch);
    const p = { x: o.x - f.x * this.boom, y: o.y - f.y * this.boom, z: o.z - f.z * this.boom };
    const r = world.resolve(p.x, p.z, p.y - MARGIN, p.y + MARGIN, MARGIN);
    return Math.hypot(r.x - p.x, r.z - p.z) > 1e-3 || world.ceilingHeight(p.x, p.z, o.y) < p.y + MARGIN;
  }

  /** What that person sees. */
  through(t: Target, dt: number): Shot {
    const from = this.settle(t, dt);
    const k = 1 - Math.exp(-dt * 28);
    this.look.yaw = wrap(this.look.yaw + wrap(t.yaw - this.look.yaw) * k);
    this.look.pitch += (t.pitch - this.look.pitch) * k;
    // Going back outside starts from here.
    Object.assign(this, { x: t.x, z: t.z, yaw: this.look.yaw, pitch: PITCH, spin: 0, boom: 0.3, zoom: 0, idle: HOLD });
    return { ...from, ...this.look };
  }

  /** How far back it may go: the camera isn't a point, so it also looks around it (unless a rough idea is enough). */
  private room(world: World, o: Vec3, yaw: number, rough = false): number {
    const f = forwardOf(yaw, this.pitch);
    const back = { x: -f.x, y: -f.y, z: -f.z };
    const side = { x: Math.cos(yaw), z: -Math.sin(yaw) };
    const up = { x: -side.z * f.y, y: side.z * f.x - side.x * f.z, z: side.x * f.y };
    let far = FAR + MARGIN;
    for (const [a, b] of rough ? CENTRE : AROUND) {
      const p = { x: o.x + (side.x * a + up.x * b) * MARGIN, y: o.y + up.y * b * MARGIN, z: o.z + (side.z * a + up.z * b) * MARGIN };
      // (As a grenade would go: the glass of the lifts stops it.)
      far = Math.min(far, world.raycast(p, back, far, 'throw', (q) => !!q.loose, false)?.t ?? far);
    }
    // Flights of stairs and the edges of the map don't stop bullets, but they'd be seen from inside.
    const { bounds: m } = world;
    for (const [v, d, lo, hi] of [[o.x, back.x, m.minX, m.maxX], [o.z, back.z, m.minZ, m.maxZ]] as const) if (Math.abs(d) > 1e-6) far = Math.min(far, Math.max(0, ((d > 0 ? hi - MARGIN : lo + MARGIN) - v) / d) + MARGIN);
    for (const r of world.ramps) {
      if (Math.hypot(r.x - o.x, r.z - o.z) > r.len + r.hw + FAR) continue;
      for (let t = 0.1; t < far; t += 0.1) {
        const p = { x: o.x + back.x * t, y: o.y + back.y * t, z: o.z + back.z * t };
        const along = (p.x - r.x) * r.ux + (p.z - r.z) * r.uz;
        const across = (p.x - r.x) * r.uz - (p.z - r.z) * r.ux;
        if (along < -MARGIN || along > r.len + MARGIN || Math.abs(across) > r.hw + MARGIN || p.y < r.y0 - MARGIN) continue;
        if (p.y < r.y0 + (r.y1 - r.y0) * clamp(along / r.len, 0, 1) + MARGIN) far = t;
      }
    }
    return Math.max(0.05, far - MARGIN);
  }
}
