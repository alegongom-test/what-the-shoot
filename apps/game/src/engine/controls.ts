import { settings } from '../settings';
import { actionOf, type Action, type Bindings } from './bindings';
import { device, leavePad } from './device';

type Button = 'fire' | 'jump' | 'reload' | 'grenade' | 'knife' | 'power' | 'use' | 'respawn';
const NONE: Record<Button, boolean> = { fire: false, jump: false, reload: false, grenade: false, knife: false, power: false, use: false, respawn: false };

/**
 * What the player is asking for, whatever the device. Keyboard and mouse write here directly;
 * the touch buttons do it from their component. The game reads it on every step.
 */
export class Controls {
  forward = 0;
  right = 0;
  ads = false;
  crouch = false;
  sprint = false;
  private held = { ...NONE };
  /** Pressed since the last step: a tap shorter than a step of the simulation still counts. */
  private tapped = { ...this.held };
  slot: number | null = null;
  /** Steps through the weapons: +1 next, -1 previous. */
  cycle = 0;
  scoreboard = false;
  /** Wants to see what points buy. */
  shop = false;
  /** Opens or closes the quick messages and, with the pad, moves over them and says one. */
  talk = false;
  talkMove = 0;
  talkPick = false;
  /** Shows or hides the list of players. */
  roster = false;
  /** Asks a bot to open the closest door. */
  gate = false;
  /** Pending turn of the view, in radians at sensitivity 1. */
  private turn = { x: 0, y: 0 };

  /** Presses or releases a button. */
  press(k: Button, down: boolean) {
    this.held[k] = down;
    if (down) this.tapped[k] = true;
  }
  /** The buttons, for one step of the simulation. */
  takeButtons() {
    const { held, tapped } = this;
    this.tapped = { ...NONE };
    return Object.fromEntries((Object.keys(NONE) as Button[]).map((k) => [k, held[k] || tapped[k]])) as Record<Button, boolean>;
  }

  look(dx: number, dy: number) {
    this.turn.x += dx;
    this.turn.y += dy;
  }
  takeTurn() {
    const t = this.turn;
    this.turn = { x: 0, y: 0 };
    return t;
  }
  release() {
    this.forward = this.right = 0;
    this.ads = this.crouch = this.sprint = this.scoreboard = this.shop = this.talk = this.talkPick = false;
    this.talkMove = 0;
    this.held = { ...NONE };
    this.tapped = { ...this.held };
    this.turn = { x: 0, y: 0 };
  }
}

const RAD_PER_PIXEL = 0.0021;
const HELD = ['fire', 'jump', 'reload', 'grenade', 'knife', 'power', 'use'] as const;

/** Keyboard and mouse, with the keys each player chose. Reports when the mouse is let go (Esc) so the game can pause. */
export class DesktopInput {
  /** Keys and mouse buttons down. */
  private down = new Set<string>();
  private off = new AbortController();
  locked = false;
  /** The game itself is letting the mouse go: it isn't a pause. */
  private letting = false;
  private asking: Promise<void> | null = null;

  constructor(
    private el: HTMLElement,
    private c: Controls,
    private onUnlock: () => void,
  ) {
    const o = { signal: this.off.signal };
    const letGo = () => {
      this.down.clear();
      c.release();
    };
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      if (this.locked) this.letting = false;
      if (was && !this.locked) {
        letGo();
        if (!this.letting) onUnlock();
      }
    }, o);
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // Some browsers report a wild jump right after locking.
      if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;
      if (device.pad && Math.abs(e.movementX) + Math.abs(e.movementY) > 8) leavePad();
      c.look(e.movementX * RAD_PER_PIXEL, e.movementY * RAD_PER_PIXEL);
    }, o);
    const button = (e: MouseEvent, down: boolean) => {
      if (!this.locked) return;
      // The side buttons would leave the page.
      if (e.button > 2) e.preventDefault();
      this.set(`Mouse${e.button}`, down);
    };
    document.addEventListener('mousedown', (e) => button(e, true), o);
    document.addEventListener('mouseup', (e) => button(e, false), o);
    el.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    el.addEventListener('wheel', (e) => {
      if (!this.locked) return;
      e.preventDefault();
      if (!e.deltaY) return;
      const code = e.deltaY > 0 ? 'WheelDown' : 'WheelUp';
      this.set(code, true);
      this.set(code, false);
    }, { ...o, passive: false });
    const key = (e: KeyboardEvent, down: boolean) => {
      if (!this.locked) return;
      // Tab, Space and the arrows would scroll or move the focus.
      if (!e.metaKey && !/^F\d+$/.test(e.key)) e.preventDefault();
      // Held since before the mouse was captured (coming back to the match): only its repeats arrive.
      if (!e.repeat || !this.down.has(e.code)) this.set(e.code, down);
    };
    window.addEventListener('keydown', (e) => key(e, true), o);
    window.addEventListener('keyup', (e) => key(e, false), o);
    window.addEventListener('blur', letGo, o);
  }

  /** Must be called from a click. Rejects if the browser refuses (right after pressing Esc). */
  lock(): Promise<void> {
    if (this.locked) return Promise.resolve();
    return (this.asking ??= this.ask().finally(() => (this.asking = null)));
  }
  private async ask() {
    try {
      // Raw mouse movement, without the system's acceleration, where it's supported.
      await this.el.requestPointerLock({ unadjustedMovement: true });
    } catch (e) {
      if ((e as DOMException).name !== 'NotSupportedError') throw e;
      await this.el.requestPointerLock();
    }
  }
  /** Gives the mouse back for a moment, without pausing. */
  free() {
    if (!this.locked) return;
    this.letting = true;
    this.unlock();
  }
  unlock() {
    if (document.pointerLockElement === this.el) document.exitPointerLock();
  }

  private set(code: string, down: boolean) {
    if (down) this.down.add(code);
    else this.down.delete(code);
    apply(this.c, settings.keys, this.down, actionOf(settings.keys, code), down, settings);
  }

  dispose() {
    this.off.abort();
    this.unlock();
  }
}

/** Turns the keys that are down, and the one that has just changed, into what the player wants. */
export function apply(c: Controls, keys: Bindings, held: ReadonlySet<string>, changed: Action | undefined, down: boolean, opts: { toggleAim: boolean; toggleCrouch: boolean }) {
  const on = (a: Action) => keys[a].some((k) => held.has(k));
  c.forward = +on('forward') - +on('back');
  c.right = +on('right') - +on('left');
  c.sprint = on('sprint');
  c.scoreboard = on('scoreboard');
  if (!changed) return;
  // An action may have two keys: it ends when both are up.
  for (const k of HELD) if (changed === k && (down || !on(k))) c.press(k, down);
  for (const [k, toggle] of [['ads', opts.toggleAim], ['crouch', opts.toggleCrouch]] as const) {
    if (changed !== k) continue;
    if (!toggle) c[k] = down || on(k);
    else if (down) c[k] = !c[k];
  }
  if (!down) return;
  const slot = ['weapon1', 'weapon2', 'weapon3'].indexOf(changed);
  if (slot >= 0) c.slot = slot;
  if (changed === 'shop') c.shop = true;
  if (changed === 'chat') c.talk = true;
  if (changed === 'roster') c.roster = true;
  if (changed === 'gate') c.gate = true;
  if (changed === 'next') c.cycle = 1;
  if (changed === 'prev') c.cycle = -1;
}
