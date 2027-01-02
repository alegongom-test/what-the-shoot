import type { Learned, Profile } from '@wts/account';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAPTERS } from '../src/course/chapters';

const kept = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), key: () => null, length: 0 });
vi.stubGlobal('addEventListener', () => {});
vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
const sent: Learned[] = [];
let current: Profile;
vi.stubGlobal('fetch', async (_: string, o: { body: string }) => {
  sent.push(JSON.parse(o.body) as Learned);
  current = { ...current, course: sent.at(-1)! };
  return { ok: true, status: 200, headers: new Headers({ 'content-type': 'application/json' }), json: async () => current };
});
const settle = () => new Promise((r) => setTimeout(r, 5));

/** As when the page is opened. */
async function open() {
  vi.resetModules();
  const { account } = await import('../src/account');
  const progress = await import('../src/course/progress');
  const enter = (id: string, course?: Learned | null) => {
    current = { id, name: id, email: '', skins: [], active: 0, password: true, ...(course === undefined ? {} : { course }) };
    account.profile = current;
    account.status = 'in';
  };
  const out = () => Object.assign(account, { profile: null, status: 'out' });
  return { ...progress, enter, out };
}
beforeEach(() => {
  kept.clear();
  sent.length = 0;
});
const basics = CHAPTERS.filter((c) => c.part === CHAPTERS[0]!.part);

describe('progress of the tutorial', () => {
  it('starts by itself for a new account, until the basics are done or it is left', async () => {
    const p = await open();
    expect(p.begins()).toBe(false);
    p.enter('ana', { done: [], out: false });
    expect(p.begins()).toBe(true);
    for (const c of basics) p.learned(c);
    await settle();
    expect(p.begins()).toBe(false);
    expect(sent.at(-1)).toEqual({ done: basics.map((c) => c.id), out: true });
    expect(p.left.value[0]!.id).toBe(CHAPTERS[basics.length]!.id);
    // On another computer.
    kept.clear();
    const q = await open();
    q.enter('ana', sent.at(-1)!);
    expect([q.begins(), q.course.done.length]).toEqual([false, basics.length]);
    q.out();
    q.enter('leo', { done: [], out: false });
    expect([q.begins(), q.course.done.length]).toEqual([true, 0]);
    q.leaveCourse();
    expect(q.begins()).toBe(false);
  });
  it('is not for accounts from before, for guests or with an older service, but it can be done', async () => {
    const p = await open();
    p.learned(CHAPTERS[0]!);
    p.enter('old', null);
    expect(p.begins()).toBe(false);
    // What was learnt without an account goes with it.
    expect(p.isDone(CHAPTERS[0]!)).toBe(true);
    p.out();
    expect(p.isDone(CHAPTERS[0]!)).toBe(false);
    p.enter('away');
    expect(p.begins()).toBe(false);
    sent.length = 0;
    p.learned(CHAPTERS[1]!);
    await settle();
    expect(sent).toEqual([]);
    const q = await open();
    q.enter('away', { done: [], out: false });
    await settle();
    expect(sent.at(-1)!.done).toContain(CHAPTERS[1]!.id);
  });
  it('goes on with the next one left', async () => {
    const p = await open();
    expect(p.after(p.left.value[0]!)?.id).toBe(CHAPTERS[1]!.id);
    for (const c of CHAPTERS.slice(1)) p.learned(c);
    expect(p.after(CHAPTERS[3]!)?.id).toBe(CHAPTERS[0]!.id);
    p.learned(CHAPTERS[0]!);
    expect(p.after(CHAPTERS[3]!)).toBeUndefined();
  });
});
