import { PRESETS, randomSkin, type CharacterSkin } from '@wts/render/skin';
import { modsFor, STREAKS, THROWABLES, WEAPONS, type Loadout } from '@wts/sim';

const NAMES = ['Nora', 'Bruno', 'Iker', 'Lola', 'Vega', 'Teo', 'Marga', 'Gael', 'Alma', 'Rufo', 'Inés', 'Saúl', 'Pía', 'Hugo', 'Cloe', 'Dario', 'Olmo', 'Luna', 'Nico', 'Vera', 'Unai', 'Carla', 'Elio', 'Abril', 'Leo', 'Marina', 'Pau', 'Irene'];

export interface BotProfile {
  name: string;
  skin: CharacterSkin;
  loadout: Loadout;
}

/** Name, looks and weapons for each new bot of a match, without repeating names while there are any left. */
export function botProfiles(rnd: () => number = Math.random) {
  const names = NAMES.map((n) => [rnd(), n] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, n]) => n);
  const any = <T>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
  const ids = (slot: 'primary' | 'secondary') => WEAPONS.filter((w) => w.slot === slot && w.class !== 'launcher').map((w) => w.id);
  const [primaries, secondaries] = [ids('primary'), ids('secondary')];
  let i = 0;
  return (dummy = false): BotProfile => {
    const k = i++;
    const [primary, secondary] = [any(primaries), any(secondaries)];
    // Some carry an attachment or two; whatever doesn't fit together is left out by the match.
    const some = (id: string) => modsFor(id).filter(() => rnd() < 0.16).map((m) => m.id);
    return {
      name: dummy ? `Maniquí ${k + 1}` : names[k % names.length]!,
      skin: k % 3 === 2 ? randomSkin(rnd) : structuredClone(PRESETS[(k + 1) % PRESETS.length]!),
      loadout: {
        primary, secondary, mods: { [primary]: some(primary), [secondary]: some(secondary) }, throwable: any(THROWABLES).id,
        // Bots have no use for seeing through walls.
        streaks: ([3, 5, 8] as const).map((l) => any(STREAKS.filter((s) => s.level === l && !['pulse', 'owl'].includes(s.id))).id),
      },
    };
  };
}
