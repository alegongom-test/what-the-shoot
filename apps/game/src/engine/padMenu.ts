import { settings } from '../settings';
import { device, leavePad, usePad } from './device';
import { currentPad, padsAllowed, sticks } from './gamepad';
import { menuKeys, nextBox, Presses, type Box, type Dir, type MenuKey } from './padInput';

/**
 * The menus with the pad: the stick or the D-pad moves the focus, A presses and B goes back.
 * It works on any screen without it knowing. A few marks help:
 * - `data-pad-scope`: something on top of the rest; the focus stays inside. With the value `go`, A presses its main button without choosing it first.
 * - `data-pad-back` and `data-pad-menu`: what B and the pause button press.
 */
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled):not([type=file]), select:not(:disabled)';
const FIRST_REPEAT = 0.38;
const REPEAT = 0.11;

const shown = (e: Element) => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length > 0;
const all = (root: Element, q: string) => [...root.querySelectorAll<HTMLElement>(q)].filter(shown);
/** What scrolls up and down around something. */
function scroller(e: Element | null): Element | null {
  for (let p = e; p; p = p.parentElement) if (p.scrollHeight > p.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  return null;
}

export function startPadMenu(): () => void {
  const presses = new Presses();
  /** Where the focus was on each screen, to come back to it. */
  const places = new WeakMap<Element, HTMLElement>();
  let scope: Element | null = null;
  let box: Box | null = null;
  let held: { key: Dir; left: number } | null = null;
  let last = performance.now();
  let raf = 0;

  const focus = (e: HTMLElement | undefined) => {
    if (!e) return;
    e.focus({ preventScroll: true });
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    box = e.getBoundingClientRect();
    if (scope) places.set(scope, e);
  };
  const main = () => all(scope!, '.primary:not(:disabled)').at(-1) ?? all(scope!, FOCUSABLE)[0];
  const current = () => {
    const e = document.activeElement as HTMLElement | null;
    return e && e !== document.body && scope!.contains(e) && e.matches(FOCUSABLE) && shown(e) ? e : null;
  };
  /** The focus is lost when what had it goes away: whatever is closest to that place takes it. */
  const recover = () => {
    const from = box;
    if (!from) return focus(main());
    const d = (b: Box) => Math.hypot(b.left - from.left, b.top - from.top);
    focus(all(scope!, FOCUSABLE).sort((a, b) => d(a.getBoundingClientRect()) - d(b.getBoundingClientRect()))[0]);
  };

  function go(dir: Dir) {
    const e = current();
    if (!e) return recover();
    if (dir === 'left' || dir === 'right') {
      const up = dir === 'right';
      if (e instanceof HTMLInputElement && e.type === 'range') {
        if (up) e.stepUp();
        else e.stepDown();
        e.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      if (e instanceof HTMLSelectElement) {
        const i = e.selectedIndex + (up ? 1 : -1);
        if (i < 0 || i >= e.options.length) return;
        e.selectedIndex = i;
        e.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
    }
    const from = e.getBoundingClientRect();
    const list = all(scope!, FOCUSABLE).filter((x) => x !== e);
    // What's in the same list first, even if it's out of sight; then, the rest of the screen.
    const own = scroller(e);
    for (const group of [list.filter((x) => scroller(x) === own), list]) {
      const i = nextBox(from, group.map((x) => x.getBoundingClientRect()), dir);
      if (i >= 0) return focus(group[i]);
    }
  }

  function press(k: MenuKey) {
    if (k === 'ok') {
      const e = current();
      if (e) e.click();
      else if (scope!.getAttribute('data-pad-scope') === 'go') all(scope!, '.primary:not(:disabled)')[0]?.click();
      else recover();
    } else if (k === 'back') all(scope!, '[data-pad-back]').at(-1)?.click();
    else if (k === 'menu') all(scope!, '[data-pad-menu]').at(-1)?.click();
    else go(k);
  }

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const p = device.playing ? null : currentPad();
    if (!p || device.busy) {
      presses.reset();
      held = null;
      return;
    }
    const keys = menuKeys(p, settings.pad);
    const top = all(document.body, '[data-pad-scope]').at(-1) ?? document.body;
    if (top !== scope) {
      // Whatever opened or closed this screen mustn't press something in it too.
      presses.reset();
      held = null;
      scope = top;
      box = null;
      if (device.pad && !current()) {
        const was = places.get(top);
        focus(was?.isConnected ? was : top.getAttribute('data-pad-scope') === 'go' ? undefined : main());
      }
    }
    const fresh = presses.poll(keys, true) as MenuKey[];
    if (fresh.length) {
      const first = !device.pad;
      usePad(p);
      // The first press only shows where the focus is.
      if (first && !current()) recover();
      else fresh.forEach(press);
      const dir = fresh.find((k): k is Dir => k === 'up' || k === 'down' || k === 'left' || k === 'right');
      if (dir) held = { key: dir, left: FIRST_REPEAT };
    } else if (held) {
      if (!keys.includes(held.key)) held = null;
      else if ((held.left -= dt) <= 0) {
        held.left = REPEAT;
        go(held.key);
      }
    }
    if (!device.pad) return;
    // The other stick scrolls.
    const { y } = sticks(p, settings.pad).look;
    if (Math.abs(y) > 0.15) (scroller(current()) ?? all(scope, '*').find((e) => scroller(e) === e))?.scrollBy(0, y * 900 * dt);
  };

  // Anything else that's used takes over.
  const off = new AbortController();
  for (const type of ['keydown', 'pointerdown'] as const) addEventListener(type, (e) => e.isTrusted && leavePad(), { capture: true, signal: off.signal });
  if (padsAllowed()) raf = requestAnimationFrame(frame);
  return () => {
    off.abort();
    cancelAnimationFrame(raf);
  };
}
