import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { computeHitboxes, formatHitboxes } from './hitboxes';

it('writes src/hitboxes.json', () => {
  writeFileSync(new URL('../src/hitboxes.json', import.meta.url), formatHitboxes(computeHitboxes()));
});
