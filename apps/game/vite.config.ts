import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export const EDITOR_PORT = 5181;

export default defineConfig({
  // Relative URLs: the build works from any folder of any static server.
  base: './',
  // One .env for everything, at the root of the project.
  envDir: '../..',
  plugins: [vue()],
  server: {
    port: 5180,
    host: true,
    // The editor hangs from the same address, so both share the maps saved in the browser.
    proxy: { '/editor': { target: `http://localhost:${EDITOR_PORT}`, ws: true } },
  },
  build: { outDir: '../../dist', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
