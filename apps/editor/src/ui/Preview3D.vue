<script setup lang="ts">
import { levelIndex } from '@wts/core';
import type { GameMap } from '@wts/maps';
import { isTouch, Lighting, MapView, Pickups, QUALITY, TEAM_COLORS } from '@wts/render';
import { spotToWorld } from '@wts/sim';
import { ACESFilmicToneMapping, ConeGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, RingGeometry, Scene, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { level, map } from '../store';

/** The map in 3D without its ceilings, up to the floor being edited. It follows the plan. */
const canvas = ref<HTMLCanvasElement>();
const failed = ref(false);
const quality = isTouch() ? QUALITY.low : { ...QUALITY.medium, pixelRatio: 1.5, lights: 4 };
const scene = new Scene();
const camera = new PerspectiveCamera(45, 1, 0.1, 500);
let renderer: WebGLRenderer | undefined;
let orbit: OrbitControls;
let built: { view: MapView; light: Lighting; pickups: Pickups; spots: Group } | null = null;
let timer = 0;
let raf = 0;
let framed = '';
let alive = true;

function bounds(m: GameMap) {
  const p = m.plan.walls.nodes.map((n) => n.p);
  if (!p.length) return { minX: -2, maxX: 12, minZ: -10, maxZ: 2 };
  return { minX: Math.min(...p.map((q) => q[0])), maxX: Math.max(...p.map((q) => q[0])), minZ: -Math.max(...p.map((q) => q[1])), maxZ: -Math.min(...p.map((q) => q[1])) };
}

async function build() {
  const m = map.value;
  if (!m || !renderer) return;
  const i = levelIndex(m.plan, level.value);
  const open: GameMap = { ...m, plan: { ...m.plan, settings: { ...m.plan.settings, ceiling: false }, levels: m.plan.levels.slice(0, i) } };
  const view = new MapView(open, quality);
  await view.ready;
  if (!alive) return view.dispose();
  clear();
  const b = bounds(m);
  const light = new Lighting(renderer, scene, m.sky, quality, view.lamps, b);
  const here = <T extends { level: string | null }>(l: T[]) => l.filter((s) => levelIndex(m.plan, s.level) <= i);
  const pickups = new Pickups(here(m.pickups).map((u) => ({ id: u.id, kind: u.kind, weapon: u.weapon, backIn: 0, ...spotToWorld(m.plan, u) })));
  const spots = new Group();
  for (const s of here(m.spawns)) {
    const o = new Mesh(new ConeGeometry(0.22, 0.6, 16).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: s.team ? TEAM_COLORS[s.team] : '#ffffff' }));
    const p = spotToWorld(m.plan, s);
    o.position.set(p.x, p.y + 0.9, p.z);
    o.rotation.y = s.yaw;
    spots.add(o);
  }
  for (const z of here(m.zones)) {
    const o = new Mesh(new RingGeometry(z.r - 0.08, z.r, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#c38bff' }));
    const p = spotToWorld(m.plan, z);
    o.position.set(p.x, p.y + 0.04, p.z);
    spots.add(o);
  }
  scene.add(view.root, pickups.root, spots);
  built = { view, light, pickups, spots };
  if (framed !== m.id && m.plan.walls.nodes.length) {
    framed = m.id;
    const c = new Vector3((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
    const r = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ);
    orbit.target.copy(c);
    camera.position.set(c.x, r * 0.85 + 3, c.z + r * 0.75 + 3);
  }
}
function clear() {
  if (!built) return;
  built.view.root.removeFromParent();
  built.view.dispose();
  built.light.dispose();
  built.pickups.root.removeFromParent();
  built.pickups.dispose();
  built.spots.removeFromParent();
  built.spots.children.forEach((o) => ((o as Mesh).geometry.dispose(), ((o as Mesh).material as MeshBasicMaterial).dispose()));
  built = null;
}
function schedule(wait = 350) {
  clearTimeout(timer);
  timer = window.setTimeout(() => void build().catch(console.error), wait);
}
watch([map, level], () => schedule());

let last = 0;
function frame(now: number) {
  raf = requestAnimationFrame(frame);
  const c = canvas.value;
  if (!c || !renderer || !built) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const [w, h] = [c.clientWidth, c.clientHeight];
  if (!w || !h) return;
  const k = Math.min(quality.pixelRatio, devicePixelRatio);
  if (c.width !== Math.floor(w * k) || c.height !== Math.floor(h * k)) {
    renderer.setPixelRatio(k);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  orbit.update();
  built.pickups.update(dt);
  // Lamps light up around the point being looked at.
  built.light.update(dt, orbit.target);
  renderer.render(scene, camera);
}

onMounted(() => {
  try {
    renderer = new WebGLRenderer({ canvas: canvas.value!, antialias: true });
  } catch {
    failed.value = true;
    return;
  }
  renderer.toneMapping = ACESFilmicToneMapping;
  orbit = new OrbitControls(camera, canvas.value!);
  orbit.maxPolarAngle = 1.5;
  orbit.zoomToCursor = true;
  schedule(0);
  raf = requestAnimationFrame(frame);
});
onBeforeUnmount(() => {
  alive = false;
  clearTimeout(timer);
  cancelAnimationFrame(raf);
  clear();
  orbit?.dispose();
  renderer?.dispose();
  renderer?.forceContextLoss();
});
</script>

<template>
  <canvas ref="canvas" aria-label="Vista en 3D" />
  <p v-if="failed" class="failed">Este navegador no puede mostrar la vista 3D.</p>
</template>

<style scoped>
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  touch-action: none;
}
.failed {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}
</style>
