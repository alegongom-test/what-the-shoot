// Builds the game into dist/, the map editor into dist/editor/ and the server into dist-server/.
// It also writes dist/sw.js, which keeps a copy of the game in the browser to play without a connection.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = (p) => decodeURI(new URL(`../apps/${p}/`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
// In this order: the game empties dist/ first.
for (const app of ['game', 'editor', 'server']) await build({ root: root(app), configFile: root(app) + 'vite.config.ts' });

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
