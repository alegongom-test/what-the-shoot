import type { MatchResult } from '@wts/sim';
import { expect, it, vi } from 'vitest';
import { levelOf, MEDALS, medalsOf, noTotals, oddities, plus, readLimits, worth } from '../src';
import { makeTicket, readTicket, TICKET_MINUTES } from '../src/ticket';

const match = (o: Partial<MatchResult> = {}): MatchResult => ({
  mode: 'ffa', map: 'office', mapName: 'Oficina', rules: {}, people: 1, players: 6, seconds: 300, won: true, place: 1, score: 20, kills: 20, deaths: 8, assists: 2, heads: 5, shots: 400, landed: 120, damage: 2400, streak: 6, mends: 0, round: 0, bosses: 0,
  weapons: { rifle: { shots: 400, kills: 20 } }, left: false, ...o,
});

it('un pase dice quién es, caduca y no se puede retocar', () => {
  const t = makeTicket({ user: 'u1', name: 'Ñoño' }, 'clave', 1000);
  expect(readTicket(t, 'clave', 2000)).toEqual({ user: 'u1', name: 'Ñoño' });
  expect(readTicket(t, 'otra', 2000)).toBeNull();
  expect(readTicket(t, 'clave', 1001 + TICKET_MINUTES * 60_000)).toBeNull();
  const forged = Buffer.from(JSON.stringify({ u: 'u2', n: 'X', e: 1e15 })).toString('base64url');
  expect(readTicket(`${forged}.${t.split('.')[1]}`, 'clave', 2000)).toBeNull();
  for (const bad of ['', '.', 'a.b.c', 'ñ.ñ']) expect(readTicket(bad, 'clave')).toBeNull();
});

it('una partida normal cuadra y las imposibles se señalan', () => {
  const l = readLimits(undefined);
  expect(oddities(match(), l)).toEqual([]);
  expect(oddities(match({ kills: 400, weapons: {} }), l)).toContain('bajas');
  expect(oddities(match({ streak: 21 }), l)).toContain('cuentas');
  expect(oddities(match({ mode: 'horde', round: 30, seconds: 100 }), l)).toContain('rondas');
  // The same kills are normal against the undead.
  expect(oddities(match({ mode: 'horde', kills: 400, weapons: {} }), l)).toEqual([]);
});

it('los límites se cambian por escrito y un error deja los de siempre', () => {
  expect(oddities(match(), readLimits('{"kills":3}'))).toContain('bajas');
  const warn = vi.fn();
  expect(readLimits('{"kills":', warn)).toEqual(readLimits(undefined));
  expect(warn).toHaveBeenCalledOnce();
});

it('la experiencia sube de nivel, y con personas vale más', () => {
  expect(levelOf(0)).toEqual({ level: 1, into: 0, size: 500 });
  expect(levelOf(499).level).toBe(1);
  expect(levelOf(500)).toEqual({ level: 2, into: 0, size: 1000 });
  expect(levelOf(1500).level).toBe(3);
  expect(worth(match({ people: 2 }))).toBeGreaterThan(worth(match()));
  expect(worth(match({ mode: 'practice' }))).toBe(0);
});

it('hay 35 logros, sin repetir, y se sabe cuáles acaba de dar una partida', () => {
  expect(new Set(MEDALS.map((m) => m.id)).size).toBe(35);
  expect(new Set(MEDALS.map((m) => m.name)).size).toBe(35);
  const none = { local: noTotals(), online: noTotals() };
  expect(medalsOf(none)).toEqual([]);
  const one = { ...none, local: plus(none.local, match({ streak: 12, kills: 110, weapons: { knife: { shots: 0, kills: 60 } } })) };
  expect(medalsOf(one).map((m) => m.id).sort()).toEqual(['blade', 'first', 'massacre', 'streak']);
  expect(none.local.matches).toBe(0);
  const two = plus(one.local, match({ streak: 3 }));
  expect(two).toMatchObject({ matches: 2, wins: 2, streak: 12, aimed: 800, landed: 240, maps: { office: { n: 2, wins: 2, seconds: 600 } } });
});
