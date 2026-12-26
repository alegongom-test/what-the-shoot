<script setup lang="ts">
import { drawPlan, isTouch } from '@wts/render';
import { listMaps, loadMap, type MapInfo } from '@wts/maps';
import { modeById, MODES } from '@wts/sim';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, type Directive } from 'vue';
import { character, settings } from '../settings';
import Arsenal from './Arsenal.vue';
import BotsPicker from './BotsPicker.vue';
import CharacterPreview from './CharacterPreview.vue';
import OnlinePanel from './OnlinePanel.vue';
import SettingsPanel from './SettingsPanel.vue';

defineProps<{ error?: string }>();
defineEmits<{ play: []; character: [] }>();

const maps = shallowRef<MapInfo[]>([]);
const showSettings = ref(false);
const showOnline = ref(false);
const wide = ref(innerWidth > 1080);
const mode = computed(() => modeById(settings.mode));
const map = computed(() => maps.value.find((m) => m.id === settings.map) ?? maps.value[0]);

function refresh() {
  maps.value = listMaps();
  if (!maps.value.some((m) => m.id === settings.map)) settings.map = maps.value[0]!.id;
}
/** Draws the plan of a map on its canvas (the key changes when the map does). */
const vPlan: Directive<HTMLCanvasElement, string> = {
  mounted(el, { value }) {
    const m = loadMap(value);
    if (m) drawPlan(el, m.plan, m.lifts);
  },
};
function pickMap(m: MapInfo) {
  settings.map = m.id;
  const n = loadMap(m.id)?.bots;
  if (n === undefined) return;
  settings.bots = isTouch() ? Math.min(n, 5) : n;
  // Even teams, with the player in the first one.
  settings.enemies = Math.max(1, Math.ceil(settings.bots / 2));
  settings.allies = Math.max(0, settings.bots - settings.enemies);
}
const resize = () => (wide.value = innerWidth > 1080);
onMounted(() => {
  refresh();
  addEventListener('resize', resize);
  // Coming back from the editor's tab: its maps may have changed.
  addEventListener('focus', refresh);
});
onBeforeUnmount(() => {
  removeEventListener('resize', resize);
  removeEventListener('focus', refresh);
});
</script>

<template>
  <div class="menu">
    <header>
      <h1>What the Shoot</h1>
      <nav>
        <button @click="$emit('character')">Personaje</button>
        <a class="button" href="editor/" target="wts-editor">Editor de mapas</a>
        <button @click="showSettings = true">Ajustes</button>
      </nav>
    </header>

    <main>
      <div class="setup">
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <section>
          <h2>Modo</h2>
          <div class="modes">
            <button v-for="m in MODES" :key="m.id" :class="{ on: settings.mode === m.id }" @click="settings.mode = m.id">{{ m.name }}</button>
          </div>
          <p class="about">{{ mode.description }}</p>
        </section>

        <section>
          <h2>Mapa</h2>
          <div class="maps">
            <button v-for="m in maps" :key="m.id" class="map" :class="{ on: settings.map === m.id }" @click="pickMap(m)">
              <canvas :key="m.id + m.updatedAt" v-plan="m.id" width="300" height="190" />
              <span>{{ m.name }}</span>
              <small v-if="!m.builtin">Tuyo</small>
              <small v-else-if="m.max > 16">Hasta {{ m.max }}</small>
            </button>
            <a class="button map new" href="editor/" target="wts-editor"><b>+</b><span>Crear un mapa</span></a>
          </div>
          <p class="about">{{ map?.description || 'Mapa creado en el editor.' }}</p>
        </section>

        <section>
          <h2>{{ mode.teams ? 'Equipos' : settings.mode === 'practice' ? 'Maniquíes' : mode.coop ? 'Compañía' : mode.hide ? 'Jugadores' : 'Rivales' }}</h2>
          <BotsPicker alone />
        </section>

        <section v-if="mode.loadout !== 'ladder'">
          <h2>Equipo</h2>
          <Arsenal :teams="mode.teams" :shop="mode.loadout === 'shop'" :hunt="!!mode.hide" />
        </section>
      </div>

      <aside v-if="wide">
        <CharacterPreview :skin="character.skin" :weapon="settings.primary" :mods="settings.mods[settings.primary]" />
        <input v-model="settings.playerName" maxlength="16" aria-label="Tu nombre" placeholder="Tu nombre" />
      </aside>
    </main>

    <footer>
      <p><b>{{ mode.name }}</b> en {{ map?.name }}</p>
      <div class="go">
        <button class="net" @click="showOnline = true">Jugar online</button>
        <button class="primary play" @click="$emit('play')">Jugar</button>
      </div>
    </footer>

    <div v-if="showSettings" class="veil" @click.self="showSettings = false" @keydown.esc="showSettings = false">
      <div class="sheet" data-pad-scope role="dialog" aria-label="Ajustes">
        <div class="top"><h2>Ajustes</h2><button data-pad-back @click="showSettings = false">Cerrar</button></div>
        <SettingsPanel />
      </div>
    </div>
    <div v-if="showOnline" class="veil" @click.self="showOnline = false" @keydown.esc="showOnline = false">
      <div class="sheet" data-pad-scope role="dialog" aria-label="Jugar online">
        <div class="top"><h2>Jugar online</h2><button data-pad-back @click="showOnline = false">Cerrar</button></div>
        <OnlinePanel :map="map?.name ?? ''" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.menu {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-rows: auto 1fr auto;
}
header,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px max(24px, env(safe-area-inset-left));
}
header h1 {
  font-size: 24px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
nav {
  display: flex;
  gap: 8px;
}
a.button {
  text-decoration: none;
}
main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  min-height: 0;
}
.setup {
  overflow-y: auto;
  padding: 8px 24px 28px max(24px, env(safe-area-inset-left));
  display: grid;
  gap: 26px;
  align-content: start;
}
section > h2 {
  font-size: 18px;
  margin-bottom: 10px;
}
.about {
  color: var(--dim);
  margin-top: 8px;
  max-width: 65ch;
}
.modes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.modes button {
  padding: 10px 16px;
  font-weight: 600;
}
.maps {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
}
.map {
  position: relative;
  padding: 0 0 8px;
  display: grid;
  gap: 6px;
  overflow: hidden;
  background: var(--panel);
  text-align: center;
}
.map canvas {
  width: 100%;
  display: block;
  background: #1f272f;
}
.map small {
  position: absolute;
  top: 6px;
  right: 6px;
  background: var(--accent);
  color: var(--accent-ink);
  border-radius: 5px;
  padding: 1px 7px;
  font-weight: 700;
}
.map.new {
  align-content: center;
  border-style: dashed;
  color: var(--dim);
  min-height: 120px;
  padding: 0;
}
.map.new b {
  font-size: 30px;
  line-height: 1;
  font-weight: 400;
}
aside {
  width: min(34vw, 520px);
  position: relative;
}
aside input {
  position: absolute;
  bottom: 16px;
  left: 50%;
  translate: -50% 0;
  width: 200px;
  text-align: center;
  font-weight: 650;
}
footer {
  border-top: 1px solid var(--line);
  background: var(--panel);
  padding-bottom: max(12px, env(safe-area-inset-bottom));
}
.go {
  display: flex;
  gap: 10px;
}
.net {
  font-size: 17px;
  font-weight: 650;
  padding: 11px 22px;
}
.play {
  font-size: 19px;
  padding: 11px 54px;
}
.error {
  color: #ffb4ad;
  background: #4a1f1b;
  padding: 10px 14px;
  border-radius: 8px;
}
.veil {
  position: absolute;
  inset: 0;
  background: rgb(8 11 14 / 0.7);
  display: grid;
  place-items: center;
  z-index: 5;
}
.sheet {
  width: min(560px, 94vw);
  max-height: 92%;
  overflow-y: auto;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 20px 24px 26px;
}
.top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 18px;
}
@media (max-width: 1080px) {
  main {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 640px) {
  header {
    flex-wrap: wrap;
    padding: 10px 16px;
    gap: 8px;
  }
  .setup {
    padding: 6px 16px 20px;
  }
  .maps {
    grid-template-columns: 1fr 1fr;
  }
  .play {
    padding: 11px 26px;
  }
  .net {
    padding: 11px 14px;
  }
  footer > p {
    display: none;
  }
  .go {
    flex: 1;
  }
  .go button {
    flex: 1;
  }
  footer {
    padding-inline: 16px;
  }
}
@media (max-height: 460px) {
  header,
  footer {
    padding-block: 6px;
  }
}
</style>
