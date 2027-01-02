import { warm } from '@wts/net/server';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { getRequestListener } from '@hono/node-server';
import { accountsFor } from './accounts';
import { attachOnline } from './online';

/** The whole game on one port: its files (dist/), the map editor and the online matches. */
const ROOT = fileURLToPath(new URL('../dist', import.meta.url));
if (existsSync('.env')) process.loadEnvFile('.env');
const PORT = Number(process.env.PORT) || 4173;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};
const zip = promisify(gzip);
const zipped = new Map<string, { at: number; body: Buffer }>();

// With a database, the accounts are served from here too: everything on one machine.
const api = process.env.MONGODB_URI ? (await import('@wts/api')).createApi() : null;
const answer = api && getRequestListener(api.fetch);

const http = createServer(async (req, res) => {
  try {
    if (answer && /^\/api(\/|$|\?)/.test(req.url ?? '')) return void (await answer(req, res));
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
    const url = new URL((req.url ?? '/').replace(/^\/+/, '/'), 'http://x');
    let file = normalize(join(ROOT, decodeURIComponent(url.pathname)));
    if (file.replace(/[\\/]$/, '') !== ROOT && !file.startsWith(ROOT + sep)) return void res.writeHead(403).end();
    let info = await stat(file).catch(() => null);
    if (info?.isDirectory()) {
      if (!url.pathname.endsWith('/')) return void res.writeHead(302, { location: `${url.pathname}/${url.search}` }).end();
      file = join(file, 'index.html');
      info = await stat(file).catch(() => null);
    }
    if (!info?.isFile()) return void res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('No encontrado');
    const ext = extname(file);
    const headers: Record<string, string> = {
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      // Built files carry a fingerprint in their name.
      'cache-control': /[\\/]assets[\\/]/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    let body: Buffer;
    if (/\.(html|js|css|svg|json)$/.test(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding']))) {
      let z = zipped.get(file);
      if (z?.at !== info.mtimeMs) zipped.set(file, (z = { at: info.mtimeMs, body: await zip(await readFile(file)) }));
      body = z.body;
      headers['content-encoding'] = 'gzip';
      headers.vary = 'accept-encoding';
    } else body = await readFile(file);
    res.writeHead(200, headers).end(req.method === 'HEAD' ? undefined : body);
  } catch {
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
});
attachOnline(http, undefined, accountsFor(process.env, api?.fetch));
// WTS_STATS=5: every 5 seconds, a line with the part of a core in use, the memory and how late things run.
const every = Number(process.env.WTS_STATS);
if (every > 0) {
  const delay = monitorEventLoopDelay({ resolution: 5 });
  delay.enable();
  let [used, at] = [process.cpuUsage(), performance.now()];
  setInterval(() => {
    const [u, now] = [process.cpuUsage(), performance.now()];
    console.log(JSON.stringify({ cpu: Math.round((u.user + u.system - used.user - used.system) / 10 / (now - at)), mb: Math.round(process.memoryUsage().rss / 1024 / 1024), lag: Math.round(delay.percentile(99) / 1e6) }));
    [used, at] = [u, now];
    delay.reset();
  }, every * 1000).unref();
}
http.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `El puerto ${PORT} está ocupado. Elige otro con la variable PORT.` : e);
  process.exit(1);
});
// The largest map takes a couple of seconds: better now than with matches going.
warm();
http.listen(PORT, () => {
  console.log(`\n  Juego:  http://localhost:${PORT}/\n  Editor: http://localhost:${PORT}/editor/`);
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((n) => n?.family === 'IPv4' && !n.internal);
  if (lan) console.log(`  En red: http://${lan.address}:${PORT}/\n`);
});
