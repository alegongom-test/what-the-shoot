<script setup lang="ts">
import { BOT_LEVELS, modeById } from '@wts/sim';
import { listMaps } from '@wts/maps';
import { computed, watchEffect } from 'vue';
import { LIMITS, settings } from '../settings';

/** How many bots, and how good: allies and enemies apart when the mode has teams. */
const teams = computed(() => modeById(settings.mode).teams);
const coop = computed(() => !!modeById(settings.mode).coop);
const practice = computed(() => settings.mode === 'practice');
/** As many as the map holds, the player included. */
const max = computed(() => listMaps().find((m) => m.id === settings.map)?.max ?? 16);
watchEffect(() => {
  settings.bots = Math.min(settings.bots, max.value - 1);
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
    <label v-else><span>{{ practice ? 'Maniquíes' : 'Rivales' }}</span><input v-model.number="settings.bots" type="range" :min="practice ? 0 : 1" :max="max - 1" /><b>{{ settings.bots }}</b></label>
    <span v-if="!practice" class="seg"><button v-for="l in BOT_LEVELS" :key="l.id" :class="{ on: settings.level === l.id }" @click="settings.level = l.id">{{ l.name }}</button></span>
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
.dim {
  color: var(--dim);
}
</style>
