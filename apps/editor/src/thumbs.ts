import { catalogById } from '@wts/core';
import { buildFurniture } from '@wts/three-builder';
import { DirectionalLight, Group, HemisphereLight, Mesh, OrthographicCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer, Box3 } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ref } from 'vue';

/**
 * Pictures of the catalog, drawn from the 3D models a few at a time: `icon` in perspective for
 * the palette, `top` seen from above for the plan. Both return null until the picture exists;
 * `ready` changes when new ones arrive.
 */
export const ready = ref(0);
type Shot = 'icon' | 'top';
const done = new Map<string, HTMLCanvasElement>();
const queue: { key: string; id: string; color?: string; shot: Shot }[] = [];
let stage: { r: WebGLRenderer; scene: Scene; holder: Group } | null | undefined;
let busy = false;

function getStage() {
  if (stage !== undefined) return stage;
  try {
    const r = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    const scene = new Scene();
    const pmrem = new PMREMGenerator(r);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.7;
    const sun = new DirectionalLight('#fff', 2.2);
    sun.position.set(-2, 4, 2.5);
    const holder = new Group();
    scene.add(sun, new HemisphereLight('#fff', '#8899aa', 0.8), holder);
    stage = { r, scene, holder };
  } catch {
    stage = null;
  }
  return stage;
}

function shoot(id: string, color: string | undefined, shot: Shot): HTMLCanvasElement | null {
  const item = catalogById(id);
  const s = getStage();
  if (!item || !s) return null;
  const g = buildFurniture({ id, catalogId: id, position: [0, 0, 0], rotationY: 0, size: item.size, color: color ?? item.color });
  s.holder.clear();
  s.holder.add(g);
  const { w, d } = item.size;
  let cam: OrthographicCamera;
  let W = 112;
  let H = 84;
  if (shot === 'top') {
    const k = Math.min(110, 220 / Math.max(w, d));
    W = Math.max(8, Math.round(w * k));
    H = Math.max(8, Math.round(d * k));
    cam = new OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.01, 30);
    cam.position.set(0, 20, 0);
    cam.up.set(0, 0, -1);
    cam.lookAt(0, 0, 0);
  } else {
    g.updateMatrixWorld(true);
    const box = new Box3().setFromObject(g);
    const c = box.getCenter(new Vector3());
    cam = new OrthographicCamera(-1, 1, 1, -1, 0.01, 60);
    cam.position.copy(c).add(new Vector3(-0.62, 0.55, 1).multiplyScalar(12));
    cam.lookAt(c);
    cam.updateMatrixWorld();
    const inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    let [hx, hy] = [0.01, 0.01];
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const v = new Vector3(x, y, z).applyMatrix4(inv);
          hx = Math.max(hx, Math.abs(v.x));
          hy = Math.max(hy, Math.abs(v.y));
        }
    const half = Math.max(hy, hx * (H / W)) * 1.04;
    Object.assign(cam, { left: (-half * W) / H, right: (half * W) / H, top: half, bottom: -half });
  }
  cam.updateProjectionMatrix();
  s.r.setSize(W, H, false);
  s.r.render(s.scene, cam);
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  out.getContext('2d')!.drawImage(s.r.domElement, 0, 0);
  g.traverse((o) => o instanceof Mesh && o.geometry.dispose());
  return out;
}

function work() {
  const t = performance.now();
  let n = 0;
  while (queue.length && performance.now() - t < 10) {
    const q = queue.shift()!;
    const c = shoot(q.id, q.color, q.shot);
    if (c) done.set(q.key, c);
    n++;
  }
  if (n) ready.value++;
  if (queue.length) setTimeout(work, 12);
  else busy = false;
}

export function picture(id: string, shot: Shot, color?: string): HTMLCanvasElement | null {
  const key = `${shot}:${id}:${color ?? ''}`;
  const c = done.get(key);
  if (c) return c;
  if (!queue.some((q) => q.key === key)) queue.push({ key, id, color, shot });
  if (!busy) {
    busy = true;
    setTimeout(work, 0);
  }
  return null;
}
