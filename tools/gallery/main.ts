/**
 * Development gallery: lays models out on a grid to check how they look.
 *   npx vite tools/gallery  →  /?set=objetos  (any catalog category; &hd=0 for the basic look)
 */
import { CATALOG } from '@wts/core';
import { buildFurniture, setHighDetail } from '@wts/three-builder';
import * as T from 'three';
import { showGame } from './game';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const q = new URLSearchParams(location.search);
const set = q.get('set') ?? 'objetos';
setHighDetail(q.get('hd') !== '0');
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight);
r.toneMapping = T.ACESFilmicToneMapping;
r.shadowMap.enabled = true;
document.body.append(r.domElement);
if (['personajes', 'poses', 'armas', 'manos', 'mapa', 'patrones'].includes(set)) {
  await showGame(set, r);
  document.title = 'ready';
  throw new Error('ok: preview drawn');
}
const scene = new T.Scene();
scene.background = new T.Color('#cfd6dc');
scene.environment = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;
const sun = new T.DirectionalLight('#fff', 2.2);
sun.position.set(-3, 8, 6);
scene.add(sun, new T.HemisphereLight('#fff', '#8899aa', 0.8));

const items = CATALOG.filter((c) => c.category === set);
const cols = Math.ceil(Math.sqrt((items.length * innerWidth) / innerHeight));
const rows = Math.ceil(items.length / cols);
items.forEach((c, i) => {
  const g = buildFurniture({ id: c.id, catalogId: c.id, position: [0, 0, 0], rotationY: 0, size: c.size });
  // Every model is scaled to the same diagonal, turned three quarters.
  const k = 1 / Math.hypot(c.size.w, c.size.d, c.size.h);
  const holder = new T.Group();
  g.position.y = -c.size.h / 2;
  holder.add(g);
  holder.scale.setScalar(k);
  holder.rotation.set(0.42, -0.6, 0);
  holder.position.set((i % cols) - (cols - 1) / 2, (rows - 1) / 2 - Math.floor(i / cols), 0);
  scene.add(holder);
});
const h = Math.max(rows, cols / (innerWidth / innerHeight)) / 2;
const cam = new T.OrthographicCamera((-h * innerWidth) / innerHeight, (h * innerWidth) / innerHeight, h, -h, -10, 20);
r.render(scene, cam);
document.title = 'ready';
