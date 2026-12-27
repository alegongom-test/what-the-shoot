import { readTicket } from '@wts/account/ticket';
import type { Outcome } from '@wts/net/server';

type Fetch = (r: Request) => Promise<Response>;
export interface Accounts {
  who: (ticket: string) => { user: string; name: string } | null;
  members: boolean;
  onOutcomes: (list: Outcome[]) => void;
}

/** Results not delivered yet: if the service is down for a while, they wait. */
const MOST = 2000;
const WAITS = [2, 5, 15, 60, 300];

/**
 * Ties the matches to the accounts service. WTS_SERVER_KEY is the key both share; WTS_API_URL, where
 * the service is, unless it's in this same process (`here`). Without a key there are no accounts.
 * With WTS_LOGIN=optional, whoever has none may play too.
 */
export function accountsFor(env: Record<string, string | undefined>, here?: Fetch, warn: (t: string) => void = console.warn): Accounts | undefined {
  const key = env.WTS_SERVER_KEY?.trim();
  const url = env.WTS_API_URL?.trim().replace(/\/$/, '');
  if (!key || (!here && !url)) {
    if (key || here || url) warn('  Cuentas: hacen falta WTS_SERVER_KEY y WTS_API_URL (o MONGODB_URI, para tenerlas aquí mismo). Se juega sin ellas.');
    return undefined;
  }
  const send: Fetch = here ?? fetch;
  let queue: Outcome[] = [];
  let tries = 0;
  let busy = false;
  const flush = async () => {
    if (busy || !queue.length) return;
    busy = true;
    const some = queue.slice(0, 32);
    let ok = false;
    try {
      const r = await send(new Request(`${url || 'http://localhost'}/api/results`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify(some), signal: AbortSignal.timeout(10_000) }));
      // What it can't understand today it won't tomorrow.
      ok = r.ok || r.status === 400;
      if (!r.ok) warn(`  Cuentas: los resultados no se han aceptado (${r.status}).`);
    } catch (e) {
      warn(`  Cuentas: no se puede enviar resultados: ${e instanceof Error ? e.message : String(e)}`);
    }
    busy = false;
    if (ok) {
      queue = queue.slice(some.length);
      tries = 0;
      return flush();
    }
    setTimeout(flush, WAITS[Math.min(tries++, WAITS.length - 1)]! * 1000).unref();
  };
  return {
    who: (t) => {
      try {
        return readTicket(t, key);
      } catch {
        return null;
      }
    },
    members: env.WTS_LOGIN !== 'optional',
    onOutcomes: (list) => {
      queue = [...queue, ...list].slice(-MOST);
      if (tries === 0) void flush();
    },
  };
}
