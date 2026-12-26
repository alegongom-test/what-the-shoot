<script setup lang="ts">
/** A number that's applied when it's complete and within its limits. */
const props = defineProps<{ label: string; value: number; min: number; max: number; step: number; unit?: string }>();
const emit = defineEmits<{ change: [number] }>();
function change(e: Event) {
  const el = e.target as HTMLInputElement;
  const v = parseFloat(el.value.replace(',', '.'));
  const n = Number.isFinite(v) ? Math.min(props.max, Math.max(props.min, v)) : props.value;
  if (n !== props.value) emit('change', n);
  // Whatever was applied (maybe adjusted by the editor) is what stays written.
  requestAnimationFrame(() => (el.value = String(+props.value.toFixed(2))));
}
</script>

<template>
  <label>{{ label }}{{ unit ? ` (${unit})` : '' }}<input type="number" :value="+value.toFixed(2)" :min="min" :max="max" :step="step" @change="change" @keydown.enter="($event.target as HTMLElement).blur()" /></label>
</template>

<style scoped>
label {
  display: grid;
  gap: 4px;
  font-size: 13px;
  color: var(--dim);
}
input {
  color: var(--text);
  font-size: 15px;
  width: 100%;
  padding-inline: 8px;
}
</style>
