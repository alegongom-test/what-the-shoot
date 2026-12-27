// Starts the game, the map editor, the accounts and the online matches: the game's address is enough for all of them.
// (Changes to the simulation or the server need a restart to reach online matches.)
// With --remote, the accounts and the online matches are the published ones (WTS_REMOTE in .env): this page passes
// on to them what the game asks for, so the browser sees one address and the session cookies work.
import { existsSync } from 'node:fs';
import { getRequestListener } from '@hono/node-server';
import { createServer } from 'vite';

const root = (p) => decodeURI(new URL(`../${p}/`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const remote = process.argv.includes('--remote') ? readRemote() : null;
// Another port when remote: what the browser keeps (matches waiting to be sent, the account) is kept apart by address.
const PORT = Number(process.env.PORT) || (remote ? 5190 : 5180);
let answer = null;
/** Before anything of Vite's own, that would answer with the page. */
const accounts = { name: 'wts-accounts', configureServer: (s) => void s.middlewares.use((req, res, next) => (answer && /^\/api(\/|$|\?)/.test(req.url ?? '') ? answer(req, res) : next())) };
const start = async (app, more = {}) => (await createServer({ root: root(`apps/${app}`), configFile: root(`apps/${app}`) + 'vite.config.ts', ...more })).listen();
await start('editor');
const game = await start('game', { plugins: [accounts], server: { port: PORT, ...(remote && { proxy: remote.proxy }) } });
const port = game.httpServer.address().port;
let api = null;
if (remote) await remote.check();
else {
  try {
    api = await (await game.ssrLoadModule(root('apps/api') + 'src/local.ts')).startLocal(root('.'), port);
    answer = getRequestListener(api.fetch);
  } catch (e) {
    console.warn('  Sin cuentas: no se ha podido arrancar la base de datos.', e.message);
  }
  const { attachOnline } = await game.ssrLoadModule(root('apps/server') + 'src/online.ts');
  const { accountsFor } = await game.ssrLoadModule(root('apps/server') + 'src/accounts.ts');
  attachOnline(game.httpServer, undefined, api ? accountsFor(process.env, api.fetch) : undefined);
}
for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => void Promise.resolve(api?.stop()).finally(() => process.exit(0)));
console.log('\n  Juego:  ' + game.resolvedUrls.local[0] + '\n  Editor: ' + game.resolvedUrls.local[0] + 'editor/');
if (game.resolvedUrls.network[0]) console.log('  Móvil:  ' + game.resolvedUrls.network[0] + '  (misma red)\n');

function readRemote() {
  const file = root('.') + '.env';
  if (existsSync(file)) process.loadEnvFile(file);
  const address = (k) => {
    const v = process.env[k]?.trim();
    if (!v) return '';
    if (URL.canParse(v) && /^https?:$/.test(new URL(v).protocol)) return new URL(v).origin;
    console.error(`  ${k} no es una dirección válida: tiene que empezar por https://`);
    process.exit(1);
  };
  const api = address('WTS_REMOTE');
  if (!api) {
    console.error('  Falta WTS_REMOTE: pon en .env la dirección del juego publicado, por ejemplo WTS_REMOTE=https://mi-juego.vercel.app');
    process.exit(1);
  }
  const matches = address('WTS_REMOTE_SERVER') || api;
  // The game has to ask this page, not go straight to other addresses that .env may hold for building.
  process.env.VITE_WTS_API = process.env.VITE_WTS_SERVER = '';
  // The service only accepts changes that come from its own address.
  const to = (target, more) => ({ target, changeOrigin: true, headers: { origin: target }, ...more });
  // Browsers only keep the published session cookie (__Secure-…) with HTTPS or on localhost. Here it goes by another
  // name, so that it also works from the network address, on a phone; the service gets its own name back.
  const cookies = (proxy) => {
    proxy.on('proxyRes', (res) => {
      const set = res.headers['set-cookie'];
      if (set) res.headers['set-cookie'] = set.map((c) => c.replace(/^__Secure-/, 'remote-').replace(/;\s*Secure(?=;|$)/i, ''));
    });
    proxy.on('proxyReq', (req) => {
      const all = String(req.getHeader('cookie') ?? '').split(/;\s*/);
      const own = all.filter((c) => c.startsWith('remote-')).map((c) => c.replace('remote-', '__Secure-'));
      if (own.length) req.setHeader('cookie', own.join('; '));
      else req.removeHeader('cookie');
    });
  };
  const check = async () => {
    console.log(`\n  OJO: cuentas y partidas de verdad. Lo que hagas se guarda en lo publicado.\n  Cuentas:  ${api}\n  Partidas: ${matches}`);
    const r = await fetch(api + '/api/info', { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (!r?.ok || !r.headers.get('content-type')?.includes('json')) console.warn(`  Las cuentas no responden${r ? ` (${r.status})` : ''}: revisa WTS_REMOTE. Si es una vista previa de Vercel, puede estar protegida.`);
    const open = await new Promise((done) => {
      const ws = new WebSocket(matches.replace(/^http/, 'ws') + '/online');
      const end = (ok) => (clearTimeout(slow), done(ok), ws.close());
      const slow = setTimeout(end, 15_000, false);
      ws.onopen = () => end(true);
      ws.onerror = () => end(false);
    });
    if (!open) console.warn('  Las partidas en línea no responden: pon en WTS_REMOTE_SERVER la dirección de su servidor. Vercel no puede tenerlas.');
  };
  return { check, proxy: { '^/api(/|$|\\?)': to(api, api.startsWith('https:') ? { configure: cookies } : {}), '^/online($|\\?)': to(matches, { ws: true }) } };
}
