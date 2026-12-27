import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * A pass from the accounts service to the match server, that carries who somebody is. Both know the
 * same key, so the match server doesn't have to ask anybody, nor needs the database.
 */
export interface Who {
  user: string;
  name: string;
}
export const TICKET_MINUTES = 10;

const sign = (body: string, key: string) => createHmac('sha256', key).update(body).digest();

export function makeTicket(who: Who, key: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: who.user, n: who.name, e: now + TICKET_MINUTES * 60_000 })).toString('base64url');
  return `${body}.${sign(body, key).toString('base64url')}`;
}

export function readTicket(ticket: string, key: string, now = Date.now()): Who | null {
  const [body, mark, more] = ticket.split('.');
  if (!body || !mark || more !== undefined) return null;
  const got = Buffer.from(mark, 'base64url');
  const good = sign(body, key);
  if (got.length !== good.length || !timingSafeEqual(got, good)) return null;
  const o = JSON.parse(Buffer.from(body, 'base64url').toString()) as { u: string; n: string; e: number };
  return o.e > now ? { user: o.u, name: o.n } : null;
}

/** Compares a secret without telling, by how long it takes, how much of it is right. */
export function sameKey(a: string, b: string): boolean {
  const [x, y] = [sign(a, 'k'), sign(b, 'k')];
  return timingSafeEqual(x, y);
}
