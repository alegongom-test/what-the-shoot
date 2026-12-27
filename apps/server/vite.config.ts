import { defineConfig } from 'vite';

/** Everything in one file, dependencies included: running it only takes Node. */
export default defineConfig({
  ssr: { noExternal: true, target: 'node' },
  build: { ssr: 'src/index.ts', outDir: '../../dist-server', emptyOutDir: true, target: 'node22', rollupOptions: { /* Extras of the database driver that aren't used. */ external: ['kerberos', '@mongodb-js/zstd', '@aws-sdk/credential-providers', 'gcp-metadata', 'snappy', 'socks', 'aws4', 'mongodb-client-encryption'], output: { entryFileNames: 'index.mjs' } } },
});
