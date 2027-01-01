<script setup lang="ts">
import { area, catalogById, FLOOR_TYPES, isOutdoor, ROOM_KINDS, WALL_FINISHES, WALL_KINDS, wallKindInfo, wallLength, type Material, type WallKind } from '@wts/core';
import { floorThumbnail } from '@wts/three-builder/textures';
import { wallFinishThumbnail } from '@wts/three-builder/wall-textures';
import { WEAPONS } from '@wts/sim';
import { computed } from 'vue';
import * as ops from '../ops';
import { check, duplicateSelected, edit, editFloor, fillSpots, map, patch, removeSelected, rotateSelected, sel, view } from '../store';
import NumberField from './NumberField.vue';

/** What's selected, or the map itself when nothing is. */
const DEG = 180 / Math.PI;
const find = <T extends { id: string }>(l: T[]) => l.find((x) => x.id === sel.value?.id);
const wall = computed(() => (sel.value?.kind === 'wall' ? find(view.value!.walls.edges) : undefined));
const room = computed(() => (sel.value?.kind === 'room' ? find(view.value!.rooms) : undefined));
const item = computed(() => (sel.value?.kind === 'furniture' ? find(view.value!.furniture) : undefined));
const light = computed(() => (sel.value?.kind === 'light' ? find(view.value!.lights) : undefined));
const opening = computed(() => (sel.value?.kind === 'opening' ? find(view.value!.openings) : undefined));
const relief = computed(() => (sel.value?.kind === 'relief' ? find(view.value!.relief ?? []) : undefined));
const spawn = computed(() => (sel.value?.kind === 'spawns' ? find(map.value!.spawns) : undefined));
const pickup = computed(() => (sel.value?.kind === 'pickups' ? find(map.value!.pickups) : undefined));
const zone = computed(() => (sel.value?.kind === 'zones' ? find(map.value!.zones) : undefined));
const lift = computed(() => (sel.value?.kind === 'lifts' ? find(map.value!.lifts) : undefined));
const gate = computed(() => (sel.value?.kind === 'gates' ? find(map.value!.gates) : undefined));
const together = computed(() => map.value!.gates.filter((g) => g.name === gate.value?.name).length);
const wallInfo = computed(() => {
  const e = wall.value;
  if (!e) return null;
  const p = (id: string) => view.value!.walls.nodes.find((n) => n.id === id)!.p;
  return { length: wallLength(p(e.a), p(e.b), e.sagitta), max: Math.hypot(p(e.a)[0] - p(e.b)[0], p(e.a)[1] - p(e.b)[1]) / 2, height: e.height ?? wallKindInfo(e.kind).height ?? view.value!.settings.wallHeight };
});
const deg = (r: number) => ((Math.round(r * DEG) % 360) + 360) % 360;
const text = (e: Event) => (e.target as HTMLInputElement).value;
/** A colour or a finish; an empty one means the default look. */
const material = (m: Material | undefined, p: Material): Material | undefined => {
  const n = { ...m, ...p };
  return n.id || n.color ? n : undefined;
};
/** Fewer places than the bots suggested: these go down too. */
const setMax = (max: number) => edit((m) => ({ ...m, max, bots: Math.min(m.bots, max - 1) }), { key: 'max' });
const setMap = (p: Partial<NonNullable<typeof map.value>>, key: string) => edit((m) => ({ ...m, ...p }), { key });
function turnTo(d: number) {
  if (item.value) rotateSelected(d / DEG - item.value.rotationY);
  else if (lift.value) patch({ rot: d / DEG });
  else if (spawn.value) patch({ yaw: d / DEG });
}
</script>

<template>
  <aside v-if="map && view">
    <template v-if="wall && wallInfo">
      <h2>Pared</h2>
      <label>Tipo<select :value="wall.kind ?? 'wall'" @change="editFloor((c) => ops.setWallKind(c, wall!.id, text($event) as WallKind))"><option v-for="k in WALL_KINDS" :key="k.id" :value="k.id">{{ k.name }}</option></select></label>
      <NumberField label="Altura" unit="m" :value="wallInfo.height" :min="0.2" :max="6" :step="0.1" @change="patch({ height: $event })" />
      <NumberField label="Grosor" unit="m" :value="wall.thickness" :min="0.04" :max="1" :step="0.05" @change="patch({ thickness: $event })" />
      <label>Curva<input type="range" :min="-wallInfo.max" :max="wallInfo.max" step="0.05" :value="wall.sagitta ?? 0" @input="editFloor((c) => ops.bendWall(c, wall!.id, Math.abs(+text($event)) < 0.1 ? 0 : +text($event)), { key: `${wall!.id}.bend` })" /></label>
      <template v-if="!wall.kind">
        <div v-for="[k, n] in [['materialLeft', 'Cara izquierda'], ['materialRight', 'Cara derecha']] as const" :key="k" class="block">
          <h3>{{ n }}</h3>
          <div class="swatches">
            <button :class="{ on: !wall[k]?.id }" title="Pintura" @click="patch({ [k]: material(undefined, { color: wall[k]?.color }) })">Pintura</button>
            <button v-for="f in WALL_FINISHES" :key="f.id" :class="{ on: wall[k]?.id === f.id }" :title="f.name" :aria-label="f.name" :style="{ backgroundImage: `url(${wallFinishThumbnail(f.id)})` }" @click="patch({ [k]: { id: f.id } })" />
          </div>
          <label class="inline">Color<input type="color" :value="wall[k]?.color ?? WALL_FINISHES.find((f) => f.id === wall![k]?.id)?.color ?? '#f2f0eb'" @input="patch({ [k]: material(wall[k], { color: text($event) }) })" /></label>
        </div>
      </template>
      <p class="dim">Mide {{ wallInfo.length.toFixed(2) }} m. Arrástrala para moverla o tira de su punto central para curvarla.</p>
    </template>

    <template v-else-if="room">
      <h2>Sala</h2>
      <label>Nombre<input :value="room.name" maxlength="40" @input="patch({ name: text($event) })" /></label>
      <label>Tipo<select :value="room.kind ?? 'interior'" @change="patch({ kind: text($event) === 'interior' ? undefined : text($event) })"><option v-for="k in ROOM_KINDS" :key="k.id" :value="k.id">{{ k.name }}</option></select></label>
      <p v-if="room.kind === 'void'" class="dim">Se ve la planta de abajo y se puede caer a ella: rodéalo con una barandilla. En la planta baja no hace nada.</p>
      <div v-else class="block">
        <h3>Suelo</h3>
        <div class="swatches">
          <button v-for="f in FLOOR_TYPES" :key="f.id" :class="{ on: room.floorMaterial?.id === f.id }" :title="f.name" :aria-label="f.name" :style="{ backgroundImage: `url(${floorThumbnail(f.id)})` }" @click="patch({ floorMaterial: { id: f.id } })" />
        </div>
      </div>
      <label v-if="!isOutdoor(room)" class="inline">Color de las paredes<input type="color" :value="room.wallMaterial?.color ?? '#f2f0eb'" @input="patch({ wallMaterial: material(room.wallMaterial, { color: text($event) }) })" /></label>
      <p class="dim">{{ area(room.polygon).toFixed(1) }} m²</p>
    </template>

    <template v-else-if="item">
      <h2>{{ catalogById(item.catalogId)?.name ?? 'Objeto' }}</h2>
      <div class="three">
        <NumberField label="Ancho" unit="m" :value="item.size.w" :min="0.02" :max="20" :step="0.05" @change="patch({ size: { ...item.size, w: $event } }, 'w')" />
        <NumberField label="Fondo" unit="m" :value="item.size.d" :min="0.02" :max="20" :step="0.05" @change="patch({ size: { ...item.size, d: $event } }, 'd')" />
        <NumberField label="Alto" unit="m" :value="item.size.h" :min="0.01" :max="10" :step="0.05" @change="patch({ size: { ...item.size, h: $event } }, 'h')" />
      </div>
      <NumberField label="Altura desde el suelo" unit="m" :value="item.position[2]" :min="0" :max="10" :step="0.05" @change="patch({ position: [item.position[0], item.position[1], $event] })" />
      <NumberField label="Giro" unit="°" :value="deg(item.rotationY)" :min="-360" :max="720" :step="15" @change="turnTo" />
      <label class="inline">Color<input type="color" :value="item.color ?? catalogById(item.catalogId)?.color ?? '#888888'" @input="patch({ color: text($event) })" /></label>
      <div class="row"><button @click="rotateSelected(Math.PI / 2)">Girar 90°</button><button @click="duplicateSelected">Duplicar</button></div>
    </template>

    <template v-else-if="opening">
      <h2>{{ opening.kind === 'door' ? 'Puerta' : 'Ventana' }}</h2>
      <NumberField label="Ancho" unit="m" :value="opening.width" :min="0.3" :max="8" :step="0.1" @change="patch({ width: $event })" />
      <NumberField label="Alto" unit="m" :value="opening.height" :min="0.3" :max="view.settings.wallHeight - opening.sillHeight" :step="0.1" @change="patch({ height: $event })" />
      <NumberField v-if="opening.kind === 'window'" label="Altura del alféizar" unit="m" :value="opening.sillHeight" :min="0" :max="view.settings.wallHeight - 0.3" :step="0.1" @change="patch({ sillHeight: $event, height: Math.min(opening.height, view.settings.wallHeight - $event) })" />
      <p class="dim">{{ opening.kind === 'window' ? 'El cristal se rompe de un disparo; después se puede saltar por ella.' : 'Las puertas del juego son huecos abiertos.' }}</p>
    </template>

    <template v-else-if="relief">
      <h2>{{ relief.height >= 0 ? 'Elevación' : relief.water ? 'Agua' : 'Hundimiento' }}</h2>
      <NumberField label="Altura" unit="m" :value="relief.height" :min="-2" :max="3" :step="0.1" @change="patch({ height: $event })" />
      <NumberField label="Ancho de la orilla" unit="m" :value="relief.bank" :min="0.3" :max="12" :step="0.1" @change="patch({ bank: $event })" />
      <NumberField v-if="relief.height < 0" label="Profundidad del agua" unit="m" :value="relief.water ?? 0" :min="0" :max="2" :step="0.1" @change="patch({ water: $event >= 0.1 ? $event : undefined })" />
      <p class="dim">La orilla se ensancha sola si hace falta: siempre se puede subir andando. Arrastra el conjunto o una de sus esquinas.</p>
      <button @click="duplicateSelected">Duplicar</button>
    </template>

    <template v-else-if="light">
      <h2>Lámpara</h2>
      <label class="inline">Color<input type="color" :value="light.color" @input="patch({ color: text($event) })" /></label>
      <label>Potencia<input type="range" min="200" max="3000" step="100" :value="light.lumens" @input="patch({ lumens: +text($event) })" /></label>
      <label class="check"><input type="checkbox" :checked="light.on" @change="patch({ on: !light.on })" /> Encendida</label>
    </template>

    <template v-else-if="spawn">
      <h2>Punto de aparición</h2>
      <label>Equipo<select :value="spawn.team ?? ''" @change="patch({ team: text($event) || undefined })"><option value="">Cualquiera</option><option value="a">Azul</option><option value="b">Rojo</option></select></label>
      <NumberField label="Dirección" unit="°" :value="deg(spawn.yaw)" :min="-360" :max="720" :step="15" @change="turnTo" />
      <button @click="duplicateSelected">Duplicar</button>
    </template>

    <template v-else-if="pickup">
      <h2>Recogible</h2>
      <label>Contenido<select :value="pickup.kind" @change="patch({ kind: text($event), weapon: text($event) === 'weapon' ? 'shotgun' : undefined })"><option value="weapon">Arma</option><option value="health">Botiquín</option><option value="armor">Blindaje</option><option value="ammo">Munición</option></select></label>
      <label v-if="pickup.kind === 'weapon'">Arma<select :value="pickup.weapon" @change="patch({ weapon: text($event) })"><option v-for="w in WEAPONS" :key="w.id" :value="w.id">{{ w.name }}</option></select></label>
      <button @click="duplicateSelected">Duplicar</button>
    </template>

    <template v-else-if="zone">
      <h2>Zona de control</h2>
      <NumberField label="Radio" unit="m" :value="zone.r" :min="0.8" :max="10" :step="0.2" @change="patch({ r: $event })" />
    </template>

    <template v-else-if="lift">
      <h2>Ascensor</h2>
      <div class="three">
        <NumberField label="Ancho" unit="m" :value="lift.w" :min="1.4" :max="4" :step="0.1" @change="patch({ w: $event }, 'w')" />
        <NumberField label="Fondo" unit="m" :value="lift.d" :min="1.4" :max="4" :step="0.1" @change="patch({ d: $event }, 'd')" />
        <NumberField label="Velocidad" unit="m/s" :value="lift.speed" :min="0.5" :max="6" :step="0.5" @change="patch({ speed: $event })" />
      </div>
      <NumberField label="Giro" unit="°" :value="deg(lift.rot)" :min="-360" :max="720" :step="15" @change="turnTo" />
      <button @click="edit((m) => ops.openForLift(m, lift!))">Abrir huecos delante</button>
      <p class="dim">Une todas las plantas. Va por fuera del edificio, pegado a la pared, y cada planta necesita un hueco delante de sus puertas.</p>
    </template>

    <template v-else-if="gate">
      <h2>Puerta de pago</h2>
      <label>Nombre<input :value="gate.name" maxlength="24" @change="text($event).trim() && edit((m) => ops.patchGate(m, gate!.id, { name: text($event).trim() }))" /></label>
      <NumberField label="Precio" unit="puntos" :value="gate.price" :min="0" :max="20000" :step="250" @change="edit((m) => ops.patchGate(m, gate!.id, { price: Math.round($event) }), { key: `${gate!.id}.price` })" />
      <p class="dim">{{ together > 1 ? `Hay ${together} con este nombre: se pagan una vez y se abren juntas.` : 'Ponle el mismo nombre a otra para que se abran juntas.' }} Solo está cerrada en No muertos.</p>
    </template>

    <template v-else-if="sel?.kind === 'depot'">
      <h2>Baúl de refuerzos</h2>
      <p class="dim">Vende un dron, un minitanque o dos compañeros, una vez por ronda. Mientras haya puertas de pago, sustituye a la caja que sale al azar.</p>
    </template>

    <template v-else-if="sel?.kind === 'node'">
      <h2>Esquina</h2>
      <p class="dim">Arrástrala para mover las paredes que llegan a ella. Si la sueltas sobre otra esquina, se unen.</p>
    </template>

    <template v-else>
      <h2>Mapa</h2>
      <label>Descripción<textarea rows="3" maxlength="300" :value="map.description" @input="setMap({ description: text($event) }, 'description')" /></label>
      <label>Cielo<select :value="map.sky" @change="setMap({ sky: text($event) as 'day' }, 'sky')"><option value="day">Día</option><option value="sunset">Atardecer</option><option value="night">Noche</option><option value="space">Espacio</option></select></label>
      <label>Cierre del mapa<select :value="map.border" @change="setMap({ border: text($event) as 'hills' }, 'border')"><option value="hills">Lomas con rocas y árboles</option><option value="cliffs">Paredes de roca</option><option value="forest">Bosque cerrado</option><option value="crater">Borde de un cráter</option><option value="sea">Mar</option><option value="none">Sin cierre</option></select></label>
      <NumberField label="Gravedad (1, la de la Tierra)" :value="map.gravity" :min="0.2" :max="1" :step="0.05" @change="setMap({ gravity: $event }, 'gravity')" />
      <label class="check"><input type="checkbox" :checked="map.sealed" @change="setMap({ sealed: ($event.target as HTMLInputElement).checked }, 'sealed')" />Cerrado con una cúpula: nadie pasa del muro exterior ni sube a los tejados</label>
      <NumberField label="Bots recomendados" :value="map.bots" :min="0" :max="map.max - 1" :step="1" @change="setMap({ bots: Math.round($event) }, 'bots')" />
      <NumberField label="Máximo de participantes, con bots" :value="map.max" :min="2" :max="24" :step="2" @change="setMax(Math.round($event / 2) * 2)" />
      <NumberField label="Altura de los muros" unit="m" :value="map.plan.settings.wallHeight" :min="2.2" :max="6" :step="0.1" @change="edit((m) => ({ ...m, plan: { ...m.plan, settings: { ...m.plan.settings, wallHeight: $event } } }), { key: 'wallHeight' })" />
      <div class="block">
        <h3>Puntos de juego</h3>
        <p class="dim">{{ map.spawns.length }} de aparición, {{ map.pickups.length }} recogibles, {{ map.zones.length }} zonas. Lo que dejes vacío lo reparte el juego. La munición, la vida y los chalecos cambian de sitio en cada partida: solo cuenta cuántos pongas.</p>
        <button @click="fillSpots">Repartir automáticamente</button>
      </div>
      <div v-if="check" class="block">
        <h3>Revisión</h3>
        <p v-for="e in check.errors" :key="e" class="bad">{{ e }}</p>
        <p v-for="w in check.warnings" :key="w" class="warn">{{ w }}</p>
        <p v-if="!check.errors.length && !check.warnings.length" class="good">Listo para jugar.</p>
      </div>
    </template>

    <button v-if="sel && sel.kind !== 'room'" class="delete" @click="removeSelected">Borrar</button>
  </aside>
</template>

<style scoped>
aside {
  width: 270px;
  overflow-y: auto;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  background: var(--panel);
  border-left: 1px solid var(--line);
}
h2 {
  font-size: 18px;
}
label:not(.check) {
  display: grid;
  gap: 4px;
  font-size: 13px;
  color: var(--dim);
}
label input:not([type='checkbox'], [type='range']),
label select,
textarea {
  color: var(--text);
  font-size: 15px;
  width: 100%;
}
textarea {
  font-family: inherit;
  background: var(--raised);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 7px 10px;
  resize: vertical;
}
label.inline {
  grid-template-columns: 1fr auto;
  align-items: center;
}
label input[type='color'] {
  width: 46px !important;
  height: 32px;
  padding: 2px;
}
.three {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.block {
  display: grid;
  gap: 8px;
}
.block h3 {
  margin: 0;
}
.swatches {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 4px;
}
.swatches button {
  min-width: 0;
  aspect-ratio: 1;
  padding: 0;
  background-size: cover;
}
.swatches button:not([style]) {
  grid-column: span 2;
  aspect-ratio: auto;
  font-size: 12px;
}
.dim {
  color: var(--dim);
  font-size: 13px;
}
.bad {
  color: #ff9a90;
}
.warn {
  color: var(--accent);
  font-size: 14px;
}
.good {
  color: var(--good);
}
.delete {
  color: #ff9a90;
}
@media (max-width: 820px) {
  aside {
    width: 210px;
    padding: 12px;
  }
}
</style>
