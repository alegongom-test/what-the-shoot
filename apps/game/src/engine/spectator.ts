import type { Player, Vec3 } from '@wts/sim';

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

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** The camera of whoever is out: what somebody else sees, with the steps and the turns smoothed. */
export class Spectator {
  private id = '';
  private at = { x: 0, y: 0, z: 0 };
  private eye = 0;
  private look = { yaw: 0, pitch: 0 };

  through(t: Target, dt: number): Shot {
    // Another one, or somebody who has just appeared somewhere else: nothing to ease from.
    if (t.id !== this.id || Math.abs(t.y - this.at.y) > 1.5 || Math.hypot(t.x - this.at.x, t.z - this.at.z) > 2) {
      if (t.id !== this.id) this.look = { yaw: t.yaw, pitch: t.pitch };
      Object.assign(this, { id: t.id, eye: t.eye, at: { x: t.x, y: t.y, z: t.z } });
    }
    // Steps, kerbs and crouching, little by little and without falling behind.
    const k = 1 - Math.exp(-dt * 12);
    this.at = { x: t.x, y: clamp(this.at.y + (t.y - this.at.y) * k, t.y - 0.2, t.y + 0.2), z: t.z };
    this.eye += (t.eye - this.eye) * k;
    const turn = 1 - Math.exp(-dt * 28);
    this.look.yaw = wrap(this.look.yaw + wrap(t.yaw - this.look.yaw) * turn);
    this.look.pitch += (t.pitch - this.look.pitch) * turn;
    return { ...this.at, y: this.at.y + this.eye, ...this.look };
  }
}
