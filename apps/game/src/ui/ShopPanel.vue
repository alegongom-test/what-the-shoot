<script setup lang="ts">
import { EXTRAS, MOD_PRICE, MOD_SLOTS, modsForSale, noSale, priceOf, weaponsForSale, type WeaponClass } from '@wts/sim';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { actionOf } from '../engine/bindings';
import { device, hint } from '../engine/device';
import type { Game } from '../engine/Game';
import { settings } from '../settings';
import { weaponThumbs } from './thumbs';

/** Against the undead: what points buy. The match goes on meanwhile. */
const props = defineProps<{ game: Game }>();
const hud = computed(() => props.game.hud);
const TABS = [['basic', 'Lo básico'], ['weapons', 'Armas'], ['mods', 'Accesorios']] as const;
const tab = ref<(typeof TABS)[number][0]>('basic');
const thumbs = shallowRef<Record<string, string>>({});
const FAMILIES: [string, WeaponClass[]][] = [['Pistolas', ['pistol']], ['Subfusiles', ['smg']], ['Escopetas', ['shotgun']], ['Fusiles', ['rifle']], ['Precisión', ['sniper']], ['Pesadas', ['lmg', 'launcher']]];

/** The match isn't reactive: a glance at it now and then, and right after buying. */
const beat = ref(0);
const timer = setInterval(() => beat.value++, 200);
interface Item {
  id: string;
  name: string;
  about: string;
  price: number;
  /** Why it can't be had, if it can't. */
  no: string | null;
}
const item = (id: string, name: string, about = ''): Item => ({ id, name, about, price: priceOf(id)!, no: noSale(props.game.match, props.game.me, id) });
const basic = computed(() => (beat.value, EXTRAS.map((e) => item(e.id, e.name, e.description))));
const families = computed(() => (beat.value, FAMILIES.map(([name, classes]) => ({ name, list: weaponsForSale(props.game.match.locked).filter((w) => classes.includes(w.class)).map((w) => ({ ...item(`w:${w.id}`, w.name, w.description), weapon: w.id })) })).filter((f) => f.list.length)));
const slots = computed(() => {
  const list = (beat.value, modsForSale(props.game.match.weapon(props.game.me).state.id, props.game.match.locked));
  return MOD_SLOTS.map((s) => ({ name: s.name, list: list.filter((m) => m.slot === s.id).map((m) => item(`m:${m.id}`, m.name, `${m.pro}. ${m.con}.`)) })).filter((s) => s.list.length);
});
const points = computed(() => hud.value.horde?.points ?? 0);

function buy(i: Item) {
  props.game.buy(i.id);
  beat.value++;
}
function onKey(e: KeyboardEvent) {
  if (e.type !== 'keydown' || e.repeat) return;
  const action = actionOf(settings.keys, e.code);
  if (action !== 'shop' && e.code !== 'Escape') return;
  e.preventDefault();
  props.game.closeShop();
}
onMounted(() => {
  addEventListener('keydown', onKey);
  setTimeout(() => (thumbs.value = weaponThumbs()), 30);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  removeEventListener('keydown', onKey);
});
</script>

<template>
  <div class="shop" data-pad-scope role="dialog" aria-label="Tienda">
    <header>
      <div class="tabs" role="group" aria-label="Qué comprar">
        <button v-for="[id, name] in TABS" :key="id" :class="{ on: tab === id }" :aria-pressed="tab === id" @click="tab = id">{{ name }}</button>
      </div>
      <p class="points"><b>{{ points }}</b> puntos</p>
      <button class="close" data-pad-back data-pad-menu @click="game.closeShop()">Cerrar<small v-if="!device.pad && hint('shop')" style="margin-left: 0.4em">{{ hint('shop') }}</small></button>
    </header>
    <div class="body">
      <div v-if="tab === 'basic'" class="cards">
        <button v-for="i in basic" :key="i.id" :disabled="!!i.no || i.price > points" @click="buy(i)">
          <b>{{ i.name }}</b><small>{{ i.about }}</small><em :class="{ short: !i.no && i.price > points }">{{ i.no ?? i.price }}</em>
        </button>
      </div>
      <template v-else-if="tab === 'weapons'">
        <p class="dim">Llevas dos como mucho: con las dos manos llenas, la nueva ocupa el sitio de {{ hud.weapons.find((w) => w.active)?.name ?? 'la que llevas' }}.</p>
        <section v-for="f in families" :key="f.name">
          <h3>{{ f.name }}</h3>
          <div class="guns">
            <button v-for="i in f.list" :key="i.id" :title="i.about" :disabled="!!i.no || i.price > points" @click="buy(i)">
              <img v-if="thumbs[i.weapon]" :src="thumbs[i.weapon]" alt="" /><b>{{ i.name }}</b><em :class="{ short: !i.no && i.price > points }">{{ i.no ?? i.price }}</em>
            </button>
          </div>
        </section>
      </template>
      <template v-else>
        <p class="dim">Para {{ hud.weapons.find((w) => w.active)?.name }}, a {{ MOD_PRICE }} puntos cada uno. Se pierden si cambias el arma por otra.</p>
        <p v-if="!slots.length">Esta arma no admite accesorios.</p>
        <section v-for="s in slots" :key="s.name">
          <h3>{{ s.name }}</h3>
          <div class="cards">
            <button v-for="i in s.list" :key="i.id" :disabled="!!i.no || i.price > points" @click="buy(i)">
              <b>{{ i.name }}</b><small>{{ i.about }}</small><em :class="{ short: !i.no && i.price > points }">{{ i.no ?? i.price }}</em>
            </button>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.shop {
  position: absolute;
  left: 50%;
  bottom: max(12px, env(safe-area-inset-bottom));
  translate: -50% 0;
  width: min(900px, calc(100vw - 24px));
  max-height: min(58dvh, 520px);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  background: rgb(18 23 28 / 0.93);
  border: 1px solid var(--line);
  border-radius: 14px;
}
header {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
}
.tabs {
  display: flex;
  gap: 6px;
}
.tabs button {
  font-weight: 650;
}
.points {
  margin-left: auto;
  white-space: nowrap;
}
.points b {
  color: var(--accent);
  font-size: 21px;
  font-variant-numeric: tabular-nums;
}
.close small {
  color: var(--dim);
}
.body {
  overflow-y: auto;
  padding: 14px 16px;
  display: grid;
  gap: 14px;
  align-content: start;
}
.dim {
  color: var(--dim);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(236px, 1fr));
  gap: 8px;
}
.cards button {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 10px;
  align-content: start;
  text-align: left;
}
.cards small {
  grid-row: 2;
  grid-column: 1 / -1;
  color: var(--dim);
}
.guns {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
  gap: 8px;
}
.guns button {
  display: grid;
  justify-items: center;
  gap: 2px;
}
.guns img {
  width: 100%;
  max-width: 120px;
}
em {
  font-style: normal;
  font-weight: 700;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
em.short {
  color: var(--bad);
}
button:disabled {
  opacity: 0.55;
}
@media (max-height: 480px) {
  .shop {
    max-height: calc(100dvh - 16px);
    bottom: 8px;
  }
  header {
    padding: 7px 10px;
    gap: 8px;
  }
  .tabs button,
  .close {
    padding: 5px 10px;
  }
  .body {
    padding: 8px 10px;
    gap: 8px;
  }
  .cards button {
    padding: 5px 10px;
    font-size: 13px;
  }
}
</style>
