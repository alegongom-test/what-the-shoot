import type { Team } from '@wts/maps';
import type { Match, Player } from './match';
import { REWARDS, type RewardCounts, type RewardKind, type StreakCounts } from './streaks';
import { CRAZY_LADDER } from './crazy';
import { LADDER, weaponById } from './weapons';

/**
 * Game modes. A mode is data plus a few hooks the match calls; adding one means adding an entry
 * here. Hooks change scores through the match, which handles everything else.
 */
export type ModeId = 'ffa' | 'tdm' | 'gungame' | 'madgame' | 'zone' | 'practice' | 'horde' | 'bosses' | 'props' | 'arena' | 'chase';

export interface ModeDef {
  id: ModeId;
  name: string;
  description: string;
  teams: boolean;
  /** Everybody together, against the undead (see Horde), and how many people fit. */
  coop?: boolean;
  max?: number;
  /** Another way of playing that mode: in the menu they go together, each with its short name. */
  of?: ModeId;
  short?: string;
  /** A place to try everything: whatever the shop of any mode has is free, and the undead come when they're called. */
  lab?: boolean;
  /** Nothing but bosses, round after round. */
  bosses?: boolean;
  /** Some hide in the shape of an object and the rest look for them (see Hunt). */
  hide?: boolean;
  /** One life each, found weapons and a ring that closes: the last one standing wins (see Arena). */
  last?: boolean;
  /** Two, in a helicopter and a 4x4, after the rest (see Chase). */
  chase?: boolean;
  /** Which kills in a row earn rewards, if not the usual ones. */
  rewards?: RewardKind;
  /** Points to win, and match length in seconds (0: no limit). */
  scoreLimit: number;
  timeLimit: number;
  /** Everybody uses their own loadout, the mode hands out the weapons, they're bought, or they're found. */
  loadout: 'free' | 'ladder' | 'shop' | 'found' | 'kit';
  /** The map made for it. */
  home?: string;
  /** Which ones the mode hands out, in order. */
  ladder?: readonly string[];
  pickups: boolean;
  /** Magazines never run dry of reserve ammo. */
  infiniteAmmo?: boolean;
  onKill?(m: Match, killer: Player | null, victim: Player, weapon: string): void;
  tick?(m: Match, dt: number): void;
}

const ZONE_ROTATION = 60;

/** A kill with the weapon of the moment gives the next one. A stray grenade or an earlier rocket don't count. */
const climb = (ladder: readonly string[]): ModeDef['onKill'] => (m, k, v, weapon) => {
  const now = k && ladder[k.score];
  if (k && now && k !== v && (weapon === now || weaponById(now).crazy?.counts?.includes(weapon))) {
    k.score++;
    if (k.score < ladder.length) m.give(k, [ladder[k.score]!]);
  } else if (k === v && v.score > 0) v.score--;
};

export const MODES: ModeDef[] = [
  {
    id: 'ffa',
    name: 'Todos contra todos',
    description: 'Cada uno por su cuenta. Gana quien llegue antes a 20 bajas.',
    teams: false,
    scoreLimit: 20,
    timeLimit: 600,
    loadout: 'free',
    pickups: true,
    onKill: (_m, k, v) => {
      if (k && k !== v) k.score++;
      else v.score--;
    },
  },
  {
    id: 'tdm',
    name: 'Duelo por equipos',
    description: 'Azules contra rojos. El primer equipo en sumar 40 bajas gana.',
    teams: true,
    scoreLimit: 40,
    timeLimit: 600,
    loadout: 'free',
    pickups: true,
    onKill: (m, k, v) => {
      if (k && k !== v) {
        k.score++;
        if (k.team) m.teamScore[k.team]++;
      } else v.score--;
    },
  },
  {
    id: 'gungame',
    name: 'Carrera de armas',
    short: 'Clásica',
    description: `Cada baja te da el arma siguiente. Consigue una baja con las ${LADDER.length} para ganar.`,
    teams: false,
    scoreLimit: LADDER.length,
    timeLimit: 600,
    loadout: 'ladder',
    pickups: false,
    infiniteAmmo: true,
    ladder: LADDER,
    onKill: climb(LADDER),
  },
  {
    id: 'madgame',
    name: 'Carrera loca',
    short: 'Armas locas',
    of: 'gungame',
    description: `La carrera de armas, pero con las ${CRAZY_LADDER.length} armas locas: congela, haz bailar, pesca, encoge y tira pianos. Gana quien consiga una baja con cada una.`,
    teams: false,
    scoreLimit: CRAZY_LADDER.length,
    timeLimit: 600,
    loadout: 'ladder',
    pickups: false,
    infiniteAmmo: true,
    ladder: CRAZY_LADDER,
    onKill: climb(CRAZY_LADDER),
  },
  {
    id: 'zone',
    name: 'Zona caliente',
    description: 'Dos equipos y una zona que cambia de sitio. Un punto por segundo si solo está tu equipo.',
    teams: true,
    scoreLimit: 100,
    timeLimit: 600,
    loadout: 'free',
    pickups: true,
    onKill: (_m, k, v) => {
      if (k && k !== v) k.score++;
    },
    tick: (m, dt) => {
      const z = m.zone;
      if (!z) return;
      z.left -= dt;
      if (z.left <= 0 && m.zoneCount > 1) m.nextZone(ZONE_ROTATION);
      const inside = { a: 0, b: 0 };
      for (const p of m.players) {
        if (!p.alive || !p.team || p.decoyOf || Math.abs(p.y - z.y) > 1.5 || Math.hypot(p.x - z.x, p.z - z.z) > z.r) continue;
        inside[p.team]++;
      }
      const owner: Team | null = inside.a && !inside.b ? 'a' : inside.b && !inside.a ? 'b' : null;
      z.contested = inside.a > 0 && inside.b > 0;
      if (owner !== z.owner) {
        z.owner = owner;
        z.acc = 0;
      }
      if (!owner) return;
      z.acc += dt;
      while (z.acc >= 1) {
        z.acc -= 1;
        m.teamScore[owner]++;
      }
    },
  },
  {
    id: 'horde',
    name: 'No muertos',
    short: 'Rondas',
    description: 'Hasta 10 personas contra rondas cada vez más duras, con un jefe cada 5. Con los puntos se compran armas.',
    teams: false,
    coop: true,
    max: 10,
    rewards: 'horde',
    scoreLimit: 0,
    timeLimit: 0,
    loadout: 'shop',
    pickups: true,
  },
  {
    id: 'bosses',
    name: 'Solo jefes',
    short: 'Solo jefes',
    of: 'horde',
    description: 'No muertos sin relleno: todas las rondas son de jefes, cada vez más y más duros. Se empieza con puntos para comprar un arma.',
    teams: false,
    coop: true,
    bosses: true,
    max: 10,
    rewards: 'bosses',
    scoreLimit: 0,
    timeLimit: 0,
    loadout: 'shop',
    pickups: true,
  },
  {
    id: 'props',
    name: 'Objetos',
    description: 'Copia un objeto del mapa y escóndete cinco minutos, o encuentra a los demás sin malgastar balas: cada fallo quita vida.',
    teams: false,
    hide: true,
    scoreLimit: 0,
    timeLimit: 0,
    loadout: 'free',
    pickups: true,
    infiniteAmmo: true,
  },
  {
    id: 'arena',
    name: 'Juegos del hambre',
    description: 'Una vida y una pistola. Tienes 10 segundos para coger el arma del centro, igual para todos. Después, busca cofres y no te quedes fuera de la zona cuando se cierre. Gana el último en pie.',
    teams: false,
    last: true,
    max: 16,
    home: 'arena',
    scoreLimit: 0,
    timeLimit: 0,
    loadout: 'found',
    pickups: false,
    onKill: (_m, k, v) => {
      if (k && k !== v) k.score++;
    },
  },
  {
    id: 'chase',
    name: 'Caza del humano',
    description: 'Dos cazadores, en helicóptero y en todoterreno, contra los que van a pie con tres misiles de cada. Una vida y una zona que cambia de sitio. Si alguien aguanta diez minutos, ganan los de a pie.',
    teams: false,
    chase: true,
    max: 12,
    home: 'valley',
    scoreLimit: 0,
    timeLimit: 0,
    loadout: 'kit',
    pickups: false,
    onKill: (_m, k, v) => {
      if (k && k !== v) k.score += v.team === 'a' ? 3 : 2;
    },
  },
  {
    id: 'practice',
    name: 'Práctica',
    description: 'Sin límite de tiempo ni de munición. Prueba gratis cualquier arma, también las locas, recompensas, mejoras y torretas, contra maniquíes o contra los no muertos que elijas.',
    teams: false,
    lab: true,
    scoreLimit: 0,
    timeLimit: 0,
    loadout: 'free',
    pickups: true,
    infiniteAmmo: true,
    onKill: (_m, k, v) => {
      if (k && k !== v) k.score++;
    },
  },
];

/** Kills in a row that earn each reward in a mode. `own`: what a server has set. */
export const rewardsOf = (mode: ModeDef, own?: RewardCounts): StreakCounts => own?.[mode.rewards ?? 'normal'] ?? REWARDS[mode.rewards ?? 'normal'];

export const modeById = (id: ModeId): ModeDef => MODES.find((m) => m.id === id)!;
export const ZONE_TIME = ZONE_ROTATION;
