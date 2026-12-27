<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { link } from '../engine/link';

/** What an online match is waiting for, or the countdown. */
defineProps<{ big?: boolean }>();
const s = link.state;
const now = ref(performance.now());
const timer = setInterval(() => (now.value = performance.now()), 100);
onBeforeUnmount(() => clearInterval(timer));

const left = computed(() => (s.wait?.startAt ? Math.max(0, Math.ceil((s.wait.startAt - now.value) / 1000)) : null));
const due = computed(() => (left.value === null && s.wait?.dueAt ? Math.max(0, Math.ceil((s.wait.dueAt - now.value) / 1000)) : null));
const text = computed(() => {
  const people = s.wait?.people ?? [];
  if (left.value !== null) return 'La partida empieza en';
  if (people.length < s.min) return `Esperando jugadores: ${people.length} de ${s.min}`;
  const pending = people.filter((p) => !p.ready);
  if (pending.some((p) => p.id === s.id)) return pending.length === 1 ? 'Solo faltas tú: pulsa Listo' : 'Pulsa Listo cuando quieras empezar';
  return `Falta por confirmar: ${pending.map((p) => p.name).join(', ')}`;
});
</script>

<template>
  <p class="wait" :class="{ big }" role="status">{{ text }} <b v-if="left !== null">{{ left }}</b><small v-if="due !== null">{{ due ? `Empieza en ${due} s con quien esté listo` : 'Empieza en cuanto alguien esté listo' }}</small></p>
</template>

<style scoped>
.wait {
  color: var(--accent);
  font-weight: 650;
}
.big {
  color: #fff;
  font-size: 22px;
}
.big b {
  display: block;
  color: var(--accent);
  font-size: 72px;
  line-height: 1.1;
}
b {
  font-variant-numeric: tabular-nums;
}
small {
  display: block;
  font-weight: 400;
}
</style>
