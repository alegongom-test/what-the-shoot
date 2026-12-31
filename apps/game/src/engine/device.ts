import { isTouch } from '@wts/render';
import { reactive } from 'vue';
import { settings } from '../settings';
import { keyName, type Action } from './bindings';
import { brandOf, currentPad, padName, type PadAction } from './gamepad';

/** What the player is using right now: the last thing touched decides, between the pad and everything else. */
export const device = reactive({
  pad: false,
  brand: 'xbox' as 'xbox' | 'playstation',
  standard: true,
  /** The match has the pad: the menus leave it alone. */
  playing: false,
  /** The settings are waiting for a button or a stick: nobody else should listen. */
  busy: false,
});

/** The game empties what was held when the player changes device. */
let onChange: (() => void) | null = null;
export const onDevice = (f: (() => void) | null) => (onChange = f);

export function usePad(p: { id: string; mapping: string }) {
  device.brand = brandOf(p.id);
  device.standard = p.mapping === 'standard';
  if (device.pad) return;
  device.pad = true;
  onChange?.();
}
export function leavePad() {
  if (!device.pad) return;
  device.pad = false;
  onChange?.();
}

/** Actions that share a button on the pad, or have another name there. */
const SHARED: Partial<Record<Action, PadAction>> = { use: 'reload', shop: 'weapon3', chat: 'scoreboard', roster: 'scoreboard', gate: 'scoreboard' };
export function padHint(a: PadAction): string {
  const { keys, names } = settings.pad;
  return padName(keys[a], names === 'auto' ? device.brand : names, device.standard);
}
/** What to press for an action, on whatever is being used. Nothing on a touch screen: its buttons are in sight. */
export function hint(a: Exclude<Action, 'forward' | 'back' | 'left' | 'right'>): string {
  if (device.pad) return padHint(SHARED[a] ?? (a as PadAction));
  return isTouch() ? '' : keyName(settings.keys[a].find(Boolean) ?? '');
}

let strongUntil = 0;
/** Shakes the pad, where the browser and the pad can. A weak one doesn't cut a stronger one short. */
export function rumble(strong: number, weak: number, duration: number) {
  if (!device.pad || !settings.pad.vibration) return;
  const now = performance.now();
  if (now < strongUntil && strong < 0.4) return;
  if (strong >= 0.4) strongUntil = now + duration;
  void currentPad()?.vibrationActuator?.playEffect('dual-rumble', { duration, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {});
}
