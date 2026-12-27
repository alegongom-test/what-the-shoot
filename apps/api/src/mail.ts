import type { ApiConfig } from './config';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}
export type SendMail = (m: Mail) => Promise<void>;

/** The only place that knows how mail is sent: a real service goes here, as another kind of `mail`. */
export function mailer(kind: ApiConfig['mail']): SendMail | null {
  if (kind === 'none') return null;
  return async (m) => console.log(`\n  Correo para ${m.to}: ${m.subject}\n  ${m.text.replaceAll('\n', '\n  ')}\n`);
}
