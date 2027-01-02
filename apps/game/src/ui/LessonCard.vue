<script setup lang="ts">
import { computed } from 'vue';
import { chipsOf } from '../course/keys';
import type { LessonState } from '../course/course';
import { device, padHint } from '../engine/device';

/** What there is to do now, in the tutorial. */
const props = defineProps<{ lesson: LessonState; touch: boolean }>();
const chips = computed(() => chipsOf(props.lesson.keys));
const pause = computed(() => (device.pad ? padHint('pause') : props.touch ? '' : 'Esc'));
</script>

<template>
  <section class="lesson" :class="{ ok: lesson.ok }" role="status" aria-label="Misión">
    <p class="step">Misión {{ lesson.index + 1 }} de {{ lesson.total }}</p>
    <h2><span v-if="lesson.ok" aria-hidden="true">✓ </span>{{ lesson.title }}<b v-if="lesson.need > 1">{{ lesson.got }}/{{ lesson.need }}</b></h2>
    <p class="text">{{ lesson.text }}</p>
    <ul v-if="chips.length">
      <li v-for="c in chips" :key="c.what"><kbd v-if="c.key">{{ c.key }}</kbd>{{ c.what }}</li>
    </ul>
    <p v-if="lesson.slow" class="stuck">¿No sale? En la pausa<template v-if="pause"> (<kbd>{{ pause }}</kbd>)</template> puedes saltarla.</p>
  </section>
</template>

<style scoped>
.lesson {
  width: 100%;
  padding: 11px 14px 12px;
  border-radius: 10px;
  background: rgb(18 23 28 / 0.84);
  border: 1px solid rgb(255 255 255 / 0.1);
  display: grid;
  gap: 5px;
  font-size: 14px;
  transition: border-color 0.2s, background 0.2s;
}
.step {
  font-size: 12px;
  color: var(--accent);
}
h2 {
  font-size: 18px;
  line-height: 1.25;
  text-wrap: balance;
}
h2 b {
  color: var(--accent);
  margin-left: 8px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.text {
  color: #d5dce2;
}
ul {
  list-style: none;
  margin: 3px 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 5px 12px;
}
li {
  font-weight: 600;
}
kbd {
  display: inline-block;
  padding: 0 7px;
  margin-right: 6px;
  border-radius: 4px;
  background: #fff;
  color: #12171c;
  font: inherit;
  font-weight: 700;
  font-size: 13px;
  text-shadow: none;
}
.stuck {
  color: var(--accent);
}
.stuck kbd {
  margin: 0;
}
.lesson.ok {
  border-color: var(--good);
  background: rgb(18 52 36 / 0.9);
}
.ok h2,
.ok .step {
  color: var(--good);
}
@media (pointer: coarse) {
  .lesson {
    padding: 7px 10px 8px;
    gap: 2px;
    font-size: 12px;
    line-height: 1.3;
  }
  h2 {
    font-size: 14px;
  }
  .step {
    font-size: 11px;
  }
  ul {
    gap: 2px 10px;
  }
}
</style>
