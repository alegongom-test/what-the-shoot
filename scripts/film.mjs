// Plays a team deathmatch between bots on each map and films it: a few takes, a preview with all of them and a cover.
//
//   npm run film                          every map
//   npm run film -- castle lunar          only those
//   npm run film -- --lista               the names of the maps
//
//   --tomas 6        how many takes         --segundos 4     how long each one is
//   --fps 30         pictures per second    --tam 1280x720   size
//   --semilla 1      another number, another match (and so, other takes)
//   --salida previews                       where they're left
//
// The match is known beforehand (same seed, same match), so only what's going to be used gets drawn, and picture by
// picture: it comes out smooth however slow the computer is. It takes Playwright's own browser (`npx playwright-core
// install chromium-headless-shell`), never the Chrome or Edge of whoever runs it, and ffmpeg: the one there is,
// FFMPEG=<path>, or the small one of `npx playwright-core install ffmpeg` (that one only makes .webm).
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const fail = (text) => {
  console.error(`\n  ${text}\n`);
  process.exit(1);
};
let args;
try {
  args = parseArgs({ allowPositionals: true, options: { tomas: { type: 'string', default: '6' }, segundos: { type: 'string', default: '4' }, fps: { type: 'string', default: '30' }, tam: { type: 'string', default: '1280x720' }, semilla: { type: 'string', default: '1' }, salida: { type: 'string', default: 'previews' }, lista: { type: 'boolean', default: false } } });
} catch (e) {
  fail(e.message);
}
const { values: o, positionals } = args;
const number = (k, lo, hi) => {
  const n = Number(o[k]);
  return n >= lo && n <= hi ? n : fail(`--${k} tiene que ser un número entre ${lo} y ${hi}.`);
};
const [takes, seconds, fps, seed] = [Math.round(number('tomas', 1, 20)), number('segundos', 1.5, 15), Math.round(number('fps', 10, 60)), Math.round(number('semilla', 0, 2 ** 31))];
const [width, height] = (/^(\d{3,4})x(\d{3,4})$/.exec(o.tam) ?? fail('--tam va como 1280x720.')).slice(1).map((n) => Math.floor(Number(n) / 2) * 2);

/** Throws the pictures into the video of their take and into the one with all of them. */
class Camera {
  constructor(dir) {
    this.dir = dir;
    this.whole = this.record('preview');
  }
  /** A video that pictures are thrown into. */
  record(name) {
    const out = full ? ['-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'] : ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '26', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-tile-columns', '2', '-threads', '8', '-pix_fmt', 'yuv420p'];
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(fps), '-i', 'pipe:0', '-an', ...out, join(this.dir, `${name}.${ext}`)], { stdio: ['pipe', 'ignore', 'pipe'] });
    let said = '';
    p.stderr.on('data', (d) => (said += d));
    p.stdin.on('error', () => {});
    const ended = new Promise((ok, no) => {
      p.on('error', no);
      p.on('close', (code) => (code ? no(new Error(`ffmpeg: ${said.trim().split('\n').at(-1)}`)) : ok()));
    });
    ended.catch(() => {});
    return {
      // Not faster than it can write them; if it dies, its own error is what's told.
      add: (b) => (p.stdin.write(b) ? undefined : Promise.race([once(p.stdin, 'drain').catch(() => ended), ended])),
      end: () => (p.stdin.end(), ended),
    };
  }
  async take(url, body) {
    if (url.pathname === '/take') {
      await this.one?.end();
      this.one = this.record(`toma-${url.searchParams.get('n')}`);
      return;
    }
    if (url.searchParams.has('cover')) createWriteStream(join(this.dir, 'portada.jpg')).end(body);
    await Promise.all([this.one.add(body), this.whole.add(body)]);
  }
  async close() {
    await this.one?.end();
    this.one = null;
    await this.whole.end();
  }
}

const root = decodeURI(new URL('../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
/** Where the pictures of the page go. */
let camera = null;
const receive = {
  name: 'wts-film',
  configureServer: (s) => void s.middlewares.use('/shots', (req, res) => {
    const parts = [];
    req.on('data', (b) => parts.push(b));
    req.on('end', async () => {
      try {
        await camera.take(new URL(req.url, 'http://x'), Buffer.concat(parts));
        res.end();
      } catch (e) {
        res.statusCode = 500;
        res.end(e.message);
      }
    });
  }),
};
const server = await createServer({ root: `${root}apps/game`, configFile: `${root}apps/game/vite.config.ts`, plugins: [receive], logLevel: 'error', server: { port: 5195, host: '127.0.0.1', hmr: false, proxy: {} } });
const { BUILTIN_MAPS } = await server.ssrLoadModule(`${root}packages/maps/src/index.ts`);
const known = BUILTIN_MAPS.filter((m) => m.id !== 'range');
if (o.lista) {
  console.log(known.map((m) => `  ${m.id.padEnd(16)}${m.name}`).join('\n'));
  await server.close();
  process.exit(0);
}
const wrong = positionals.filter((id) => !known.some((m) => m.id === id));
if (wrong.length) fail(`No conozco ${wrong.join(', ')}. Con --lista salen los que hay.`);
const maps = positionals.length ? known.filter((m) => positionals.includes(m.id)) : known;

const ffmpeg = findFfmpeg();
const full = / libx264 /.test(execFileSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
const ext = full ? 'mp4' : 'webm';
await server.listen();
const address = `http://127.0.0.1:${server.httpServer.address().port}/film.html`;
const browser = await launch();
process.once('SIGINT', () => void browser.close().finally(() => process.exit(130)));
const t0 = Date.now();
let bad = 0;
for (const [i, m] of maps.entries()) {
  const dir = join(resolve(root, o.salida), m.id);
  // Only what this script leaves there.
  mkdirSync(dir, { recursive: true });
  for (const f of readdirSync(dir)) if (/^(toma-\d+|preview)\.(webm|mp4)$|^portada\.jpg$|^tomas\.json$/.test(f)) rmSync(join(dir, f));
  const start = Date.now();
  console.log(`\n  ${m.name} (${i + 1} de ${maps.length})`);
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error(`    ${e.message}`));
  camera = new Camera(dir);
  try {
    await page.goto(address);
    await page.waitForFunction(() => window.film, null, { timeout: 60_000 });
    const report = await page.evaluate((x) => window.film(x), { map: m.id, seed, takes, seconds, fps });
    await camera.close();
    writeFileSync(join(dir, 'tomas.json'), JSON.stringify({ ...report, seed, fps, width, height }, null, 2));
    for (const t of report.takes) console.log(`    toma ${t.n}  ${clock(t.from)}  ${{ sky: 'desde arriba', walk: 'paseo', stand: 'cámara fija', behind: 'al hombro' }[t.kind]}${t.who ? `  ${t.who} → ${t.victim}` : ''}`);
    console.log(`    ${Math.round((Date.now() - start) / 1000)} s  ${join(dir, `preview.${ext}`)}`);
  } catch (e) {
    bad++;
    await camera.close().catch(() => {});
    console.error(`    No ha salido: ${e.message.split('\n')[0]}`);
  }
  await page.close();
}
await browser.close();
await server.close();
console.log(`\n  ${maps.length - bad} de ${maps.length} en ${clock((Date.now() - t0) / 1000)}.\n`);
process.exit(bad ? 1 : 0);

function clock(s) {
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}
/** The one on the computer's own path, that makes .mp4, or the small one that comes with Playwright. */
function findFfmpeg() {
  const works = (f) => {
    try {
      execFileSync(f, ['-version'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  };
  if (process.env.FFMPEG) return works(process.env.FFMPEG) ? process.env.FFMPEG : fail(`FFMPEG no funciona: ${process.env.FFMPEG}`);
  if (works('ffmpeg')) return 'ffmpeg';
  const name = { win32: 'ffmpeg-win64.exe', darwin: 'ffmpeg-mac' }[process.platform] ?? 'ffmpeg-linux';
  return installed('ffmpeg-').map((d) => join(d, name)).find((f) => existsSync(f) && works(f)) ?? fail('Falta ffmpeg. Lo más corto: npx playwright-core install ffmpeg');
}
/** The folders of something Playwright has installed, the newest first. */
function installed(prefix) {
  const base = process.env.PLAYWRIGHT_BROWSERS_PATH || { win32: join(homedir(), 'AppData/Local/ms-playwright'), darwin: join(homedir(), 'Library/Caches/ms-playwright') }[process.platform] || join(homedir(), '.cache/ms-playwright');
  const revision = (d) => Number(d.slice(prefix.length));
  return existsSync(base) ? readdirSync(base).filter((d) => d.startsWith(prefix)).sort((a, b) => revision(b) - revision(a)).map((d) => join(base, d)) : [];
}
/**
 * Playwright's own browser, with the graphics card: without it each picture takes seconds. Never the installed Chrome or
 * Edge, not even if this one is missing: opened with an empty profile, Chrome left a failed sign-in in Windows each time,
 * and ten of them lock the account. One try, and if it doesn't open, that's it.
 */
async function launch() {
  const exe = process.platform === 'win32' ? '.exe' : '';
  const executablePath = installed('chromium_headless_shell-')
    .flatMap((d) => readdirSync(d, { withFileTypes: true }).filter((f) => f.isDirectory()).flatMap((f) => ['chrome-headless-shell', 'headless_shell'].map((n) => join(d, f.name, n + exe))))
    .find((f) => existsSync(f));
  if (!executablePath) return fail('Falta el navegador de Playwright: npx playwright-core install chromium-headless-shell');
  const args = ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])];
  return chromium.launch({ executablePath, args }).catch((e) => fail(`El navegador de Playwright no se abre: ${e.message.split('\n')[0]}`));
}
