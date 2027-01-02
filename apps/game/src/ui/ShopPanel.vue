<script setup lang="ts">
import { BOOSTS, BOX, BUILDS, carryOf, crazyForSale, DEARER, EXTRAS, FOES, GIFTS, MOD_SLOTS, modById, modsForSale, noSale, POWERS, priceOf, STREAK_LEVELS, STREAKS, weaponById, weaponsForSale, type WeaponClass } from '@wts/sim';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { actionOf } from '../engine/bindings';
import { device, hint } from '../engine/device';
import type { Game } from '../engine/Game';
import { settings } from '../settings';
import { weaponThumbs } from './thumbs';

/** Against the undead: what points buy. In practice, everything there is, for free. The match goes on meanwhile. */
const props = defineProps<{ game: Game }>();
const hud = computed(() => props.game.hud);
const TABS = [['basic', 'Lo básico'], ['foes', 'No muertos'], ['weapons', 'Armas'], ['crazy', 'Armas locas'], ['mods', 'Accesorios'], ['streaks', 'Recompensas'], ['powers', 'Mejoras'], ['builds', 'Defensas'], ['depot', 'Refuerzos'], ['box', 'Caja']] as const;
const lab = !!props.game.match.mode.lab;
const { depot, gates } = props.game.match;
const tabs = TABS.filter(([id]) => (id === 'depot' ? !!depot : lab ? id !== 'basic' && id !== 'box' : id !== 'foes' && id !== 'streaks'));
const tab = ref<(typeof TABS)[number][0]>(lab ? 'crazy' : hud.value.atDepot ? 'depot' : 'basic');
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
const item = (id: string, name: string, about = ''): Item => ({ id, name, about, price: lab ? 0 : priceOf(id, props.game.me)!, no: noSale(props.game.match, props.game.me, id) });
const basic = computed(() => (beat.value, EXTRAS.map((e) => item(e.id, e.name, e.description))));
const foes = computed(() => (beat.value, [item('z:none', 'Que se vayan todos', 'Deja el mapa sin no muertos.'), ...FOES.filter((f) => f.id !== 'egg').map((f) => item(`z:${f.id}`, f.name, f.boss ? 'Jefe' : ''))]));
const streaks = computed(() => (beat.value, STREAK_LEVELS.map((l, i) => ({ name: `${props.game.match.rewards[i]} bajas seguidas`, list: STREAKS.filter((s) => s.level === l).map((s) => item(`s:${s.id}`, s.name, s.description)) }))));
const boosts = computed(() => (beat.value, BOOSTS.map((b) => item(`b:${b.id}`, b.name, b.description))));
const gifts = computed(() => (beat.value, GIFTS.map((g) => item(`a:${g.id}`, g.name, g.description))));
/** The same three, where they're paid for. */
const stock = computed(() => (beat.value, GIFTS.map((g) => item(`d:${g.id}`, g.name, g.description))));
const { rules } = props.game.match;
const powers = computed(() => (beat.value, POWERS.map((e) => item(e.id, e.name, e.description))));
const builds = computed(() => (beat.value, BUILDS.filter((e) => (e.id === 'wall' ? rules.walls : rules.turrets)).map((e) => item(e.id, e.name, e.description))));
const crazy = computed(() => (beat.value, crazyForSale(props.game.match.locked).map((w) => ({ ...item(`w:${w.id}`, w.name, w.description), weapon: w.id }))));
const families = computed(() => (beat.value, FAMILIES.map(([name, classes]) => ({ name, list: weaponsForSale(props.game.match.locked).filter((w) => classes.includes(w.class)).map((w) => ({ ...item(`w:${w.id}`, w.name, w.description), weapon: w.id })) })).filter((f) => f.list.length)));
const slots = computed(() => {
  const list = (beat.value, modsForSale(props.game.match.weapon(props.game.me).state.id, props.game.match.locked));
  return MOD_SLOTS.map((s) => ({ name: s.name, list: list.filter((m) => m.slot === s.id).map((m) => item(`m:${m.id}`, m.name, `${m.pro}. ${m.con}.`)) })).filter((s) => s.list.length);
});
const points = computed(() => hud.value.horde?.points ?? 0);
/** The box people share: round amounts, and everything. */
const SUMS = [100, 250, 500, 1000, 2500];
const box = computed(() => (beat.value, props.game.match.horde?.box ?? 0));
const sums = (all: number) => [...SUMS.filter((n) => n < all), ...(all > 0 ? [all] : [])];
const puts = computed(() => sums(Math.floor(points.value)).filter((n) => n >= BOX.least));
const takes = computed(() => sums(box.value));
function move(n: number) {
  props.game.buy(`c:${n > 0 ? '+' : ''}${n}`);
  beat.value++;
}

/** With no room for another weapon: the one that's being bought, until it's known which one goes. */
const taking = ref<(Item & { weapon: string }) | null>(null);
const carried = computed(() => (beat.value, props.game.me.weapons.map((w, at) => ({ at, id: w.id, name: weaponById(w.id).name, mods: (w.mods ?? []).map((m) => modById(m)?.name).join(', '), active: at === props.game.me.current }))));
const room = computed(() => carried.value.length < (beat.value, carryOf(props.game.me)));
function take(i: Item & { weapon: string }) {
  if (room.value) buy(i);
  else taking.value = i;
}
/** Back to the list, to the one it was on. */
function keep() {
  const id = taking.value?.id;
  taking.value = null;
  void nextTick(() => document.querySelector<HTMLElement>(`.shop [data-item="${id}"]`)?.focus());
}
function replace(at: number) {
  const i = taking.value;
  taking.value = null;
  if (i) buy({ ...i, id: `${i.id}@${at}` });
}
function buy(i: Item) {
  props.game.buy(i.id);
  beat.value++;
}
function onKey(e: KeyboardEvent) {
  if (e.type !== 'keydown' || e.repeat) return;
  const action = actionOf(settings.keys, e.code);
  if (action !== 'shop' && e.code !== 'Escape') return;
  e.preventDefault();
  if (taking.value && action !== 'shop') keep();
  else props.game.closeShop();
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
        <button v-for="[id, name] in tabs" :key="id" :class="{ on: tab === id }" :aria-pressed="tab === id" @click="(tab = id), (taking = null)">{{ name }}</button>
      </div>
      <p class="points"><template v-if="lab">Todo gratis</template><template v-else><b>{{ points }}</b> puntos</template></p>
      <button class="close" :data-pad-back="taking ? null : ''" data-pad-menu @click="game.closeShop()">Cerrar<small v-if="!device.pad && hint('shop')" style="margin-left: 0.4em">{{ hint('shop') }}</small></button>
    </header>
    <div v-if="taking" class="body" data-pad-scope role="group" aria-label="Qué arma dejas">
      <h2>¿Cuál dejas por {{ taking.name }}?</h2>
      <p class="dim">{{ carried.length === 2 ? 'Llevas dos armas y no caben más' : 'Llevas tres armas y no caben más' }}: la que elijas se pierde, con sus accesorios y su munición.</p>
      <div class="guns swap">
        <button v-for="w in carried" :key="w.at" :class="{ primary: w.active }" @click="replace(w.at)">
          <img v-if="thumbs[w.id]" :src="thumbs[w.id]" alt="" /><b>{{ w.name }}</b><small>{{ w.mods || 'Sin accesorios' }}</small><em>{{ w.active ? 'Dejar esta (en la mano)' : 'Dejar esta' }}</em>
        </button>
      </div>
      <button class="cancel" data-pad-back @click="keep">No cambiar</button>
    </div>
    <div v-else class="body">
      <div v-if="tab === 'basic'" class="cards">
        <button v-for="i in basic" :key="i.id" :disabled="!!i.no || i.price > points" @click="buy(i)">
          <b>{{ i.name }}</b><small>{{ i.about }}</small><em :class="{ short: !i.no && i.price > points }">{{ i.no ?? (lab ? '' : i.price) }}</em>
        </button>
      </div>
      <template v-else-if="tab === 'weapons'">
        <p class="dim">{{ room ? 'Te cabe otra arma.' : 'No te caben más: al comprar eliges cuál dejas, y esa se pierde.' }}{{ lab ? '' : ` Cada arma que compras sube ${DEARER} puntos las siguientes.` }}</p>
        <section v-for="f in families" :key="f.name">
          <h3>{{ f.name }}</h3>
          <div class="guns">
            <button v-for="i in f.list" :key="i.id" :title="i.about" :data-item="i.id" :disabled="!!i.no || i.price > points" @click="take(i)">
              <img v-if="thumbs[i.weapon]" :src="thumbs[i.weapon]" alt="" /><b>{{ i.name }}</b><em :class="{ short: !i.no && i.price > points }">{{ i.no ?? (lab ? '' : i.price) }}</em>
            </button>
          </div>
        </section>
      </template>
      <template v-else-if="tab === 'crazy'">
        <p class="dim">{{ lab ? 'En las partidas, solo contra los no muertos.' : 'Solo contra los no muertos. A veces una de ellas aparece en un baúl por el mapa, mucho más barata.' }} {{ room ? 'Te cabe otra arma.' : 'No te caben más: al comprar eliges cuál dejas, y esa se pierde.' }}{{ lab ? '' : ` Cada arma que compras sube ${DEARER} puntos las siguientes; la del baúl, no.` }}</p>
        <p v-if="!crazy.length">En esta partida no hay.</p>
        <div class="cards">
          <button v-for="i in crazy" :key="i.id" :data-item="i.id" :disabled="!!i.no || i.price > points" @click="take(i)">
            <b>{{ i.name }}</b><small><img v-if="thumbs[i.weapon]" :src="thumbs[i.weapon]" alt="" />{{ i.about }}</small><em :class="{ short: !i.no && i.price > points }">{{ i.no ?? (lab ? '' : i.price) }}</em>
          </button>
        </div>
      </template>
      <template v-else-if="tab === 'foes'">
        <p class="dim">Aparecen delante de ti y van a por ti, pero aquí no pueden acabar contigo.</p>
        <div class="cards">
          <button v-for="i in foes" :key="i.id" :disabled="!!i.no" @click="buy(i)"><b>{{ i.name }}</b><small>{{ i.about }}</small><em v-if="i.no">{{ i.no }}</em></button>
        </div>
      </template>
      <template v-else-if="tab === 'streaks'">
        <p class="dim">Se guardan hasta tres. Úsalas con <b>{{ hint('power') || 'su botón' }}</b>, al cerrar esto.</p>
        <section v-for="s in [...streaks, { name: 'Lo que sueltan los no muertos', list: boosts }, { name: 'Caja de refuerzos', list: gifts }]" :key="s.name">
          <h3>{{ s.name }}</h3>
          <div class="cards">
            <button v-for="i in s.list" :key="i.id" :disabled="!!i.no" @click="buy(i)"><b>{{ i.name }}</b><small>{{ i.about }}</small><em v-if="i.no">{{ i.no }}</em></button>
          </div>
        </section>
      </template>
      <template v-else-if="tab === 'depot'">
        <p class="dim">Se compran junto a la caja verde de {{ gates!.nameOf(gates!.zoneAt(depot!)) }}. Una por ronda para todo el equipo.</p>
        <div class="cards">
          <button v-for="i in stock" :key="i.id" :disabled="!!i.no || i.price > points" @click="buy(i)">
            <b>{{ i.name }}</b><small>{{ i.about }}</small><em :class="{ short: !i.no && i.price > points }">{{ i.no ?? i.price }}</em>
          </button>
        </div>
      </template>
      <template v-else-if="tab === 'box'">
        <p class="dim">Para pasaros puntos entre jugadores; los bots no la usan. De lo que dejas se queda la mitad, y cualquiera puede sacarlo.</p>
        <p class="held">En la caja hay <b>{{ box }}</b> puntos</p>
        <section>
          <h3>Dejar puntos</h3>
          <p v-if="!puts.length" class="dim">Necesitas al menos {{ BOX.least }}.</p>
          <div class="cards sums">
            <button v-for="(n, i) in puts" :key="i" @click="move(n)"><b>{{ i === puts.length - 1 ? `Todo: ${n}` : n }}</b><small>Entran {{ Math.floor(n * BOX.keeps) }}</small></button>
          </div>
        </section>
        <section>
          <h3>Sacar puntos</h3>
          <p v-if="!takes.length" class="dim">Está vacía.</p>
          <div class="cards sums">
            <button v-for="(n, i) in takes" :key="i" @click="move(-n)"><b>{{ i === takes.length - 1 ? `Todo: ${n}` : n }}</b></button>
          </div>
        </section>
      </template>
      <template v-else-if="tab === 'powers' || tab === 'builds'">
        <p class="dim">{{ tab === 'powers' ? `Son para toda la partida, aunque caigas.${lab ? '' : ` Cada una que compras sube ${DEARER} puntos las siguientes.`}` : `Se levantan delante de ti. Caben ${rules.walls} barricadas y ${rules.turrets} torretas en total, y se gastan al usarse. ${lab ? '' : 'Si las quitas, recuperas la mitad de lo que les quede.'}` }}</p>
        <div class="cards">
          <button v-for="i in tab === 'powers' ? powers : builds" :key="i.id" :disabled="!!i.no || i.price > points" @click="buy(i)">
            <b>{{ i.name }}</b><small>{{ i.about }}</small><em :class="{ short: !i.no && i.price > points }">{{ i.no ?? (lab ? '' : i.price) }}</em>
          </button>
        </div>
      </template>
      <template v-else>
        <p class="dim">Para {{ hud.weapons.find((w) => w.active)?.name }}, el arma que llevas en la mano. Se pierden si cambias el arma por otra.</p>
        <p v-if="!slots.length">Esta arma no admite accesorios.</p>
        <section v-for="s in slots" :key="s.name">
          <h3>{{ s.name }}</h3>
          <div class="cards">
            <button v-for="i in s.list" :key="i.id" :disabled="!!i.no || i.price > points" @click="buy(i)">
              <b>{{ i.name }}</b><small>{{ i.about }}</small><em :class="{ short: !i.no && i.price > points }">{{ i.no ?? (lab ? '' : i.price) }}</em>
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
  width: min(1010px, calc(100vw - 24px));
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
  flex-wrap: wrap;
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
.cards small img {
  display: block;
  width: 116px;
  margin: 2px 0 4px;
}
h2 {
  font-size: 19px;
}
.guns.swap {
  grid-template-columns: repeat(auto-fit, minmax(150px, 220px));
}
.swap small {
  color: var(--dim);
}
.swap .primary small,
.swap .primary em {
  color: inherit;
}
.cancel {
  justify-self: start;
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
.cards.sums {
  grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
}
.held b {
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
</style>
