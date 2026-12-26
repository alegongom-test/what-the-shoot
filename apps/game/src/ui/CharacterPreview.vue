<script setup lang="ts">
import { Character, type CharacterSkin, type PieceId, type Pose } from '@wts/render';
import {
  ACESFilmicToneMapping, AdditiveBlending, CircleGeometry, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PMREMGenerator, Raycaster, Scene, SkinnedMesh, Vector2, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';

/** The character in 3D: drag to turn it, wheel or pinch to zoom, click on a piece to pick it. */
const props = defineProps<{ skin: CharacterSkin; weapon: string; mods?: string[]; selected?: PieceId | null; pick?: boolean }>();
const emit = defineEmits<{ select: [PieceId] }>();
const canvas = ref<HTMLCanvasElement>();

let renderer: WebGLRenderer | undefined;
const scene = new Scene();
const camera = new PerspectiveCamera(28, 1, 0.1, 30);
let body: Character | null = null;
let raf = 0;
let dirty = true;
let yaw = Math.PI - 0.5;
let zoom = 1;
let focus = 0.95;
let height = 0.95;
let glow: SkinnedMesh[] = [];
let glowTime = 0;
const glowMaterial = new MeshBasicMaterial({ color: '#ffc247', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const pose: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, crouch: 0, grounded: true, sprinting: false, ads: 0, reload: null, throwing: null };

function rebuild() {
  dirty = false;
  body?.dispose();
  body = new Character(JSON.parse(JSON.stringify(props.skin)), { separate: props.pick });
  body.setWeapon(props.weapon, props.mods);
  scene.add(body.object);
  highlight(false);
}
function highlight(flash = true) {
  glow.forEach((g) => g.removeFromParent());
  glow = [];
  if (!body || !props.selected) return;
  for (const m of body.rig.meshes) {
    if (m.userData.piece !== props.selected) continue;
    const g = new SkinnedMesh(m.geometry, glowMaterial);
    g.bind(m.skeleton, m.bindMatrix);
    g.boundingSphere = m.boundingSphere;
    body.rig.root.add(g);
    glow.push(g);
  }
  if (flash) glowTime = 1;
}
watch(() => [props.skin, props.weapon, props.mods], () => (dirty = true), { deep: true });
watch(() => props.selected, (p) => {
  highlight();
  const near = p && /head/.test(p) ? 1.6 : p && /torso|back|arm|hand/.test(p) ? 1.25 : p && /hips|thigh/.test(p) ? 0.85 : p && /shin|foot/.test(p) ? 0.35 : 0.95;
  focus = zoom < 0.95 ? near : 0.95;
});

const pointers = new Map<number, { x: number; y: number }>();
let moved = 0;
let pinch = 0;
function down(e: PointerEvent) {
  canvas.value!.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) moved = 0;
}
function move(e: PointerEvent) {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  moved += Math.abs(dx) + Math.abs(dy);
  if (pointers.size === 1) {
    yaw += dx * 0.01;
    if (zoom < 0.95) focus = Math.min(1.7, Math.max(0.2, focus + dy * 0.003 * zoom));
  } else {
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinch) zoomBy(pinch / d);
    pinch = d;
  }
}
function up(e: PointerEvent) {
  pointers.delete(e.pointerId);
  pinch = 0;
  if (moved > 6 || !props.pick || !body) return;
  const r = canvas.value!.getBoundingClientRect();
  const ray = new Raycaster();
  ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
  // The bounding boxes of skinned meshes are cached: refresh them for the current pose.
  body.rig.meshes.forEach((m) => (m.computeBoundingBox(), m.computeBoundingSphere()));
  const piece = ray.intersectObjects(body.rig.meshes, false)[0]?.object.userData.piece as PieceId | undefined;
  if (piece) emit('select', piece);
}
function zoomBy(k: number) {
  zoom = Math.min(1.15, Math.max(0.3, zoom * k));
  if (zoom >= 0.95) focus = 0.95;
}

let last = 0;
function frame(now: number) {
  raf = requestAnimationFrame(frame);
  const c = canvas.value;
  if (!c || !renderer) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const [w, h] = [c.clientWidth, c.clientHeight];
  if (!w || !h) return;
  const ratio = Math.min(2, devicePixelRatio);
  if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) {
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
  }
  if (dirty) rebuild();
  pose.yaw = yaw;
  body!.update(dt, pose);
  glowTime = Math.max(0, glowTime - dt * 1.4);
  glowMaterial.opacity = glowTime * 0.45;
  height += (focus - height) * (1 - Math.exp(-dt * 8));
  // The whole body fits whatever the shape of the canvas.
  const dist = (Math.max(4.6, 2.9 / camera.aspect) * zoom);
  camera.position.set(0, height + 0.35 * zoom, dist);
  camera.lookAt(0, height, 0);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
}

onMounted(() => {
  try {
    renderer = new WebGLRenderer({ canvas: canvas.value!, alpha: true, antialias: true });
  } catch {
    return;
  }
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  const sun = new DirectionalLight('#fff4e2', 2.6);
  sun.position.set(-2, 4, 4);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 2.2, bottom: -1 });
  sun.shadow.normalBias = 0.02;
  const rim = new DirectionalLight('#8fc4ff', 1.6);
  rim.position.set(3, 3, -4);
  const floor = new Mesh(new CircleGeometry(0.72, 48).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#2b343d', roughness: 0.7 }));
  floor.receiveShadow = true;
  scene.add(sun, rim, new HemisphereLight('#ffffff', '#556070', 0.9), floor);
  raf = requestAnimationFrame(frame);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  body?.dispose();
  scene.environment?.dispose();
  renderer?.dispose();
  renderer?.forceContextLoss();
});
</script>

<template>
  <canvas ref="canvas" class="preview" @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="up" @wheel.prevent="zoomBy($event.deltaY > 0 ? 1.1 : 0.9)" />
</template>

<style scoped>
.preview {
  width: 100%;
  height: 100%;
  display: block;
  cursor: grab;
  touch-action: none;
}
.preview:active {
  cursor: grabbing;
}
</style>
