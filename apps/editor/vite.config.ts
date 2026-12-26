import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  base: command === 'serve' ? '/editor/' : './',
  plugins: [vue()],
  server: { port: 5181, strictPort: true },
  build: { outDir: '../../dist/editor', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
}));
