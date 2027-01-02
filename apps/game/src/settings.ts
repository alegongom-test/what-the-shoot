import { DEFAULT_SKIN, isTouch, parseSkin, type CharacterSkin, type QualityId } from '@wts/render';
import { cleanMods, cleanRules, DEFAULT_STREAKS, isWeapon, STREAK_LEVELS, streakById, throwableById, weaponById, type BotLevel, type ChaseRole, type Loadout, type ModeId, type RuleChanges } from '@wts/sim';
import { reactive, watch } from 'vue';
import { DEFAULT_KEYS, parseBindings, type Bindings } from './engine/bindings';
import { DEFAULT_PAD, parsePad, type PadSettings } from './engine/gamepad';
import { DEFAULT_LAYOUT, parseLayout, type TouchLayout } from './engine/touchLayout';

/** Preferences, kept in the browser. Anything missing or damaged falls back to its default. */
export interface Settings {
  playerName: string;
  /** Horizontal field of view on a 16:9 screen, degrees. */
  fov: number;
  sensitivity: number;
  /** Multiplier while aiming down sights. */
  aimSensitivity: number;
  touchSensitivity: number;
  invertY: boolean;
  /** Crouch and aim: hold the key, or press once. */
  toggleCrouch: boolean;
  toggleAim: boolean;
  /** Slows the view down over an enemy (touch only). */
  aimAssist: boolean;
  /** Shoots by itself with an enemy under the crosshair (touch only). */
  autoFire: boolean;
  /** Camera sway while running, 0…1. */
  headBob: number;
  volume: number;
  quality: QualityId | 'auto';
  showFps: boolean;
  /** Quick messages: reads them and may send them. */
  chat: boolean;
  /** The list of players, in a corner. */
  roster: boolean;
  primary: string;
  secondary: string;
  /** Attachments of each weapon. */
  mods: Record<string, string[]>;
  throwable: string;
  /** One reward per level. */
  streaks: string[];
  /** Flashbangs darken the screen instead of whitening it. */
  softFlash: boolean;
  map: string;
  mode: ModeId;
  bots: number;
  /** Bots at each side in team modes. */
  allies: number;
  enemies: number;
  /** Online: people together against the bots, and shown in the list. */
  coop: boolean;
  open: boolean;
  /** Online: people needed to start. */
  min: number;
  /** Online: seconds until it starts without those who aren't ready; 0 to wait for them. */
  wait: number;
  /** What's different from usual in the matches one starts. */
  rules: RuleChanges;
  keys: Bindings;
  pad: PadSettings;
  touchLayout: TouchLayout;
  touchOpacity: number;
  level: BotLevel;
  /** Hide and seek without a connection: the side one starts on. */
  role: 'any' | 'hunter' | 'prop';
  /** Hunt of the humans: what one would like to be. */
  part: 'any' | ChaseRole;
}

const DEFAULTS: Settings = {
  playerName: 'Yo',
  fov: 100,
  sensitivity: 1,
  aimSensitivity: 0.85,
  touchSensitivity: 1,
  invertY: false,
  toggleCrouch: false,
  toggleAim: false,
  aimAssist: true,
  autoFire: false,
  headBob: 0.5,
  volume: 0.7,
  quality: 'auto',
  showFps: false,
  chat: true,
  roster: true,
  primary: 'rifle',
  secondary: 'pistol',
  mods: {},
  throwable: 'grenade',
  streaks: [...DEFAULT_STREAKS],
  softFlash: false,
  map: 'warehouse',
  mode: 'ffa',
  bots: isTouch() ? 4 : 6,
  allies: isTouch() ? 2 : 3,
  enemies: isTouch() ? 3 : 4,
  coop: false,
  open: true,
  min: 2,
  wait: 90,
  rules: {},
  keys: DEFAULT_KEYS,
  pad: DEFAULT_PAD,
  touchLayout: DEFAULT_LAYOUT,
  touchOpacity: 1,
  level: 'normal',
  role: 'any',
  part: 'any',
};
export const LIMITS = { fov: [70, 120], sensitivity: [0.1, 5], aimSensitivity: [0.2, 2], touchSensitivity: [0.2, 3], headBob: [0, 1], volume: [0, 1], bots: [0, 23], allies: [0, 11], enemies: [1, 12], min: [1, 8], wait: [0, 600], touchOpacity: [0.25, 1] } as const;

const KEY = 'wts:settings';
const SKIN_KEY = 'wts:character';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // Private windows or no room left: it just won't be remembered.
  }
}

function load(): Settings {
  const out: Settings = { ...DEFAULTS };
  const saved = (read(KEY) ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (typeof saved[k] === typeof DEFAULTS[k]) Object.assign(out, { [k]: saved[k] });
  for (const [k, [a, b]] of Object.entries(LIMITS) as [keyof typeof LIMITS, readonly [number, number]][]) out[k] = Number.isFinite(out[k]) ? Math.min(b, Math.max(a, out[k])) : DEFAULTS[k];
  out.keys = parseBindings(saved.keys);
  out.pad = parsePad(saved.pad);
  out.touchLayout = parseLayout(saved.touchLayout);
  if (!isWeapon(out.primary) || weaponById(out.primary).slot !== 'primary') out.primary = DEFAULTS.primary;
  if (!isWeapon(out.secondary) || weaponById(out.secondary).slot !== 'secondary') out.secondary = DEFAULTS.secondary;
  const mods = (saved.mods && typeof saved.mods === 'object' ? saved.mods : {}) as Record<string, unknown>;
  out.mods = Object.fromEntries(Object.entries(mods).filter(([k, v]) => isWeapon(k) && Array.isArray(v)).map(([k, v]) => [k, [...cleanMods(k, v as unknown[])]]));
  if (!['any', 'hunter', 'prop'].includes(out.role)) out.role = DEFAULTS.role;
  if (!['any', 'heli', 'jeep', 'ground'].includes(out.part)) out.part = DEFAULTS.part;
  out.rules = cleanRules(saved.rules);
  if (!throwableById(out.throwable)) out.throwable = DEFAULTS.throwable;
  const streaks = Array.isArray(saved.streaks) ? saved.streaks : [];
  out.streaks = STREAK_LEVELS.map((l, i) => streaks.find((s) => streakById(s)?.level === l) ?? DEFAULT_STREAKS[i]!);
  return out;
}

export const settings = reactive(load());
watch(settings, (s) => write(KEY, s));

/** What the player takes to the match: a copy, free of the settings. */
export const loadout = (): Loadout => JSON.parse(JSON.stringify({ primary: settings.primary, secondary: settings.secondary, mods: settings.mods, throwable: settings.throwable, streaks: settings.streaks }));

export const character = reactive<{ skin: CharacterSkin }>({ skin: parseSkin(read(SKIN_KEY)) ?? structuredClone(DEFAULT_SKIN) });
watch(character, (c) => write(SKIN_KEY, c.skin), { deep: true });

/** Vertical field of view for three.js, from the horizontal one on a 16:9 screen. */
export const verticalFov = (h: number) => (Math.atan(Math.tan((h * Math.PI) / 360) * (9 / 16)) * 360) / Math.PI;
