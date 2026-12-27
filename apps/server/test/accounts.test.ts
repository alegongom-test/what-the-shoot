import { makeTicket } from '@wts/account/ticket';
import type { Outcome } from '@wts/net/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accountsFor } from '../src/accounts';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const outcome = (id: string) => ({ user: 'u1', name: 'Ana', report: { id, at: 1, result: {} } }) as unknown as Outcome;

it('sin clave o sin saber dónde están las cuentas, se juega sin ellas', () => {
  const warn = vi.fn();
  expect(accountsFor({}, undefined, warn)).toBeUndefined();
  expect(warn).not.toHaveBeenCalled();
  expect(accountsFor({ WTS_SERVER_KEY: 'k' }, undefined, warn)).toBeUndefined();
  expect(warn).toHaveBeenCalledOnce();
});

it('reconoce los pases', () => {
  const a = accountsFor({ WTS_SERVER_KEY: 'k', WTS_API_URL: 'http://x' })!;
  expect(a.members).toBe(true);
  expect(a.who(makeTicket({ user: 'u1', name: 'Ana' }, 'k'))).toEqual({ user: 'u1', name: 'Ana' });
  expect(a.who('cualquier cosa')).toBeNull();
  expect(accountsFor({ WTS_SERVER_KEY: 'k', WTS_API_URL: 'http://x', WTS_LOGIN: 'optional' })!.members).toBe(false);
});

it('si el servicio falla, los resultados esperan y llegan todos en orden', async () => {
  const got: string[] = [];
  let down = true;
  const api = vi.fn(async (r: Request) => {
    expect(r.headers.get('authorization')).toBe('Bearer k');
    if (down) return new Response('', { status: 500 });
    got.push(...((await r.json()) as Outcome[]).map((o) => o.report.id));
    return new Response('{}');
  });
  const a = accountsFor({ WTS_SERVER_KEY: 'k' }, api, () => {})!;
  a.onOutcomes([outcome('1')]);
  await vi.advanceTimersByTimeAsync(100);
  a.onOutcomes([outcome('2')]);
  await vi.advanceTimersByTimeAsync(100);
  expect(api).toHaveBeenCalledTimes(1);
  down = false;
  await vi.advanceTimersByTimeAsync(3000);
  expect(got).toEqual(['1', '2']);
  a.onOutcomes([outcome('3')]);
  await vi.advanceTimersByTimeAsync(10);
  expect(got).toEqual(['1', '2', '3']);
});
