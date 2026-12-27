// Builds the game into dist/, the map editor into dist/editor/ and the server into dist-server/.
// It also writes dist/sw.js, which keeps a copy of the game in the browser to play without a connection.
// With --vercel, what Vercel publishes is left in .vercel/output/: those files and, as a function, the accounts.
// (Online matches need a process that never sleeps: their server goes somewhere else.)
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = (p) => decodeURI(new URL(`../apps/${p}/`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
const vercel = process.argv.includes('--vercel');
// In this order: the game empties dist/ first.
for (const app of ['game', 'editor', ...(vercel ? [] : ['server'])]) await build({ root: root(app), configFile: root(app) + 'vite.config.ts' });

const dist = new URL('../dist/', import.meta.url);
const folder = fileURLToPath(dist);
const files = (await readdir(folder, { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile() && f.name !== 'sw.js')
  .map((f) => relative(folder, join(f.parentPath, f.name)).replaceAll('\\', '/'))
  .sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(await readFile(new URL(f, dist)));
const sw = await readFile(new URL('sw.js', import.meta.url), 'utf8');
await writeFile(new URL('sw.js', dist), sw.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('[/* FILES */]', JSON.stringify(files)));
console.log(`Sin conexión: ${files.length} ficheros`);

if (vercel) {
  const out = new URL('../.vercel/output/', import.meta.url);
  const fn = new URL('functions/api.func/', out);
  await rm(out, { recursive: true, force: true });
  await mkdir(fn, { recursive: true });
  await build({ root: root('api'), configFile: root('api') + 'vite.config.ts' });
  await writeFile(new URL('.vc-config.json', fn), JSON.stringify({ runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 30 }));
  await writeFile(new URL('package.json', fn), JSON.stringify({ type: 'module' }));
  await cp(dist, new URL('static/', out), { recursive: true });
  const kept = { src: '^/(?:editor/)?assets/.*$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true };
  await writeFile(new URL('config.json', out), JSON.stringify({ version: 3, routes: [kept, { src: '^/api(?:/.*)?$', dest: '/api' }, { handle: 'filesystem' }] }));
  console.log('Vercel: .vercel/output');
}
