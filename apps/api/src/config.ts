import { readLimits, type Limits } from '@wts/account';

export interface ApiConfig {
  mongo: string;
  db: string;
  /** Signs the sessions. */
  secret: string;
  /** Public address of the game, which this hangs from under /api. */
  url: string;
  /** Other addresses the game may be served from. */
  origins: string[];
  google: { id: string; secret: string } | null;
  /** Shared with the match server: signs the passes and lets it send results. Empty: no online results. */
  serverKey: string;
  /** Lets a scheduled task work out the global figures. */
  cronKey: string;
  limits: Limits;
  /** Minutes the global figures last. */
  every: number;
  /** Where mail goes. 'console': to the log, to try it out. */
  mail: 'none' | 'console';
}

type Env = Record<string, string | undefined>;
export function readApiConfig(env: Env): ApiConfig {
  const need = (k: string) => {
    const v = env[k]?.trim();
    if (!v) throw new Error(`Falta la variable ${k}`);
    return v;
  };
  const [id, secret] = [env.GOOGLE_CLIENT_ID?.trim(), env.GOOGLE_CLIENT_SECRET?.trim()];
  const every = Number(env.STATS_EVERY);
  return {
    mongo: need('MONGODB_URI'),
    db: env.MONGODB_DB?.trim() || 'what_the_shoot',
    secret: need('BETTER_AUTH_SECRET'),
    url: need('BETTER_AUTH_URL').replace(/\/$/, ''),
    origins: (env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    google: id && secret ? { id, secret } : null,
    serverKey: env.WTS_SERVER_KEY?.trim() ?? '',
    cronKey: env.CRON_SECRET?.trim() ?? '',
    limits: readLimits(env.STATS_LIMITS, console.warn),
    every: every > 0 ? every : 15,
    mail: env.WTS_MAIL === 'console' ? 'console' : 'none',
  };
}
