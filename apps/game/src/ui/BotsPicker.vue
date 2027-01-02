<script setup lang="ts">
import { BOT_LEVELS, CHASE, FEW_PLACES, hidersFit, hidingPlaces, modeById } from '@wts/sim';
import { listMaps, loadMap } from '@wts/maps';
import { computed, watchEffect } from 'vue';
import { LIMITS, settings } from '../settings';
import { PARTS } from './parts';

defineProps<{ alone?: boolean }>();
/** How many bots, and how good: allies and enemies apart when the mode has teams. */
const teams = computed(() => modeById(settings.mode).teams);
const coop = computed(() => !!modeById(settings.mode).coop);
const practice = computed(() => settings.mode === 'practice');
/** As many as the map holds, the player included. */
const hide = computed(() => !!modeById(settings.mode).hide);
/** Hide and seek: objects of the map one can turn into, and how many people fit among them. */
const places = computed(() => {
  const plan = hide.value ? loadMap(settings.map)?.plan : undefined;
  return plan ? { n: hidingPlaces(plan), fit: hidersFit(plan) } : null;
});
const max = computed(() => Math.min(listMaps().find((m) => m.id === settings.map)?.max ?? 16, places.value?.fit ?? Infinity, modeById(settings.mode).max ?? Infinity));
const chase = computed(() => !!modeById(settings.mode).chase);
const ROLES = [{ id: 'any', name: 'Al azar' }, { id: 'hunter', name: 'Cazador' }, { id: 'prop', name: 'Objeto' }] as const;
watchEffect(() => {
  settings.bots = Math.min(settings.bots, max.value - 1);
  if (hide.value || chase.value) settings.bots = Math.max(1, settings.bots);
  settings.allies = Math.min(settings.allies, Math.floor(max.value / 2) - 1);
  settings.enemies = Math.min(settings.enemies, Math.floor(max.value / 2));
  if (coop.value) settings.allies = Math.min(settings.allies, 9);
});
</script>

<template>
  <div class="bots">
    <template v-if="teams">
      <label><span>Aliados</span><input v-model.number="settings.allies" type="range" :min="LIMITS.allies[0]" :max="Math.floor(max / 2) - 1" /><b>{{ settings.allies }}</b></label>
      <label><span>Enemigos</span><input v-model.number="settings.enemies" type="range" :min="LIMITS.enemies[0]" :max="Math.floor(max / 2)" /><b>{{ settings.enemies }}</b></label>
    </template>
    <label v-else-if="coop"><span>Bots</span><input v-model.number="settings.allies" type="range" min="0" max="9" /><b>{{ settings.allies }}</b></label>
    <label v-else><span>{{ practice ? 'Maniquíes' : hide || chase ? 'Bots' : 'Rivales' }}</span><input v-model.number="settings.bots" type="range" :min="practice ? 0 : 1" :max="max - 1" /><b>{{ settings.bots }}</b></label>
    <span v-if="!practice" class="seg"><button v-for="l in BOT_LEVELS" :key="l.id" :class="{ on: settings.level === l.id }" @click="settings.level = l.id">{{ l.name }}</button></span>
    <span v-if="hide && alone" class="seg" role="group" aria-label="Tu papel al empezar"><button v-for="r in ROLES" :key="r.id" :class="{ on: settings.role === r.id }" @click="settings.role = r.id">{{ r.name }}</button></span>
    <p v-if="hide" class="dim">Una persona caza y el resto se esconde.<template v-if="alone"> En línea, el papel siempre se sortea.</template></p>
    <span v-if="chase && alone" class="seg" role="group" aria-label="Qué quieres ser"><button v-for="p in PARTS" :key="p.id" :class="{ on: settings.part === p.id }" @click="settings.part = p.id">{{ p.name }}</button></span>
    <p v-if="chase" class="dim">{{ settings.bots + 1 < CHASE.crowd ? 'Con menos de cinco solo hay un cazador.' : `Dos cazan y ${settings.bots - 1} van a pie.` }}<template v-if="!alone"> Cada persona pide en la sala lo que quiere ser.</template></p>
    <p v-if="places && places.n < FEW_PLACES" class="few" role="status">Este mapa solo tiene {{ places.n }} objetos en los que esconderse: caben {{ max }} jugadores y será fácil encontrarlos.</p>
    <p v-if="teams" class="dim">Tu equipo: {{ settings.allies + 1 }} contra {{ settings.enemies }}.</p>
    <p v-if="coop" class="dim">Os defendéis entre {{ settings.allies + 1 }}. Cuantos más seáis, más vienen.</p>
  </div>
</template>

<style scoped>
.bots {
  display: grid;
  gap: 10px;
  justify-items: start;
}
label {
  display: grid;
  grid-template-columns: 74px minmax(0, 1fr) 2ch;
  align-items: center;
  gap: 12px;
  width: min(360px, 100%);
}
b {
  font-variant-numeric: tabular-nums;
}
.few {
  color: var(--accent);
}
.dim {
  color: var(--dim);
}
</style>
