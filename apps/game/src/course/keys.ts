import { isTouch } from '@wts/render';
import { ACTIONS, keysOf, type Action } from '../engine/bindings';
import { device, hint, padHint } from '../engine/device';
import { settings } from '../settings';
import type { Mission } from './course';

/** What to press for a mission, on whatever is being used. On a touch screen there are no keys: what the button is called, or where the finger goes. */
export interface Chip {
  key: string;
  what: string;
}
const WALK = ['forward', 'left', 'back', 'right'] as const;
/** With names made for the settings, too long here. */
const SHORT: Partial<Record<Action, string>> = { use: 'Usar', shop: 'Tienda', gate: 'Pedir puerta' };
/** What a finger doesn't have a button for, or has under another name. */
const TOUCH: Partial<Record<Action, string | null>> = { sprint: 'Correr: joystick a fondo', weapon1: null, weapon2: null, weapon3: null, prev: null, next: 'Cambiar de arma', scoreboard: null, roster: 'Mensajes: lista de jugadores', gate: 'Mensajes: pedir una puerta' };

export function chipsOf(keys: NonNullable<Mission['keys']>): Chip[] {
  const touch = isTouch() && !device.pad;
  const { swap } = settings.pad;
  const left = settings.touchLayout.stick.h === 'l';
  const out: Chip[] = [];
  for (const k of keys) {
    const [id, own] = typeof k === 'string' ? [k, ''] : k;
    if (id === 'move' || id === 'look') {
      const what = own || (id === 'move' ? 'Moverte' : 'Mirar');
      if (touch) out.push({ key: '', what: `${what}: ${id === 'move' ? 'joystick' : `desliza por la ${left ? 'derecha' : 'izquierda'}`}` });
      else if (device.pad) out.push({ key: (id === 'move') !== swap ? 'Palanca izq.' : 'Palanca der.', what });
      else out.push({ key: id === 'look' ? 'Ratón' : WALK.map((a) => keysOf(settings.keys, a).split(' o ')[0]).join(' '), what });
    } else if (id === 'pause') out.push({ key: touch ? '' : device.pad ? padHint('pause') : 'Esc', what: 'Pausa' });
    else if (touch) {
      const name = TOUCH[id] === undefined ? own || SHORT[id] || ACTIONS[id] : TOUCH[id];
      if (name) out.push({ key: '', what: name });
    } else {
      const key = id === 'forward' || id === 'back' || id === 'left' || id === 'right' ? keysOf(settings.keys, id) : hint(id);
      const what = own || (device.pad && id === 'gate' ? 'Mensajes: pedir una puerta' : SHORT[id] || ACTIONS[id]);
      // (Not every action has a button on the pad.)
      if (key) out.push({ key, what });
    }
  }
  return out;
}
