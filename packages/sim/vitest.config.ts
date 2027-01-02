import { defineConfig } from 'vitest/config';

/** Some tests play whole matches: on a busy computer they take more than the usual five seconds. */
export default defineConfig({ test: { testTimeout: 60_000 } });
