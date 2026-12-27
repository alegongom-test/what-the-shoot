import type { Controls } from './controls';
import { padDown, pressedCodes, stick, sticks, type PadAction, type PadSettings, type PadState } from './gamepad';

/**
 * Buttons that have just been pressed. Whatever was already down when listening starts doesn't count
 * until it's let go: the button that resumes the match mustn't also make the player jump.
 */
export class Presses {
  private old = new Set<string>();
  private listening = false;
  /** Returns the new ones. Not listening, there are none. */
  poll(codes: string[], listen: boolean): string[] {
    const fresh = listen && this.listening ? codes.filter((c) => !this.old.has(c)) : [];
    this.old = new Set(codes);
    this.listening = listen;
    return fresh;
  }
  reset() {
    this.listening = false;
  }
}

/** Radians per second with the stick all the way. */
const TURN = { x: 4, y: 2.6 };
/** Little travel, little turn: fine aim near the centre and full speed at the edge. */
export function turnOf(look: { x: number; y: number }): { x: number; y: number } {
  const l = Math.hypot(look.x, look.y);
  const k = l ** 0.8;
  return { x: look.x * k * TURN.x, y: look.y * k * TURN.y };
}

/** What the player has around, that changes what a button does. */
export interface PadContext {
  /** The match is listening: neither paused nor in a menu. */
  live: boolean;
  /** There's a lift to call, a floor to choose, a crate, or something built to take away: the reload button does it. */
  lift: boolean;
  /** There's a shop: the button of the found weapon opens it. */
  shop: boolean;
  /** The quick messages are open: the D-pad goes over them, and jumping and crouching say one and close them. */
  talk?: boolean;
}

/** Seconds: held for less, the button of the scores is for the messages. */
const TAP = 0.25;

type Held = 'fire' | 'jump' | 'reload' | 'grenade' | 'knife' | 'power' | 'use';
const HELD: PadAction[] = ['fire', 'jump', 'reload', 'grenade', 'knife', 'power'];

/** Turns the pad into what the player wants, once per frame, as the keyboard and the touch buttons do. */
export class PadInput {
  private presses = new Presses();
  /** Buttons down and what they're doing, which may not be the usual. */
  private doing = new Map<PadAction, Held>();
  private running = false;
  /** Seconds the button of the scores has been down. */
  private scores = 0;

  constructor(private c: Controls) {}

  /** Forgets what was held. */
  reset() {
    this.doing.clear();
    this.running = false;
    this.scores = 0;
  }

  /**
   * Whether the pad is being used, and whether it asks for the pause. While it's another device's
   * turn (`mine` false) only a new press or a clear push of a stick takes over, not a worn stick.
   */
  update(p: PadState, s: PadSettings, dt: number, mine: boolean, ctx: PadContext, take: () => void): { pause: boolean } {
    const { c } = this;
    let fresh = this.presses.poll(pressedCodes(p, s.axes), ctx.live);
    if (!ctx.live) {
      this.reset();
      return { pause: false };
    }
    const { move, look } = sticks(p, s);
    if (!mine) {
      const pushed = [move, look].some((v) => Math.hypot(v.x, v.y) > 0.35);
      if (!fresh.length && !pushed) return { pause: false };
      this.reset();
      take();
    }
    if (ctx.talk) {
      const std = p.mapping === 'standard';
      const taken: [string, () => void][] = [
        [std ? 'b12' : s.keys.weapon1, () => (c.talkMove -= 1)],
        [std ? 'b13' : s.keys.weapon3, () => (c.talkMove += 1)],
        [std ? 'b0' : s.keys.jump, () => (c.talkPick = true)],
        [std ? 'b1' : s.keys.crouch, () => (c.talk = true)],
      ];
      for (const [code, f] of taken) if (fresh.includes(code)) f();
      fresh = fresh.filter((f) => !taken.some(([code]) => code === f));
    }
    const hit = (a: PadAction) => fresh.includes(s.keys[a]);
    const down = (a: PadAction) => padDown(p, s.keys[a]);

    c.forward = -move.y;
    c.right = move.x;
    const t = turnOf(look);
    c.look(t.x * dt, t.y * dt);

    if (hit('ads') && s.toggleAim) c.ads = !c.ads;
    else if (!s.toggleAim) c.ads = down('ads');

    // Running goes on until the stick comes back: holding its button while pushing it is awkward.
    if (hit('sprint')) this.running = true;
    if (-move.y < 0.5 || c.ads) this.running = false;
    c.sprint = this.running;

    if (!s.toggleCrouch) c.crouch = down('crouch');
    else if (hit('crouch')) c.crouch = !c.crouch;
    else if (c.crouch && this.running) c.crouch = false;

    for (const a of HELD) {
      if (hit(a)) {
        // Crouched, the first jump is to stand up.
        if (a === 'jump' && s.toggleCrouch && c.crouch) {
          c.crouch = false;
          continue;
        }
        const k = a === 'reload' && ctx.lift ? 'use' : (a as Held);
        this.doing.set(a, k);
        c.press(k, true);
      } else if (this.doing.has(a) && !down(a)) {
        c.press(this.doing.get(a)!, false);
        this.doing.delete(a);
      }
    }
    if (hit('next')) c.cycle = 1;
    if (hit('prev')) c.cycle = -1;
    if (hit('weapon1')) c.slot = 0;
    if (hit('weapon2')) c.slot = 1;
    if (hit('weapon3')) {
      if (ctx.shop) c.shop = true;
      else c.slot = 2;
    }
    // A tap is for the messages; held, the scores.
    if (hit('scoreboard')) this.scores = 1e-6;
    else if (this.scores > 0 && down('scoreboard')) this.scores += dt;
    else if (this.scores > 0) {
      if (this.scores < TAP) c.talk = true;
      this.scores = 0;
    }
    c.scoreboard = this.scores >= TAP;
    return { pause: hit('pause') };
  }
}

/** Buttons that move around the menus, whatever they do in the match. */
export type MenuKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'menu';
export function menuKeys(p: PadState, s: PadSettings): MenuKey[] {
  const on = (code: string) => padDown(p, code);
  const std = p.mapping === 'standard';
  const { move } = sticks(p, { ...s, deadzone: Math.max(0.3, s.deadzone) });
  const tilt = stick(move.x, move.y, 0.25);
  const across = Math.abs(tilt.x) > Math.abs(tilt.y);
  const list: [MenuKey, boolean][] = [
    ['up', (std && on('b12')) || (!across && tilt.y < -0.2)],
    ['down', (std && on('b13')) || (!across && tilt.y > 0.2)],
    ['left', (std && on('b14')) || (across && tilt.x < -0.2)],
    ['right', (std && on('b15')) || (across && tilt.x > 0.2)],
    // Nobody knows where things are on an unknown pad: the buttons chosen to jump and crouch.
    ['ok', on(std ? 'b0' : s.keys.jump)],
    ['back', on(std ? 'b1' : s.keys.crouch)],
    ['menu', on(s.keys.pause)],
  ];
  return list.filter(([, v]) => v).map(([k]) => k);
}

export type Dir = 'up' | 'down' | 'left' | 'right';
export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
/** Which of the boxes is next in a direction, or -1. What's straight ahead comes before what's off to a side. */
export function nextBox(from: Box, boxes: readonly Box[], dir: Dir): number {
  const vertical = dir === 'up' || dir === 'down';
  const mid = (b: Box, v: boolean) => (v ? (b.top + b.bottom) / 2 : (b.left + b.right) / 2);
  const sign = dir === 'down' || dir === 'right' ? 1 : -1;
  let best = Infinity;
  let at = -1;
  boxes.forEach((b, i) => {
    const gap = { up: from.top - b.bottom, down: b.top - from.bottom, left: from.left - b.right, right: b.left - from.right }[dir];
    // A bit of overlap is allowed: borders that touch.
    if (gap < -4 || (mid(b, vertical) - mid(from, vertical)) * sign <= 1) return;
    const side = vertical ? Math.max(0, b.left - from.right, from.left - b.right) : Math.max(0, b.top - from.bottom, from.top - b.bottom);
    const score = Math.max(0, gap) + side * (vertical ? 2 : 5) + Math.abs(mid(b, !vertical) - mid(from, !vertical)) * 0.15;
    if (score >= best) return;
    best = score;
    at = i;
  });
  return at;
}
