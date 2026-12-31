<script setup lang="ts">
import { listLevels } from '@wts/core';
import { computed, nextTick, ref } from 'vue';
import * as st from './store';
import Home from './ui/Home.vue';
import Palette from './ui/Palette.vue';
import PlanCanvas from './ui/PlanCanvas.vue';
import Preview3D from './ui/Preview3D.vue';
import Properties from './ui/Properties.vue';

const { map, level, tool, options, canUndo, canRedo, saved, message, check } = st;
const plan = ref<InstanceType<typeof PlanCanvas>>();
const mode = ref<'plan' | 'both' | '3d'>(innerWidth > 1180 ? 'both' : 'plan');
const levels = computed(() => (map.value ? listLevels(map.value.plan) : []));
const TOOLS: { id: st.Tool; name: string; key: string; icon: string }[] = [
  { id: 'select', name: 'Seleccionar', key: 'V', icon: 'M5 3l13 8-6 1.5L9 19z' },
  { id: 'rect', name: 'Sala', key: 'Q', icon: 'M4 5h16v14H4z' },
  { id: 'wall', name: 'Pared', key: 'W', icon: 'M4 19L10 7l5 7 5-9' },
  { id: 'opening', name: 'Hueco', key: 'E', icon: 'M6 20V4h12v16M4 20h16M14.5 12v1' },
  { id: 'object', name: 'Objetos', key: 'O', icon: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8' },
  { id: 'light', name: 'Luz', key: 'L', icon: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.100A6 6 0 0 0 12 3z' },
  { id: 'relief', name: 'Terreno', key: 'T', icon: 'M2 8c3 0 4 3 7 3s4-6 7-6 3 2 6 2M2 17c2 0 2 1.500 4 1.500S8 17 10 17s2 1.500 4 1.500 2-1.500 4-1.500 2 1.500 4 1.500' },
  { id: 'spot', name: 'Juego', key: 'P', icon: 'M12 21s7-6.500 7-11.500A7 7 0 0 0 5 9.500C5 14.500 12 21 12 21zM12 7.500v4M10 9.500h4' },
];
function dropLevel() {
  const l = levels.value.find((x) => x.id === level.value);
  // Undo brings it back, so there's no need to ask.
  if (l?.id) st.dropLevel(l.id);
}
const go = async (id: string | null) => {
  st.goTo(id);
  await nextTick();
};

const id = new URLSearchParams(location.search).get('map');
if (id) {
  history.replaceState(null, '', location.pathname);
  st.openById(id);
}
</script>

<template>
  <Home v-if="!map" />
  <div v-else :key="map.id" class="app">
    <header>
      <button @click="st.close()">← Mapas</button>
      <input class="name" :value="map.name" maxlength="60" aria-label="Nombre del mapa" @change="st.edit((m) => ({ ...m, name: ($event.target as HTMLInputElement).value.trim() || m.name }))" />
      <div class="row tight">
        <button :disabled="!canUndo" title="Ctrl+Z" @click="st.undo">Deshacer</button>
        <button :disabled="!canRedo" title="Ctrl+Y" @click="st.redo">Rehacer</button>
      </div>
      <div class="row tight">
        <span class="seg"><button v-for="l in levels" :key="l.id ?? 'g'" :class="{ on: level === l.id }" @click="go(l.id)">{{ l.name }}</button><button title="Añadir una planta encima" aria-label="Añadir planta" @click="st.newLevel">+</button></span>
        <button v-if="level !== null" @click="dropLevel">Quitar planta</button>
      </div>
      <span class="status" :class="saved">{{ saved === 'ok' ? 'Guardado' : saved === 'pending' ? 'Guardando…' : 'Sin espacio para guardar: expórtalo' }}</span>
      <span class="seg view"><button v-for="[k, n] in [['plan', 'Plano'], ['both', 'Los dos'], ['3d', '3D']] as const" :key="k" :class="{ on: mode === k }" @click="mode = k">{{ n }}</button></span>
      <button @click="st.exportFile()">Exportar</button>
      <button class="primary" :disabled="!!check?.errors.length" :title="check?.errors[0]" @click="st.play">Jugar</button>
    </header>

    <nav aria-label="Herramientas">
      <button v-for="t in TOOLS" :key="t.id" :class="{ on: tool === t.id }" :title="`${t.name} (${t.key})`" @click="tool = t.id"><svg viewBox="0 0 24 24"><path :d="t.icon" /></svg>{{ t.name }}</button>
    </nav>
    <Palette />
    <main :class="mode">
      <div v-show="mode !== '3d'" class="pane">
        <PlanCanvas ref="plan" />
        <div class="corner">
          <button aria-label="Acercar" @click="plan?.zoomBy(1.3)">+</button>
          <button aria-label="Alejar" @click="plan?.zoomBy(1 / 1.3)">−</button>
          <button title="F" @click="plan?.fit()">Encajar</button>
          <label>Rejilla <select v-model.number="options.grid"><option :value="0.05">5 cm</option><option :value="0.1">10 cm</option><option :value="0.25">25 cm</option><option :value="0.5">50 cm</option></select></label>
        </div>
        <p v-if="!map.plan.walls.edges.length && tool === 'select'" class="empty">Elige «Sala» y arrastra sobre la rejilla para empezar.</p>
        <p v-if="message" class="toast" role="status">{{ message }}</p>
      </div>
      <div v-if="mode !== 'plan'" class="pane"><Preview3D /></div>
    </main>
    <Properties />
  </div>
</template>

<style scoped>
.app {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template: auto minmax(0, 1fr) / auto auto minmax(0, 1fr) auto;
}
header {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  background: var(--panel);
  border-bottom: 1px solid var(--line);
}
.name {
  font-weight: 650;
  width: 190px;
}
.tight {
  flex-wrap: nowrap;
}
.status {
  color: var(--dim);
  font-size: 13px;
}
.status.error {
  color: #ff9a90;
}
.view {
  margin-left: auto;
}
nav {
  grid-column: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  background: var(--panel);
  border-right: 1px solid var(--line);
  overflow-y: auto;
}
nav button {
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: 6px 4px;
  width: 78px;
  font-size: 12px;
  background: none;
  border-color: transparent;
}
nav button.on {
  background: var(--raised);
  border-color: var(--accent);
}
nav svg {
  width: 24px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.app > :deep(.palette) {
  grid-column: 2;
}
main {
  grid-column: 3;
  display: grid;
  min-width: 0;
  min-height: 0;
}
main.both {
  grid-template-columns: 1fr 1fr;
}
.app > :deep(aside) {
  grid-column: 4;
}
.pane {
  position: relative;
  overflow: hidden;
  min-width: 0;
}
main.both .pane + .pane {
  border-left: 1px solid var(--line);
}
.corner {
  position: absolute;
  left: 10px;
  bottom: 10px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
}
.corner label {
  font-size: 13px;
  color: var(--dim);
}
.empty,
.toast {
  position: absolute;
  left: 50%;
  translate: -50% 0;
  pointer-events: none;
  text-align: center;
  width: max-content;
  max-width: 90%;
}
.empty {
  top: 42%;
  font-size: 17px;
}
.toast {
  bottom: 60px;
  background: #000b;
  padding: 8px 16px;
  border-radius: 8px;
}
@media (max-width: 820px) {
  nav button {
    width: 58px;
    font-size: 11px;
  }
  main.both {
    grid-template: 1fr 1fr / 1fr;
  }
}
</style>
