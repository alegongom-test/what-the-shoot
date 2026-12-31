<script setup lang="ts">
import { STREAK_LEVELS, streakById, STREAKS, type StreakCounts } from '@wts/sim';
import { computed, ref } from 'vue';
import { hint } from '../engine/device';
import { settings } from '../settings';
import Popup from './Popup.vue';
import { factsOf, lastsOf } from './rewards';

/** What each reward does, in a window where they can be chosen too. */
const props = defineProps<{ /** Kills in a row for each level. */ counts: StreakCounts; teams?: boolean; locked?: ReadonlySet<string> }>();
const emit = defineEmits<{ pick: [level: number, id: string] }>();
const open = ref(false);
/** The one under the pointer or with the focus. */
const seen = ref('');
const large = computed(() => streakById(seen.value) ?? streakById(settings.streaks[0]!) ?? STREAKS[0]!);
const kills = (level: number) => props.counts[STREAK_LEVELS.findIndex((l) => l === level)]!;
const off = (id: string) => !!props.locked?.has(id);
const key = computed(() => hint('power'));
function show() {
  seen.value = '';
  open.value = true;
}
</script>

<template>
  <button type="button" class="ask" aria-haspopup="dialog" @click="show">Recompensas por bajas</button>
  <Popup v-if="open" label="Recompensas por bajas" dim @close="open = false">
    <div class="window">
      <div class="top"><h2>Recompensas por bajas</h2><button type="button" @click="open = false">Cerrar</button></div>
      <div class="body">
        <div class="list">
          <p class="dim">Elige una de cada grupo. La ganas al llegar a esas bajas sin caer, y se guarda hasta que la uses<template v-if="key"> con <b>{{ key }}</b></template>. Puedes guardar tres. Al llegar a {{ counts[2] }} la cuenta vuelve a empezar.</p>
          <section v-for="(level, i) in STREAK_LEVELS" :key="level">
            <h3>{{ counts[i] }} bajas seguidas</h3>
            <div class="cards">
              <button v-for="s in STREAKS.filter((x) => x.level === level)" :key="s.id" type="button" :class="{ on: settings.streaks[i] === s.id }" :aria-pressed="settings.streaks[i] === s.id" :aria-disabled="off(s.id)" :data-first="!i && settings.streaks[i] === s.id ? '' : null" @click="off(s.id) || emit('pick', level, s.id)" @focus="seen = s.id" @pointerenter="seen = s.id">
                <b>{{ off(s.id) ? '🔒 ' : '' }}{{ s.name }}</b><small>{{ s.description }}</small>
              </button>
            </div>
          </section>
        </div>
        <aside>
          <h3>{{ large.name }}</h3>
          <p>{{ large.description }}</p>
          <ul><li v-for="f in factsOf(large.id)" :key="f">{{ f }}</li></ul>
          <dl><dt>Se gana con</dt><dd>{{ kills(large.level) }} bajas seguidas</dd><dt>Dura</dt><dd>{{ lastsOf(large.id) }}</dd></dl>
          <p v-if="off(large.id)" class="dim">Bloqueada en este servidor.</p>
          <p v-else-if="large.teams && !teams" class="dim">En este modo no hay equipos: no funciona.</p>
        </aside>
      </div>
    </div>
  </Popup>
</template>

<style scoped>
.ask {
  justify-self: start;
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
  grid-template-columns: minmax(0, 1fr) minmax(0, 320px);
  min-height: 0;
}
.list {
  overflow-y: auto;
  padding: 0 20px 20px;
  display: grid;
  align-content: start;
  gap: 16px;
}
section {
  display: grid;
  gap: 8px;
}
h3 {
  font-size: 16px;
  color: var(--text);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 8px;
}
.cards button {
  display: grid;
  align-content: start;
  gap: 3px;
  padding: 10px 12px;
  text-align: left;
}
.cards button[aria-disabled='true'] {
  opacity: 0.5;
}
small,
.dim {
  color: var(--dim);
  font-size: 14px;
  font-weight: 400;
}
aside {
  overflow-y: auto;
  padding: 0 20px 20px 0;
  display: grid;
  gap: 10px;
  align-content: start;
}
aside h3 {
  font-size: 20px;
}
ul {
  display: grid;
  gap: 4px;
  margin: 0;
  padding-left: 18px;
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 12px;
  margin: 0;
}
dt {
  color: var(--dim);
}
dd {
  margin: 0;
}
@media (max-width: 820px) {
  .body {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
  }
  /* The figures stay in sight above the list. */
  aside {
    order: -1;
    max-height: 34dvh;
    padding: 0 14px 12px;
    gap: 6px;
  }
  .list {
    padding-inline: 14px;
  }
}
</style>
