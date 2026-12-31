<script setup lang="ts">
import { cleanMods, damageAt, MAX_MODS, MOD_SLOTS, modsFor, permitted, STREAK_LEVELS, STREAKS, THROWABLES, weaponById, WEAPONS, weaponWith, REWARDS, type ModSlot, type StreakCounts, type WeaponClass, type WeaponDef } from '@wts/sim';
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import { settings } from '../settings';
import RewardsInfo from './RewardsInfo.vue';
import { weaponThumbs } from './thumbs';

/** Everything the player takes: weapons and their attachments, grenades and rewards. `compact`: during the match. */
const props = defineProps<{ compact?: boolean; teams?: boolean; /** Weapons are bought during the match: only what one starts with. */ shop?: boolean; /** Hide and seek: only guns, and nothing that explodes. */ hunt?: boolean; locked?: ReadonlySet<string>; /** Kills in a row for each level of rewards. */ counts?: StreakCounts }>();
const kills = computed(() => props.counts ?? REWARDS.normal);
const TABS = [['primary', 'Principal'], ['secondary', 'Secundaria'], ['throwable', 'Granada'], ['streaks', 'Recompensas']] as const;
const tab = ref<(typeof TABS)[number][0]>(props.shop ? 'secondary' : 'primary');
const tabs = computed(() => TABS.filter(([id]) => (id !== 'primary' || !props.shop) && (!props.hunt || id === 'primary' || id === 'secondary')));
watch(() => props.shop, (s) => (tab.value = s ? 'secondary' : 'primary'));
watch(tabs, (l) => l.some(([id]) => id === tab.value) || (tab.value = l[0]![0]));
const slot = computed(() => (tab.value === 'secondary' ? 'secondary' : 'primary'));
const thumbs = shallowRef<Record<string, string>>({});
const list = ref<HTMLElement>();

const FAMILIES: [string, WeaponClass[]][] = [['Todas', []], ['Fusiles', ['rifle']], ['Subfusiles', ['smg']], ['Escopetas', ['shotgun']], ['Precisión', ['sniper']], ['Pesadas', ['lmg', 'launcher']]];
const family = ref(0);
const weapons = computed(() => {
  const [, classes] = FAMILIES[family.value]!;
  return WEAPONS.filter((w) => w.slot === slot.value && !(props.hunt && w.projectile) && (slot.value === 'secondary' || !classes.length || classes.includes(w.class))).sort((a, b) => order(a) - order(b));
});
const order = (w: WeaponDef) => ['rifle', 'smg', 'shotgun', 'sniper', 'lmg', 'launcher', 'pistol'].indexOf(w.class);
const off = (id: string) => !!props.locked?.has(id);

/** What one will really carry: in hide and seek there's something else instead of a launcher. */
const chosen = computed(() => (props.hunt && weaponById(settings[slot.value]).projectile ? permitted(settings[slot.value], new Set([...(props.locked ?? []), ...WEAPONS.filter((w) => w.projectile).map((w) => w.id)])) : settings[slot.value]));
const mods = computed(() => settings.mods[chosen.value] ?? []);
const slots = computed(() => MOD_SLOTS.map((s) => ({ ...s, list: modsFor(chosen.value).filter((m) => m.slot === s.id) })).filter((s) => s.list.length));
const fitted = computed(() => modsFor(chosen.value).filter((m) => mods.value.includes(m.id)));
const taken = (s: ModSlot) => fitted.value.some((m) => m.slot === s);
const full = (s: ModSlot) => fitted.value.length >= MAX_MODS && !taken(s);

function toggle(id: string, s: ModSlot) {
  const own = modsFor(chosen.value);
  const rest = mods.value.filter((m) => own.find((x) => x.id === m)?.slot !== s);
  settings.mods[chosen.value] = [...cleanMods(chosen.value, mods.value.includes(id) ? rest : [...rest, id])];
}
function pickStreak(level: number, id: string) {
  settings.streaks = STREAK_LEVELS.map((l, i) => (l === level ? id : settings.streaks[i]!));
}

/** 0…1 bars, with what it would be without attachments. */
const bars = (w: WeaponDef): number[] => {
  const hit = w.projectile ? w.projectile.damage : damageAt(w, 20) * w.pellets;
  return [hit / 130, (w.burst ? w.burst.shots / ((w.burst.shots - 1) / w.rate + w.burst.pause) : w.rate) / 17, w.projectile ? 0.7 : w.range[1] / 90, 1 - (w.spread * 57 + w.recoil[0] * 57) / 9, (w.mobility - 0.7) / 0.38].map((v) => Math.min(1, Math.max(0.04, v)));
};
const NAMES = ['Daño a 20 m', 'Cadencia', 'Alcance', 'Control', 'Movilidad'];
const stats = computed(() => {
  const now = bars(weaponWith(chosen.value, cleanMods(chosen.value, mods.value, props.locked)));
  const base = bars(weaponById(chosen.value));
  return NAMES.map((name, i) => ({ name, now: now[i]!, base: base[i]! }));
});
const def = computed(() => weaponWith(chosen.value, cleanMods(chosen.value, mods.value, props.locked)));

/** The chosen weapon may be out of sight in the row. */
const show = () => nextTick(() => list.value?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }));
watch([tab, family], show);
onMounted(() => {
  setTimeout(() => {
    thumbs.value = weaponThumbs();
    if (props.compact) show();
  }, 30);
});
</script>

<template>
  <div class="arsenal" :class="{ compact }">
    <div class="tabs" role="group" aria-label="Equipo">
      <button v-for="[id, name] in tabs" :key="id" :class="{ on: tab === id }" :aria-pressed="tab === id" @click="tab = id">{{ name }}</button>
    </div>

    <p v-if="hunt && !compact" class="dim">Para cuando te toque buscar. Sin granadas, recompensas ni armas explosivas; cada disparo fallado te quita vida.</p>
    <template v-if="tab === 'primary' || tab === 'secondary'">
      <div v-if="tab === 'primary' && !compact" class="families" role="group" aria-label="Tipo de arma">
        <button v-for="([name], i) in FAMILIES" :key="name" :class="{ on: family === i }" :aria-pressed="family === i" @click="family = i">{{ name }}</button>
      </div>
      <div ref="list" class="weapons">
        <button v-for="w in weapons" :key="w.id" :class="{ on: chosen === w.id }" :aria-pressed="chosen === w.id" :disabled="off(w.id)" :title="off(w.id) ? 'Bloqueada en este servidor' : w.description" @click="settings[slot] = w.id">
          <img v-if="thumbs[w.id]" :src="thumbs[w.id]" alt="" /><span>{{ off(w.id) ? '🔒 ' : '' }}{{ w.name }}</span>
        </button>
      </div>
      <div class="detail">
        <div v-if="!compact" class="about">
          <p>{{ weaponById(chosen).description }}</p>
          <p class="nums">{{ def.mag }} {{ def.mag === 1 ? 'bala' : 'balas' }} · recarga {{ (def.shellByShell ? def.reload * def.mag : def.reload).toFixed(1) }} s<template v-if="def.silenced"> · silenciada</template></p>
          <dl><template v-for="s in stats" :key="s.name"><dt>{{ s.name }}</dt><dd><i :style="{ width: `${Math.min(s.now, s.base) * 100}%` }" /><u v-if="Math.abs(s.now - s.base) > 0.004" :class="{ less: s.now < s.base }" :style="{ width: `${Math.abs(s.now - s.base) * 100}%` }" /></dd></template></dl>
        </div>
        <p v-if="shop" class="dim">Empiezas con esta pistola, sin accesorios. Todo lo demás se compra durante la partida, con los puntos que ganas.</p>
        <div v-else class="mods">
          <p v-if="!slots.length" class="dim">Esta arma no admite accesorios.</p>
          <div v-for="s in slots" :key="s.id" class="slot" role="group" :aria-label="s.name">
            <h3>{{ s.name }}</h3>
            <div class="picks">
              <button v-for="m in s.list" :key="m.id" :class="{ on: mods.includes(m.id) }" :aria-pressed="mods.includes(m.id)" :disabled="off(m.id) || full(s.id)" :title="off(m.id) ? 'Bloqueado en este servidor' : `${m.pro}. ${m.con}.`" @click="toggle(m.id, s.id)">{{ off(m.id) ? '🔒 ' : '' }}{{ m.name }}</button>
            </div>
          </div>
          <p v-if="slots.length && !compact" class="dim">{{ fitted.length }} de {{ MAX_MODS }} accesorios</p>
          <ul v-if="fitted.length && !compact"><li v-for="m in fitted" :key="m.id"><b>{{ m.name }}</b> <span class="pro">{{ m.pro }}</span> · <span class="con">{{ m.con }}</span></li></ul>
        </div>
      </div>
    </template>

    <div v-else-if="tab === 'throwable'" class="cards">
      <button v-for="t in THROWABLES" :key="t.id" :class="{ on: settings.throwable === t.id }" :aria-pressed="settings.throwable === t.id" :disabled="off(t.id)" @click="settings.throwable = t.id">
        <b>{{ off(t.id) ? '🔒 ' : '' }}{{ t.name }}</b><small>{{ t.description }}</small>
      </button>
    </div>

    <template v-else>
      <RewardsInfo :counts="kills" :teams="teams" :locked="locked" @pick="pickStreak" />
      <div v-for="(level, i) in STREAK_LEVELS" :key="level" class="level">
        <h3>{{ kills[i] }} bajas seguidas</h3>
        <div class="cards">
          <button v-for="s in STREAKS.filter((x) => x.level === level)" :key="s.id" :class="{ on: settings.streaks[i] === s.id }" :aria-pressed="settings.streaks[i] === s.id" :disabled="off(s.id)" @click="pickStreak(level, s.id)">
            <b>{{ off(s.id) ? '🔒 ' : '' }}{{ s.name }}</b><small>{{ s.description }}</small>
          </button>
        </div>
      </div>
      <p v-if="!teams && !shop && settings.streaks.includes('chaos')" class="dim">Desconcierto no funciona sin equipos: en este modo recibirás otra recompensa.</p>
    </template>
  </div>
</template>

<style scoped>
.arsenal {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.arsenal > * {
  min-width: 0;
}
.tabs,
.families,
.picks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tabs button {
  padding: 8px 16px;
  font-weight: 650;
}
.families button {
  padding: 4px 12px;
  font-size: 14px;
}
.weapons {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
  gap: 8px;
}
.weapons button {
  display: grid;
  gap: 4px;
  justify-items: center;
  align-content: end;
  background: var(--panel);
  padding: 8px;
  min-height: 86px;
}
.weapons img {
  width: 100%;
  max-width: 140px;
}
.detail {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px 32px;
}
.about {
  display: grid;
  gap: 8px;
  align-content: start;
  color: var(--dim);
}
.nums {
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 5px 12px;
  align-items: center;
  margin: 0;
  font-size: 13px;
}
dd {
  margin: 0;
  height: 6px;
  border-radius: 3px;
  background: var(--raised);
  display: flex;
  overflow: hidden;
}
dd i {
  background: var(--text);
  transition: width 0.2s;
}
dd u {
  background: var(--good);
}
dd u.less {
  background: var(--bad);
}
.mods {
  display: grid;
  gap: 8px;
  align-content: start;
}
.slot {
  display: grid;
  grid-template-columns: 84px 1fr;
  align-items: center;
  gap: 8px;
}
h3 {
  margin: 0;
}
.picks button {
  padding: 4px 10px;
  font-size: 13px;
}
.dim {
  color: var(--dim);
  font-size: 13px;
}
ul {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  color: var(--dim);
}
ul b {
  color: var(--text);
}
.pro {
  color: var(--good);
}
.con {
  color: #ff8a80;
}
.cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.cards button {
  display: grid;
  gap: 3px;
  align-content: start;
  text-align: left;
  background: var(--panel);
}
.cards small {
  color: var(--dim);
}
.level {
  display: grid;
  gap: 6px;
}

.compact {
  gap: 8px;
}
.compact .tabs button {
  padding: 4px 12px;
  font-size: 14px;
}
.compact .weapons {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 2px;
}
.compact .weapons button {
  flex: 0 0 auto;
  width: 104px;
  min-height: 0;
  padding: 5px 6px;
  font-size: 13px;
  background: rgb(26 33 40 / 0.9);
}
.compact .weapons img {
  height: 34px;
  width: auto;
  filter: brightness(1.7);
}
.compact .detail {
  grid-template-columns: 1fr;
}
.compact .mods {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  align-items: center;
}
.compact .slot {
  display: flex;
  gap: 6px;
}
.compact .slot h3 {
  color: var(--text);
}
.compact .picks button {
  padding: 3px 8px;
}
.compact .cards button {
  padding: 5px 10px;
  background: rgb(26 33 40 / 0.9);
}
.compact .level {
  grid-template-columns: 78px 1fr;
  align-items: center;
}
.compact .level h3 {
  color: var(--text);
}
.compact .level small {
  display: none;
}
@media (max-width: 760px) {
  .detail {
    grid-template-columns: 1fr;
  }
  .weapons {
    grid-template-columns: repeat(auto-fill, minmax(98px, 1fr));
  }
  .arsenal:not(.compact) .cards {
    grid-template-columns: 1fr;
  }
  .tabs button {
    padding: 8px 11px;
  }
}
@media (max-height: 480px) {
  .compact {
    gap: 5px;
  }
  .compact .weapons button {
    width: 84px;
    font-size: 12px;
    padding: 3px 4px;
  }
  .compact .weapons img {
    height: 24px;
  }
  .compact .picks button,
  .compact .slot h3 {
    font-size: 12px;
  }
  .compact .cards small {
    font-size: 11px;
  }
}
</style>
