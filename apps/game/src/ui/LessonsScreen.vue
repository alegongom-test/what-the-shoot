<script setup lang="ts">
import { modeById } from '@wts/sim';
import { computed } from 'vue';
import { CHAPTERS } from '../course/chapters';
import type { Chapter } from '../course/course';
import { isDone, left } from '../course/progress';

/** Every lesson of the tutorial, to go to any of them. */
const emit = defineEmits<{ lesson: [c: Chapter]; close: [] }>();
const parts = computed(() => [...new Set(CHAPTERS.map((c) => c.part))].map((name) => ({ name, list: CHAPTERS.filter((c) => c.part === name) })));
const next = computed(() => left.value[0]);
const minutes = computed(() => left.value.reduce((n, c) => n + c.minutes, 0));
</script>

<template>
  <div class="lessons" data-pad-scope>
    <header>
      <div>
        <h1>Tutorial</h1>
        <p v-if="next">{{ CHAPTERS.length - left.length }} de {{ CHAPTERS.length }} lecciones hechas. Te quedan unos {{ minutes }} minutos.</p>
        <p v-else>Has hecho las {{ CHAPTERS.length }} lecciones. Puedes repetir la que quieras.</p>
      </div>
      <div class="go">
        <button data-pad-back @click="emit('close')">Volver al menú</button>
        <button v-if="next" class="primary" @click="emit('lesson', next)">{{ left.length === CHAPTERS.length ? 'Empezar' : 'Seguir' }}</button>
      </div>
    </header>
    <main>
      <section v-for="p in parts" :key="p.name">
        <h2>{{ p.name }}</h2>
        <button v-for="c in p.list" :key="c.id" class="lesson" :class="{ done: isDone(c), next: c === next }" @click="emit('lesson', c)">
          <span class="mark" aria-hidden="true">{{ isDone(c) ? '✓' : CHAPTERS.indexOf(c) + 1 }}</span>
          <span class="what"><b>{{ c.name }}</b><small v-if="modeById(c.mode).name !== c.name && c.mode !== 'practice'"> {{ modeById(c.mode).name }}</small><span>{{ c.about }}</span></span>
          <span class="time">{{ isDone(c) ? 'Hecha' : `${c.minutes} min` }}</span>
        </button>
      </section>
    </main>
  </div>
</template>

<style scoped>
.lessons {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-rows: auto 1fr;
}
header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
  padding: 16px max(24px, env(safe-area-inset-left));
  border-bottom: 1px solid var(--line);
}
h1 {
  font-size: 24px;
  letter-spacing: -0.02em;
}
header p {
  color: var(--dim);
}
.go {
  display: flex;
  gap: 10px;
}
.go .primary {
  padding-inline: 32px;
}
main {
  overflow-y: auto;
  padding: 22px max(24px, env(safe-area-inset-left)) 32px;
  display: grid;
  gap: 26px;
  align-content: start;
  justify-content: start;
  grid-template-columns: minmax(0, 760px);
}
section {
  display: grid;
  gap: 8px;
}
h2 {
  font-size: 18px;
}
.lesson {
  display: grid;
  grid-template-columns: 34px 1fr auto;
  align-items: center;
  gap: 14px;
  padding: 11px 16px 11px 12px;
  text-align: left;
}
.mark {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--panel);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.what > span {
  display: block;
  color: var(--dim);
}
.what small {
  color: var(--dim);
}
.time {
  color: var(--dim);
  white-space: nowrap;
}
.next {
  border-color: var(--accent);
}
.next .mark {
  background: var(--accent);
  color: var(--accent-ink);
}
.done .mark,
.done .time {
  color: var(--good);
}
</style>
