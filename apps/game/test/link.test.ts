import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../src/account', () => ({ ticket: () => Promise.resolve(null) }));

/** What the browser has and the tests don't. */
const sent: { t: string }[] = [];
let answer: (m: object) => void = () => {};
class Socket {
  static OPEN = 1;
  readyState = 1;
  onopen = () => {};
  onclose = () => {};
  onmessage = (_: { data: string }) => {};
  constructor() {
    answer = (m) => this.onmessage({ data: JSON.stringify(m) });
    setTimeout(() => this.onopen(), 0);
  }
  send(text: string) {
    const m = JSON.parse(text) as { t: string };
    if (m.t !== 'ping') sent.push(m);
    if (m.t === 'hello') setTimeout(() => answer({ t: 'welcome', id: 'p1' }), 0);
  }
  close() {
    this.onclose();
  }
}
const asked = (t: string) => sent.filter((m) => m.t === t).length;

beforeEach(() => {
  vi.useFakeTimers();
  sent.length = 0;
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  vi.stubGlobal('location', { origin: 'http://localhost', hostname: 'localhost' });
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('WebSocket', Socket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('pide una partida una sola vez, por mucho que se pulse, hasta que el servidor conteste', async () => {
  const { link } = await import('../src/engine/link');
  void link.create();
  void link.create();
  void link.join('ABCD');
  await vi.advanceTimersByTimeAsync(50);
  void link.create();
  await vi.advanceTimersByTimeAsync(50);
  expect([asked('create'), asked('join')]).toEqual([1, 0]);
  expect(link.state.busy).toBe('create');
  const match = { t: 'match', code: 'ABCD', host: 'p1', setup: { coop: false, min: 1, open: true }, players: [] };
  answer(match);
  expect(link.state.busy).toBe('');
  // «Volver ya» and «Preparar partida nueva» ask for the same thing.
  link.next();
  link.next();
  expect(asked('next')).toBe(1);
  answer(match);
  link.next();
  expect(asked('next')).toBe(2);
  // Turned down, or without an answer, it can be tried again.
  answer({ t: 'error', text: 'Espera' });
  link.next();
  expect(asked('next')).toBe(3);
  await vi.advanceTimersByTimeAsync(10_100);
  expect(link.state.busy).toBe('');
});
