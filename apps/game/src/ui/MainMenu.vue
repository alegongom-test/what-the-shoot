<script setup lang="ts">
import { listMaps, RANDOM_MAP, type MapInfo } from '@wts/maps';
import { modeById, MODES, rewardsOf, rulesFor } from '@wts/sim';
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { account, ACCOUNTS, mayPlayOnline } from '../account';
import type { Chapter } from '../course/course';
import { CHAPTERS } from '../course/chapters';
import { course, hushCourse, left } from '../course/progress';
import { character, settings } from '../settings';
import AccountPanel from './AccountPanel.vue';
import Arsenal from './Arsenal.vue';
import BotsPicker from './BotsPicker.vue';
import CharacterPreview from './CharacterPreview.vue';
import { followHome, pickMap } from './home';
import MapPicker from './MapPicker.vue';
import OnlinePanel from './OnlinePanel.vue';
import RulesPicker from './RulesPicker.vue';
import SettingsPanel from './SettingsPanel.vue';

defineProps<{ error?: string }>();
defineEmits<{ play: []; character: []; lessons: []; lesson: [c: Chapter] }>();

const maps = shallowRef<MapInfo[]>([]);
const showSettings = ref(false);
const showOnline = ref(false);
const showAccount = ref(false);
const wide = ref(innerWidth > 1080);
const mode = computed(() => modeById(settings.mode));
/** Ways of playing the same thing go under one button. */
const family = computed(() => mode.value.of ?? mode.value.id);
const variants = computed(() => MODES.filter((m) => m.id === family.value || m.of === family.value));
const map = computed(() => (settings.map === RANDOM_MAP ? 'un mapa aleatorio' : (maps.value.find((m) => m.id === settings.map) ?? maps.value[0])?.name ?? ''));

function refresh() {
  maps.value = listMaps();
  if (settings.map !== RANDOM_MAP && !maps.value.some((m) => m.id === settings.map)) settings.map = maps.value[0]!.id;
}
followHome();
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
        <button @click="$emit('lessons')">Tutorial</button>
        <button v-if="account.status === 'in'" @click="showAccount = true">Cuenta</button>
        <button v-else-if="ACCOUNTS" @click="account.guest = false">Iniciar sesión</button>
        <button @click="$emit('character')">Personaje</button>
        <a class="button" href="editor/" target="wts-editor">Editor de mapas</a>
        <button @click="showSettings = true">Ajustes</button>
      </nav>
    </header>

    <main>
      <div class="setup">
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div v-if="left.length && !course.quiet" class="learn">
          <p v-if="left.length === CHAPTERS.length"><b>¿Es tu primera vez?</b> Aprende a jugar con misiones cortas, desde moverte hasta los no muertos.</p>
          <p v-else><b>Sigue con el tutorial: {{ left[0]!.name }}</b> {{ left[0]!.about }}</p>
          <span><button class="primary" @click="$emit('lesson', left[0]!)">{{ left.length === CHAPTERS.length ? 'Empezar el tutorial' : 'Seguir' }}</button><button @click="hushCourse">Ahora no</button></span>
        </div>
        <section>
          <h2>Modo</h2>
          <div class="modes">
            <button v-for="m in MODES.filter((x) => !x.of)" :key="m.id" :class="{ on: family === m.id }" :aria-pressed="family === m.id" @click="family === m.id || (settings.mode = m.id)">{{ m.name }}</button>
          </div>
          <span v-if="variants.length > 1" class="seg variants" role="group" aria-label="Variante">
            <button v-for="m in variants" :key="m.id" :class="{ on: settings.mode === m.id }" :aria-pressed="settings.mode === m.id" @click="settings.mode = m.id">{{ m.short }}</button>
          </span>
          <p class="about">{{ mode.description }}</p>
        </section>

        <section>
          <h2>Mapa</h2>
          <MapPicker :model-value="settings.map" :maps="maps" @update:model-value="pickMap" />
        </section>

        <section>
          <h2>{{ mode.teams ? 'Equipos' : mode.lab ? 'Maniquíes' : mode.coop ? 'Compañía' : mode.hide ? 'Jugadores' : 'Rivales' }}</h2>
          <BotsPicker alone />
        </section>

        <section v-if="rulesFor(mode).length">
          <h2>Modificadores</h2>
          <RulesPicker />
        </section>

        <section v-if="['free', 'shop'].includes(mode.loadout)">
          <h2>Equipo</h2>
          <Arsenal :teams="mode.teams" :shop="mode.loadout === 'shop'" :hunt="!!mode.hide" :counts="rewardsOf(mode)" />
        </section>
      </div>

      <aside v-if="wide">
        <CharacterPreview :skin="character.skin" :weapon="settings.primary" :mods="settings.mods[settings.primary]" />
        <b v-if="account.status === 'in'" class="who">{{ account.profile!.name }}</b>
        <input v-else v-model="settings.playerName" maxlength="16" aria-label="Tu nombre" placeholder="Tu nombre" />
      </aside>
    </main>

    <footer>
      <p><b>{{ mode.name }}</b> en {{ map }}<small v-if="!mayPlayOnline()">Sin iniciar sesión solo puedes jugar contra bots.</small></p>
      <div class="go">
        <button v-if="mayPlayOnline()" class="net" @click="showOnline = true">Jugar online</button>
        <button class="primary play" @click="$emit('play')">Jugar</button>
      </div>
    </footer>

    <div v-if="showSettings" class="veil" @click.self="showSettings = false" @keydown.esc="showSettings = false">
      <div class="sheet" data-pad-scope role="dialog" aria-label="Ajustes">
        <div class="top"><h2>Ajustes</h2><button data-pad-back @click="showSettings = false">Cerrar</button></div>
        <SettingsPanel />
      </div>
    </div>
    <div v-if="showAccount && account.status === 'in'" class="veil" @click.self="showAccount = false" @keydown.esc="showAccount = false">
      <div class="sheet big" data-pad-scope role="dialog" aria-label="Cuenta">
        <div class="top"><h2>{{ account.profile!.name }}</h2><button data-pad-back @click="showAccount = false">Cerrar</button></div>
        <AccountPanel @out="showAccount = false" />
      </div>
    </div>
    <div v-if="showOnline" class="veil" @click.self="showOnline = false" @keydown.esc="showOnline = false">
      <div class="sheet" data-pad-scope role="dialog" aria-label="Jugar online">
        <div class="top"><h2>Jugar online</h2><button data-pad-back @click="showOnline = false">Cerrar</button></div>
        <OnlinePanel :map="map" />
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
.variants {
  margin-top: 10px;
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
aside {
  width: min(34vw, 520px);
  position: relative;
}
aside input,
.who {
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
.learn {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
  padding: 14px 18px;
  border: 1px solid var(--accent);
  border-radius: 10px;
}
.learn p {
  flex: 1 1 260px;
}
.learn b {
  display: block;
  font-size: 16px;
}
.learn span {
  display: flex;
  gap: 8px;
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
.sheet.big {
  width: min(780px, 94vw);
}
footer small {
  display: block;
  color: var(--dim);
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
