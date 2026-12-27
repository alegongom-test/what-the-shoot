<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watchEffect } from 'vue';
import { bindPad, brandOf, currentPad, DEFAULT_PAD, movedAxis, PAD_ACTIONS, PAD_LIMITS, padName, padsAllowed, pressedCodes, sticks, type PadAction, type PadAxes } from '../engine/gamepad';
import { device } from '../engine/device';
import { settings } from '../settings';
import PadDrawing from './PadDrawing.vue';

/** Setup of the game controller: what each button does and how the sticks respond, seen live. */
const cfg = settings.pad;
const allowed = padsAllowed();
const info = ref<{ name: string; brand: 'xbox' | 'playstation'; standard: boolean; vibrates: boolean } | null>(null);
const down = shallowRef<string[]>([]);
const move = ref({ x: 0, y: 0 });
const look = ref({ x: 0, y: 0 });
const message = ref('');

/** The button being chosen, once everything that was down is up. */
const waiting = ref<{ action: PadAction; armed: boolean } | null>(null);
const STICKS = ['Mueve hacia la derecha la palanca para andar', 'Ahora la misma, hacia abajo', 'Mueve hacia la derecha la palanca para mirar', 'Y la misma, hacia abajo'];
const learning = ref<{ step: number; rest: number[] | null; got: string[] } | null>(null);

// While it waits for a button, the pad doesn't move around the menu.
watchEffect(() => (device.busy = !!waiting.value || !!learning.value));

const brand = computed(() => (cfg.names === 'auto' ? (info.value?.brand ?? 'xbox') : cfg.names));
const standard = computed(() => info.value?.standard ?? true);
const nameOf = (code: string) => padName(code, brand.value, standard.value);
const pct = (v: number) => `${Math.round(v * 100)} %`;

let frame = 0;
function read() {
  frame = requestAnimationFrame(read);
  const p = currentPad();
  if (!p) {
    if (info.value) {
      info.value = null;
      down.value = [];
      move.value = look.value = { x: 0, y: 0 };
      waiting.value = learning.value = null;
    }
    return;
  }
  const standardPad = p.mapping === 'standard';
  if (info.value?.name !== p.id || info.value.standard !== standardPad) info.value = { name: p.id, brand: brandOf(p.id), standard: standardPad, vibrates: !!p.vibrationActuator };
  const now = pressedCodes(p, cfg.axes);
  if (now.join() !== down.value.join()) down.value = now;
  const s = sticks(p, cfg);
  move.value = s.move;
  look.value = s.look;

  const w = waiting.value;
  // A trigger may rest at one end of its axis, so what's down at the start has to change first.
  if (w && !w.armed) w.armed = !now.some((c) => c[0] === 'b');
  else if (w && now.length) {
    const code = now.find((c) => c[0] === 'b') ?? now[0]!;
    const r = bindPad(cfg.keys, w.action, code);
    cfg.keys = r.keys;
    waiting.value = null;
    message.value = r.swapped ? `${nameOf(code)} era de «${PAD_ACTIONS[r.swapped]}», que ahora usa ${nameOf(r.keys[r.swapped])}.` : '';
  }
  if (learning.value) learn(p);
}

function learn(p: Gamepad) {
  const l = learning.value!;
  if (!l.rest) {
    l.rest = [...p.axes];
    return;
  }
  const back = l.got.length > l.step;
  const code = movedAxis(p, l.rest);
  if (back) {
    // Next one when the stick is back in the middle.
    if (code) return;
    l.step++;
    if (l.step < STICKS.length) return;
    cfg.axes = l.got as PadAxes;
    learning.value = null;
    message.value = 'Palancas asignadas.';
  } else if (code && !l.got.some((g) => g.slice(0, -1) === code.slice(0, -1))) l.got.push(code);
}

const stop = () => (waiting.value = learning.value = null);
function choose(action: PadAction) {
  const same = waiting.value?.action === action;
  stop();
  message.value = '';
  if (!same) waiting.value = { action, armed: false };
}
function learnSticks() {
  stop();
  message.value = '';
  learning.value = { step: 0, rest: null, got: [] };
}
function rumble() {
  void currentPad()?.vibrationActuator?.playEffect('dual-rumble', { duration: 250, strongMagnitude: 0.8, weakMagnitude: 0.5 }).catch(() => {});
}
function reset() {
  stop();
  Object.assign(cfg, structuredClone(DEFAULT_PAD));
  message.value = '';
}
function onKey(e: KeyboardEvent) {
  if (e.code !== 'Escape' || (!waiting.value && !learning.value)) return;
  // Only cancels: it doesn't close the settings too.
  e.preventDefault();
  e.stopPropagation();
  stop();
}
onMounted(() => {
  addEventListener('keydown', onKey, { capture: true });
  if (allowed) read();
});
onBeforeUnmount(() => {
  device.busy = false;
  removeEventListener('keydown', onKey, { capture: true });
  cancelAnimationFrame(frame);
});
</script>

<template>
  <div class="pad">
    <p class="note">Coge el mando cuando quieras: el juego cambia solo entre mando, teclado y pantalla táctil. En los menús, muévete con la cruceta o la palanca, acepta con {{ standard ? nameOf('b0') : nameOf(cfg.keys.jump) }} y vuelve con {{ standard ? nameOf('b1') : nameOf(cfg.keys.crouch) }}.</p>
    <section>
      <p v-if="!allowed" role="status">Este navegador no permite usar mandos, al menos en esta dirección. Prueba por HTTPS o en localhost.</p>
      <p v-else-if="!info" role="status"><b>Ningún mando detectado.</b> <span class="dim">Conéctalo por cable o Bluetooth y pulsa cualquier botón.</span></p>
      <p v-else role="status"><b class="ok">Mando conectado.</b> <span class="dim id">{{ info.name }}</span></p>
      <p v-if="info && !standard" class="dim">El navegador no conoce la disposición de este mando. Asigna las palancas y revisa los botones uno a uno.</p>
      <PadDrawing :brand="brand" :down="down" :left="cfg.swap ? look : move" :right="cfg.swap ? move : look" :dead="cfg.deadzone" :on="!!info" />
      <div class="field">
        <span>Nombres de los botones</span>
        <span class="seg">
          <button v-for="[id, n] in [['auto', 'Automático'], ['xbox', 'Xbox'], ['playstation', 'PlayStation']] as const" :key="id" :class="{ on: cfg.names === id }" :aria-pressed="cfg.names === id" @click="cfg.names = id">{{ n }}</button>
        </span>
      </div>
    </section>

    <section>
      <h3>Palancas y respuesta</h3>
      <label>Sensibilidad <b>{{ cfg.sensitivity.toFixed(2) }}</b><input v-model.number="cfg.sensitivity" type="range" :min="PAD_LIMITS.sensitivity[0]" :max="PAD_LIMITS.sensitivity[1]" step="0.05" /></label>
      <label>Zona muerta <b>{{ pct(cfg.deadzone) }}</b><input v-model.number="cfg.deadzone" type="range" :min="PAD_LIMITS.deadzone[0]" :max="PAD_LIMITS.deadzone[1]" step="0.01" /><small>Súbela si la vista se mueve sola con la palanca suelta.</small></label>
      <label class="check"><input v-model="cfg.invertY" type="checkbox" /> Invertir el eje vertical</label>
      <label class="check"><input v-model="cfg.swap" type="checkbox" /> Andar con la derecha y mirar con la izquierda</label>
      <label class="check"><input v-model="cfg.aimAssist" type="checkbox" /> Ayuda de apuntado: la vista va más despacio sobre un rival</label>
      <label class="check"><input v-model="cfg.toggleAim" type="checkbox" /> Apuntar con una pulsación (sin mantener)</label>
      <label class="check"><input v-model="cfg.toggleCrouch" type="checkbox" /> Agacharse con una pulsación (sin mantener)</label>
      <div class="row">
        <label class="check"><input v-model="cfg.vibration" type="checkbox" /> Vibración</label>
        <button v-if="info?.vibrates && cfg.vibration" class="small" @click="rumble">Probar</button>
        <small v-else-if="info && !info.vibrates">Este navegador no puede hacer vibrar el mando.</small>
      </div>
      <div class="row">
        <button :disabled="!info" @click="learning ? stop() : learnSticks()">{{ learning ? 'Cancelar' : 'Asignar las palancas' }}</button>
        <span v-if="learning" class="ask" role="status">{{ STICKS[learning.step] }} ({{ learning.step + 1 }} de {{ STICKS.length }})</span>
        <small v-else>Solo hace falta si van al revés o no responden.</small>
      </div>
    </section>

    <section>
      <h3>Botones</h3>
      <p class="dim">{{ info ? 'Elige una acción y pulsa el botón del mando. Al pulsar un botón se ilumina lo que hace.' : 'Conecta un mando para cambiarlos.' }}</p>
      <p class="dim">Cerca de un ascensor, el botón de recargar lo llama o elige planta. Contra los no muertos, el del arma recogida abre la tienda, y el de recargar, con el cargador lleno, coge el arma del baúl o quita la barricada o torreta que tienes delante.</p>
      <p v-if="message" class="ask" role="status">{{ message }}</p>
      <div class="keys">
        <button
          v-for="(name, a) in PAD_ACTIONS"
          :key="a"
          :disabled="!info"
          :class="{ on: waiting?.action === a, lit: down.includes(cfg.keys[a]) }"
          :aria-label="`${name}: ${nameOf(cfg.keys[a])}`"
          @click="choose(a)"
        >
          <span>{{ name }}</span><b>{{ waiting?.action === a ? 'Pulsa…' : nameOf(cfg.keys[a]) }}</b>
        </button>
      </div>
      <button class="reset" @click="reset">Volver a los ajustes de serie</button>
    </section>
  </div>
</template>

<style scoped>
.pad {
  display: grid;
  gap: 26px;
}
section {
  display: grid;
  gap: 12px;
}
h3 {
  margin: 0;
}
label:not(.check) {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
}
label input[type='range'],
label small {
  grid-column: 1 / -1;
}
b {
  font-variant-numeric: tabular-nums;
}
.note {
  background: var(--raised);
  border-radius: 8px;
  padding: 9px 12px;
}
.field {
  display: grid;
  gap: 6px;
  justify-items: start;
}
.row {
  gap: 10px;
}
.check {
  justify-self: start;
}
small,
.dim {
  color: var(--dim);
}
.id {
  overflow-wrap: anywhere;
}
.ok {
  color: var(--good);
}
.ask {
  color: var(--accent);
}
.small {
  padding: 3px 10px;
}
.keys {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 6px 10px;
}
.keys button {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  text-align: left;
}
.keys button:disabled {
  opacity: 0.75;
}
.keys .lit {
  background: var(--accent);
  color: var(--accent-ink);
}
.reset {
  justify-self: start;
}
</style>
