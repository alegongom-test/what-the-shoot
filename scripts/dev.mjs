// Starts the game, the map editor and the online matches: the game's address is enough for all of them.
// (Changes to the simulation or the server need a restart to reach online matches.)
import { createServer } from 'vite';

const root = (p) => new URL(`../apps/${p}/`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const start = async (app) => (await createServer({ root: decodeURI(root(app)), configFile: decodeURI(root(app)) + 'vite.config.ts' })).listen();
await start('editor');
const game = await start('game');
const { attachOnline } = await game.ssrLoadModule(decodeURI(root('server')) + 'src/online.ts');
attachOnline(game.httpServer);
console.log('\n  Juego:  ' + game.resolvedUrls.local[0] + '\n  Editor: ' + game.resolvedUrls.local[0] + 'editor/');
if (game.resolvedUrls.network[0]) console.log('  Móvil:  ' + game.resolvedUrls.network[0] + '  (misma red)\n');
