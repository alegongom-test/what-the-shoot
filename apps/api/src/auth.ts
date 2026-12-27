import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import type { Db } from 'mongodb';
import type { ApiConfig } from './config';
import { mailer } from './mail';
import { forget } from './store';

/** Accounts: mail and password, and Google when it's set up. */
export function createAuth(db: Db, config: ApiConfig) {
  const send = mailer(config.mail);
  const { google } = config;
  return betterAuth({
    appName: 'What the Shoot',
    database: mongodbAdapter(db),
    secret: config.secret,
    baseURL: config.url,
    basePath: '/api/auth',
    trustedOrigins: [config.url, ...config.origins],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      // Whoever recovers the password may have lost the account to somebody else.
      revokeSessionsOnPasswordReset: true,
      ...(send
        ? {
            sendResetPassword: async ({ user, url }: { user: { email: string }; url: string }) =>
              send({ to: user.email, subject: 'Cambia tu contraseña de What the Shoot', text: `Abre este enlace para elegir otra contraseña. Vale durante una hora.\n${url}\n\nSi no lo has pedido, no hagas nada.` }),
          }
        : {}),
    },
    socialProviders: google ? { google: { clientId: google.id, clientSecret: google.secret, prompt: 'select_account' as const } } : {},
    // Google can be added to an account from inside it. Not by itself when only the mail matches: whoever
    // signed up with somebody else's would end up sharing their account.
    account: { accountLinking: { enabled: true, trustedProviders: ['google'] } },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    user: { deleteUser: { enabled: true, afterDelete: async (user) => forget(db, user.id) } },
    advanced: { useSecureCookies: config.url.startsWith('https://') },
  });
}
export type Auth = ReturnType<typeof createAuth>;
