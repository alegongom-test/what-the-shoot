<script setup lang="ts">
import { computed, ref } from 'vue';
import { BUTTONS, DEFAULT_LAYOUT, mirror, SIZE, spotAt, styleOf, type ButtonId, type TouchLayout } from '../engine/touchLayout';
import { settings } from '../settings';
import TouchIcon from './TouchIcon.vue';

/** Full screen: drag each control where it's comfortable and choose its size. */
const emit = defineEmits<{ close: [] }>();
const ids = Object.keys(BUTTONS) as ButtonId[];
const copy = (l: TouchLayout) => JSON.parse(JSON.stringify(l)) as TouchLayout;
const layout = ref(copy(settings.touchLayout));
const opacity = ref(settings.touchOpacity);
const picked = ref<ButtonId>('fire');
const area = ref<HTMLElement>();
let grab: { id: number; dx: number; dy: number } | null = null;

function down(e: PointerEvent, id: ButtonId) {
  const el = e.currentTarget as HTMLElement;
  const r = el.getBoundingClientRect();
  picked.value = id;
  grab = { id: e.pointerId, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) };
  el.setPointerCapture(e.pointerId);
}
function move(e: PointerEvent, id: ButtonId) {
  if (grab?.id !== e.pointerId || !area.value) return;
  const r = area.value.getBoundingClientRect();
  const half = (BUTTONS[id].size * layout.value[id].s) / 2;
  const x = Math.min(r.width - half, Math.max(half, e.clientX - grab.dx - r.left));
  const y = Math.min(r.height - half, Math.max(half, e.clientY - grab.dy - r.top));
  layout.value[id] = spotAt(x, y, r.width, r.height, layout.value[id].s);
}
const size = computed({
  get: () => layout.value[picked.value].s,
  set: (s: number) => (layout.value[picked.value].s = s),
});
function save() {
  settings.touchLayout = copy(layout.value);
  settings.touchOpacity = opacity.value;
  emit('close');
}
function reset() {
  layout.value = copy(DEFAULT_LAYOUT);
  opacity.value = 1;
}
</script>

<template>
  <Teleport to="body">
    <div ref="area" class="editor" data-pad-scope role="dialog" aria-label="Colocar los controles">
      <div class="panel">
        <p><b>{{ BUTTONS[picked].name }}</b> <span class="dim">Arrastra cada control a su sitio.</span></p>
        <label>Tamaño<input v-model.number="size" type="range" :min="SIZE.min" :max="SIZE.max" step="0.05" /></label>
        <label>Opacidad de todos<input v-model.number="opacity" type="range" min="0.25" max="1" step="0.05" /></label>
        <div class="row">
          <button class="primary" @click="save">Guardar</button>
          <button data-pad-back @click="emit('close')">Cancelar</button>
          <button @click="layout = mirror(layout)">Cambiar de mano</button>
          <button @click="reset">Restablecer</button>
        </div>
      </div>
      <div
        v-for="id in ids"
        :key="id"
        class="b"
        :class="[id, { on: picked === id }]"
        :style="{ ...styleOf(id, layout[id]), opacity }"
        @pointerdown.prevent="down($event, id)"
        @pointermove="move($event, id)"
        @pointerup="grab = null"
        @pointercancel="grab = null"
      >
        <TouchIcon :id="id" />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.editor {
  position: fixed;
  inset: 0;
  z-index: 20;
  background: linear-gradient(#51606d, #2c353d);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.panel {
  position: absolute;
  left: 50%;
  top: 8px;
  translate: -50% 0;
  width: min(430px, 62vw);
  display: grid;
  gap: 7px;
  background: rgb(18 23 28 / 0.86);
  border-radius: 12px;
  padding: 10px 14px;
  font-size: 13px;
}
.panel label {
  display: grid;
  grid-template-columns: 120px 1fr;
  align-items: center;
  gap: 8px;
}
.panel button {
  padding: 6px 10px;
}
.dim {
  color: var(--dim);
}
.b {
  position: absolute;
  border-radius: 50%;
  border: 1.5px solid rgb(255 255 255 / 0.5);
  background: rgb(12 16 20 / 0.5);
  display: grid;
  place-items: center;
  touch-action: none;
  cursor: grab;
}
.b.fire {
  background: rgb(200 40 25 / 0.6);
}
.b.on {
  outline: 3px solid var(--accent);
  outline-offset: 3px;
}
@media (orientation: portrait) {
  .panel {
    top: 18%;
    width: 88vw;
  }
}
</style>
