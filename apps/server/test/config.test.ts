import { readFileSync } from 'node:fs';
import { REWARDS, WEAPONS } from '@wts/sim';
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
  it('reads the kills for each reward, and ignores what makes no sense', () => {
    const said: string[] = [];
    const read = (rewards: unknown) => parseConfig({ rewards }, (t) => said.push(t));
    expect(read({ horde: [10, 20, 30] })).toEqual({ locked: [], rewards: { horde: [10, 20, 30] } });
    expect(said).toEqual([]);
    expect(read({ normal: [5, 3, 8], horde: [1, 2], bosses: [0, 1, 2], zombis: [1, 2, 3] })).toEqual({ locked: [], rewards: {} });
    expect(read([3, 5, 8])).toEqual({ locked: [] });
    expect(said).toHaveLength(5);
  });
  it('the file that comes with the game says the usual ones', () => {
    expect(parseConfig(JSON.parse(readFileSync(new URL('../../../server.config.json', import.meta.url), 'utf8'))).rewards).toEqual(REWARDS);
  });
  it('never leaves people without weapons', () => {
    const all = WEAPONS.map((w) => w.id);
    expect(parseConfig({ locked: [...all, 'grip'] })).toEqual({ locked: ['grip'] });
  });
});
