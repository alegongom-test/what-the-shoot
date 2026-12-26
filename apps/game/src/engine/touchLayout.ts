/**
 * Where the touch buttons go. Each one is placed by its centre, in pixels from the closest corner, so
 * a layout made on one phone also works on another or after turning the screen.
 */
export const BUTTONS = {
  stick: { name: 'Joystick', size: 116 },
  fire: { name: 'Disparar', size: 82 },
  aim: { name: 'Apuntar', size: 54 },
  jump: { name: 'Saltar', size: 54 },
  crouch: { name: 'Agacharse', size: 54 },
  reload: { name: 'Recargar', size: 54 },
  swap: { name: 'Cambiar de arma', size: 54 },
  nade: { name: 'Granada', size: 54 },
  knife: { name: 'Cuchillo', size: 54 },
  power: { name: 'Usar recompensa', size: 54 },
  use: { name: 'Usar (ascensor, baúl, quitar)', size: 54 },
  shop: { name: 'Tienda (no muertos)', size: 42 },
  chat: { name: 'Mensajes rápidos', size: 42 },
  pause: { name: 'Pausa', size: 42 },
} as const;
export type ButtonId = keyof typeof BUTTONS;

export interface Spot {
  /** Side and end of the screen it's measured from. */
  h: 'l' | 'r';
  v: 't' | 'b';
  x: number;
  y: number;
  /** Size multiplier. */
  s: number;
}
export type TouchLayout = Record<ButtonId, Spot>;

const at = (h: 'l' | 'r', v: 't' | 'b', x: number, y: number): Spot => ({ h, v, x, y, s: 1 });
export const DEFAULT_LAYOUT: TouchLayout = {
  stick: at('l', 'b', 92, 92),
  fire: at('r', 'b', 115, 107),
  aim: at('r', 'b', 41, 177),
  jump: at('r', 'b', 39, 105),
  crouch: at('r', 'b', 47, 39),
  reload: at('r', 'b', 195, 71),
  swap: at('r', 'b', 185, 137),
  nade: at('r', 'b', 119, 189),
  knife: at('r', 'b', 187, 205),
  power: at('r', 'b', 255, 71),
  use: at('r', 'b', 247, 137),
  shop: at('r', 't', 85, 31),
  chat: at('r', 't', 137, 31),
  pause: at('r', 't', 33, 31),
};
export const SIZE = { min: 0.6, max: 2 };
const ids = Object.keys(BUTTONS) as ButtonId[];

/** The other way round, for left-handed players: the side with the joystick is the one that moves. */
export const mirror = (l: TouchLayout): TouchLayout => Object.fromEntries(ids.map((k) => [k, { ...l[k], h: l[k].h === 'l' ? 'r' : 'l' }])) as TouchLayout;

/** Position on screen → spot. */
export function spotAt(x: number, y: number, w: number, h: number, s: number): Spot {
  const left = x < w / 2;
  const top = y < h / 2;
  return { h: left ? 'l' : 'r', v: top ? 't' : 'b', x: Math.round(left ? x : w - x), y: Math.round(top ? y : h - y), s };
}

/** CSS of a button: always whole on the screen, clear of notches. */
export function styleOf(id: ButtonId, p: Spot): Record<string, string> {
  const d = Math.round(BUTTONS[id].size * p.s);
  const place = (v: number, side: 'left' | 'right' | 'top' | 'bottom', all: string) => `max(0px, min(calc(${v - d / 2}px + env(safe-area-inset-${side}, 0px)), calc(${all} - ${d}px)))`;
  return {
    width: `${d}px`,
    height: `${d}px`,
    ...(p.h === 'l' ? { left: place(p.x, 'left', '100%') } : { right: place(p.x, 'right', '100%') }),
    ...(p.v === 't' ? { top: place(p.y, 'top', '100%') } : { bottom: place(p.y, 'bottom', '100%') }),
  };
}

export function parseLayout(saved: unknown): TouchLayout {
  const out = structuredClone(DEFAULT_LAYOUT);
  const o = saved as Record<string, Partial<Spot>> | null;
  if (!o || typeof o !== 'object') return out;
  for (const k of ids) {
    const p = o[k];
    if (!p || !['l', 'r'].includes(p.h!) || !['t', 'b'].includes(p.v!) || ![p.x, p.y, p.s].every((n) => Number.isFinite(n) && n! >= 0 && n! < 4000)) continue;
    out[k] = { h: p.h!, v: p.v!, x: p.x!, y: p.y!, s: Math.min(SIZE.max, Math.max(SIZE.min, p.s!)) };
  }
  return out;
}
