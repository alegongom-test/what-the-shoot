<script setup lang="ts">
import {
  CharacterSkin, FINISHES, kindOf, PALETTES, parseSkin, PATTERNS, PIECE_KINDS, pieceName, PIECES, PRESETS, randomSkin, sideOf, SKIN_TONES, twinOf, type FinishId, type Paint, type PatternId, type PieceId, type PieceSkin,
} from '@wts/render';
import { WEAPONS } from '@wts/sim';
import { computed, ref } from 'vue';
import { character, settings } from '../settings';
import CharacterPreview from './CharacterPreview.vue';
import { contrasted, swatch } from './thumbs';

defineEmits<{ close: [] }>();
const selected = ref<PieceId | 'weapon'>('torso');
const both = ref(true);
const message = ref('');
const undo = ref<CharacterSkin[]>([]);
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

const skin = computed(() => character.skin);
const isWeapon = computed(() => selected.value === 'weapon');
const kind = computed(() => (isWeapon.value ? null : PIECE_KINDS[kindOf(selected.value as PieceId)]));
const sided = computed(() => !isWeapon.value && !!sideOf(selected.value as PieceId));
const DEFAULT_WEAPON: Paint = { pattern: 'solid', colors: ['#4d5247', '#33372f', '#6b6f5a', '#1d1f1a'], scale: 0.6, finish: 'satin' };
const paint = computed<Paint | null>(() => (isWeapon.value ? skin.value.weapon : skin.value.pieces[selected.value as PieceId]));

/** One step back per change; dragging a colour picker counts as one. */
let lastKey = '';
let lastAt = 0;
function remember(key: string) {
  const now = Date.now();
  if (key !== lastKey || now - lastAt > 900) undo.value = [...undo.value.slice(-29), plain(skin.value)];
  lastKey = key;
  lastAt = now;
}
function back() {
  const s = undo.value.pop();
  if (s) character.skin = s;
  lastKey = '';
}
function targets(): PieceId[] {
  const p = selected.value as PieceId;
  const t = twinOf(p);
  return both.value && t ? [p, t] : [p];
}
function change(v: Partial<PieceSkin>, key = Object.keys(v)[0]!) {
  remember(`${selected.value}.${key}`);
  if (isWeapon.value) character.skin.weapon = { ...(skin.value.weapon ?? DEFAULT_WEAPON), ...plain(v) };
  else for (const p of targets()) Object.assign(character.skin.pieces[p], plain(v));
}
function color(i: number, c: string) {
  const colors = [...paint.value!.colors] as Paint['colors'];
  colors[i] = c;
  change({ colors }, `color${i}`);
}
/** Paints every piece of cloth like this one (not the face, gloves or boots). */
function everywhere() {
  remember('all');
  const { pattern, colors, scale, finish } = plain(paint.value!);
  for (const p of PIECES) if (!['head', 'hand', 'foot'].includes(kindOf(p))) Object.assign(character.skin.pieces[p], plain({ pattern, colors, scale, finish }));
}
function use(s: CharacterSkin) {
  remember(`preset${Math.random()}`);
  character.skin = plain(s);
}

function say(t: string) {
  message.value = t;
  setTimeout(() => message.value === t && (message.value = ''), 2600);
}
function save() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(skin.value, null, 1)], { type: 'application/json' }));
  a.download = `${skin.value.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'personaje'}.personaje.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function open(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  let s: CharacterSkin | null = null;
  try {
    s = parseSkin(JSON.parse(await file.text()));
  } catch {
    // Not JSON: same message.
  }
  if (s) use(s);
  say(s ? 'Personaje cargado' : 'Ese fichero no es un personaje');
}
const GROUPS: { name: string; pieces: PieceId[] }[] = [
  { name: 'Cabeza', pieces: ['headgear', 'head'] },
  { name: 'Cuerpo', pieces: ['torso', 'back', 'hips'] },
  { name: 'Brazos', pieces: ['armL', 'armR', 'forearmL', 'forearmR', 'handL', 'handR'] },
  { name: 'Piernas', pieces: ['thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'] },
];
const shown = (g: PieceId[]) => (both.value ? g.filter((p) => sideOf(p) !== 'R') : g);
const label = (p: PieceId) => (both.value ? PIECE_KINDS[kindOf(p)].name + (sideOf(p) ? 's' : '') : pieceName(p));
const active = (p: PieceId) => selected.value === p || (both.value && twinOf(p) === selected.value);
</script>

<template>
  <div class="editor">
    <div class="stage">
      <CharacterPreview :skin="skin" :weapon="settings.primary" :selected="isWeapon ? null : (selected as PieceId)" pick @select="selected = $event" />
      <p class="hint">Toca una pieza para editarla · arrastra para girar · rueda o pellizco para acercar</p>
      <div class="bar">
        <button class="ghost" data-pad-back @click="$emit('close')">← Volver</button>
        <input v-model="character.skin.name" class="name" maxlength="40" aria-label="Nombre del personaje" />
        <button class="ghost" :disabled="!undo.length" @click="back">Deshacer</button>
      </div>
    </div>

    <div class="panel">
      <section>
        <h3>Conjuntos</h3>
        <div class="row">
          <button v-for="p in PRESETS" :key="p.name" class="chip" @click="use(p)"><i :style="{ backgroundImage: `url(${swatch(p.pieces.armL)})` }" />{{ p.name }}</button>
          <button class="chip" @click="use(randomSkin())">🎲 Al azar</button>
        </div>
      </section>

      <section>
        <h3>Pieza <label class="check"><input v-model="both" type="checkbox" /> Igual en los dos lados</label></h3>
        <div v-for="g in GROUPS" :key="g.name" class="row pieces">
          <button v-for="p in shown(g.pieces)" :key="p" class="chip" :class="{ on: active(p) }" @click="selected = p"><i :style="{ backgroundImage: `url(${swatch(skin.pieces[p])})` }" />{{ label(p) }}</button>
          <button v-if="g.name === 'Piernas'" class="chip" :class="{ on: isWeapon }" @click="selected = 'weapon'"><i :style="skin.weapon ? { backgroundImage: `url(${swatch(skin.weapon)})` } : {}" />Armas</button>
        </div>
      </section>

      <section v-if="kind">
        <h3>Malla</h3>
        <div class="row">
          <button v-for="(name, id) in kind.models" :key="id" class="chip" :class="{ on: skin.pieces[selected as PieceId].model === id }" @click="change({ model: id })">{{ name }}</button>
        </div>
      </section>
      <section v-else>
        <h3>Pintura de las armas</h3>
        <div class="row">
          <button class="chip" :class="{ on: !skin.weapon }" @click="remember('weapon'), (character.skin.weapon = null)">La de cada arma</button>
          <button class="chip" :class="{ on: !!skin.weapon }" @click="change({})">La mía</button>
        </div>
      </section>

      <template v-if="paint">
        <section>
          <h3>{{ selected === 'head' && skin.pieces.head.model === 'face' ? 'Estampado del pelo' : 'Estampado' }}</h3>
          <div class="patterns">
            <button v-for="(p, id) in PATTERNS" :key="id" :class="{ on: paint.pattern === id }" :title="p.name" @click="change({ pattern: id as PatternId, ...(id === 'solid' ? {} : { colors: contrasted(paint.colors) }) })">
              <i :style="{ backgroundImage: `url(${swatch({ pattern: id as PatternId, colors: id === 'solid' ? paint.colors : contrasted(paint.colors) })})` }" /><span>{{ p.name }}</span>
            </button>
          </div>
        </section>
        <section>
          <h3>Colores</h3>
          <div class="row">
            <label v-for="i in PATTERNS[paint.pattern].colors" :key="i" class="color"><input type="color" :value="paint.colors[i - 1]" :aria-label="`Color ${i}`" @input="color(i - 1, ($event.target as HTMLInputElement).value)" /></label>
            <span class="sep" />
            <button v-for="p in PALETTES" :key="p.name" class="palette" :title="p.name" :aria-label="`Paleta ${p.name}`" @click="change({ colors: p.colors })"><i v-for="c in p.colors" :key="c" :style="{ background: c }" /></button>
          </div>
        </section>
        <section class="two">
          <label>Tamaño del dibujo<input type="range" min="0.3" max="3" step="0.05" :value="paint.scale" @input="change({ scale: +($event.target as HTMLInputElement).value })" /></label>
          <label>Acabado
            <span class="seg"><button v-for="(n, id) in FINISHES" :key="id" :class="{ on: paint.finish === id }" @click="change({ finish: id as FinishId })">{{ n }}</button></span>
          </label>
        </section>
        <button v-if="!isWeapon" class="ghost" @click="everywhere">Usar esta pintura en toda la ropa</button>
      </template>

      <section>
        <h3>Tono de piel</h3>
        <div class="row">
          <button v-for="t in SKIN_TONES" :key="t" class="tone" :class="{ on: skin.skinTone === t }" :style="{ background: t }" :aria-label="`Tono ${t}`" @click="remember('tone'), (character.skin.skinTone = t)" />
        </div>
      </section>
      <section v-if="isWeapon">
        <h3>Arma de la vista previa</h3>
        <select v-model="settings.primary"><option v-for="w in WEAPONS.filter((x) => x.slot === 'primary')" :key="w.id" :value="w.id">{{ w.name }}</option></select>
      </section>
      <section class="row">
        <button class="ghost" @click="save">Guardar en un fichero</button>
        <label class="ghost button">Abrir fichero<input type="file" accept=".json,application/json" hidden @change="open" /></label>
        <span class="msg" role="status">{{ message }}</span>
      </section>
      <p v-if="sided && !both" class="note">Estás editando solo un lado.</p>
    </div>
  </div>
</template>

<style scoped>
.editor {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: 1fr minmax(320px, 460px);
}
.stage {
  position: relative;
  min-height: 0;
}
.bar {
  position: absolute;
  inset: 14px 14px auto;
  display: flex;
  gap: 8px;
  align-items: center;
}
.name {
  flex: 0 1 240px;
  min-width: 0;
  font-weight: 650;
}
.hint {
  position: absolute;
  bottom: 10px;
  left: 0;
  right: 0;
  text-align: center;
  color: var(--dim);
  font-size: 13px;
  pointer-events: none;
  padding: 0 12px;
  margin: 0;
}
.panel {
  overflow-y: auto;
  padding: 16px 18px 28px;
  background: var(--panel);
  border-left: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 18px;
}
h3 {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.pieces {
  margin-bottom: 6px;
}
.patterns {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
  gap: 6px;
}
.patterns button {
  display: grid;
  gap: 4px;
  padding: 4px;
  font-size: 12px;
}
.patterns i {
  height: 44px;
  border-radius: 5px;
  background-size: 72px;
}
.color input {
  width: 44px;
  height: 36px;
  padding: 2px;
}
.sep {
  width: 1px;
  height: 30px;
  background: var(--line);
  margin: 0 4px;
}
.palette {
  display: grid;
  grid-template-columns: 1fr 1fr;
  width: 34px;
  height: 34px;
  padding: 0;
  overflow: hidden;
}
.tone {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  padding: 0;
}
.two {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 16px;
}
.two label {
  display: grid;
  gap: 6px;
  font-size: 13px;
  color: var(--dim);
}
.msg {
  color: var(--accent);
  font-size: 13px;
}
.note {
  color: var(--dim);
  font-size: 13px;
  margin: 0;
}
@media (max-width: 760px) {
  .editor {
    grid-template-columns: 1fr;
    grid-template-rows: 42% 1fr;
  }
  .panel {
    border-left: 0;
    border-top: 1px solid var(--line);
  }
  .hint {
    display: none;
  }
}
</style>
