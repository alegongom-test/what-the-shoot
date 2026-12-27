<script setup lang="ts">
import { computed, ref } from 'vue';
import { account, askReset, GUESTS, lookWho, resetPassword, signIn, signUp, withGoogle } from '../account';
import { settings } from '../settings';

/** The first screen: come in, create an account or recover the password. */
const props = defineProps<{ token?: string; note?: string }>();
const emit = defineEmits<{ reset: [] }>();
const view = ref<'in' | 'up' | 'forgot' | 'reset'>(props.token ? 'reset' : 'in');
const email = ref('');
const password = ref('');
const name = ref(settings.playerName === 'Yo' ? '' : settings.playerName);
const error = ref('');
const message = ref(props.note ?? '');
const busy = ref(false);
const title = computed(() => ({ in: 'Iniciar sesión', up: 'Crear cuenta', forgot: 'Recuperar la contraseña', reset: 'Elegir otra contraseña' })[view.value]);

function go(v: typeof view.value) {
  view.value = v;
  error.value = message.value = '';
}
async function attempt(f: () => Promise<unknown>) {
  error.value = message.value = '';
  busy.value = true;
  try {
    await f();
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
  busy.value = false;
}
const send = () =>
  attempt(async () => {
    if (view.value === 'in') return signIn(email.value, password.value);
    if (view.value === 'up') return signUp(name.value, email.value, password.value);
    if (view.value === 'forgot') {
      await askReset(email.value);
      return void (message.value = 'Si hay una cuenta con ese correo, te llegará un enlace para elegir otra contraseña.');
    }
    await resetPassword(props.token!, password.value);
    password.value = '';
    emit('reset');
    go('in');
    message.value = 'Contraseña cambiada. Ya puedes entrar.';
  });
</script>

<template>
  <div class="login">
    <div class="card" data-pad-scope>
      <h1>What the Shoot</h1>
      <p v-if="account.status === 'asking'" class="dim" role="status">Buscando tu sesión…</p>

      <template v-else-if="account.status === 'away'">
        <h2>Sin conexión con las cuentas</h2>
        <p class="dim">No se puede iniciar sesión ni jugar en línea.</p>
        <button class="primary" @click="lookWho()">Reintentar</button>
      </template>

      <form v-else @submit.prevent="send">
        <h2>{{ title }}</h2>
        <p v-if="message" class="note" role="status">{{ message }}</p>
        <label v-if="view === 'up'">Tu nombre en el juego<input v-model="name" required maxlength="16" autocomplete="nickname" /></label>
        <label v-if="view !== 'reset'">Correo<input v-model="email" type="email" required autocomplete="email" /></label>
        <label v-if="view !== 'forgot'">{{ view === 'in' ? 'Contraseña' : 'Contraseña (8 caracteres como mínimo)' }}<input v-model="password" type="password" required :minlength="view === 'in' ? undefined : 8" maxlength="128" :autocomplete="view === 'in' ? 'current-password' : 'new-password'" /></label>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="busy">{{ { in: 'Entrar', up: 'Crear cuenta', forgot: 'Enviar enlace', reset: 'Cambiar contraseña' }[view] }}</button>
        <button v-if="account.info.google && (view === 'in' || view === 'up')" type="button" :disabled="busy" @click="attempt(() => withGoogle())">Entrar con Google</button>
        <div class="links">
          <button v-if="view !== 'in'" type="button" @click="go('in')">Ya tengo cuenta</button>
          <button v-if="view !== 'up'" type="button" @click="go('up')">Crear una cuenta</button>
          <button v-if="view === 'in' && account.info.mail" type="button" @click="go('forgot')">He olvidado mi contraseña</button>
        </div>
      </form>

      <div v-if="GUESTS && account.status !== 'asking'" class="guest">
        <button @click="account.guest = true">Jugar sin iniciar sesión</button>
        <small>Solo contra bots. No se guardan estadísticas ni personajes en tu cuenta.</small>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  overflow-y: auto;
  padding: 16px;
}
.card {
  width: min(400px, 100%);
  display: grid;
  gap: 16px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 24px 26px;
}
h1 {
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
h2 {
  font-size: 18px;
}
form,
label {
  display: grid;
  gap: 12px;
}
label {
  gap: 5px;
}
.primary {
  padding: 11px;
  font-size: 16px;
}
.links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 16px;
}
.links button {
  background: none;
  border: 0;
  padding: 4px 0;
  color: var(--dim);
  text-decoration: underline;
}
.guest {
  display: grid;
  gap: 6px;
  border-top: 1px solid var(--line);
  padding-top: 16px;
}
.dim,
small {
  color: var(--dim);
}
.note {
  color: var(--accent);
}
.error {
  color: #ffb4ad;
}
</style>
