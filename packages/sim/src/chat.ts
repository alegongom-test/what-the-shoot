import type { GameEvent, Match, Player } from './match';
import { isHunter, isProp } from './props';
import { Rng } from './rng';

/**
 * Quick messages: a fixed list, so that they can be said with one key and nobody has to be moderated.
 * Bots say them too. The match only tells that somebody has spoken: who hears it is `heard`.
 */
export interface Phrase {
  id: string;
  text: string;
  /** Rivals hear it as well. */
  all?: boolean;
  taunt?: boolean;
  /** Only where there are doors to pay for: asks a bot to open the closest one. */
  gates?: boolean;
  /** Only bots say it, as an answer. */
  bots?: boolean;
}
export const PHRASES = [
  { id: 'go', text: '¡Adelante!' },
  { id: 'help', text: '¡Necesito ayuda!' },
  { id: 'come', text: 'Venid conmigo' },
  { id: 'cover', text: 'Cubridme' },
  { id: 'enemy', text: '¡Enemigo a la vista!' },
  { id: 'ok', text: 'Recibido' },
  { id: 'thanks', text: '¡Gracias!' },
  { id: 'well', text: '¡Bien jugado!', all: true },
  { id: 'granny', text: 'Mi abuela apunta mejor, y sin soltar la sopa', all: true, taunt: true },
  { id: 'sneeze', text: '¿Eso era un disparo o un estornudo?', all: true, taunt: true },
  { id: 'gate', text: 'Abrid esa puerta', gates: true },
  { id: 'gate-yes', text: 'Sí, voy a abrirla', bots: true },
  { id: 'gate-no', text: 'No, no me llegan los puntos', bots: true },
  { id: 'gate-later', text: 'Ahora no: cuando acabe la ronda', bots: true },
  { id: 'gate-none', text: 'No queda ninguna por abrir', bots: true },
] as const satisfies readonly Phrase[];
export type PhraseId = (typeof PHRASES)[number]['id'];
export const phraseById = (id: string): Phrase | undefined => PHRASES.find((p) => p.id === id);

/** What a person may say in a match, in the order of the list. */
export const sayable = (m: Match): Phrase[] => PHRASES.filter((p: Phrase) => !p.bots && (!p.gates || (!!m.gates && !m.calm)));

/** Whether somebody hears a phrase, and whether they get to know whose it is. `to`: nobody yet, if it's still at the door. */
export function heard(m: Match, by: Player, to: Player | undefined, phrase: string): 'named' | 'nameless' | null {
  const p = phraseById(phrase);
  if (!p) return null;
  if (by === to) return 'named';
  const sides = !m.calm && (m.mode.teams || !!m.hunt);
  const mates = !sides || (!!to && to.team === by.team);
  if (!mates && !p.all) return null;
  // Whoever hides stays hidden: neither who's speaking nor from where.
  return m.hunt && m.hunt.phase !== 'reveal' && isProp(by) && !(to && isProp(to)) ? 'nameless' : 'named';
}

/** How often one may speak: seconds between two, and how many within a while. */
export const PACE = { gap: 1.5, most: 4, within: 12 };
export class Pace {
  private last: number[] = [];
  /** Whether there's one left at `now` (seconds); it's spent. */
  take(now: number): boolean {
    this.last = this.last.filter((t) => now - t < PACE.within);
    if (this.last.length >= PACE.most || now - (this.last.at(-1) ?? -99) < PACE.gap) return false;
    this.last.push(now);
    return true;
  }
}

/** Bots: seconds between two of any of them, and between two of the same one. */
export const BOT_PACE = { any: 7, own: 25 };
const HURT = 35;

export class Chat {
  private paces = new Map<string, Pace>();
  private soon: { at: number; id: string; phrase: PhraseId }[] = [];
  private quiet = 0;
  private spoke = new Map<string, number>();
  private saw = new Map<string, number>();
  private look = 0;
  /** Its own, so that talking doesn't change how the match goes. */
  private rng: Rng;

  constructor(private m: Match) {
    this.rng = new Rng((m.seed ^ 0x5bd1e995) >>> 0);
  }

  /** A person speaks. False when it's too often, or there's no such phrase. */
  say(p: Player, phrase: string): boolean {
    if (p.foe || p.decoyOf || !sayable(this.m).some((x) => x.id === phrase)) return false;
    let pace = this.paces.get(p.id);
    if (!pace) this.paces.set(p.id, (pace = new Pace()));
    if (!pace.take(this.m.time)) return false;
    this.tell(p, phrase as PhraseId);
    this.answer(p, phrase as PhraseId);
    return true;
  }
  private tell(p: Player, phrase: PhraseId) {
    this.m.events.push({ type: 'say', player: p.id, phrase });
  }

  // ---------- bots ----------
  private talkers = (keep: (p: Player) => boolean) => this.m.people.filter((p) => p.bot && p.bot.level !== 'dummy' && keep(p));
  private any = (list: Player[]) => list[Math.floor(this.rng.next() * list.length)];

  /** One of them would like to say something. It isn't said if there's no person to hear it, or somebody has just spoken. */
  private wish(p: Player | undefined, phrase: PhraseId, chance: number, delay = 0.4 + this.rng.next(), reply = false) {
    const { m } = this;
    if (!p?.bot || p.bot.level === 'dummy' || p.bot.level === 'decoy') return;
    if ((!reply && m.time < this.quiet) || m.time - (this.spoke.get(p.id) ?? -99) < (reply ? 5 : BOT_PACE.own)) return;
    if (this.rng.next() >= chance || !m.people.some((q) => !q.bot && heard(m, p, q, phrase))) return;
    this.quiet = m.time + delay + BOT_PACE.any;
    this.spoke.set(p.id, m.time);
    if (delay) this.soon.push({ at: m.time + delay, id: p.id, phrase });
    else this.tell(p, phrase);
  }

  private answer(by: Player, phrase: PhraseId) {
    const { m } = this;
    const delay = 0.8 + this.rng.next();
    if (phrase === 'gate') {
      // Somebody is waiting for a yes or a no: it's always said.
      const r = m.brain?.fetch(by);
      if (r) this.soon.push({ at: m.time + delay, ...r });
      return;
    }
    const near = this.talkers((q) => q.alive && !m.enemies(by, q) && heard(m, q, by, 'ok') === 'named').sort((a, b) => Math.hypot(a.x - by.x, a.z - by.z) - Math.hypot(b.x - by.x, b.z - by.z))[0];
    if (phrase === 'help' || phrase === 'come' || phrase === 'cover') this.wish(near, 'ok', 0.75, delay, true);
    else if (phrase === 'go') this.wish(near, 'ok', 0.4, delay, true);
    else if (phraseById(phrase)!.taunt) this.wish(this.any(this.talkers((q) => q !== near)), phrase === 'granny' ? 'sneeze' : 'granny', 0.35, delay, true);
  }

  /** At the end of a step. `from`: position of its first event. */
  tick(from: number) {
    const { m } = this;
    if (m.replica) return;
    if (this.soon.length) {
      const due = this.soon.filter((s) => s.at <= m.time);
      this.soon = this.soon.filter((s) => s.at > m.time);
      for (const s of due) {
        const p = m.player(s.id);
        if (p) this.tell(p, s.phrase);
      }
    }
    for (const e of m.events.slice(from)) this.react(e);
    if ((this.look -= 1) > 0) return;
    this.look = 20;
    this.spot();
  }

  private react(e: GameEvent) {
    const { m } = this;
    switch (e.type) {
      case 'hit': {
        const v = m.player(e.victim);
        if (v?.bot && !v.foe && !e.killed && v.health < HURT && v.health + e.damage >= HURT && m.enemies(v, m.player(e.attacker) ?? v) && this.mated(v)) this.wish(v, 'help', 0.4);
        break;
      }
      case 'kill': {
        if (m.hunt) break;
        const [k, v] = [m.player(e.killer), m.player(e.victim)];
        if (!k || !v || k === v || v.foe) break;
        if (k.bot && !v.bot) this.wish(k, this.rng.next() < 0.5 ? 'granny' : 'sneeze', 0.15);
        else if (!k.bot && e.head) this.wish(v, 'well', 0.15);
        break;
      }
      case 'down':
        this.wish(m.player(e.player), 'help', 0.9);
        break;
      case 'up':
        if (e.by) this.wish(m.player(e.player), 'thanks', 0.8);
        break;
      case 'round':
        this.wish(this.any(this.talkers((p) => p.alive)), 'go', 0.5);
        break;
      case 'hunt':
        this.wish(this.any(this.talkers(isHunter)), 'go', 0.7);
        break;
      case 'toll':
        // Anyone of them: it says nothing about who was close.
        this.wish(this.any(this.talkers((p) => p.alive && isProp(p))), 'sneeze', 0.12);
        break;
      case 'end':
        this.wish(this.any(this.talkers(() => true)), 'well', 0.8, 0, true);
        break;
    }
  }

  /** Whether helping makes sense: there are sides, or everybody is on the same one. */
  private mated = (p: Player) => !!this.m.mode.coop || (this.m.mode.teams && this.m.people.some((q) => q !== p && q.team === p.team));

  /** They warn when somebody comes into sight after a while without anybody. */
  private spot() {
    const { m } = this;
    if (!m.mode.teams || m.calm) return;
    for (const p of m.people) {
      if (!p.bot?.visible || !p.alive) continue;
      const before = this.saw.get(p.id) ?? -99;
      this.saw.set(p.id, m.time);
      if (m.time - before > 8) this.wish(p, 'enemy', 0.25);
    }
  }
}
