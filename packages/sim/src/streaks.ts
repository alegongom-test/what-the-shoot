/** Rewards for kills in a row: one chosen for each level, kept until it's used. The number only names the level: the kills it takes are in REWARDS. */
export const STREAK_LEVELS = [3, 5, 8] as const;
export type StreakLevel = (typeof STREAK_LEVELS)[number];

/** Kills in a row for each level, lowest first. */
export type StreakCounts = readonly [number, number, number];
/** They depend on how easy kills are. A server may have its own (see server.config.json). */
export const REWARDS = { normal: [3, 5, 8], horde: [15, 25, 40], bosses: [3, 5, 8] } as const satisfies Record<string, StreakCounts>;
export type RewardKind = keyof typeof REWARDS;
export type RewardCounts = Partial<Record<RewardKind, StreakCounts>>;

export interface StreakDef {
  id: string;
  level: StreakLevel;
  name: string;
  description: string;
  /** How long it lasts, seconds. */
  time: number;
  /** It only makes sense with teams. */
  teams?: boolean;
}

/** The order matters: the network sends positions in this list. */
export const STREAKS: StreakDef[] = [
  { id: 'fire', level: 3, name: 'Munición incendiaria', description: 'Tus balas queman durante 3 segundos más.', time: 15 },
  { id: 'poison', level: 3, name: 'Munición venenosa', description: 'Daño lento, y el rival no puede recuperar vida.', time: 15 },
  { id: 'stun', level: 3, name: 'Munición aturdidora', description: 'Frena al rival y le descoloca la vista.', time: 15 },
  { id: 'drone', level: 5, name: 'Dron', description: 'Busca rivales y les dispara. Se puede derribar.', time: 25 },
  { id: 'decoys', level: 5, name: 'Señuelos', description: 'Tres copias tuyas corren y engañan a los rivales.', time: 14 },
  { id: 'pulse', level: 5, name: 'Pulso', description: 'Ves a los rivales a través de las paredes.', time: 6 },
  { id: 'storm', level: 8, name: 'Lluvia de fuego', description: 'Cae por todo el mapa. Bajo techo se está a salvo.', time: 8 },
  { id: 'chaos', level: 8, name: 'Desconcierto', description: 'Los rivales ven a todos iguales y se hacen daño entre ellos. Solo por equipos.', time: 10, teams: true },
  { id: 'moon', level: 8, name: 'Gravedad lunar', description: 'Todos saltan muy alto, pero solo tú y los tuyos apuntáis bien en el aire.', time: 15 },
  { id: 'turbo', level: 3, name: 'Turbo', description: 'Corres un 35 % más rápido y saltas más alto.', time: 14 },
  { id: 'leech', level: 3, name: 'Sanguijuela', description: 'La mitad del daño que haces te cura.', time: 15 },
  { id: 'carom', level: 3, name: 'Carambola', description: 'Cada bala que acierta salta también al rival más cercano.', time: 15 },
  { id: 'cloak', level: 5, name: 'Camuflaje', description: 'Casi invisible, salvo mientras disparas. Los bots y los no muertos te pierden de vista.', time: 14 },
  { id: 'mines', level: 5, name: 'Campo de minas', description: 'Siembra cinco minas a tu alrededor. Saltan cuando pasa un rival.', time: 60 },
  { id: 'wasps', level: 5, name: 'Avispero', description: 'Ocho avispas explosivas salen a por los rivales más cercanos.', time: 6 },
  { id: 'quake', level: 8, name: 'Terremoto', description: 'Una sacudida cada segundo para todo rival que tenga los pies en el suelo. En el aire no se nota.', time: 7 },
  { id: 'gold', level: 8, name: 'Bala de oro', description: 'Cada bala que acierta acaba con quien sea. Los jefes reciben el triple.', time: 10 },
  { id: 'tornado', level: 8, name: 'Tornado', description: 'Persigue a los rivales, los levanta por los aires y los deja caer.', time: 14 },
  { id: 'owl', level: 8, name: 'Ojos de búho', description: 'Tú y los tuyos veis a los rivales a través de las paredes, estén donde estén.', time: 15 },
];
const BY_ID = new Map(STREAKS.map((s) => [s.id, s]));
export const streakById = (id: string) => BY_ID.get(id);
export const DEFAULT_STREAKS = ['fire', 'drone', 'storm'];

/** The reward somebody gets at a level: the chosen one, or the first that can be used here. */
export function streakFor(level: StreakLevel, chosen: readonly string[] | undefined, teams: boolean, locked?: ReadonlySet<string>): StreakDef | null {
  const list = STREAKS.filter((s) => s.level === level && (teams || !s.teams) && !locked?.has(s.id));
  return list.find((s) => (chosen ?? DEFAULT_STREAKS).includes(s.id)) ?? list[0] ?? null;
}

/** Special ammunition: what its hits leave. */
export const AMMO = { fire: { status: 'burn', time: 3 }, poison: { status: 'poison', time: 5 }, stun: { status: 'slow', time: 2 } } as const;
export type Ammo = keyof typeof AMMO;

/** Rewards that change what somebody can do for a while: one at a time. The order matters for the network. */
export const PERKS = ['turbo', 'leech', 'carom', 'cloak', 'gold'] as const;
export type Perk = (typeof PERKS)[number];
export const PERK = { speed: 1.35, jump: 1.18, leech: 0.5, carom: 0.6, hop: 7, /** Metres from which somebody camouflaged is noticed. */ near: 3.5 };
export const MINES = { count: 5, radius: 2.8, damage: 120, reach: 1.15, wait: 0.8 };
export const WASPS = 8;
export const QUAKE = { every: 1, damage: 14, slow: 1.2 };
export const TORNADO = { radius: 2.5, speed: 4.4, damage: 8 };

/** Effects that wear off. Damage per second, and how much speed is left while slowed down. */
export const STATUS = { burn: 9, poison: 6, slow: 0.55 };
export const DECOYS = 3;
export const DRONE = { health: 60, speed: 5, height: 1.7, range: 17, every: 0.3, damage: 9, radius: 0.28 };
