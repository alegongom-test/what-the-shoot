import { BUILTIN_MAPS } from '@wts/maps';
import { describe, expect, it } from 'vitest';
import { BOT_PACE, heard, Match, Pace, PHRASES, prepareMap, sayable, TICK, type GameEvent, type ModeId } from '../src';

const loadout = { primary: 'rifle', secondary: 'pistol' };
const match = (mode: ModeId, o = {}) => new Match(prepareMap(BUILTIN_MAPS.find((m) => m.id === 'office')!.build()), { mode, seed: 3, ...o });
type Say = Extract<GameEvent, { type: 'say' }>;
const says = (list: GameEvent[]) => list.filter((e): e is Say => e.type === 'say');

describe('mensajes rápidos', () => {
  it('son diez, sin repetir, y dos son burlas para todos; donde hay puertas, una más', () => {
    const m = match('ffa');
    expect(sayable(m)).toHaveLength(10);
    expect(new Set(PHRASES.map((p) => p.text)).size).toBe(PHRASES.length);
    const doors = new Match(prepareMap(BUILTIN_MAPS.find((x) => x.id === 'lunar')!.build()), { mode: 'horde' });
    expect(sayable(doors).map((p) => p.id).slice(10)).toEqual(['gate']);
    // What only bots answer can't be said by anybody else.
    const a = doors.add({ id: 'a', name: 'Ana', loadout });
    expect(doors.chat.say(a, 'gate-yes')).toBe(false);
    expect(m.chat.say(m.add({ id: 'b', name: 'Eva', loadout }), 'gate')).toBe(false);
    const taunts = PHRASES.filter((p) => 'taunt' in p);
    expect(taunts).toHaveLength(2);
    expect(taunts.every((p) => p.all)).toBe(true);
  });

  it('nadie puede llenar la pantalla', () => {
    const p = new Pace();
    expect(p.take(0)).toBe(true);
    expect(p.take(1)).toBe(false);
    expect([2, 4, 6, 8].map((t) => p.take(t))).toEqual([true, true, true, false]);
    expect(p.take(12.5)).toBe(true);
    const m = match('ffa');
    const a = m.add({ id: 'a', name: 'Ana', loadout });
    expect(m.chat.say(a, 'patata')).toBe(false);
    expect(m.chat.say(a, 'go')).toBe(true);
    expect(m.chat.say(a, 'go')).toBe(false);
  });

  it('los del equipo son para el equipo; las burlas, para todos', () => {
    const m = match('tdm');
    const [a, b, c] = (['a', 'a', 'b'] as const).map((team, i) => m.add({ id: `p${i}`, name: 'x', team, loadout }));
    expect(heard(m, a!, b, 'help')).toBe('named');
    expect(heard(m, a!, c, 'help')).toBeNull();
    expect(heard(m, a!, c, 'granny')).toBe('named');
    expect(heard(m, a!, undefined, 'help')).toBeNull();
    const all = match('ffa');
    const [d, e] = ['d', 'e'].map((id) => all.add({ id, name: id, loadout }));
    expect(heard(all, d!, e, 'help')).toBe('named');
  });

  it('en Objetos, quien busca no sabe quién habla', () => {
    const m = match('props', { hunter: 'h' });
    const [h, p, q] = ['h', 'p', 'q'].map((id) => m.add({ id, name: id, loadout }));
    for (let i = 0; i < 5; i++) m.step();
    expect(h!.team).toBe('a');
    expect(heard(m, p!, h, 'help')).toBeNull();
    expect(heard(m, p!, h, 'sneeze')).toBe('nameless');
    expect(heard(m, p!, undefined, 'sneeze')).toBe('nameless');
    expect(heard(m, p!, q, 'sneeze')).toBe('named');
    expect(heard(m, h!, p, 'sneeze')).toBe('named');
  });

  it('un bot cercano contesta a quien pide ayuda', () => {
    let answers = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const m = match('tdm', { seed });
      const me = m.add({ id: 'me', name: 'Yo', team: 'a', loadout });
      m.add({ id: 'mate', name: 'Bot', team: 'a', bot: 'normal', loadout });
      m.chat.say(me, 'help');
      const list: GameEvent[] = [];
      for (let t = 0; t < 2.5; t += TICK) (m.step(), list.push(...m.drain()));
      answers += says(list).filter((e) => e.player === 'mate' && e.phrase === 'ok').length;
    }
    expect(answers).toBeGreaterThan(4);
    expect(answers).toBeLessThanOrEqual(12);
  });

  it('los bots hablan de vez en cuando, y solo si hay alguien para oírlos', { timeout: 30000 }, () => {
    const play = (person: boolean) => {
      const m = match('tdm');
      if (person) m.add({ id: 'me', name: 'Yo', team: 'a', loadout });
      for (let i = 0; i < 7; i++) m.add({ id: `b${i}`, name: `b${i}`, bot: 'normal', loadout });
      const at: number[] = [];
      while (m.time < 150 && !m.over) {
        m.step();
        for (const _ of says(m.drain())) at.push(m.time);
      }
      return { at, time: m.time };
    };
    const { at, time } = play(true);
    expect(at.length).toBeGreaterThan(1);
    expect(at.length).toBeLessThan(time / BOT_PACE.any + 1);
    expect(play(false).at).toHaveLength(0);
  });

  it('hablar no cambia cómo va la partida', () => {
    const run = (talks: boolean) => {
      const m = match('ffa');
      const me = m.add({ id: 'me', name: 'Yo', loadout });
      for (let i = 0; i < 3; i++) m.add({ id: `b${i}`, name: `b${i}`, bot: 'normal', loadout });
      for (let i = 0; i < 1200; i++) {
        if (talks && i % 200 === 0) m.chat.say(me, 'granny');
        m.step();
      }
      return m.players.map((p) => [p.x, p.z, p.health]);
    };
    expect(run(true)).toEqual(run(false));
  });
});

describe('paseo mientras se espera', () => {
  it('se anda, pero no se dispara, no se hace daño, no se recoge nada ni pasa el tiempo de la partida', () => {
    for (const mode of ['ffa', 'zone', 'horde', 'props'] as const) {
      const m = match(mode, { calm: true, timeLimit: 2 });
      const a = m.add({ id: 'a', name: 'Ana', loadout });
      for (let i = 0; i < 4; i++) m.add({ id: `b${i}`, name: 'b', bot: 'hard', loadout });
      const from = { x: a.x, z: a.z };
      let far = 0;
      const seen = new Set<string>();
      for (let i = 0; i < 600; i++) {
        a.input = { ...a.input, yaw: i / 60, forward: 1, fire: true, grenade: i % 60 === 0, knife: true };
        m.step();
        far = Math.max(far, Math.hypot(a.x - from.x, a.z - from.z));
        for (const e of m.drain()) seen.add(e.type);
      }
      expect(far, mode).toBeGreaterThan(1);
      for (const t of ['shot', 'hit', 'kill', 'throw', 'stab', 'pickup', 'round', 'hunt', 'zone', 'end']) expect(seen.has(t), `${mode}: ${t}`).toBe(false);
      m.damage(null, a, 500, 'fall', false, a, { x: 0, y: -1, z: 0 });
      expect(a.health).toBe(100);
      expect(m.over).toBe(false);
      expect(m.people.every((p) => p.score === 0 && p.deaths === 0)).toBe(true);
    }
  });
});
