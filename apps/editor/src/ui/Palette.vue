<script setup lang="ts">
import { CATALOG, CATALOG_CATEGORIES, normalizeText, WALL_KINDS } from '@wts/core';
import { WEAPONS } from '@wts/sim';
import { computed, ref, type Directive } from 'vue';
import { DEPOT_INK, GATE_INK, PICKUP_LOOK } from '../draw';
import { OPENINGS } from '../ops';
import { options, tool } from '../store';
import { picture, ready } from '../thumbs';
import NumberField from './NumberField.vue';

/** Choices of the tool in use. */
const search = ref('');
const category = ref('cobertura');
/** Spiral stairs can't be walked in the game. */
const ITEMS = CATALOG.filter((c) => c.id !== 'spiral-stairs');
const CATEGORIES = [...CATALOG_CATEGORIES].sort((a, b) => +(b.id === 'cobertura') - +(a.id === 'cobertura'));
const found = computed(() => {
  const q = normalizeText(search.value.trim());
  return q ? ITEMS.filter((c) => normalizeText(c.name).includes(q)) : ITEMS.filter((c) => c.category === category.value);
});
const paint = (el: HTMLCanvasElement, id: string) => {
  const p = picture(id, 'icon');
  if (!p || el.dataset.id === id) return;
  el.getContext('2d')!.clearRect(0, 0, el.width, el.height);
  el.getContext('2d')!.drawImage(p, 0, 0);
  el.dataset.id = id;
};
const vModel3d: Directive<HTMLCanvasElement, { id: string; n: number }> = {
  mounted: (el, { value }) => paint(el, value.id),
  updated: (el, { value }) => paint(el, value.id),
};
const GROUNDS = [
  { name: 'Hundimiento', set: { shape: 'area', height: -0.8, water: 0 } },
  { name: 'Elevación', set: { shape: 'area', height: 1, water: 0 } },
  { name: 'Charca', set: { shape: 'area', height: -0.8, water: 0.5 } },
  { name: 'Río', set: { shape: 'river', height: -0.8, water: 0.5 } },
] as const;
const PICKUPS = Object.entries(PICKUP_LOOK) as [keyof typeof PICKUP_LOOK, (typeof PICKUP_LOOK)[keyof typeof PICKUP_LOOK]][];
</script>

<template>
  <div v-if="tool !== 'select'" class="palette">
    <template v-if="tool === 'wall' || tool === 'rect'">
      <p>{{ tool === 'wall' ? 'Marca los puntos de la pared. Intro o Esc para terminar.' : 'Arrastra de una esquina a la contraria.' }}</p>
      <button v-for="k in WALL_KINDS" :key="k.id" :class="{ on: options.wall === k.id }" @click="options.wall = k.id">{{ k.name }}</button>
      <p>Las salas cerradas con muros llevan techo. Con vallas o setos son patios al aire libre.</p>
    </template>
    <template v-else-if="tool === 'opening'">
      <p>Pulsa sobre una pared.</p>
      <button v-for="o in OPENINGS" :key="o.id" :class="{ on: options.opening === o.id }" @click="options.opening = o.id">{{ o.name }}<small>{{ o.size.width }} × {{ o.size.height }} m</small></button>
    </template>
    <template v-else-if="tool === 'object'">
      <input v-model="search" type="search" placeholder="Buscar objeto" aria-label="Buscar objeto" />
      <select v-if="!search.trim()" v-model="category" aria-label="Categoría"><option v-for="c in CATEGORIES" :key="c.id" :value="c.id">{{ c.name }}</option></select>
      <div class="items">
        <button v-for="i in found" :key="i.id" :class="{ on: options.object === i.id }" :title="i.name" @click="options.object = i.id"><canvas v-model3d="{ id: i.id, n: ready }" width="112" height="84" />{{ i.name }}</button>
      </div>
      <p v-if="!found.length">Nada con ese nombre.</p>
      <p>R gira el objeto. Lo pequeño se apoya encima de lo que haya debajo.</p>
    </template>
    <template v-else-if="tool === 'relief'">
      <p>{{ options.ground.shape === 'river' ? 'Marca por dónde pasa el río. Intro o doble clic para terminar.' : 'Marca el contorno. Se cierra al volver al primer punto, con Intro o con doble clic.' }}</p>
      <button v-for="g in GROUNDS" :key="g.name" :class="{ on: options.ground.shape === g.set.shape && options.ground.height > 0 === g.set.height > 0 && options.ground.water > 0 === g.set.water > 0 }" @click="Object.assign(options.ground, g.set)">{{ g.name }}</button>
      <NumberField label="Altura" unit="m" :value="options.ground.height" :min="-2" :max="3" :step="0.1" @change="options.ground.height = $event" />
      <NumberField label="Ancho de la orilla" unit="m" :value="options.ground.bank" :min="0.3" :max="12" :step="0.1" @change="options.ground.bank = $event" />
      <NumberField v-if="options.ground.height < 0" label="Profundidad del agua" unit="m" :value="options.ground.water" :min="0" :max="2" :step="0.1" @change="options.ground.water = $event" />
      <NumberField v-if="options.ground.shape === 'river'" label="Ancho del río" unit="m" :value="options.ground.width" :min="1" :max="12" :step="0.5" @change="options.ground.width = $event" />
      <p>Solo en la planta baja. Los objetos se apoyan en el terreno. El agua frena a la gente, pero no a los no muertos.</p>
    </template>
    <p v-else-if="tool === 'light'">Pulsa donde quieras una lámpara de techo.</p>
    <template v-else>
      <h3>Aparición</h3>
      <button v-for="[t, n, c] in [[undefined, 'Cualquiera', '#f4f7f9'], ['a', 'Equipo azul', '#2f7de1'], ['b', 'Equipo rojo', '#e0402f']] as const" :key="n" :class="{ on: options.spot.kind === 'spawns' && options.spot.team === t }" @click="Object.assign(options.spot, { kind: 'spawns', team: t })"><i :style="{ background: c }" />{{ n }}</button>
      <h3>Recogibles</h3>
      <button v-for="[k, [c, n]] in PICKUPS" :key="k" :class="{ on: options.spot.kind === 'pickups' && options.spot.pickup === k }" @click="Object.assign(options.spot, { kind: 'pickups', pickup: k })"><i class="diamond" :style="{ background: c }" />{{ n }}</button>
      <select v-if="options.spot.kind === 'pickups' && options.spot.pickup === 'weapon'" v-model="options.spot.weapon" aria-label="Arma"><option v-for="w in WEAPONS" :key="w.id" :value="w.id">{{ w.name }}</option></select>
      <h3>Modo Zona caliente</h3>
      <button :class="{ on: options.spot.kind === 'zones' }" @click="options.spot.kind = 'zones'"><i style="background: #c38bff" />Zona</button>
      <h3>Contra los no muertos</h3>
      <button :class="{ on: options.spot.kind === 'gates' }" @click="options.spot.kind = 'gates'"><i class="square" :style="{ background: GATE_INK }" />Puerta de pago</button>
      <template v-if="options.spot.kind === 'gates'">
        <label>Nombre<input v-model="options.spot.gate" maxlength="24" /></label>
        <NumberField label="Precio" unit="puntos" :value="options.spot.price" :min="0" :max="20000" :step="250" @change="options.spot.price = Math.round($event)" />
        <p>Pulsa sobre un hueco de puerta. Las que tengan el mismo nombre se abren con un solo pago. Cada color es una zona; la clara, la inicial.</p>
      </template>
      <button :class="{ on: options.spot.kind === 'depot' }" @click="options.spot.kind = 'depot'"><i class="square" :style="{ background: DEPOT_INK }" />Baúl de refuerzos</button>
      <p v-if="options.spot.kind === 'depot'">Hay uno por mapa. Ponlo dentro de una zona cerrada.</p>
      <h3>Entre plantas</h3>
      <button :class="{ on: options.spot.kind === 'lifts' }" @click="options.spot.kind = 'lifts'"><i class="square" />Ascensor</button>
      <p v-if="options.spot.kind === 'lifts'">Pulsa por fuera, junto a la pared exterior. Une todas las plantas y abre solo los huecos.</p>
    </template>
  </div>
</template>

<style scoped>
.palette {
  width: 236px;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  background: var(--panel);
  border-right: 1px solid var(--line);
}
.palette > button {
  text-align: left;
  display: flex;
  align-items: center;
  gap: 9px;
}
.palette small {
  color: var(--dim);
  margin-left: auto;
}
label {
  color: var(--dim);
  font-size: 13px;
}
p {
  color: var(--dim);
  font-size: 13px;
}
h3 {
  margin: 10px 0 2px;
}
h3:first-child {
  margin-top: 0;
}
.items {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.items button {
  padding: 4px 4px 6px;
  font-size: 12px;
  line-height: 1.25;
  display: grid;
  justify-items: center;
  align-content: start;
  gap: 3px;
}
.items canvas {
  width: 84px;
  height: 63px;
}
i {
  width: 13px;
  height: 13px;
  border-radius: 50%;
  flex: none;
}
i.square {
  border-radius: 2px;
  background: #6fb7e0;
}
i.diamond {
  border-radius: 2px;
  rotate: 45deg;
}
@media (max-width: 820px) {
  .palette {
    width: 178px;
    padding: 10px;
  }
  .items {
    grid-template-columns: 1fr;
  }
}
</style>
