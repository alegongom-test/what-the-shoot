/** Rewards for kills in a row: one chosen for each level, kept until it's used. */
export const STREAK_LEVELS = [3, 5, 8] as const;
export type StreakLevel = (typeof STREAK_LEVELS)[number];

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

/** Effects that wear off. Damage per second, and how much speed is left while slowed down. */
export const STATUS = { burn: 9, poison: 6, slow: 0.55 };
export const DRONE = { health: 60, speed: 5, height: 1.7, range: 17, every: 0.3, damage: 9, radius: 0.28 };
