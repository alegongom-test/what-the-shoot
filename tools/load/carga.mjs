// How much server the online matches need. Starts the built server (npm run build) tied to some cores
// and with a memory limit, fills it with matches of pretend people and prints how it copes.
//   node tools/load/carga.mjs [mode=tdm] [cores=1] [mb=512] [rooms=1,5,10,20,40] [people=4] [seconds=10] [first=<first core>] [port=4300]
import { execFileSync, spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { WebSocket } from 'ws';

const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')));
const { mode = 'tdm', cores = 1, mb = 512, people = 4, seconds = 10, port = 4300 } = arg;
const steps = (arg.rooms ?? '1,5,10,20,40').split(',').map(Number);
const root = fileURLToPath(new URL('../../', import.meta.url));
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

const vite = await createServer({ root: root + 'apps/server', configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
const { PROTOCOL, SOCKET_PATH, packInput } = await vite.ssrLoadModule('@wts/net');
const { DEFAULT_SKIN } = await vite.ssrLoadModule('@wts/render/skin');
const { idleInput } = await vite.ssrLoadModule('@wts/sim');

// Without accounts: only the matches are measured.
const env = { ...process.env, PORT: String(port), WTS_STATS: String(Math.max(1, seconds - 1)), MONGODB_URI: '', WTS_SERVER_KEY: '' };
const server = spawn(process.execPath, [`--max-old-space-size=${mb}`, root + 'dist-server/index.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
let last = null;
server.stdout.on('data', (d) => {
  for (const l of String(d).split('\n')) if (l.startsWith('{')) last = JSON.parse(l);
});
server.on('exit', (c) => c && console.log(`El servidor ha terminado con el código ${c}`));
await sleep(1.5);
// The last cores, that nobody else is using on purpose.
const first = Number(arg.first ?? Math.max(0, availableParallelism() - Number(cores)));
const mask = ((2n ** BigInt(cores) - 1n) << BigInt(first)).toString();
if (process.platform === 'win32') execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${server.pid}).ProcessorAffinity = [IntPtr]${mask}`]);
else execFileSync('taskset', ['-a', '-c', '-p', `${first}-${first + Number(cores) - 1}`, String(server.pid)]);

let bytes = 0;
let gaps = [];
const maps = ['warehouse', 'village', 'tower', 'office', 'house'];
const clients = [];
function person(code, room) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}${SOCKET_PATH}`, { perMessageDeflate: false });
    const send = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
    let seq = 0;
    let yaw = Math.random() * 6;
    let at = 0;
    ws.on('open', () => send({ t: 'hello', v: PROTOCOL, name: 'Carga', skin: DEFAULT_SKIN }));
    ws.on('error', reject);
    ws.on('message', (d) => {
      bytes += d.length;
      if (d[6] === 115 && d[7] === 34) {
        const now = performance.now();
        if (at) gaps.push(now - at);
        at = now;
        return;
      }
      const m = JSON.parse(d);
      const setup = { mode, map: maps[room % maps.length], level: 'hard', bots: 7, allies: mode === 'horde' || mode === 'bosses' ? 7 : 3, enemies: 4, coop: false, open: false, min: Number(people), wait: 0 };
      if (m.t === 'welcome') send(code ? { t: 'join', code } : { t: 'create', setup });
      if (m.t === 'error') reject(new Error(m.text));
      if (m.t === 'match') {
        send({ t: 'ready', loadout: { primary: 'rifle', secondary: 'pistol' } });
        resolve(m.code);
      }
    });
    // Runs in curves and shoots: worse than most people. Two steps per message, as the game does.
    const timer = setInterval(() => {
      yaw += 0.03;
      const i = Array.from({ length: 2 }, () => packInput({ ...idleInput(), seq: ++seq, forward: 1, yaw, fire: seq % 90 < 30, sprint: seq % 90 >= 30, respawn: seq % 60 === 0 }));
      send({ t: 'i', i });
    }, 1000 / 30);
    clients.push(() => (clearInterval(timer), ws.close()));
  });
}

console.log(`Modo ${mode}, ${people} personas y bots hasta 8 por partida, ${cores} núcleo(s), ${mb} MB\n`);
console.log('partidas  personas   CPU de un núcleo   memoria   retraso p99   entre fotos p50/p95   por persona');
let rooms = 0;
for (const n of steps) {
  for (; rooms < n; rooms++) {
    const code = await person(null, rooms);
    await Promise.all(Array.from({ length: people - 1 }, () => person(code, rooms)));
  }
  // The countdown, and a while for the matches to get going.
  await sleep(15);
  gaps = [];
  bytes = 0;
  last = null;
  const t = performance.now();
  await sleep(Number(seconds));
  const s = (performance.now() - t) / 1000;
  gaps.sort((a, b) => a - b);
  const p = (k) => (gaps[Math.floor(gaps.length * k)] ?? 0).toFixed(0);
  console.log(`${String(n).padStart(8)}  ${String(n * people).padStart(8)}   ${`${last?.cpu ?? '?'} %`.padStart(16)}   ${`${last?.mb ?? '?'} MB`.padStart(7)}   ${`${last?.lag ?? '?'} ms`.padStart(11)}   ${`${p(0.5)} / ${p(0.95)} ms`.padStart(19)}   ${(bytes / 1024 / s / (n * people)).toFixed(1)} KB/s`);
  if (server.exitCode !== null) break;
}
clients.forEach((stop) => stop());
server.kill();
await vite.close();
process.exit(0);
