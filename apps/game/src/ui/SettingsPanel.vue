<script setup lang="ts">
import { isTouch } from '@wts/render';
import { ref } from 'vue';
import { install, offline } from '../offline';
import { LIMITS, settings } from '../settings';
import KeyBindings from './KeyBindings.vue';
import PadPanel from './PadPanel.vue';
import TouchEditor from './TouchEditor.vue';

defineProps<{ inGame?: boolean }>();
const touch = isTouch();
const placing = ref(false);
const tab = ref<'general' | 'keys' | 'pad'>('general');
const tabs = [['general', 'General'], ...(touch ? [] : [['keys', 'Teclado y ratón'] as const]), ['pad', 'Mando']] as const;
const pct = (v: number) => `${Math.round(v * 100)} %`;
</script>

<template>
  <div class="settings">
    <div class="seg tabs" role="group" aria-label="Apartados de los ajustes">
      <button v-for="[id, n] in tabs" :key="id" :class="{ on: tab === id }" :aria-pressed="tab === id" @click="tab = id">{{ n }}</button>
    </div>
    <template v-if="tab === 'general'">
      <section>
        <h3>Cámara y controles</h3>
        <label>Campo de visión <b>{{ settings.fov }}°</b><input v-model.number="settings.fov" type="range" :min="LIMITS.fov[0]" :max="LIMITS.fov[1]" /></label>
        <label v-if="!touch">Sensibilidad del ratón <b>{{ settings.sensitivity.toFixed(2) }}</b><input v-model.number="settings.sensitivity" type="range" min="0.1" max="3" step="0.05" /></label>
        <label v-else>Sensibilidad táctil <b>{{ settings.touchSensitivity.toFixed(2) }}</b><input v-model.number="settings.touchSensitivity" type="range" min="0.2" max="3" step="0.05" /></label>
        <label>Sensibilidad al apuntar <b>{{ settings.aimSensitivity.toFixed(2) }}</b><input v-model.number="settings.aimSensitivity" type="range" min="0.2" max="2" step="0.05" /></label>
        <label>Balanceo al correr <b>{{ pct(settings.headBob) }}</b><input v-model.number="settings.headBob" type="range" min="0" max="1" step="0.05" /></label>
        <label class="check"><input v-model="settings.invertY" type="checkbox" /> Invertir el eje vertical</label>
        <label class="check"><input v-model="settings.softFlash" type="checkbox" /> Destello suave: las cegadoras oscurecen la pantalla en vez de dejarla en blanco</label>
        <template v-if="touch">
          <label class="check"><input v-model="settings.aimAssist" type="checkbox" /> Ayuda de apuntado</label>
          <label class="check"><input v-model="settings.autoFire" type="checkbox" /> Disparo automático al apuntar a un rival</label>
          <div class="field"><button @click="placing = true">Colocar los controles</button><small>Mueve cada botón, cambia su tamaño o ponlos para zurdos.</small></div>
          <TouchEditor v-if="placing" @close="placing = false" />
        </template>
        <template v-else>
          <label class="check"><input v-model="settings.toggleAim" type="checkbox" /> Apuntar con un clic (sin mantener)</label>
          <label class="check"><input v-model="settings.toggleCrouch" type="checkbox" /> Agacharse con una pulsación (sin mantener)</label>
        </template>
      </section>
      <section>
        <h3>Sonido y gráficos</h3>
        <label>Volumen <b>{{ pct(settings.volume) }}</b><input v-model.number="settings.volume" type="range" min="0" max="1" step="0.05" /></label>
        <div class="field">
          <span>Calidad gráfica</span>
          <span class="seg">
            <button v-for="[id, n] in [['auto', 'Auto'], ['low', 'Baja'], ['medium', 'Media'], ['high', 'Alta']] as const" :key="id" :class="{ on: settings.quality === id }" @click="settings.quality = id">{{ n }}</button>
          </span>
          <small v-if="inGame">Se aplica en la próxima partida.</small>
        </div>
        <label class="check"><input v-model="settings.chat" type="checkbox" /> Mensajes rápidos entre jugadores</label>
        <label class="check"><input v-model="settings.roster" type="checkbox" /> Lista de jugadores durante la partida</label>
        <label class="check"><input v-model="settings.showFps" type="checkbox" /> Mostrar imágenes por segundo</label>
      </section>
      <section>
        <h3>Jugar sin conexión</h3>
        <p v-if="offline.state === 'ready'" role="status">El juego está guardado en este navegador: contra bots funciona sin conexión.</p>
        <p v-else-if="offline.state === 'saving'" role="status">Guardando el juego en este navegador…</p>
        <p v-else-if="offline.state === 'insecure'" class="dim">Esta dirección no es segura (HTTPS) y el navegador no permite guardar el juego. Abierto por HTTPS, se guarda solo.</p>
        <p v-else-if="offline.state === 'dev'" class="dim">En desarrollo no se guarda. Pruébalo con npm run build y npm start.</p>
        <p v-else class="dim">Este navegador no ha podido guardar el juego.</p>
        <div v-if="offline.canInstall" class="field"><button @click="install">Instalar como aplicación</button></div>
      </section>
    </template>
    <KeyBindings v-else-if="tab === 'keys'" />
    <PadPanel v-else />
  </div>
</template>

<style scoped>
.settings {
  display: grid;
  gap: 26px;
}
section {
  display: grid;
  gap: 12px;
}
label:not(.check) {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
}
label input[type='range'] {
  grid-column: 1 / -1;
}
b {
  font-variant-numeric: tabular-nums;
}
.field {
  display: grid;
  gap: 6px;
  justify-items: start;
}
small,
.dim {
  color: var(--dim);
}
</style>
