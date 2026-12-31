/**
 * What each key does. A binding is a physical key (`KeyboardEvent.code`), a mouse button (`Mouse0`…)
 * or the wheel (`WheelUp`, `WheelDown`). Every action takes up to two.
 */
export const ACTIONS = {
  forward: 'Avanzar',
  back: 'Retroceder',
  left: 'Izquierda',
  right: 'Derecha',
  sprint: 'Correr',
  jump: 'Saltar',
  crouch: 'Agacharse',
  fire: 'Disparar',
  ads: 'Apuntar',
  reload: 'Recargar',
  grenade: 'Granada',
  knife: 'Cuchillo',
  power: 'Usar recompensa',
  use: 'Usar (ascensor, baúl, quitar)',
  shop: 'Tienda (no muertos)',
  weapon1: 'Arma principal',
  weapon2: 'Arma secundaria',
  weapon3: 'Arma recogida',
  next: 'Arma siguiente',
  prev: 'Arma anterior',
  scoreboard: 'Marcador',
  chat: 'Mensajes rápidos',
  roster: 'Lista de jugadores',
  gate: 'Pedir a un bot que abra la puerta (no muertos)',
} as const;
export type Action = keyof typeof ACTIONS;
export type Bindings = Record<Action, [string, string]>;

export const DEFAULT_KEYS: Bindings = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  jump: ['Space', ''],
  crouch: ['KeyC', ''],
  fire: ['Mouse0', ''],
  ads: ['Mouse2', ''],
  reload: ['KeyR', ''],
  grenade: ['KeyG', ''],
  knife: ['KeyV', ''],
  power: ['KeyF', ''],
  use: ['KeyE', ''],
  shop: ['KeyB', ''],
  weapon1: ['Digit1', ''],
  weapon2: ['Digit2', ''],
  weapon3: ['Digit3', ''],
  next: ['KeyQ', 'WheelDown'],
  prev: ['WheelUp', ''],
  scoreboard: ['Tab', ''],
  chat: ['KeyT', ''],
  roster: ['KeyL', ''],
  gate: ['KeyH', ''],
};
const actions = Object.keys(ACTIONS) as Action[];

/** Esc lets the mouse go (the browser decides); the rest would reload, close or leave the page. */
const RESERVED = /^(Escape|F\d+|Meta(Left|Right)|ContextMenu|PrintScreen)$/;
/** With Ctrl held, the browser takes these keys for itself: Ctrl+W closes the tab. */
export const isCtrl = (code: string) => /^Control/.test(code);
export const bindable = (code: string) => !!code && !RESERVED.test(code);

export const actionOf = (keys: Bindings, code: string): Action | undefined => (code ? actions.find((a) => keys[a].includes(code)) : undefined);

/** Assigns a key. If another action had it, that one gets the replaced key instead, so none is lost. */
export function bind(keys: Bindings, action: Action, slot: 0 | 1, code: string): { keys: Bindings; swapped: Action | null } {
  // (Not structuredClone: the settings are a Vue proxy.)
  const next = JSON.parse(JSON.stringify(keys)) as Bindings;
  const old = next[action][slot];
  if (old === code) return { keys: next, swapped: null };
  const owner = actionOf(next, code) ?? null;
  if (owner) next[owner][next[owner].indexOf(code)] = owner === action ? old : next[owner].filter((c) => c && c !== code).length ? '' : old;
  next[action][slot] = code;
  return { keys: next, swapped: owner === action ? null : owner };
}

/** Saved bindings, completed with the defaults. */
export function parseBindings(saved: unknown): Bindings {
  const out = structuredClone(DEFAULT_KEYS);
  const o = (saved ?? {}) as Record<string, unknown>;
  if (typeof o !== 'object' || !actions.some((a) => Array.isArray(o[a]))) return out;
  const seen = new Set<string>();
  // Actions added after they were saved come last, with their own keys if nobody has taken them.
  const known = (a: Action) => Array.isArray(o[a]);
  for (const a of [...actions.filter(known), ...actions.filter((x) => !known(x))])
    out[a] = [0, 1].map((i) => {
      const c = ((known(a) ? o[a] : DEFAULT_KEYS[a]) as unknown[])[i];
      if (typeof c !== 'string' || !bindable(c) || seen.has(c)) return '';
      seen.add(c);
      return c;
    }) as [string, string];
  return out;
}

const NAMES: Record<string, string> = {
  Space: 'Espacio', ShiftLeft: 'Mayús izq.', ShiftRight: 'Mayús der.', ControlLeft: 'Ctrl izq.', ControlRight: 'Ctrl der.', AltLeft: 'Alt', AltRight: 'Alt Gr', Tab: 'Tab', Enter: 'Intro', NumpadEnter: 'Intro num.',
  Backspace: 'Retroceso', CapsLock: 'Bloq Mayús', Delete: 'Supr', Insert: 'Insert', Home: 'Inicio', End: 'Fin', PageUp: 'Re Pág', PageDown: 'Av Pág', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Mouse0: 'Clic izquierdo', Mouse1: 'Clic central', Mouse2: 'Clic derecho', Mouse3: 'Ratón atrás', Mouse4: 'Ratón adelante', WheelUp: 'Rueda arriba', WheelDown: 'Rueda abajo',
};
/** What the user's keyboard prints on each key, where the browser tells (an AZERTY has no W next to the A). */
let layout: ReadonlyMap<string, string> | null = null;
export async function loadLayout() {
  try {
    layout = (await (navigator as Navigator & { keyboard?: { getLayoutMap(): Promise<ReadonlyMap<string, string>> } }).keyboard?.getLayoutMap()) ?? null;
  } catch {
    // Not available here: the names of a Spanish or English keyboard.
  }
}
export function keyName(code: string): string {
  if (!code) return '';
  const known = NAMES[code] ?? layout?.get(code)?.toUpperCase();
  if (known) return known;
  return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}
/** The keys of an action, to be read. */
export const keysOf = (keys: Bindings, a: Action) => keys[a].filter(Boolean).map(keyName).join(' o ') || 'sin tecla';
