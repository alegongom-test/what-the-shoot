import { defineConfig } from 'vitest/config';

// `npm run gen:hitboxes`: runs the generator with vitest, which already resolves TypeScript.
export default defineConfig({ test: { include: ['scripts/generate.ts'] } });
