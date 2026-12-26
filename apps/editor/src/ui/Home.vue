<script setup lang="ts">
import { BUILTIN_MAPS, listUserMaps, loadMap, type GameMap } from '@wts/maps';
import { drawPlan } from '@wts/render';
import { ref, shallowRef, type Directive } from 'vue';
import { create, deleteMap, exportFile, importFile, open } from '../store';

/** The player's maps, and what to start a new one from. */
const mine = shallowRef(listUserMaps());
const error = ref('');
const asking = ref('');
const vPlan: Directive<HTMLCanvasElement, GameMap | string> = {
  mounted(el, { value }) {
    const m = typeof value === 'string' ? loadMap(value) : value;
    if (m) drawPlan(el, m.plan, m.lifts);
  },
};
async function pickFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (!f) return;
  try {
    await importFile(f);
  } catch (x) {
    error.value = (x as Error).message;
  }
}
function erase(id: string) {
  deleteMap(id);
  asking.value = '';
  mine.value = listUserMaps();
}
</script>

<template>
  <div class="home">
    <header>
      <h1>Editor de mapas</h1>
      <div class="row">
        <label class="button">Abrir fichero<input type="file" accept=".json,application/json" hidden @change="pickFile" /></label>
        <a class="button" href="../">Volver al juego</a>
      </div>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <section v-if="mine.length">
      <h2>Tus mapas</h2>
      <div class="grid">
        <article v-for="m in mine" :key="m.id">
          <button class="card" @click="open(m)"><canvas v-plan="m" width="300" height="190" /><span>{{ m.name }}</span></button>
          <div v-if="asking === m.id" class="row ask"><span>¿Borrarlo?</span><button class="danger" @click="erase(m.id)">Borrar</button><button @click="asking = ''">No</button></div>
          <div v-else class="row"><button @click="create(m.id)">Duplicar</button><button @click="exportFile(m)">Exportar</button><button @click="asking = m.id">Borrar</button></div>
        </article>
      </div>
    </section>
    <section>
      <h2>Empezar un mapa</h2>
      <div class="grid">
        <button class="card blank" @click="create()"><b>+</b><span>En blanco</span></button>
        <button v-for="b in BUILTIN_MAPS" :key="b.id" class="card" @click="create(b.id)"><canvas v-plan="b.id" width="300" height="190" /><span>A partir de {{ b.name }}</span></button>
      </div>
      <p>También puedes abrir un plano exportado de Walk Your Place (.wyp.json).</p>
    </section>
  </div>
</template>

<style scoped>
.home {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  padding: 20px max(24px, calc(50vw - 560px)) 40px;
  display: grid;
  gap: 26px;
  align-content: start;
}
header {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: space-between;
  align-items: center;
}
h1 {
  font-size: 26px;
  letter-spacing: -0.02em;
}
h2 {
  font-size: 18px;
  margin-bottom: 12px;
}
a {
  text-decoration: none;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
  gap: 14px;
}
article {
  display: grid;
  gap: 6px;
}
article .row button {
  padding: 3px 9px;
  font-size: 13px;
}
.ask {
  font-size: 13px;
}
.danger {
  background: #8d2b22;
}
.card {
  padding: 0 0 10px;
  overflow: hidden;
  display: grid;
  gap: 8px;
  background: var(--panel);
}
.card canvas {
  width: 100%;
  background: #1f272f;
}
.blank {
  align-content: center;
  border-style: dashed;
  min-height: 150px;
}
.blank b {
  font-size: 34px;
  font-weight: 400;
  line-height: 1;
}
section p {
  color: var(--dim);
  margin-top: 12px;
}
.error {
  color: #ffb4ad;
  background: #4a1f1b;
  padding: 10px 14px;
  border-radius: 8px;
}
</style>
