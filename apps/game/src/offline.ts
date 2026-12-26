import { reactive } from 'vue';

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}
let prompt: InstallPrompt | null = null;

/** Whether the game is saved in this browser, to play without a connection. */
export const offline = reactive({
  state: 'saving' as 'saving' | 'ready' | 'insecure' | 'dev' | 'failed',
  canInstall: false,
});

/** Saves the game (scripts/sw.js). Browsers only allow it over HTTPS or on this same computer. */
export function keepOffline() {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e as InstallPrompt;
    offline.canInstall = true;
  });
  addEventListener('appinstalled', () => (offline.canInstall = false));

  if (import.meta.env.DEV) offline.state = 'dev';
  else if (!isSecureContext) offline.state = 'insecure';
  else if (!('serviceWorker' in navigator)) offline.state = 'failed';
  else {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {
      // Without a connection the copy from another day still works.
      if (!navigator.serviceWorker.controller) offline.state = 'failed';
    });
    void navigator.serviceWorker.ready.then(() => (offline.state = 'ready'));
  }
}

export async function install() {
  offline.canInstall = false;
  await prompt?.prompt();
  prompt = null;
}
