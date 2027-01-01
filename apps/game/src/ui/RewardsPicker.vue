<script setup lang="ts">
import { STREAK_LEVELS, streakById, STREAKS, type StreakCounts } from '@wts/sim';
import { computed, nextTick, ref } from 'vue';
import { hint } from '../engine/device';
import { settings } from '../settings';
import Popup from './Popup.vue';
import { factsOf, iconOf, lastsOf } from './rewards';

/** The three chosen rewards with what they do and, as with the maps, a window to choose others seeing all about each one. */
const props = defineProps<{ /** Kills in a row for each level. */ counts: StreakCounts; teams?: boolean; locked?: ReadonlySet<string>; small?: boolean }>();
const emit = defineEmits<{ pick: [level: number, id: string] }>();
const open = ref(false);
/** The one under the pointer or with the focus. */
const seen = ref('');
const large = computed(() => streakById(seen.value) ?? streakById(settings.streaks[0]!) ?? STREAKS[0]!);
const kills = (level: number) => props.counts[STREAK_LEVELS.findIndex((l) => l === level)]!;
const off = (id: string) => !!props.locked?.has(id);
const key = computed(() => hint('power'));
/** Opens at one of the three groups. */
const group = ref(0);
const list = ref<HTMLElement>();
function show(i: number) {
  seen.value = settings.streaks[i]!;
  group.value = i;
  open.value = true;
  void nextTick(() => list.value?.querySelectorAll('section')[i]?.scrollIntoView({ block: 'start' }));
}
/** The arrows go around the cards, and from one group to the next. */
function onKey(e: KeyboardEvent) {
  const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!by) return;
  e.preventDefault();
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll('button')];
  const at = (b: HTMLElement) => b.getBoundingClientRect();
  const from = document.activeElement as HTMLButtonElement;
  if (by[0]) return all[all.indexOf(from) + by[0]]?.focus();
  const [x, y] = [at(from).left, at(from).top];
  all.filter((b) => (at(b).top - y) * by[1]! > 4).sort((a, b) => Math.abs(at(a).top - y) * 9 + Math.abs(at(a).left - x) - Math.abs(at(b).top - y) * 9 - Math.abs(at(b).left - x))[0]?.focus();
}
</script>

<template>
  <div class="three" :class="{ small }">
    <button v-for="(level, i) in STREAK_LEVELS" :key="level" type="button" class="now" aria-haspopup="dialog" :aria-label="`${counts[i]} bajas seguidas: ${streakById(settings.streaks[i]!)?.name}. Cambiar`" @click="show(i)">
      <i aria-hidden="true">{{ iconOf(settings.streaks[i]!) }}</i>
      <span class="text">
        <em>{{ counts[i] }} bajas seguidas</em>
        <b>{{ off(settings.streaks[i]!) ? '🔒 ' : '' }}{{ streakById(settings.streaks[i]!)?.name }}</b>
        <small>{{ streakById(settings.streaks[i]!)?.description }}</small>
        <u v-if="!small">Cambiar</u>
      </span>
    </button>
  </div>
  <Popup v-if="open" label="Recompensas por bajas" dim @close="open = false">
    <div class="window">
      <div class="top"><h2>Recompensas por bajas</h2><button type="button" @click="open = false">Cerrar</button></div>
      <div class="body">
        <div ref="list" class="list" @keydown="onKey">
          <p class="dim">Elige una de cada grupo. La ganas al llegar a esas bajas sin caer, y se guarda hasta que la uses<template v-if="key"> con <b>{{ key }}</b></template>. Puedes guardar tres. Al llegar a {{ counts[2] }} la cuenta vuelve a empezar.</p>
          <section v-for="(level, i) in STREAK_LEVELS" :key="level">
            <h3>{{ counts[i] }} bajas seguidas</h3>
            <div class="cards">
              <button v-for="s in STREAKS.filter((x) => x.level === level)" :key="s.id" type="button" :class="{ on: settings.streaks[i] === s.id }" :aria-pressed="settings.streaks[i] === s.id" :aria-disabled="off(s.id)" :data-first="i === group && settings.streaks[i] === s.id ? '' : null" @click="off(s.id) || emit('pick', level, s.id)" @focus="seen = s.id" @pointerenter="seen = s.id">
                <i aria-hidden="true">{{ iconOf(s.id) }}</i>
                <span><b>{{ off(s.id) ? '🔒 ' : '' }}{{ s.name }}</b><small>{{ s.description }}</small></span>
              </button>
            </div>
          </section>
        </div>
        <aside>
          <i aria-hidden="true">{{ iconOf(large.id) }}</i>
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
i {
  font-style: normal;
  display: grid;
  place-items: center;
  background: #1f272f;
  border-radius: 8px;
}
.three {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.now {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr);
  padding: 0;
  overflow: hidden;
  text-align: left;
  color: var(--text);
  background: var(--panel);
}
.now i {
  font-size: 40px;
  border-radius: 0;
}
.text {
  display: grid;
  gap: 3px;
  align-content: center;
  padding: 10px 14px;
}
.text em {
  font-style: normal;
  font-size: 13px;
  color: var(--dim);
}
.text b {
  font-size: 16px;
}
u {
  color: var(--accent);
  text-decoration: none;
  font-size: 14px;
}
.three.small {
  gap: 6px;
}
.small .now {
  grid-template-columns: 52px minmax(0, 1fr);
  background: rgb(26 33 40 / 0.9);
}
.small .now i {
  font-size: 26px;
}
.small .text {
  gap: 1px;
  padding: 6px 10px;
}
.small .text b {
  font-size: 14px;
}
.small .text small {
  font-size: 12px;
}
aside > i {
  height: 120px;
  font-size: 68px;
  border-radius: 10px;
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
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 8px;
}
.cards button {
  display: grid;
  grid-template-columns: 46px minmax(0, 1fr);
  align-items: start;
  gap: 10px;
  padding: 10px 12px;
  text-align: left;
}
.cards i {
  height: 46px;
  font-size: 25px;
}
.cards span {
  display: grid;
  gap: 3px;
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
  .three {
    grid-template-columns: 1fr;
  }
  aside > i {
    display: none;
  }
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
