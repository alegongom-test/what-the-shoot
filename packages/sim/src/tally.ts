import { foeById } from './foes';
import type { GameEvent, Match } from './match';
import type { ModeId } from './modes';
import { cleanRules, type RuleChanges } from './rules';

/** How a match went for one person: what's kept of it. */
export interface MatchResult {
  mode: ModeId;
  /** Id of the map; 'custom' if somebody made it. */
  map: string;
  mapName: string;
  rules: RuleChanges;
  /** Real people in it, and everybody. */
  people: number;
  players: number;
  seconds: number;
  /** Null: a draw, or a mode nobody wins. */
  won: boolean | null;
  /** 1: the best. */
  place: number;
  score: number;
  kills: number;
  deaths: number;
  assists: number;
  heads: number;
  /** Times it has pulled the trigger, and how many of those hit somebody. Missing in the oldest matches, that counted every wound. */
  shots: number;
  landed?: number;
  damage: number;
  /** Most kills without falling. */
  streak: number;
  mends: number;
  /** Against the undead: round reached and bosses killed. */
  round: number;
  bosses: number;
  weapons: Record<string, { shots: number; kills: number }>;
  /** It left before the end. */
  left: boolean;
}

interface Row {
  since: number;
  heads: number;
  shots: number;
  landed: number;
  /** Shots of each weapon that may still hit somebody: each one counts once, however many it hits. */
  open: Record<string, number>;
  damage: number;
  run: number;
  streak: number;
  mends: number;
  bosses: number;
  weapons: MatchResult['weapons'];
}

/** Counts what each person does in a match, out of its events. */
export class Tally {
  private rows = new Map<string, Row>();

  constructor(
    private match: Match,
    private map: { id: string; name: string },
  ) {}

  /** Somebody starts playing. */
  enter(id: string) {
    if (!this.rows.has(id)) this.rows.set(id, { since: this.match.time, heads: 0, shots: 0, landed: 0, open: {}, damage: 0, run: 0, streak: 0, mends: 0, bosses: 0, weapons: {} });
  }
  private with(row: Row, weapon: string) {
    return (row.weapons[weapon] ??= { shots: 0, kills: 0 });
  }

  feed(events: readonly GameEvent[]) {
    for (const e of events) {
      if (e.type === 'shot' || e.type === 'launch') {
        const r = this.rows.get(e.player);
        if (!r) continue;
        r.shots++;
        // A bullet hits at once; what flies takes its time, and there may be several on their way.
        r.open[e.weapon] = e.type === 'shot' ? 1 : (r.open[e.weapon] ?? 0) + 1;
        this.with(r, e.weapon).shots++;
      } else if (e.type === 'hit') {
        const r = e.attacker && e.attacker !== e.victim ? this.rows.get(e.attacker) : undefined;
        if (!r) continue;
        // Fire, turrets, drones and the like aren't aimed by anybody.
        if (r.open[e.weapon]) {
          r.open[e.weapon]!--;
          r.landed++;
        }
        r.damage += e.damage;
      } else if (e.type === 'kill') {
        const v = this.rows.get(e.victim);
        if (v) v.run = 0;
        const r = e.killer && e.killer !== e.victim ? this.rows.get(e.killer) : undefined;
        if (!r) continue;
        this.with(r, e.weapon).kills++;
        if (e.head) r.heads++;
        r.streak = Math.max(r.streak, ++r.run);
        const foe = this.match.player(e.victim)?.foe;
        if (foe && foeById(foe.kind).boss) r.bosses++;
      } else if (e.type === 'down') {
        const r = this.rows.get(e.player);
        if (r) r.run = 0;
      } else if (e.type === 'mend' && e.done) {
        const r = this.rows.get(e.player);
        if (r) r.mends++;
      }
    }
  }

  /** What's kept of somebody who's still in the match. Null: it has hardly played. */
  result(id: string, people: number, left = false): MatchResult | null {
    const { match } = this;
    const row = this.rows.get(id);
    const p = match.player(id);
    if (!row || !p || match.calm) return null;
    const { since, run: _, open: __, ...counted } = row;
    const all = match.players.filter((q) => !q.foe && !q.decoyOf);
    const winners = match.winners();
    // Whoever has fallen in the hunger games has finished: nothing is left halfway by not watching the rest.
    const fell = !!match.arena?.out.includes(id);
    // (And who only came to watch has nothing to tell.)
    if (match.arena && !p.alive && !fell) return null;
    if (fell) left = false;
    return {
      mode: match.mode.id, map: this.map.id, mapName: this.map.name, rules: cleanRules(match.rules, match.mode), people, players: all.length,
      seconds: Math.round(match.time - since),
      won: fell && !winners.length ? false : left || match.mode.coop || !winners.length ? null : winners.includes(id),
      place: match.arena ? 1 + match.ranking().indexOf(p) : 1 + all.filter((q) => q.score > p.score).length,
      score: Math.round(p.score), kills: p.kills, deaths: p.deaths, assists: p.assists,
      ...counted, damage: Math.round(row.damage), round: match.horde?.round ?? 0, left,
    };
  }
}
