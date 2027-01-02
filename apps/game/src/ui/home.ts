import { loadMap, RANDOM_MAP } from '@wts/maps';
import { isTouch } from '@wts/render';
import { modeById } from '@wts/sim';
import { watch } from 'vue';
import { settings } from '../settings';

/** Chooses a map, with as many bots as suit it. */
export function pickMap(id: string) {
  settings.map = id;
  // (By chance, as many as suit most of them.)
  const n = id === RANDOM_MAP ? 7 : loadMap(id)?.bots;
  if (n === undefined) return;
  // A phone draws fewer, but the hunger games and the hunt with five are over before they begin.
  settings.bots = isTouch() ? Math.min(n, modeById(settings.mode).last || modeById(settings.mode).chase ? 11 : 5) : n;
  // Even teams, with the player in the first one.
  settings.enemies = Math.max(1, Math.ceil(settings.bots / 2));
  settings.allies = Math.max(0, settings.bots - settings.enemies);
}

/** Where one was playing before going to a mode with a map of its own. */
let before = '';
/** Some modes have a map made for them: choosing the mode takes one there, and leaving it, back. Another can be chosen afterwards. */
export const followHome = () =>
  watch(
    () => settings.mode,
    (now, was) => {
      const home = modeById(now).home;
      const left = modeById(was).home;
      if (home && settings.map !== home) {
        before = settings.map;
        pickMap(home);
      } else if (!home && left && settings.map === left) pickMap(before || 'warehouse');
    },
  );
