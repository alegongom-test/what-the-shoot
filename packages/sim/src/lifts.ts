import type { Lift as LiftSpec } from '@wts/maps';
import type { BoxCollider, Vec3 } from './world';

/**
 * Lifts: a glass shaft against an outer wall, with doors on every floor and a cabin that moves.
 * Where the cabin is depends only on its state and the time, so the server and every client work out
 * the same place for any moment.
 */
export interface LiftState {
  /** Floor it's at, or the one it left, and the one it goes to (the same while it's waiting). */
  at: number;
  to: number;
  /** Match time at which the doors started to close; null: waiting with them open. */
  shut: number | null;
  /** Floor chosen inside. */
  pick: number | null;
  /** Floors it has been called from, in order. */
  calls: number[];
}

/** Seconds the doors take. Halfway they stop letting people through. */
export const DOOR_TIME = 0.7;
export const CABIN = 2.5;
export const DOOR = { height: 2.15, width: 1.5 };
/** Half the thickness of the glass. */
const GLASS = 0.03;
const ACCELERATION = 2.4;
/** Seconds: to choose another floor, to get off before serving others, and before taking away whoever is still inside. */
const WAIT = { pick: 1.1, stop: 3, inside: 7 };

export class Lift {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  /** Direction out through the doors, and along them. */
  readonly fx: number;
  readonly fz: number;
  readonly ux: number;
  readonly uz: number;
  readonly hw: number;
  readonly hd: number;
  readonly doorWidth: number;
  readonly top: number;
  state: LiftState = { at: 0, to: 0, shut: null, pick: null, calls: [] };
  /** Floor of the cabin: now and one step ago. */
  y: number;
  last: number;
  /** How open the doors are, 0…1, on the floor the cabin is at. */
  open = 1;
  readonly boxes: BoxCollider[] = [];
  /** Floors where it doesn't stop: they're in a closed zone. */
  barred: readonly boolean[] = [];
  private cabin: BoxCollider[] = [];
  private doors: BoxCollider[] = [];
  /** When it stopped and when a floor was last chosen. */
  private stopped = -99;
  private picked = 0;

  constructor(
    readonly spec: LiftSpec,
    /** Height of each floor. */
    readonly floors: number[],
  ) {
    this.id = spec.id;
    this.x = spec.p[0];
    this.z = -spec.p[1];
    this.fx = Math.sin(spec.rot);
    this.fz = Math.cos(spec.rot);
    this.ux = Math.cos(spec.rot);
    this.uz = -Math.sin(spec.rot);
    this.hw = spec.w / 2;
    this.hd = spec.d / 2;
    this.doorWidth = Math.min(DOOR.width, spec.w - 0.3);
    this.y = this.last = floors[0]!;
    this.top = floors[floors.length - 1]! + CABIN + 0.25;
    const box = (along: number, out: number, hx: number, hz: number, y0: number, y1: number, k: Partial<BoxCollider> = {}) => {
      const b: BoxCollider = {
        cx: this.x + this.ux * along + this.fx * out, cz: this.z + this.uz * along + this.fz * out, hx, hz, ux: this.ux, uz: this.uz, y0, y1, r: Math.hypot(hx, hz),
        // Bullets go through the glass.
        move: true, shot: false, see: false, surface: 'glass', bounces: true, ...k,
      };
      this.boxes.push(b);
      return b;
    };
    const { hw, hd, top } = this;
    const front = hd - GLASS;
    for (const s of [-1, 1]) {
      box(s * (hw - GLASS), 0, GLASS, hd, 0, top);
      const jamb = (hw - this.doorWidth / 2) / 2;
      box(s * (hw - jamb), front, jamb, GLASS, 0, top);
    }
    box(0, GLASS - hd, hw, GLASS, 0, top);
    floors.forEach((f, i) => {
      box(0, front, this.doorWidth / 2, GLASS, f + DOOR.height, floors[i + 1] ?? top);
      this.doors.push(box(0, front, this.doorWidth / 2, GLASS, f, f + DOOR.height));
    });
    const metal = { move: false, shot: true, see: true, surface: 'metal' } as const;
    box(0, 0, hw, hd, top, top + 0.12, metal);
    // The cabin isn't in the grid of obstacles: the world asks for its floor and ceiling.
    this.cabin = [box(0, 0, hw - 0.05, hd - 0.05, -0.12, 0, metal), box(0, 0, hw - 0.05, hd - 0.05, CABIN, CABIN + 0.1, metal)];
    this.seal(true);
  }

  /** Every door closed, to work out where one can walk; or as they should be. */
  seal(closed: boolean) {
    if (closed) for (const d of this.doors) d.gone = false;
    else this.place(0);
    this.last = this.y;
  }

  /** As at the start of a match. */
  reset() {
    this.state = { at: 0, to: 0, shut: null, pick: null, calls: [] };
    this.stopped = -99;
    this.picked = 0;
    this.seal(false);
  }

  /** Seconds a trip takes, between doors. */
  private trip(from: number, to: number) {
    const d = Math.abs(this.floors[to]! - this.floors[from]!);
    const v = Math.min(this.spec.speed, Math.sqrt(d * ACCELERATION));
    return { d, v, time: d / v + v / ACCELERATION };
  }

  /** Height of the cabin at a moment. */
  yAt(t: number): number {
    const { at, to, shut } = this.state;
    const from = this.floors[at]!;
    if (shut === null || at === to) return from;
    const { d, v, time } = this.trip(at, to);
    const s = Math.min(time, Math.max(0, t - shut - DOOR_TIME));
    const ramp = v / ACCELERATION;
    const gone = s < ramp ? (ACCELERATION * s * s) / 2 : s > time - ramp ? d - (ACCELERATION * (time - s) ** 2) / 2 : v * (s - ramp / 2);
    return from + Math.sign(this.floors[to]! - from) * gone;
  }

  /** Puts everything where it is at that moment. */
  place(t: number) {
    const { at, to, shut } = this.state;
    this.last = this.y;
    this.y = this.yAt(t);
    const [floor, roof] = this.cabin as [BoxCollider, BoxCollider];
    [floor.y0, floor.y1, roof.y0, roof.y1] = [this.y - 0.12, this.y, this.y + CABIN, this.y + CABIN + 0.1];
    let on = at;
    this.open = 1;
    if (shut !== null) {
      const s = t - shut;
      const arrives = DOOR_TIME + this.trip(at, to).time;
      if (s < DOOR_TIME) this.open = 1 - Math.max(0, s) / DOOR_TIME;
      else {
        on = to;
        this.open = Math.min(1, Math.max(0, (s - arrives) / DOOR_TIME));
      }
    }
    this.doors.forEach((d, i) => (d.gone = i === on && this.open > 0.5));
  }

  get waiting() {
    return this.state.shut === null;
  }
  /** Floor whose doors are open, or null. */
  get openAt(): number | null {
    const { at, to, shut } = this.state;
    return this.open <= 0.5 ? null : shut !== null && this.y === this.floors[to] ? to : at;
  }

  /** Position relative to the shaft: along the doors, and out through them. */
  local(x: number, z: number): { a: number; f: number } {
    const dx = x - this.x;
    const dz = z - this.z;
    return { a: dx * this.ux + dz * this.uz, f: dx * this.fx + dz * this.fz };
  }
  /** Over the floor of the cabin, at any height. */
  over(x: number, z: number): boolean {
    const { a, f } = this.local(x, z);
    return Math.abs(a) <= this.hw && f >= -this.hd && f <= this.hd + 0.1;
  }
  /** Whether a body is in the cabin. */
  holds(p: Vec3, y = this.y): boolean {
    return p.y > y - 0.4 && p.y < y + CABIN && this.over(p.x, p.z);
  }
  /** A point in front of the doors, `out` metres away from them. */
  front(floor: number, out = 0.9, along = 0): Vec3 {
    const d = this.hd + out;
    return { x: this.x + this.fx * d + this.ux * along, y: this.floors[floor]!, z: this.z + this.fz * d + this.uz * along };
  }
  /** Floor from which a body may call it, or null. */
  callableFrom(p: Vec3): number | null {
    const { a, f } = this.local(p.x, p.z);
    if (Math.abs(a) > this.hw + 0.8 || f < this.hd || f > this.hd + 2.2) return null;
    const i = this.floors.findIndex((y) => Math.abs(p.y - y) < 1);
    return i < 0 ? null : i;
  }

  // ---------- what the server decides ----------
  /** Somebody presses the button: outside it calls, inside it goes over the floors. */
  press(p: Vec3, t: number) {
    const s = this.state;
    if (this.holds(p)) {
      if (!this.waiting) return;
      const n = this.floors.length;
      let k = s.pick ?? s.at;
      // The next one it may go to.
      for (let i = 0; i < n && (!i || k === s.at || this.barred[k]); i++) k = (k + 1) % n;
      s.pick = k === s.at || this.barred[k] ? null : k;
      this.picked = t;
      return;
    }
    const floor = this.callableFrom(p);
    if (floor === null || this.barred[floor]) return;
    if (this.waiting && s.at === floor) this.stopped = t;
    else if (!s.calls.includes(floor) && !(s.shut !== null && s.to === floor)) s.calls.push(floor);
  }

  /** Decides at time `t`, with those alive. Returns what has just happened, to be heard. */
  run(t: number, bodies: readonly Vec3[]): 'arrives' | 'leaves' | null {
    const s = this.state;
    if (s.shut !== null) {
      const gone = t - s.shut;
      if (gone < DOOR_TIME / 2 && this.blocked(bodies)) {
        // They open again for whoever is in the way.
        s.to = s.at;
        s.shut = null;
        this.stopped = t;
        return null;
      }
      const { time } = this.trip(s.at, s.to);
      if (gone < DOOR_TIME * 2 + time) return null;
      Object.assign(s, { at: s.to, shut: null, pick: null, calls: s.calls.filter((c) => c !== s.to) });
      this.stopped = t;
      return 'arrives';
    }
    s.calls = s.calls.filter((c) => c !== s.at);
    let to: number | null = null;
    if (s.pick !== null) {
      if (t - this.picked >= WAIT.pick) to = s.pick;
    } else if (s.calls.length && t - this.stopped >= (bodies.some((b) => this.holds(b)) ? WAIT.inside : WAIT.stop)) to = s.calls[0]!;
    if (to === null || this.blocked(bodies)) return null;
    s.to = to;
    s.shut = t;
    return 'leaves';
  }

  /** Somebody between the doors. */
  private blocked(bodies: readonly Vec3[]): boolean {
    return bodies.some((b) => {
      const { a, f } = this.local(b.x, b.z);
      return Math.abs(b.y - this.y) < 2 && Math.abs(a) < this.doorWidth / 2 + 0.3 && Math.abs(f - this.hd) < 0.38;
    });
  }
}

/** at, to, shut (-1: waiting), pick (-1: none), calls */
export type LiftRow = [number, number, number, number, number[]];
export const packLift = ({ state: s }: Lift): LiftRow => [s.at, s.to, s.shut === null ? -1 : Math.round(s.shut * 1e4) / 1e4, s.pick ?? -1, s.calls];
export function applyLift(l: Lift, [at, to, shut, pick, calls]: LiftRow) {
  l.state = { at, to, shut: shut < 0 ? null : shut, pick: pick < 0 ? null : pick, calls };
}
