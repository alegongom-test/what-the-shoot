import { medalsOf, plus, type GlobalStats, type Learned, type MatchList, type Medal, type Profile, type Ranking, type RankingId, type Report, type ServiceInfo, type Source, type StoredMatch, type Totals } from '@wts/account';
import type { MatchResult } from '@wts/sim';
import { reactive } from 'vue';
import { character, settings } from './settings';

/**
 * What the build decides (see .env.example): whether there are accounts, whether one may play
 * without one, only against bots, and where the service is if it isn't at this same address.
 */
const env = import.meta.env as Record<string, string | undefined>;
export const ACCOUNTS = env.VITE_WTS_ACCOUNTS !== 'off';
export const GUESTS = env.VITE_WTS_GUESTS !== 'off';
const API = `${(env.VITE_WTS_API ?? '').replace(/\/$/, '')}/api`;

const KNOWN = 'wts:account';
const PENDING = 'wts:reports';
/** Matches kept to be sent later: more than these and the oldest are lost. */
const MOST = 60;

const read = <T>(k: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? 'null') as T;
  } catch {
    return null;
  }
};
const write = (k: string, v: unknown) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {
    // Private windows, or no room left.
  }
};

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0: the service can't be reached. */
    readonly status: number,
    readonly code = '',
  ) {
    super(message);
  }
}

/** What the sign-in library says, in words of the game's. */
const SAID: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'El correo o la contraseña no son correctos.',
  USER_ALREADY_EXISTS: 'Ya hay una cuenta con ese correo.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Ya hay una cuenta con ese correo.',
  INVALID_EMAIL: 'Ese correo no es válido.',
  PASSWORD_TOO_SHORT: 'La contraseña tiene que tener 8 caracteres como mínimo.',
  PASSWORD_TOO_LONG: 'La contraseña es demasiado larga.',
  INVALID_PASSWORD: 'La contraseña actual no es correcta.',
  INVALID_TOKEN: 'El enlace ha caducado o ya se ha usado. Pide otro.',
};

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(API + path, { method, credentials: 'include', headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new ApiError('No hay conexión con el servicio de cuentas.', 0);
  }
  // A page instead of an answer: there's no service at this address.
  if (!r.headers.get('content-type')?.includes('json')) throw new ApiError('El servicio de cuentas no está disponible.', 0);
  const o = (await r.json()) as T & { error?: string; code?: string };
  if (r.ok) return o;
  if (r.status === 429) throw new ApiError('Demasiados intentos: espera un minuto.', 429);
  throw new ApiError(o?.error ?? SAID[o?.code ?? ''] ?? 'No ha funcionado. Prueba otra vez.', r.status >= 500 ? 0 : r.status, o?.code);
}

export const account = reactive({
  /** 'away': the service can't be reached. */
  status: 'asking' as 'asking' | 'in' | 'out' | 'away',
  profile: null as Profile | null,
  info: { google: false, mail: false } as ServiceInfo,
  /** Playing without an account, against bots. */
  guest: false,
});
/** Whether one may go past the first screen, and whether one may play with people. */
export const entered = () => !ACCOUNTS || account.status === 'in' || account.guest;
export const mayPlayOnline = () => !ACCOUNTS || account.status === 'in';

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function take(p: Profile, fresh: boolean) {
  account.profile = p;
  account.status = 'in';
  account.guest = false;
  settings.playerName = p.name;
  // On a browser where one has just come in, the character of the account; otherwise what was being edited here stays.
  const worn = p.skins[p.active];
  if (fresh && worn) character.skin = plain(worn);
  write(KNOWN, { id: p.id, name: p.name });
}
async function enter(fresh: boolean) {
  const p = await call<Profile>('GET', '/me');
  // The first time, the character one already had goes to the account.
  take(p.skins.some(Boolean) ? p : await call<Profile>('PUT', '/me/skins/0', plain(character.skin)), fresh);
  void sendPending();
}

/** At the start: who it is, if it's anybody. */
export async function lookWho() {
  if (!ACCOUNTS) return;
  account.status = 'asking';
  try {
    account.info = await call<ServiceInfo>('GET', '/info');
    const known = read<{ id: string }>(KNOWN);
    await enter(!known);
  } catch (e) {
    account.status = e instanceof ApiError && e.status === 401 ? 'out' : 'away';
    if (account.status === 'out') write(KNOWN, null);
  }
}

// ---------- coming in and out ----------
export async function signUp(name: string, email: string, password: string) {
  await call('POST', '/auth/sign-up/email', { name: name.trim().slice(0, 16), email: email.trim(), password });
  await enter(true);
}
export async function signIn(email: string, password: string) {
  await call('POST', '/auth/sign-in/email', { email: email.trim(), password });
  await enter(true);
}
/** Goes to Google and comes back to this same address. */
export async function withGoogle(link = false) {
  const here = location.href.split('#')[0]!;
  const { url } = await call<{ url: string }>('POST', link ? '/auth/link-social' : '/auth/sign-in/social', { provider: 'google', callbackURL: here, errorCallbackURL: here });
  location.href = url;
}
export async function signOut() {
  await call('POST', '/auth/sign-out', {});
  write(KNOWN, null);
  account.profile = null;
  account.status = 'out';
}
export const askReset = (email: string) => call('POST', '/auth/request-password-reset', { email: email.trim(), redirectTo: `${location.origin}${location.pathname}?reset=1` });
export const resetPassword = (token: string, newPassword: string) => call('POST', '/auth/reset-password', { token, newPassword });
export const changePassword = (currentPassword: string, newPassword: string) => call('POST', '/auth/change-password', { currentPassword, newPassword, revokeOtherSessions: true });
export async function deleteAccount(password: string) {
  await call('POST', '/auth/delete-user', password ? { password } : {});
  write(KNOWN, null);
  write(PENDING, null);
  account.profile = null;
  account.status = 'out';
}

// ---------- the profile ----------
export async function rename(name: string) {
  if (!account.profile || !name.trim() || name.trim() === account.profile.name) return;
  take(await call<Profile>('PUT', '/me/name', { name }), false);
}
export async function keepSkin(slot: number) {
  take(await call<Profile>('PUT', `/me/skins/${slot}`, plain(character.skin)), false);
}
export async function wearSkin(slot: number) {
  take(await call<Profile>('PUT', '/me/active', { slot }), true);
}
/** Lessons of the tutorial. Without the service, or with an older one, they stay in this browser until the next time. */
export async function keepCourse(course: Learned) {
  if (account.status === 'in' && account.profile?.course !== undefined) account.profile = await call<Profile>('PUT', '/me/course', course);
}
/** The pass for the match server; '' without an account. */
export async function ticket(): Promise<string> {
  if (!ACCOUNTS || account.status !== 'in') return '';
  return (await call<{ ticket: string }>('GET', '/me/ticket')).ticket;
}

// ---------- figures ----------
export const myStats = () => call<{ local: Totals; online: Totals; created: number }>('GET', '/me/stats');
export const myMatches = (list: MatchList, source: Source | null) => call<StoredMatch[]>('GET', `/me/matches?list=${list}${source ? `&source=${source}` : ''}`);
export const keepMatch = (id: string, saved: boolean) => call('PUT', `/me/matches/${id}/saved`, { saved });
export const rankingOf = (source: Source, by: RankingId) => call<Ranking>('GET', `/rankings?source=${source}&by=${by}`);
export const globalFigures = () => call<GlobalStats>('GET', '/global');

interface Pending {
  user: string;
  report: Report;
}
let sending: Promise<void> | null = null;
let last: { id: string; match: StoredMatch | null } | null = null;
/** Sends what's kept, in order. What the service refuses is dropped; what doesn't get there stays. */
function sendPending(): Promise<void> {
  return (sending ??= (async () => {
    for (;;) {
      const user = account.status === 'in' ? account.profile?.id : undefined;
      const next = user && (read<Pending[]>(PENDING) ?? []).find((p) => p.user === user);
      if (!next) return;
      try {
        const { match } = await call<{ match: StoredMatch | null }>('POST', '/me/matches', next.report);
        last = { id: next.report.id, match };
      } catch (e) {
        if (e instanceof ApiError && (e.status === 0 || e.status === 429 || e.status === 401)) return;
      }
      write(PENDING, (read<Pending[]>(PENDING) ?? []).filter((p) => p.report.id !== next.report.id));
    }
  })().finally(() => (sending = null)));
}
/** The last match against bots, for the end of match screen. 'waiting': it'll be sent later. */
export const latest = reactive({ state: 'none' as 'none' | 'sending' | 'kept' | 'waiting', match: null as StoredMatch | null });
/** A match against bots has ended. With the service down, it's kept for whoever was here last. */
export async function finished(result: MatchResult) {
  Object.assign(latest, { state: 'none', match: null });
  seeMedals(result);
  if (before) before = { ...before, local: plus(before.local, result) };
  const user = account.status === 'in' ? account.profile?.id : account.status === 'away' ? read<{ id: string }>(KNOWN)?.id : undefined;
  if (!user || result.mode === 'practice') return;
  latest.state = 'sending';
  const report: Report = { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`, at: Date.now(), result };
  write(PENDING, [...(read<Pending[]>(PENDING) ?? []), { user, report }].slice(-MOST));
  // The first one may be of a round that was already going.
  await sendPending();
  await sendPending();
  if (last?.id === report.id) Object.assign(latest, { state: last.match ? 'kept' : 'none', match: last.match });
  else if ((read<Pending[]>(PENDING) ?? []).some((p) => p.report.id === report.id)) latest.state = 'waiting';
  else latest.state = 'none';
}

// ---------- medals ----------
/** Just earned: they come up over whatever there is on screen, one after another, and stay in the list of that match. */
export const medals = reactive({ fresh: [] as Medal[], match: [] as Medal[] });
let before: { local: Totals; online: Totals } | null = null;
let had = new Set<string>();
const tellMedals = (now: { local: Totals; online: Totals }) => {
  const won = medalsOf(now).filter((m) => !had.has(m.id));
  for (const m of won) had.add(m.id);
  medals.fresh.push(...won);
  medals.match.push(...won);
};
/** A match begins: what one had until now. Without an account there are no medals. */
export async function countMedals() {
  medals.match = [];
  before = null;
  if (account.status !== 'in') return;
  try {
    // The last match may still be on its way.
    await sending;
    const now = await myStats();
    if (!before) had = new Set(medalsOf(now).map((m) => m.id));
    before = now;
  } catch {
    // They'll be in the account anyway.
  }
}
/** Against bots, how the match is going. */
export function seeMedals(r: MatchResult | null) {
  if (before && r && r.mode !== 'practice') tellMedals({ ...before, local: plus(before.local, r) });
}
/** With people it's the server that counts, and it takes a moment. */
export async function askMedals() {
  for (const wait of [2500, 6000]) {
    await new Promise((ok) => setTimeout(ok, wait));
    if (!before || account.status !== 'in') return;
    try {
      tellMedals((before = await myStats()));
    } catch {
      return;
    }
  }
}

addEventListener('online', () => void (account.status === 'away' ? lookWho() : sendPending()));
