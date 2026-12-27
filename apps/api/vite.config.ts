import { defineConfig } from 'vite';

/** The function for Vercel, in one file (see scripts/build.mjs). */
export default defineConfig({
  ssr: { noExternal: true, target: 'node' },
  build: { ssr: 'src/vercel.ts', outDir: '../../.vercel/output/functions/api.func', emptyOutDir: false, target: 'node22', rollupOptions: { /* Extras of the database driver that aren't used. */ external: ['kerberos', '@mongodb-js/zstd', '@aws-sdk/credential-providers', 'gcp-metadata', 'snappy', 'socks', 'aws4', 'mongodb-client-encryption'], output: { entryFileNames: 'index.mjs' } } },
});
