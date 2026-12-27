<script setup lang="ts">
import { gifts, weaponById } from '@wts/sim';
import { computed, onMounted, ref, shallowRef } from 'vue';
import { ADS, prepareAd, watchAd } from '../ads';
import type { Game } from '../engine/Game';
import type { Link } from '../engine/link';
import { weaponThumbs } from './thumbs';

/** Against the undead, before starting: three weapons at random to begin with one, perhaps after an advert. */
const props = defineProps<{ game: Game; online?: Link }>();
const rule = computed(() => props.game.match.rules.gift);
const advert = computed(() => ADS && rule.value === 1);
/** Against bots there's nobody else to draw them. */
const own = shallowRef<{ list: string[]; first: string | null } | null>(null);
const drawn = computed(() => (props.online ? props.online.state.gifts : own.value));
const busy = ref(false);
const message = ref('');
const thumbs = shallowRef<Record<string, string>>({});
onMounted(() => {
  if (advert.value) prepareAd();
  setTimeout(() => (thumbs.value = weaponThumbs()), 30);
});

async function draw() {
  message.value = '';
  if (advert.value) {
    busy.value = true;
    const w = await watchAd((q) => props.game.hush(q));
    busy.value = false;
    if (w === 'closed') return void (message.value = 'Hay que ver el anuncio entero para elegir arma.');
    if (w === 'none') message.value = 'Ahora no hay anuncios: esta vez va sin él.';
  }
  // It may have started meanwhile.
  if (!props.game.waiting) return;
  if (props.online) return props.online.send({ t: 'gifts' });
  own.value = { list: gifts(props.game.match.locked), first: null };
  props.game.setFirst(null);
}
function pick(first: string | null) {
  if (props.online) return props.online.send({ t: 'first', weapon: first });
  own.value = { ...own.value!, first };
  props.game.setFirst(first);
}
</script>

<template>
  <section v-if="rule" class="gift">
    <h3>Arma inicial</h3>
    <template v-if="drawn">
      <div class="cards" role="group" aria-label="Arma inicial">
        <button v-for="id in drawn.list" :key="id" :class="{ on: drawn.first === id }" :aria-pressed="drawn.first === id" @click="pick(id)">
          <img v-if="thumbs[id]" :src="thumbs[id]" alt="" /><b>{{ weaponById(id).name }}</b><small>{{ weaponById(id).description }}</small>
        </button>
      </div>
      <p class="dim">{{ drawn.first ? 'Empiezas con ella y con tu pistola. Puedes cambiar hasta que empiece la partida.' : 'Elige una para empezar con ella y con tu pistola.' }}</p>
      <div class="row">
        <button v-if="drawn.first" @click="pick(null)">Solo la pistola</button>
        <button v-if="advert" :disabled="busy" @click="draw">Ver otro anuncio para sacar otras tres</button>
      </div>
    </template>
    <template v-else>
      <p class="dim">Saca tres armas al azar y empieza la partida con una de ellas, además de tu pistola.</p>
      <button :disabled="busy" @click="draw">{{ advert ? 'Ver un anuncio y elegir arma' : 'Sacar tres armas' }}</button>
    </template>
    <p v-if="message" class="dim" role="status">{{ message }}</p>
  </section>
</template>

<style scoped>
.gift {
  display: grid;
  gap: 8px;
  justify-items: start;
  margin-bottom: 14px;
}
.cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  width: 100%;
}
.cards button {
  display: grid;
  gap: 3px;
  align-content: start;
  text-align: left;
  padding: 8px 10px;
}
img {
  width: 100%;
  height: 46px;
  object-fit: contain;
}
.dim,
small {
  color: var(--dim);
}
@media (max-width: 560px) {
  .cards small {
    display: none;
  }
}
</style>
