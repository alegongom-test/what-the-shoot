import type { Learned } from '@wts/account';
import { computed, reactive, watch } from 'vue';
import { account, ACCOUNTS, keepCourse } from '../account';
import { CHAPTERS } from './chapters';
import type { Chapter } from './course';

/**
 * How far the player has got in the tutorial. It's kept in the browser, for each account apart, and
 * in the account when there's one: so it works without connection and follows the player elsewhere.
 */
const KEY = 'wts:course';
type Kept = Record<string, Learned & { quiet?: boolean }>;
function read(): Kept {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Kept | null;
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
}
export const course = reactive({ done: [] as string[], out: false, /** No reminder in the menu. */ quiet: false });
/** Without an account, or while it isn't known whose it is. */
const GUEST = '';
const who = () => account.profile?.id ?? GUEST;

function write() {
  const all = read();
  all[who()] = { done: [...course.done], out: course.out, quiet: course.quiet };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Private windows, or no room left.
  }
}
function keep() {
  write();
  // (If it doesn't get there, what's here is added the next time.)
  void keepCourse({ done: [...course.done], out: course.out }).catch(() => {});
}

/** Somebody comes in: what this browser knew and what the account says, together. */
function open() {
  const all = read();
  const list = (l: Learned | null | undefined) => (Array.isArray(l?.done) ? l.done.filter((x) => typeof x === 'string') : []);
  const mine = all[who()];
  const theirs = account.profile?.course;
  // What one learnt before having an account goes with the first one that comes in.
  const before = who() === GUEST ? [] : list(all[GUEST]);
  course.done = [...new Set([...list(theirs), ...list(mine), ...before])];
  course.out = !!theirs?.out || !!mine?.out;
  course.quiet = !!mine?.quiet;
  if (before.length) {
    delete all[GUEST];
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
      // As above.
    }
  }
  if (theirs && (course.done.length > list(theirs).length || course.out !== theirs.out)) queueMicrotask(keep);
}
// (At once: whoever looks at it right after somebody comes in has to find theirs.)
watch(() => account.profile?.id, open, { immediate: true, flush: 'sync' });

export const isDone = (c: Chapter) => course.done.includes(c.id);
/** What's left, in order. */
export const left = computed(() => CHAPTERS.filter((c) => !isDone(c)));
/** The one that follows another: the next that isn't done or, after the last, whichever is left. */
export const after = (c: Chapter): Chapter | undefined => CHAPTERS.slice(CHAPTERS.indexOf(c) + 1).find((x) => !isDone(x)) ?? left.value.find((x) => x !== c);

/** A new account: the tutorial starts by itself, until it's left or the basics are done. */
export const begins = () => ACCOUNTS && account.status === 'in' && !!account.profile?.course && !course.out && left.value.length > 0;

export function learned(c: Chapter) {
  if (!isDone(c)) course.done.push(c.id);
  if (CHAPTERS.filter((x) => x.part === CHAPTERS[0]!.part).every(isDone)) course.out = true;
  keep();
}
export function leaveCourse() {
  if (course.out) return;
  course.out = true;
  keep();
}
export function hushCourse() {
  course.quiet = true;
  write();
}
