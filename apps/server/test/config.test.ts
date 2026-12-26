import { WEAPONS } from '@wts/sim';
import { describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config';

describe('server configuration', () => {
  it('locks what exists and reports the rest', () => {
    const said: string[] = [];
    expect(parseConfig({ locked: ['sniper', 'silencer', 'flash', 'storm', 'sniper', 'nada', 3] }, (t) => said.push(t))).toEqual({ locked: ['sniper', 'silencer', 'flash', 'storm'] });
    expect(said).toHaveLength(2);
    expect(parseConfig(null)).toEqual({ locked: [] });
    expect(parseConfig({ locked: 'sniper' })).toEqual({ locked: [] });
  });
  it('never leaves people without weapons', () => {
    const all = WEAPONS.map((w) => w.id);
    expect(parseConfig({ locked: [...all, 'grip'] })).toEqual({ locked: ['grip'] });
  });
});
