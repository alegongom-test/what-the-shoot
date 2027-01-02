<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, watch } from 'vue';
import type { Game } from '../engine/Game';
import { BUTTONS, styleOf, type ButtonId } from '../engine/touchLayout';
import { settings } from '../settings';
import TouchIcon from './TouchIcon.vue';

/**
 * One side: a joystick that appears under the thumb (pushed all the way, it runs). The other one:
 * drag to look. Where everything goes is the player's choice (TouchEditor). The fire button also turns the view while it's held.
 */
const props = defineProps<{ game: Game }>();
const c = props.game.controls;
const RAD_PER_PIXEL = 0.0062;
const layout = computed(() => settings.touchLayout);
const reach = computed(() => 56 * layout.value.stick.s);
const at = (id: ButtonId) => styleOf(id, layout.value[id]);

const stick = reactive({ id: -1, x: 0, y: 0, dx: 0, dy: 0 });
const looks = new Map<number, { x: number; y: number }>();
const hud = computed(() => props.game.hud);
/** In the shape of an object, or about to be: the same buttons do other things. */
const hiding = computed(() => (hud.value.hunt && !hud.value.hunt.hunter ? hud.value.hunt : null));
const dark = computed(() => hud.value.hunt?.phase === 'choose' && hud.value.hunt.hunter);
const stickStyle = computed(() => {
  if (stick.id === -1) return { ...at('stick'), opacity: 0.55 * settings.touchOpacity };
  const d = BUTTONS.stick.size * layout.value.stick.s;
  return { width: `${d}px`, height: `${d}px`, left: `${stick.x - d / 2}px`, top: `${stick.y - d / 2}px`, opacity: settings.touchOpacity };
});

function stickDown(e: PointerEvent) {
  if (stick.id !== -1) return;
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  Object.assign(stick, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
}
function stickMove(e: PointerEvent) {
  if (e.pointerId !== stick.id) return;
  let dx = e.clientX - stick.x;
  let dy = e.clientY - stick.y;
  const l = Math.hypot(dx, dy);
  if (l > reach.value) [dx, dy] = [(dx / l) * reach.value, (dy / l) * reach.value];
  stick.dx = dx;
  stick.dy = dy;
  const dead = l < 9;
  c.right = dead ? 0 : dx / reach.value;
  c.forward = dead ? 0 : -dy / reach.value;
  c.sprint = !c.ads && l > reach.value * 1.25 && -dy > reach.value * 0.75;
}
function stickUp(e: PointerEvent) {
  if (e.pointerId !== stick.id) return;
  stick.id = -1;
  c.right = c.forward = 0;
  c.sprint = false;
}

function lookDown(e: PointerEvent) {
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
}
function lookMove(e: PointerEvent) {
  const p = looks.get(e.pointerId);
  if (!p) return;
  c.look((e.clientX - p.x) * RAD_PER_PIXEL, (e.clientY - p.y) * RAD_PER_PIXEL);
  p.x = e.clientX;
  p.y = e.clientY;
}
const lookUp = (e: PointerEvent) => looks.delete(e.pointerId);

function fireDown(e: PointerEvent) {
  lookDown(e);
  c.press('fire', true);
}
function fireUp(e: PointerEvent) {
  lookUp(e);
  c.press('fire', false);
}
function aim() {
  c.ads = !c.ads;
  if (c.ads) c.sprint = false;
}
function crouch() {
  c.crouch = !c.crouch;
}
/** Repairing takes holding it, even if the thumb slides off. */
function useDown(e: PointerEvent) {
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  c.press('use', true);
}
// The button may go away while it's held.
watch(() => !!hud.value.use, (on) => on || c.press('use', false));
function tap(k: 'reload' | 'grenade' | 'knife' | 'power' | 'use') {
  c.press(k, true);
  c.press(k, false);
}
onBeforeUnmount(() => c.release());
</script>

<template>
  <div class="touch" :style="{ '--o': settings.touchOpacity }" @contextmenu.prevent>
    <div class="zone move" :class="layout.stick.h" @pointerdown="stickDown" @pointermove="stickMove" @pointerup="stickUp" @pointercancel="stickUp" />
    <div class="zone look" :class="layout.stick.h" @pointerdown="lookDown" @pointermove="lookMove" @pointerup="lookUp" @pointercancel="lookUp" />
    <div class="stick" :style="stickStyle"><i :style="{ transform: stick.id === -1 ? '' : `translate(${stick.dx}px, ${stick.dy}px)` }" /></div>

    <button v-if="!dark && !hud.calm" class="b fire" :class="{ ready: hiding?.phase === 'choose' && hiding.copy }" :style="at('fire')" :aria-label="!hiding ? 'Disparar' : hiding.phase === 'choose' ? 'Copiar' : 'Golpear'" @pointerdown.prevent="fireDown" @pointermove="lookMove" @pointerup="fireUp" @pointercancel="fireUp"><TouchIcon :id="!hiding ? 'fire' : hiding.phase === 'choose' ? 'copy' : 'blow'" /></button>
    <button v-if="!hiding && !dark && !hud.calm" class="b aim" :class="{ on: hud.aiming }" :style="at('aim')" aria-label="Apuntar" @pointerdown.prevent="aim"><TouchIcon id="aim" /></button>
    <button v-if="!dark" class="b jump" :style="at('jump')" aria-label="Saltar" @pointerdown.prevent="c.press('jump', true)" @pointerup="c.press('jump', false)" @pointercancel="c.press('jump', false)"><TouchIcon id="jump" /></button>
    <button v-if="!dark" class="b crouch" :class="{ on: hiding ? hiding.fixed : hud.crouching }" :style="at('crouch')" :aria-label="!hiding ? 'Agacharse' : hiding.fixed ? 'Girar' : 'Quedarse quieto'" @pointerdown.prevent="crouch"><TouchIcon :id="!hiding ? 'crouch' : hiding.fixed ? 'reload' : 'settle'" /></button>
    <button v-if="!dark && !hud.calm && (!hiding || (hiding.phase === 'hunt' && hiding.copy))" class="b reload" :class="{ ready: hiding }" :style="at('reload')" :aria-label="hiding ? `Cambiar a ${hiding.copy}` : 'Recargar'" @pointerdown.prevent="tap('reload')"><TouchIcon :id="hiding ? 'copy' : 'reload'" /></button>
    <button v-if="hiding?.phase === 'hunt'" class="b nade" :style="at('nade')" aria-label="Silbar" @pointerdown.prevent="tap('grenade')"><TouchIcon id="whistle" /></button>
    <button v-if="hud.weapons.length > 1 && !hud.calm && !hiding && !dark" class="b swap" :style="at('swap')" aria-label="Cambiar de arma" @pointerdown.prevent="c.cycle = 1"><TouchIcon id="swap" /></button>
    <button v-if="hud.grenades && !hud.calm" class="b nade" :style="at('nade')" aria-label="Lanzar granada" @pointerdown.prevent="tap('grenade')"><TouchIcon id="nade" /><em>{{ hud.grenades }}</em></button>
    <button v-if="!hiding && !dark && !hud.calm" class="b knife" :style="at('knife')" aria-label="Cuchillo" @pointerdown.prevent="tap('knife')"><TouchIcon id="knife" /></button>
    <button v-if="hud.bank.length" class="b power" :style="at('power')" :aria-label="`Usar ${hud.bank[0]!.name}`" @pointerdown.prevent="tap('power')"><TouchIcon id="power" /><em v-if="hud.bank.length > 1">{{ hud.bank.length }}</em></button>
    <button v-if="hud.lift && !hud.lift.moving && !(hud.lift.here && !hud.lift.inside)" class="b use" :style="at('use')" :aria-label="hud.lift.inside ? 'Elegir planta' : 'Llamar al ascensor'" @pointerdown.prevent="tap('use')"><TouchIcon id="use" /></button>
    <button v-else-if="hud.use" class="b use" :style="at('use')" :disabled="!!hud.use.no" :aria-label="`${{ crate: 'Comprar', chest: 'Abrir', swap: 'Cambiar por', aid: 'Comprar', ride: 'Salir de', built: 'Quitar', mend: 'Mantener para reparar', gate: 'Abrir', depot: 'Elegir' }[hud.use.kind]} ${hud.use.name}`" @pointerdown.prevent="useDown" @pointerup="c.press('use', false)" @pointercancel="c.press('use', false)"><TouchIcon id="use" /></button>
    <button v-if="hud.sells && !hud.horde?.down" class="b shop" :style="at('shop')" aria-label="Tienda" @click="game.openShop()"><TouchIcon id="shop" /></button>
    <button v-if="settings.chat" class="b chat" :class="{ on: hud.talk }" :style="at('chat')" aria-label="Mensajes rápidos" @click="game.toggleTalk()"><TouchIcon id="chat" /></button>
    <button class="b pause" :style="at('pause')" aria-label="Pausa" @click="game.pause()"><TouchIcon id="pause" /></button>
  </div>
</template>

<style scoped>
.touch,
.zone {
  position: absolute;
  inset: 0;
}
.touch {
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.zone {
  touch-action: none;
}
.zone.move {
  top: 20%;
}
.move.l {
  right: 58%;
}
.look.l {
  left: 42%;
}
.move.r {
  left: 58%;
}
.look.r {
  right: 42%;
}
.stick {
  position: absolute;
  border: 2px solid rgb(255 255 255 / 0.4);
  border-radius: 50%;
  background: rgb(0 0 0 / 0.16);
  pointer-events: none;
  display: grid;
  place-items: center;
}
.stick i {
  width: 43%;
  height: 43%;
  border-radius: 50%;
  background: rgb(255 255 255 / 0.55);
}
.b {
  position: absolute;
  padding: 0;
  border-radius: 50%;
  border: 1.5px solid rgb(255 255 255 / 0.4);
  background: rgb(12 16 20 / 0.42);
  opacity: var(--o);
  display: grid;
  place-items: center;
  touch-action: none;
}
.b.ready {
  background: rgb(255 176 46 / 0.75);
}
.fire {
  background: rgb(200 40 25 / 0.5);
}
.b:active,
.b.on {
  background: rgb(255 194 71 / 0.5);
}
.use {
  background: rgb(30 120 170 / 0.6);
}
.power {
  background: rgb(200 140 20 / 0.55);
}
.b em {
  position: absolute;
  right: 2px;
  top: -4px;
  font-style: normal;
  font-weight: 700;
  font-size: 13px;
}
</style>
