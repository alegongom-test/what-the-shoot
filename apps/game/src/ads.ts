import { reactive } from 'vue';

/**
 * Adverts somebody chooses to watch in exchange for something. The rest of the game only knows
 * `watchAd()`. VITE_WTS_ADS says where they come from: 'test' (a pretend one, ours), 'ca-pub-…'
 * (Google's for web games: https://developers.google.com/ad-placement) or nothing: there are none.
 * Nothing of Google's is loaded until somebody may ask for one.
 */
const env = import.meta.env as Record<string, string | boolean | undefined>;
const SOURCE = String(env.VITE_WTS_ADS ?? '').trim() || (import.meta.env.DEV ? 'test' : '');
const GOOGLE = /^ca-pub-\d+$/.test(SOURCE);
export const ADS = GOOGLE || SOURCE === 'test';

/** 'none': there wasn't any to show, which is nobody's fault. */
export type Watched = 'seen' | 'closed' | 'none';

// ---------- ours, to try it ----------
const SECONDS = 10;
export const sample = reactive({ on: false, left: 0 });
let end: (w: Watched) => void = () => {};
function pretend(): Promise<Watched> {
  Object.assign(sample, { on: true, left: SECONDS });
  return new Promise((resolve) => {
    const timer = setInterval(() => (sample.left = Math.max(0, sample.left - 1)), 1000);
    end = (w) => {
      clearInterval(timer);
      sample.on = false;
      resolve(w);
    };
  });
}
/** Only watching it whole counts. */
export const closeSample = () => end(sample.left ? 'closed' : 'seen');

// ---------- Google's ----------
interface Placement {
  type: 'reward';
  name: string;
  beforeAd(): void;
  afterAd(): void;
  beforeReward(show: () => void): void;
  adDismissed(): void;
  adViewed(): void;
  adBreakDone(info: { breakStatus: string }): void;
}
type Queue = { push(o: Placement | { preloadAdBreaks: 'on'; sound: 'on' | 'off' }): void };
const queue = () => ((window as unknown as { adsbygoogle: Queue }).adsbygoogle ??= [] as unknown as Queue);
let loaded: Promise<boolean> | null = null;
function load(): Promise<boolean> {
  return (loaded ??= new Promise((resolve) => {
    const s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    if (env.VITE_WTS_ADS_TEST === 'on') s.dataset.adbreakTest = 'on';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${SOURCE}`;
    s.onload = () => resolve(true);
    // Without a connection, or with something that blocks adverts.
    s.onerror = () => {
      loaded = null;
      resolve(false);
    };
    queue().push({ preloadAdBreaks: 'on', sound: 'on' });
    document.head.append(s);
  }));
}
function google(quiet: (on: boolean) => void): Promise<Watched> {
  return new Promise((resolve) => {
    let seen = false;
    // Not even an answer: it's as if there were none.
    const slow = setTimeout(() => resolve('none'), 6000);
    queue().push({
      type: 'reward',
      name: 'arma-inicial',
      // Whoever gets here has already asked for it with a button that says so.
      beforeReward: (show) => show(),
      beforeAd: () => {
        clearTimeout(slow);
        quiet(true);
      },
      afterAd: () => quiet(false),
      adDismissed: () => {},
      adViewed: () => (seen = true),
      adBreakDone: ({ breakStatus }) => {
        clearTimeout(slow);
        resolve(seen || breakStatus === 'viewed' ? 'seen' : breakStatus === 'dismissed' ? 'closed' : 'none');
      },
    });
  });
}

/** Gets one ready, so that there's no wait on asking for it. */
export const prepareAd = () => void (GOOGLE && load());
/** Shows one. Call it straight from a click. `quiet`: silences the game meanwhile. */
export async function watchAd(quiet: (on: boolean) => void): Promise<Watched> {
  if (!ADS) return 'none';
  if (GOOGLE) return (await Promise.race([load(), new Promise<boolean>((r) => setTimeout(() => r(false), 6000))])) ? google(quiet) : 'none';
  quiet(true);
  const w = await pretend();
  quiet(false);
  return w;
}
