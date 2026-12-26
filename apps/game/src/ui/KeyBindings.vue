<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { ACTIONS, bind, bindable, DEFAULT_KEYS, isCtrl, keyName, loadLayout, type Action } from '../engine/bindings';
import { settings } from '../settings';

/** Click a box and press the key, mouse button or wheel to use. */
const waiting = ref<{ action: Action; slot: 0 | 1 } | null>(null);
const message = ref('');
const ready = ref(0);

function assign(code: string) {
  const w = waiting.value;
  if (!w) return;
  waiting.value = null;
  if (!bindable(code)) {
    message.value = 'Esa tecla la usa el navegador: elige otra.';
    return;
  }
  const r = bind(settings.keys, w.action, w.slot, code);
  settings.keys = r.keys;
  message.value = r.swapped ? `${keyName(code)} era de «${ACTIONS[r.swapped]}», que ahora usa ${settings.keys[r.swapped].filter(Boolean).map(keyName).join(' o ') || 'ninguna tecla'}.` : '';
  if (isCtrl(code)) message.value = 'Ojo con Ctrl: a la vez que W, el navegador cierra la pestaña y no se puede evitar.';
}
function clear(action: Action, slot: 0 | 1) {
  const keys = structuredClone(JSON.parse(JSON.stringify(settings.keys)) as typeof settings.keys);
  keys[action][slot] = '';
  settings.keys = keys;
}
function onKey(e: KeyboardEvent) {
  const w = waiting.value;
  if (!w) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.code === 'Escape') waiting.value = null;
  else if (e.code === 'Delete' || e.code === 'Backspace') {
    clear(w.action, w.slot);
    waiting.value = null;
  } else assign(e.code);
}
function onMouse(e: MouseEvent) {
  if (!waiting.value) return;
  e.preventDefault();
  e.stopPropagation();
  assign(`Mouse${e.button}`);
  // The click that follows would press whatever is under the pointer.
  const stop = (c: Event) => {
    c.preventDefault();
    c.stopPropagation();
  };
  addEventListener('click', stop, { capture: true, once: true });
  addEventListener('contextmenu', stop, { capture: true, once: true });
  setTimeout(() => {
    removeEventListener('click', stop, { capture: true });
    removeEventListener('contextmenu', stop, { capture: true });
  }, 400);
}
function onWheel(e: WheelEvent) {
  if (!waiting.value) return;
  e.preventDefault();
  assign(e.deltaY > 0 ? 'WheelDown' : 'WheelUp');
}
onMounted(() => {
  addEventListener('keydown', onKey, { capture: true });
  addEventListener('mousedown', onMouse, { capture: true });
  addEventListener('wheel', onWheel, { capture: true, passive: false });
  void loadLayout().then(() => ready.value++);
});
onBeforeUnmount(() => {
  removeEventListener('keydown', onKey, { capture: true });
  removeEventListener('mousedown', onMouse, { capture: true });
  removeEventListener('wheel', onWheel, { capture: true });
});
const listening = (a: Action, s: number) => waiting.value?.action === a && waiting.value.slot === s;
function reset() {
  settings.keys = structuredClone(DEFAULT_KEYS);
  message.value = '';
}
</script>

<template>
  <section :key="ready">
    <h3>Teclas y ratón</h3>
    <p class="dim">Pulsa una casilla y después la tecla, el botón del ratón o la rueda. Supr la deja vacía. Esc siempre pausa.</p>
    <p v-if="message" class="note" role="status">{{ message }}</p>
    <div class="keys">
      <template v-for="(name, a) in ACTIONS" :key="a">
        <span>{{ name }}</span>
        <button v-for="s in [0, 1] as const" :key="s" :class="{ on: listening(a, s), none: !settings.keys[a][s] }" :aria-label="`${name}, opción ${s + 1}: ${keyName(settings.keys[a][s]) || 'vacía'}`" @click="waiting = { action: a, slot: s }">
          {{ listening(a, s) ? 'Pulsa…' : keyName(settings.keys[a][s]) || '—' }}
        </button>
      </template>
    </div>
    <button class="reset" @click="reset">Volver a las teclas de siempre</button>
  </section>
</template>

<style scoped>
section {
  display: grid;
  gap: 12px;
}
h3 {
  margin: 0;
}
.dim {
  color: var(--dim);
}
.note {
  color: var(--accent);
}
.keys {
  display: grid;
  grid-template-columns: 1fr minmax(96px, auto) minmax(96px, auto);
  gap: 6px 8px;
  align-items: center;
}
.keys button {
  padding: 5px 10px;
}
.none {
  color: var(--dim);
}
.reset {
  justify-self: start;
}
</style>
