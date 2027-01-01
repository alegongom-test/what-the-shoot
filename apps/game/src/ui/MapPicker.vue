<script setup lang="ts">
import { loadMap, RANDOM_MAP, type MapInfo } from '@wts/maps';
import { drawPlan } from '@wts/render';
import { computed, ref, type Directive } from 'vue';
import { step } from './choices';
import Popup from './Popup.vue';

/** The map being played, and a window to choose another one seeing the plan of each. */
const props = defineProps<{ modelValue: string; maps: MapInfo[]; small?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [string] }>();
const open = ref(false);
/** The one under the pointer or with the focus: it's seen larger. */
const seen = ref('');
/** Before all of them, leaving it to chance. */
const all = computed<MapInfo[]>(() => [{ id: RANDOM_MAP, name: 'Mapa aleatorio', description: 'Cada partida, un mapa distinto de los del juego. No se sabe cuál hasta empezar.', max: 0, builtin: true }, ...props.maps]);
const map = computed(() => all.value.find((m) => m.id === props.modelValue) ?? props.maps[0]);
const large = computed(() => all.value.find((m) => m.id === seen.value) ?? map.value);
const about = (m?: MapInfo) => m?.description || 'Mapa creado en el editor.';
const floors = computed(() => (large.value ? 1 + (loadMap(large.value.id)?.plan.levels?.length ?? 0) : 1));

/** Draws the plan of a map on its canvas (the key changes when the map does). */
const vPlan: Directive<HTMLCanvasElement, string> = {
  mounted(el, { value }) {
    if (value === RANDOM_MAP) return drawDice(el);
    const m = loadMap(value);
    if (m) drawPlan(el, m.plan, m.lifts);
  },
};
/** Two dice in the middle, where the plan would be. */
function drawDice(el: HTMLCanvasElement) {
  const g = el.getContext('2d')!;
  const s = el.height * 0.36;
  const die = (x: number, y: number, turn: number, color: string, dots: [number, number][]) => {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(-s / 2, -s / 2, s, s, s * 0.2);
    g.fill();
    g.fillStyle = '#17120a';
    for (const [i, j] of dots) {
      g.beginPath();
      g.arc(i * s * 0.26, j * s * 0.26, s * 0.085, 0, 7);
      g.fill();
    }
    g.restore();
  };
  const [cx, cy] = [el.width / 2, el.height / 2];
  die(cx - s * 0.58, cy + s * 0.14, -0.22, '#ffb02e', [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]);
  die(cx + s * 0.6, cy - s * 0.14, 0.3, '#e9ebee', [[-1, -1], [0, 0], [1, 1]]);
}
function show() {
  seen.value = '';
  open.value = true;
}
function pick(m: MapInfo) {
  emit('update:modelValue', m.id);
  open.value = false;
}
function move(by: number) {
  const m = step(all.value, props.modelValue, by);
  if (m) emit('update:modelValue', m.id);
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  move(e.key === 'ArrowRight' ? 1 : -1);
}
/** The arrows go around the grid. */
function onGridKey(e: KeyboardEvent) {
  const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!by) return;
  e.preventDefault();
  const list = [...(e.currentTarget as HTMLElement).querySelectorAll('button')];
  const cols = Math.max(1, list.findIndex((b) => b.offsetTop > list[0]!.offsetTop));
  list[list.indexOf(document.activeElement as HTMLButtonElement) + by[0]! + by[1]! * cols]?.focus();
}
</script>

<template>
  <button v-if="map" type="button" class="now" :class="{ small }" data-pad-step aria-haspopup="dialog" :aria-label="`Mapa: ${map.name}. Cambiar`" @click="show" @keydown="onKey" @padstep="move(($event as CustomEvent<number>).detail)">
    <canvas :key="map.id + map.updatedAt" v-plan="map.id" width="300" height="190" />
    <span class="text"><b>{{ map.name }}</b><small v-if="!small">{{ about(map) }}</small><u>Cambiar de mapa</u></span>
  </button>
  <Popup v-if="open" label="Elegir mapa" dim @close="open = false">
    <div class="window">
      <div class="top"><h2>Elige un mapa</h2><button type="button" @click="open = false">Cerrar</button></div>
      <div class="body">
        <div class="maps" @keydown="onGridKey">
          <button v-for="m in all" :key="m.id" type="button" class="map" :class="{ on: m.id === map?.id }" :aria-pressed="m.id === map?.id" :data-first="m.id === map?.id ? '' : null" @click="pick(m)" @focus="seen = m.id" @pointerenter="seen = m.id">
            <canvas :key="m.id + m.updatedAt" v-plan="m.id" width="300" height="190" />
            <span>{{ m.name }}</span>
            <small v-if="!m.builtin">Tuyo</small>
            <small v-else-if="m.max > 16">Hasta {{ m.max }}</small>
          </button>
          <a class="button map new" href="editor/" target="wts-editor"><b>+</b><span>Crear un mapa</span></a>
        </div>
        <aside v-if="large">
          <canvas :key="large.id + large.updatedAt" v-plan="large.id" width="720" height="456" />
          <h3>{{ large.name }}</h3>
          <p>{{ about(large) }}</p>
          <p v-if="large.max" class="dim">{{ floors === 1 ? 'Una planta' : `${floors} plantas` }} · hasta {{ large.max }} jugadores</p>
        </aside>
      </div>
    </div>
  </Popup>
</template>

<style scoped>
canvas {
  display: block;
  width: 100%;
  background: #1f272f;
}
.now {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr);
  width: min(640px, 100%);
  padding: 0;
  overflow: hidden;
  text-align: left;
  color: var(--text);
}
.now.small {
  grid-template-columns: 110px minmax(0, 1fr);
  width: min(330px, 100%);
}
.text {
  display: grid;
  gap: 4px;
  align-content: center;
  padding: 10px 14px;
}
.text b {
  font-size: 17px;
}
.small .text b {
  font-size: 15px;
}
.text small,
.dim {
  color: var(--dim);
}
u {
  color: var(--accent);
  text-decoration: none;
  font-size: 14px;
}
.window {
  width: min(1080px, 94vw);
  max-height: 92dvh;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  overflow: hidden;
}
.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 20px;
}
.top h2 {
  font-size: 20px;
}
.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 380px);
  min-height: 0;
}
.maps {
  overflow-y: auto;
  padding: 6px 20px 20px;
  display: grid;
  align-content: start;
  /* Rows as tall as they need: what doesn't fit is scrolled. */
  grid-auto-rows: max-content;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 10px;
}
.map {
  position: relative;
  padding: 0 0 8px;
  display: grid;
  gap: 6px;
  overflow: hidden;
  text-align: center;
  text-decoration: none;
}
.map small {
  position: absolute;
  top: 6px;
  right: 6px;
  background: var(--accent);
  color: var(--accent-ink);
  border-radius: 5px;
  padding: 1px 7px;
  font-weight: 700;
}
.map.new {
  align-content: center;
  border-style: dashed;
  background: none;
  color: var(--dim);
  min-height: 110px;
  padding: 0;
}
.map.new b {
  font-size: 30px;
  line-height: 1;
  font-weight: 400;
}
aside {
  padding: 6px 20px 20px 0;
  display: grid;
  gap: 8px;
  align-content: start;
}
aside canvas {
  border-radius: 10px;
}
aside h3 {
  margin: 4px 0 0;
  font-size: 18px;
  color: var(--text);
}
@media (max-width: 820px) {
  .body {
    grid-template-columns: 1fr;
  }
  aside {
    display: none;
  }
  .maps {
    padding-inline: 14px;
  }
}
@media (max-width: 480px) {
  .now {
    grid-template-columns: 130px minmax(0, 1fr);
  }
}
</style>
