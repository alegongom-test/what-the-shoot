<script setup lang="ts">
import { describeRules, modeById } from '@wts/sim';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { account } from '../account';
import { link } from '../engine/link';
import { settings } from '../settings';
import Choice from './Choice.vue';

/** Create a match with what's chosen in the menu, or join somebody else's. */
defineProps<{ map: string }>();
const PEOPLE = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: String(i + 1) }));
/** What to do about those who aren't ready. */
const WAITS = [0, 30, 60, 90, 120, 180, 300].map((n) => ({ id: n, name: n ? `Empezar a los ${n} s` : 'Esperar a todos' }));
const code = ref('');
const s = link.state;
const mode = computed(() => modeById(settings.mode));
const rules = computed(() => describeRules(settings.rules, mode.value));
let timer = 0;

const attempt = (what: Promise<void>) => what.catch(() => {});
onMounted(async () => {
  await attempt(link.connect());
  const ask = () => link.send({ t: 'rooms' });
  ask();
  timer = window.setInterval(ask, 2500);
});
onBeforeUnmount(() => clearInterval(timer));
</script>

<template>
  <div class="online">
    <label v-if="account.status !== 'in'" class="name">Tu nombre<input v-model="settings.playerName" maxlength="16" /></label>
    <p v-if="s.error" class="error" role="alert">{{ s.error }} <button v-if="s.status === 'off'" @click="attempt(link.connect())">Reintentar</button></p>
    <p v-else-if="s.status !== 'on'" class="dim" role="status">Conectando…</p>

    <section>
      <h3>Crear una partida</h3>
      <p><b>{{ mode.name }}</b> en {{ map }}. <span class="dim">Cambia el modo, el mapa y los bots en el menú. {{ mode.coop ? 'Hasta 10 personas.' : '' }} Cada persona que entra ocupa el sitio de un bot.</span></p>
      <p v-if="rules.length" class="rules">Con modificadores: {{ rules.join(' · ') }}</p>
      <label v-if="mode.teams" class="check"><input v-model="settings.coop" type="checkbox" /> Todos en el mismo equipo, contra los bots</label>
      <div class="who">
        <span class="seg" role="group" aria-label="Quién puede entrar">
          <button :class="{ on: settings.open }" :aria-pressed="settings.open" @click="settings.open = true">Pública</button>
          <button :class="{ on: !settings.open }" :aria-pressed="!settings.open" @click="settings.open = false">Privada</button>
        </span>
        <span class="dim">{{ settings.open ? 'Sale en la lista y puede entrar cualquiera.' : 'No sale en la lista: solo se entra con el código o el enlace.' }}</span>
      </div>
      <div class="min">Personas para empezar<Choice v-model="settings.min" label="Personas para empezar" :options="PEOPLE" /></div>
      <div class="min">Si falta alguien por confirmar<Choice v-model="settings.wait" label="Si falta alguien por confirmar" :options="WAITS" /></div>
      <p class="dim">Con todos listos, empieza en 10 segundos.{{ settings.wait ? ' Quien no esté listo a tiempo puede entrar después.' : '' }} Los modificadores se cambian en el menú o desde la sala.</p>
      <button class="primary" :disabled="s.status !== 'on' || !!s.busy" @click="attempt(link.create())">{{ s.busy === 'create' ? 'Creando…' : 'Crear partida' }}</button>
    </section>

    <section>
      <h3>Entrar en una partida</h3>
      <form class="row" @submit.prevent="code.trim() && attempt(link.join(code))">
        <input v-model="code" class="code" maxlength="4" placeholder="Código" aria-label="Código de la partida" autocomplete="off" autocapitalize="characters" spellcheck="false" />
        <button :disabled="s.status !== 'on' || !!s.busy || code.trim().length < 4">Entrar</button>
      </form>
      <ul v-if="s.rooms.length">
        <li v-for="r in s.rooms" :key="r.code">
          <span><b>{{ r.map }}</b><small>{{ modeById(r.mode).name }} · {{ r.people }} {{ r.people === 1 ? 'persona' : 'personas' }} · {{ r.waiting ? 'esperando' : 'en juego' }}</small><small v-if="r.rules?.length" class="rules">Con modificadores: {{ r.rules.join(' · ') }}</small></span>
          <button :disabled="!!s.busy" @click="attempt(link.join(r.code))">Entrar</button>
        </li>
      </ul>
      <p v-else-if="s.status === 'on'" class="dim">Ahora mismo no hay partidas públicas.</p>
    </section>
  </div>
</template>

<style scoped>
.online {
  display: grid;
  gap: 20px;
}
section {
  display: grid;
  gap: 10px;
  justify-items: start;
}
h3 {
  margin: 0;
}
.name {
  display: grid;
  gap: 4px;
  max-width: 240px;
  color: var(--dim);
}
.name input {
  color: var(--text);
}
.who {
  display: grid;
  gap: 6px;
  justify-items: start;
}
.min {
  display: flex;
  align-items: center;
  gap: 10px;
}
.dim,
small {
  color: var(--dim);
}
.code {
  width: 110px;
  text-transform: uppercase;
  letter-spacing: 0.12em;
  font-weight: 650;
}
.code::placeholder {
  text-transform: none;
  letter-spacing: 0;
  font-weight: 400;
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
  width: 100%;
}
li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 8px 0;
  border-top: 1px solid var(--line);
}
li small {
  display: block;
}
small.rules,
.rules {
  color: var(--accent);
}
.error {
  color: #ffb4ad;
}
</style>
