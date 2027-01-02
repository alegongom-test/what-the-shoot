<script setup lang="ts">
import { listMaps } from '@wts/maps';
import { TEAM_COLORS } from '@wts/render';
import { MODES } from '@wts/sim';
import { computed, onBeforeUnmount, ref } from 'vue';
import { link } from '../engine/link';
import { settings } from '../settings';
import BotsPicker from './BotsPicker.vue';
import RulesPicker from './RulesPicker.vue';
import Choice from './Choice.vue';
import { followHome } from './home';
import { PARTS } from './parts';
import MapPicker from './MapPicker.vue';
import WaitStatus from './WaitStatus.vue';

/** The room, from inside a match: the code to invite people, who's here, and the next match. */
const s = link.state;
const host = computed(() => s.host === s.id);
const me = computed(() => s.people.find((p) => p.id === s.id));
/** Hunt of the humans: what one asks to be, and what the rest have. It's remembered for the next room. */
const part = computed({ get: () => s.wait?.people.find((p) => p.id === s.id)?.role ?? 'any', set: (id) => ask(id) });
const wish = (id: string) => PARTS.find((p) => p.id === s.wait?.people.find((q) => q.id === id)?.role)?.name;
function ask(id: (typeof PARTS)[number]['id']) {
  settings.part = id;
  link.send({ t: 'role', role: id === 'any' ? null : id });
}
const url = computed(() => `${location.origin}${location.pathname}?room=${s.code}`);
const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
const copied = ref(false);
const field = ref<HTMLInputElement>();
const changing = ref(false);
followHome();
const maps = listMaps();
const PEOPLE = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: String(i + 1) }));
const WAITS = [0, 30, 60, 90, 120, 180, 300].map((n) => ({ id: n, name: n ? `Empezar a los ${n} s` : 'Esperar a todos' }));

async function copy() {
  try {
    await navigator.clipboard.writeText(url.value);
  } catch {
    // Without https there's no clipboard: select it and use the old way.
    field.value?.select();
    document.execCommand('copy');
  }
  copied.value = true;
  setTimeout(() => (copied.value = false), 1800);
}

const now = ref(performance.now());
const timer = setInterval(() => (now.value = performance.now()), 250);
onBeforeUnmount(() => clearInterval(timer));
const readyIds = computed(() => new Set(s.wait?.people.filter((p) => p.ready).map((p) => p.id)));
/** One request at a time, and none once the room is already on its way back. */
const sent = computed(() => !!s.busy || left.value === 0);
const left = computed(() => (s.nextAt ? Math.max(0, Math.ceil((s.nextAt - now.value) / 1000)) : null));
</script>

<template>
  <section class="room">
    <div class="head">
      <p>Partida <b class="code">{{ s.code }}</b> <small>{{ s.open ? 'pública' : 'privada: solo con el código o el enlace' }}</small></p>
      <small>{{ s.ping }} ms</small>
    </div>
    <div class="row">
      <input ref="field" class="link" readonly :value="url" aria-label="Enlace para invitar" @focus="field?.select()" />
      <button @click="copy">{{ copied ? 'Copiado' : 'Copiar enlace' }}</button>
    </div>
    <p v-if="local" class="dim">Este enlace solo funciona en este ordenador. Para invitar a alguien de tu red, abre el juego con la dirección de red que muestra la consola.</p>
    <ul class="row">
      <li v-for="p in s.people" :key="p.id" :style="p.team ? { borderColor: TEAM_COLORS[p.team] } : {}">{{ p.name }}<small v-if="p.id === s.host"> · anfitrión</small><small v-if="s.wait" :class="{ ok: readyIds.has(p.id) }"> · {{ readyIds.has(p.id) ? 'listo' : 'sin confirmar' }}</small><small v-if="s.chase && wish(p.id)"> · pide {{ wish(p.id)!.toLowerCase() }}</small><button v-if="host && p.id !== s.id" class="out" :aria-label="`Sacar a ${p.name}`" title="Sacar de la partida" @click="link.send({ t: 'kick', id: p.id })">×</button></li>
    </ul>
    <p v-if="left !== null" class="next" role="status">Volvéis a la sala en {{ left }} s</p>
    <WaitStatus v-if="s.wait" />
    <div v-if="s.chase && s.wait" class="field">Qué quieres ser<Choice v-model="part" label="Qué quieres ser" :options="PARTS" />Si dos piden lo mismo, se sortea.</div>
    <div class="row">
      <button v-if="me?.team && !s.coop && left === null" @click="link.send({ t: 'team' })">Cambiar de equipo</button>
      <button v-if="host" :aria-expanded="changing" @click="changing = !changing">Cambiar la partida</button>
      <button v-if="host && left !== null && !changing" :disabled="sent" @click="link.next()">{{ s.busy ? 'Volviendo…' : 'Volver ya' }}</button>
    </div>
    <p v-if="s.error" class="error" role="alert">{{ s.error }}</p>
    <div v-if="host && changing" class="change">
      <div class="field">Modo<Choice v-model="settings.mode" label="Modo" :options="MODES" /></div>
      <div class="field">Mapa<MapPicker v-model="settings.map" :maps="maps" small /></div>
      <BotsPicker />
      <RulesPicker />
      <div class="field">Personas para empezar<Choice v-model="settings.min" label="Personas para empezar" :options="PEOPLE" /></div>
      <div class="field">Si falta alguien por confirmar<Choice v-model="settings.wait" label="Si falta alguien por confirmar" :options="WAITS" /></div>
      <label class="check"><input v-model="settings.open" type="checkbox" /> Pública: sale en la lista</label>
      <button class="primary" :disabled="sent" @click="link.next()">{{ s.busy ? 'Preparando…' : 'Preparar partida nueva para todos' }}</button>
    </div>
  </section>
</template>

<style scoped>
.room {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px 14px;
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.code {
  letter-spacing: 0.12em;
  font-size: 19px;
  margin-left: 4px;
}
.link {
  flex: 1 1 200px;
  min-width: 0;
  color: var(--dim);
}
.dim,
small {
  color: var(--dim);
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
}
li {
  border: 1px solid var(--line);
  border-radius: 7px;
  padding: 2px 10px;
}
.ok {
  color: #8fd694;
}
.out {
  border: 0;
  background: none;
  padding: 0 2px 0 8px;
  min-height: 0;
  color: var(--dim);
}
.out:hover {
  color: var(--text);
}
.next {
  color: var(--accent);
  font-weight: 650;
}
.change {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  justify-items: start;
}
.field {
  display: grid;
  gap: 4px;
  color: var(--dim);
  font-size: 13px;
}
.error {
  color: #ffb4ad;
}
</style>
