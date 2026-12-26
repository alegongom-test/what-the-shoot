<script setup lang="ts" generic="T extends string | number">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import Popup from './Popup.vue';
import { beside, step } from './choices';

/**
 * One of a list, for any way of playing: the browser's own can't be opened with a pad. Press it to
 * see the list, or go left and right to change it without opening it.
 */
const props = defineProps<{ modelValue: T; options: readonly { id: T; name: string }[]; label: string }>();
const emit = defineEmits<{ 'update:modelValue': [T] }>();
const button = ref<HTMLButtonElement>();
const at = ref<Record<string, string> | null>(null);
const name = computed(() => props.options.find((o) => o.id === props.modelValue)?.name ?? '');

function open() {
  at.value = beside(button.value!.getBoundingClientRect(), innerWidth, innerHeight, props.options.length * 38 + 14);
}
const close = () => (at.value = null);
function pick(id: T) {
  emit('update:modelValue', id);
  close();
}
function move(by: number) {
  const o = step(props.options, props.modelValue, by);
  if (o) emit('update:modelValue', o.id);
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') move(e.key === 'ArrowRight' ? 1 : -1);
  else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') open();
  else return;
  e.preventDefault();
}
/** In the list, the arrows go up and down, and a letter goes to what starts with it. */
function onListKey(e: KeyboardEvent) {
  const list = [...(e.currentTarget as HTMLElement).querySelectorAll('button')];
  const i = list.indexOf(document.activeElement as HTMLButtonElement);
  let to = -1;
  if (e.key === 'ArrowDown') to = Math.min(list.length - 1, i + 1);
  else if (e.key === 'ArrowUp') to = Math.max(0, i - 1);
  else if (e.key === 'Home') to = 0;
  else if (e.key === 'End') to = list.length - 1;
  else if (e.key.length === 1 && e.key !== ' ') to = [...list.keys()].map((k) => (i + 1 + k) % list.length).find((k) => props.options[k]!.name.toLowerCase().startsWith(e.key.toLowerCase())) ?? -1;
  if (to < 0) return;
  e.preventDefault();
  list[to]?.focus();
}
onMounted(() => addEventListener('resize', close));
onBeforeUnmount(() => removeEventListener('resize', close));
</script>

<template>
  <button ref="button" type="button" class="choice" data-pad-step aria-haspopup="listbox" :aria-expanded="!!at" :aria-label="`${label}: ${name}`" @click="open" @keydown="onKey" @padstep="move(($event as CustomEvent<number>).detail)">
    <span>{{ name }}</span><i aria-hidden="true" />
  </button>
  <Popup v-if="at" :label="label" role="listbox" @close="close">
    <div class="list" :style="at" @keydown="onListKey">
      <button v-for="o in options" :key="o.id" type="button" role="option" :aria-selected="o.id === modelValue" :data-first="o.id === modelValue ? '' : null" :class="{ on: o.id === modelValue }" @click="pick(o.id)">{{ o.name }}</button>
    </div>
  </Popup>
</template>

<style scoped>
.choice {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--text);
  font-size: 15px;
  text-align: left;
}
i {
  width: 8px;
  height: 8px;
  border: solid var(--dim);
  border-width: 0 2px 2px 0;
  rotate: 45deg;
  translate: 0 -2px;
}
.list {
  position: fixed;
  overflow-y: auto;
  display: grid;
  padding: 6px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 10px;
  box-shadow: 0 12px 32px rgb(0 0 0 / 0.5);
}
.list button {
  text-align: left;
  background: none;
  border-color: transparent;
  min-height: 38px;
}
.list button:hover {
  background: var(--raised);
}
.list button:focus {
  background: var(--raised);
  outline-offset: -2px;
}
</style>
