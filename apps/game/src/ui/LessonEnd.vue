<script setup lang="ts">
import { computed } from 'vue';
import { CHAPTERS } from '../course/chapters';
import type { Chapter } from '../course/course';
import { after, left } from '../course/progress';

/** A lesson is over: what else there is to know, and what comes next. */
const props = defineProps<{ chapter: Chapter }>();
const emit = defineEmits<{ lesson: [c: Chapter]; lessons: []; leave: [] }>();
const next = computed(() => after(props.chapter));
/** The last of the basics: from here on, one could do without. */
const ready = computed(() => CHAPTERS.filter((c) => c.part === CHAPTERS[0]!.part).at(-1) === props.chapter);
</script>

<template>
  <div class="veil" data-pad-scope role="dialog" aria-label="Lección superada">
    <div class="box">
      <h2>{{ left.length ? 'Lección superada' : '¡Has terminado el tutorial!' }}</h2>
      <p v-if="ready && next">Ya sabes lo básico. Puedes ir a jugar cuando quieras, o seguir con los modos de juego uno a uno: el tutorial te espera en el menú.</p>
      <p v-else-if="!left.length">Conoces todos los modos. Las lecciones siguen en el menú por si quieres repasar alguna, y cuando haya algo nuevo aparecerá allí.</p>
      <div>
        <h3>Para saber más</h3>
        <ul><li v-for="t in chapter.tips" :key="t">{{ t }}</li></ul>
      </div>
      <div v-if="next" class="next">
        <h3>Siguiente lección</h3>
        <p><b>{{ next.name }}</b> {{ next.about }}</p>
      </div>
      <div class="buttons">
        <button v-if="next" class="primary big" @click="emit('lesson', next)">Siguiente lección</button>
        <button :class="{ 'primary big': !next }" data-pad-back @click="emit('leave')">{{ next ? 'Ir al menú' : 'A jugar' }}</button>
        <button @click="emit('lesson', chapter)">Repetir</button>
        <button @click="emit('lessons')">Todas las lecciones</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.veil {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  background: rgb(10 14 18 / 0.62);
  z-index: 4;
}
.box {
  width: min(600px, 94vw);
  max-height: 94dvh;
  overflow-y: auto;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 22px 26px;
  display: grid;
  gap: 16px;
}
h2 {
  font-size: 26px;
  letter-spacing: -0.01em;
  color: var(--good);
}
ul {
  margin: 0;
  padding-left: 18px;
  display: grid;
  gap: 4px;
}
.next {
  border-top: 1px solid var(--line);
  padding-top: 14px;
}
.next b {
  display: block;
  font-size: 17px;
}
.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.big {
  padding: 11px 28px;
  font-size: 17px;
}
</style>
