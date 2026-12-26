/**
 * Game controllers: what each button does, what it's called on each brand and how the sticks are read.
 * A code is a button (`b0`…) or an axis pushed one way (`a5+`): old or generic pads report some
 * buttons, or the whole D-pad, as axes.
 */
export const PAD_ACTIONS = {
  fire: 'Disparar',
  ads: 'Apuntar',
  jump: 'Saltar',
  crouch: 'Agacharse',
  sprint: 'Correr',
  reload: 'Recargar',
  grenade: 'Granada',
  knife: 'Cuchillo',
  power: 'Usar recompensa',
  next: 'Arma siguiente',
  prev: 'Arma anterior',
  weapon1: 'Arma principal',
  weapon2: 'Arma secundaria',
  weapon3: 'Arma recogida',
  scoreboard: 'Marcador (mantener) y mensajes (tocar)',
  pause: 'Pausa',
} as const;
export type PadAction = keyof typeof PAD_ACTIONS;
export type PadKeys = Record<PadAction, string>;
const actions = Object.keys(PAD_ACTIONS) as PadAction[];

/** Which axis, and which way: move right, move back, look right, look down. */
export type PadAxes = [string, string, string, string];

export type PadBrand = 'xbox' | 'playstation';
export interface PadSettings {
  keys: PadKeys;
  axes: PadAxes;
  /** Move with the right stick and look with the left one. */
  swap: boolean;
  sensitivity: number;
  /** Part of the stick's travel that does nothing, 0…0.4. */
  deadzone: number;
  invertY: boolean;
  /** Aim and crouch: press once, or hold the button. */
  toggleAim: boolean;
  toggleCrouch: boolean;
  /** Slows the view down over an enemy. */
  aimAssist: boolean;
  vibration: boolean;
  /** Names of the buttons: by what's connected, or a fixed one. */
  names: PadBrand | 'auto';
}

export const DEFAULT_PAD: PadSettings = {
  keys: {
    fire: 'b7', ads: 'b6', jump: 'b0', crouch: 'b1', sprint: 'b10', reload: 'b2', grenade: 'b5', knife: 'b11', power: 'b14', next: 'b3', prev: 'b4',
    weapon1: 'b12', weapon2: 'b15', weapon3: 'b13', scoreboard: 'b8', pause: 'b9',
  },
  axes: ['a0+', 'a1+', 'a2+', 'a3+'],
  swap: false,
  sensitivity: 1,
  deadzone: 0.12,
  invertY: false,
  toggleAim: false,
  toggleCrouch: true,
  aimAssist: true,
  vibration: true,
  names: 'auto',
};
export const PAD_LIMITS = { sensitivity: [0.2, 3], deadzone: [0, 0.4] } as const;

/** What this needs of a browser `Gamepad`. */
export interface PadState {
  id: string;
  mapping: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

const isCode = (c: unknown): c is string => typeof c === 'string' && /^(b\d{1,2}|a\d{1,2}[+-])$/.test(c);
const isAxis = (c: unknown): c is string => isCode(c) && c[0] === 'a';
const indexOf = (code: string) => parseInt(code.slice(1), 10);

export function padDown(p: PadState, code: string): boolean {
  const i = indexOf(code);
  if (code[0] === 'b') return !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4);
  const v = p.axes[i] ?? 0;
  return code.endsWith('-') ? v < -0.5 : v > 0.5;
}

/** Value of a stick axis, with its direction. */
const along = (p: PadState, code: string) => (p.axes[indexOf(code)] ?? 0) * (code.endsWith('-') ? -1 : 1);

/** Dead zone in a circle, and the rest of the travel from 0 to 1 so there's no jump at its edge. */
export function stick(x: number, y: number, dead: number): { x: number; y: number } {
  const l = Math.hypot(x, y);
  if (l <= dead) return { x: 0, y: 0 };
  const k = Math.min(1, (l - dead) / (1 - dead)) / l;
  return { x: x * k, y: y * k };
}

/** Both sticks as the game will use them. */
export function sticks(p: PadState, s: PadSettings) {
  const [a, b, c, d] = s.axes.map((x) => along(p, x)) as [number, number, number, number];
  const [left, right] = [stick(a, b, s.deadzone), stick(c, d, s.deadzone)];
  return s.swap ? { move: right, look: left } : { move: left, look: right };
}

/** Buttons that are down now. The axes in use by the sticks don't count. */
export function pressedCodes(p: PadState, axes: PadAxes): string[] {
  const used = axes.map(indexOf);
  const codes = [...p.buttons.map((_, i) => `b${i}`), ...p.axes.flatMap((_, i) => (used.includes(i) ? [] : [`a${i}+`, `a${i}-`]))];
  return codes.filter((c) => padDown(p, c));
}

/** The axis that has moved the most since `rest`: triggers that rest at one end don't count. */
export function movedAxis(p: PadState, rest: readonly number[]): string | null {
  let best = 0.6;
  let code: string | null = null;
  p.axes.forEach((v, i) => {
    const d = v - (rest[i] ?? 0);
    if (Math.abs(d) <= best) return;
    best = Math.abs(d);
    code = `a${i}${d > 0 ? '+' : '-'}`;
  });
  return code;
}

/** Assigns a button. If another action had it, they trade places, so none is left without one. */
export function bindPad(keys: PadKeys, action: PadAction, code: string): { keys: PadKeys; swapped: PadAction | null } {
  const next = { ...keys };
  const owner = actions.find((a) => a !== action && next[a] === code) ?? null;
  if (owner) next[owner] = next[action];
  next[action] = code;
  return { keys: next, swapped: owner };
}

/** Saved settings; whatever is missing or damaged takes its default. */
export function parsePad(saved: unknown): PadSettings {
  const out = structuredClone(DEFAULT_PAD);
  if (!saved || typeof saved !== 'object') return out;
  const o = saved as Record<string, unknown>;
  for (const k of ['swap', 'invertY', 'toggleAim', 'toggleCrouch', 'aimAssist', 'vibration'] as const) if (typeof o[k] === 'boolean') out[k] = o[k];
  for (const [k, [a, b]] of Object.entries(PAD_LIMITS) as [keyof typeof PAD_LIMITS, readonly [number, number]][])
    if (Number.isFinite(o[k])) out[k] = Math.min(b, Math.max(a, o[k] as number));
  if (o.names === 'xbox' || o.names === 'playstation') out.names = o.names;
  const { axes } = o;
  if (Array.isArray(axes) && axes.length === 4 && axes.every(isAxis) && new Set(axes.map(indexOf)).size === 4) out.axes = axes as PadAxes;
  const keys = (o.keys ?? {}) as Record<string, unknown>;
  // An action added in a later version keeps its default, or trades places if it's in use.
  for (const a of actions) if (isCode(keys[a])) out.keys = bindPad(out.keys, a, keys[a]).keys;
  return out;
}

export const brandOf = (id: string): PadBrand => (/054c|playstation|dualshock|dualsense|sony|^wireless controller/i.test(id) ? 'playstation' : 'xbox');

const NAMES: Record<PadBrand, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Vista', 'Menú', 'Pulsar palanca izq.', 'Pulsar palanca der.', 'Cruceta ↑', 'Cruceta ↓', 'Cruceta ←', 'Cruceta →', 'Xbox'],
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'Cruceta ↑', 'Cruceta ↓', 'Cruceta ←', 'Cruceta →', 'PS', 'Panel táctil'],
};
/** Name of a button. Without the standard layout nobody knows what's printed on it: just its number. */
export function padName(code: string, brand: PadBrand, standard = true): string {
  const i = indexOf(code);
  if (code[0] === 'a') return `Eje ${i + 1} ${code.endsWith('-') ? '−' : '+'}`;
  return (standard && NAMES[brand][i]) || `Botón ${i + 1}`;
}

/** The connected pad used last, or null. */
export function currentPad(): Gamepad | null {
  // Some browsers throw instead of returning nothing when the page isn't allowed to.
  try {
    const list = [...navigator.getGamepads()].filter((p): p is Gamepad => !!p?.connected);
    return list.sort((a, b) => b.timestamp - a.timestamp)[0] ?? null;
  } catch {
    return null;
  }
}
export const padsAllowed = () => typeof navigator.getGamepads === 'function';
