import { BUILTIN_MAPS } from '@wts/maps';
import { prepareMap } from '@wts/sim';
import { describe, expect, it } from 'vitest';
import { scan } from './scan';

/**
 * What's drawn and what one bumps into have to be the same thing, from everywhere one can get to:
 * no floors, walls or ceilings to see or walk through, none that can't be seen, none that flicker.
 */
describe('suelos, techos y muros enteros', () => {
  it.each(BUILTIN_MAPS.map((m) => [m.id, m] as const))('%s', { timeout: 60_000 }, (_id, m) => {
    const prepared = prepareMap(m.build());
    const faults = scan(prepared, 26, Math.max(3, Math.round(prepared.nav.mainNodes.length / 900)));
    // (A ray or two can slip exactly along an edge.)
    expect([...faults].filter(([, f]) => f.n > 2).map(([k, f]) => `${f.n}x ${k}, ${f.at}`)).toEqual([]);
  });
});
