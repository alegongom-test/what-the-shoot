import { defineConfig } from 'vite';

/** Everything in one file, dependencies included: running it only takes Node. */
export default defineConfig({
  ssr: { noExternal: true, target: 'node' },
  build: { ssr: 'src/index.ts', outDir: '../../dist-server', emptyOutDir: true, target: 'node22', rollupOptions: { output: { entryFileNames: 'index.mjs' } } },
});
