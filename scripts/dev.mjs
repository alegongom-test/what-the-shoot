// Starts the game, the map editor, the accounts and the online matches: the game's address is enough for all of them.
// (Changes to the simulation or the server need a restart to reach online matches.)
import { getRequestListener } from '@hono/node-server';
import { createServer } from 'vite';

const root = (p) => decodeURI(new URL(`../${p}/`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const PORT = Number(process.env.PORT) || 5180;
let answer = null;
/** Before anything of Vite's own, that would answer with the page. */
const accounts = { name: 'wts-accounts', configureServer: (s) => void s.middlewares.use((req, res, next) => (answer && /^\/api(\/|$|\?)/.test(req.url ?? '') ? answer(req, res) : next())) };
const start = async (app, more = {}) => (await createServer({ root: root(`apps/${app}`), configFile: root(`apps/${app}`) + 'vite.config.ts', ...more })).listen();
await start('editor');
const game = await start('game', { plugins: [accounts], server: { port: PORT } });
const port = game.httpServer.address().port;
let api = null;
try {
  api = await (await game.ssrLoadModule(root('apps/api') + 'src/local.ts')).startLocal(root('.'), port);
  answer = getRequestListener(api.fetch);
} catch (e) {
  console.warn('  Sin cuentas: no se ha podido arrancar la base de datos.', e.message);
}
const { attachOnline } = await game.ssrLoadModule(root('apps/server') + 'src/online.ts');
const { accountsFor } = await game.ssrLoadModule(root('apps/server') + 'src/accounts.ts');
attachOnline(game.httpServer, undefined, api ? accountsFor(process.env, api.fetch) : undefined);
for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => void Promise.resolve(api?.stop()).finally(() => process.exit(0)));
console.log('\n  Juego:  ' + game.resolvedUrls.local[0] + '\n  Editor: ' + game.resolvedUrls.local[0] + 'editor/');
if (game.resolvedUrls.network[0]) console.log('  Móvil:  ' + game.resolvedUrls.network[0] + '  (misma red)\n');
