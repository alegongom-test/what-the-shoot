import { loadMap } from '@wts/maps';
import { botProfiles } from '@wts/net';
import type { CharacterSkin } from '@wts/render';
import { Match, prepareMap, Rng, type Player } from '@wts/sim';
import { Game } from '../engine/Game';
import { settings } from '../settings';
import { choose, Operator, rehearse, type Take } from './director';

/** What scripts/film.mjs asks the page for. Every picture of a take goes to the script, one by one. */
export interface FilmOptions {
  map: string;
  seed: number;
  takes: number;
  seconds: number;
  fps: number;
}

const canvas = document.querySelector<HTMLCanvasElement>('#screen')!;

/** Always the same match for the same seed: that's how what will happen is known beforehand. */
function stage(id: string, seed: number) {
  const map = loadMap(id);
  if (!map) throw new Error(`No hay ningún mapa «${id}».`);
  const people = Math.min(map.max, Math.max(6, Math.ceil((map.bots + 1) / 2) * 2));
  const profile = botProfiles(((r) => () => r.next())(new Rng(seed)));
  const cast = Array.from({ length: people }, () => profile());
  return () => {
    const match = new Match(prepareMap(map), { mode: 'tdm', seed });
    const skins = new Map<string, CharacterSkin>();
    cast.forEach(({ name, skin, loadout }, i) => {
      match.add({ id: `bot-${i}`, name, bot: 'hard', loadout: structuredClone(loadout), team: i % 2 ? 'b' : 'a' });
      skins.set(`bot-${i}`, skin);
    });
    // The game needs somebody to look from; nobody else gets to see them.
    const me: Player = match.add({ id: 'me', name: 'Cámara', loadout: { primary: 'rifle', secondary: 'pistol' }, team: 'a' });
    skins.set('me', cast[0]!.skin);
    match.remove('me');
    match.drain();
    return { map, match, me, skins };
  };
}

const send = async (path: string, body: Blob | string) => {
  const r = await fetch(`/shots/${path}`, { method: 'POST', body });
  if (!r.ok) throw new Error(await r.text());
};
const picture = () => new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Sin imagen'))), 'image/jpeg', 0.94));

async function film(o: FilmOptions) {
  settings.quality = 'high';
  const make = stage(o.map, o.seed);
  const plan = make();
  const story = rehearse(plan.match);
  const takes = choose(plan.match, story, o.takes, o.seconds, o.seed);
  if (!takes.length) throw new Error('No ha salido ninguna toma.');
  const { map, match, me, skins } = make();
  let operator: Operator | null = null;
  let done = 0;
  const game = new Game(canvas, {
    map, mode: 'tdm', bots: 0, allies: 0, enemies: 0, level: 'hard', loadout: me.loadout, skin: skins.get('me')!, name: me.name, role: 'any',
    film: { match, me, skins, view: (dt) => operator?.view(done, dt) ?? null },
  });
  await game.load();
  game.hud.paused = false;
  const dt = 1 / o.fps;
  // Of the kills there are, the one that shows the most is the cover.
  const best = [...takes].sort((a, b) => b.score - a.score)[0]!;
  const report: (Take & { n: number })[] = [];
  for (const [i, take] of takes.entries()) {
    // Up to a second before nothing needs to be seen, only to happen; now and then it's drawn so that nothing piles up.
    operator = null;
    for (let n = 0; match.time < take.from - 1.05; n++) {
      game.advance(0.1);
      if (n % 10 === 0) game.draw(0.1);
    }
    operator = new Operator(match, take);
    done = -1;
    while (match.time < take.from) {
      game.advance(dt);
      game.draw(dt);
    }
    await send(`take?n=${i + 1}`, '');
    const frames = Math.round(o.seconds * o.fps);
    const cover = take === best ? Math.round(((take.hit ?? take.from + o.seconds / 2) - take.from - 0.12) * o.fps) : -1;
    for (let n = 0; n < frames; n++) {
      done = n / Math.max(1, frames - 1);
      game.advance(dt);
      game.draw(dt);
      await send(n === cover ? 'frame?cover=1' : 'frame', await picture());
    }
    report.push({ ...take, path: undefined, n: i + 1 });
  }
  const names = new Map(match.players.map((p) => [p.id, p.name]));
  game.dispose();
  return { map: map.name, length: story.length, kills: story.kills.length, takes: report.map((t) => ({ n: t.n, kind: t.kind, from: t.from, who: names.get(t.who ?? '') ?? '', victim: names.get(t.victim ?? '') ?? '' })) };
}

declare global {
  interface Window {
    film: typeof film;
  }
}
window.film = film;
