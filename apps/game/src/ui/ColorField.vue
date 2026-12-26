<script setup lang="ts">
import { Color } from 'three';
import { ref } from 'vue';
import { device } from '../engine/device';
import Popup from './Popup.vue';

/** A colour. With a pad, instead of the system's window, which only listens to the mouse, three sliders. */
const props = defineProps<{ value: string; label: string }>();
const emit = defineEmits<{ change: [string] }>();
const open = ref(false);
const hsl = ref({ h: 0, s: 0, l: 0 });

function press(e: MouseEvent) {
  if (!device.pad) return;
  e.preventDefault();
  const c = new Color(props.value).getHSL({ h: 0, s: 0, l: 0 });
  hsl.value = { h: Math.round(c.h * 360), s: Math.round(c.s * 100), l: Math.round(c.l * 100) };
  open.value = true;
}
function set(k: 'h' | 's' | 'l', e: Event) {
  hsl.value[k] = +(e.target as HTMLInputElement).value;
  const { h, s, l } = hsl.value;
  emit('change', `#${new Color().setHSL(h / 360, s / 100, l / 100).getHexString()}`);
}
const BARS = [['h', 'Tono', 360, 5], ['s', 'Intensidad', 100, 2], ['l', 'Luz', 100, 2]] as const;
</script>

<template>
  <input type="color" :value="value" :aria-label="label" @click="press" @input="emit('change', ($event.target as HTMLInputElement).value)" />
  <Popup v-if="open" :label="label" @close="open = false">
    <div class="sheet">
      <i :style="{ background: value }" />
      <label v-for="[k, n, max, by] in BARS" :key="k">{{ n }}<input type="range" min="0" :max="max" :step="by" :value="hsl[k]" @input="set(k, $event)" /></label>
      <button type="button" class="primary" @click="open = false">Hecho</button>
    </div>
  </Popup>
</template>

<style scoped>
input[type='color'] {
  width: 44px;
  height: 36px;
  padding: 2px;
}
.sheet {
  width: min(340px, 90vw);
  display: grid;
  gap: 14px;
  padding: 18px 20px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.5);
}
i {
  height: 48px;
  border-radius: 8px;
}
label {
  display: grid;
  gap: 4px;
  color: var(--dim);
}
</style>
