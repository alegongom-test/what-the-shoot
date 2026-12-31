/**
 * Previews of what the game draws, without playing:
 *   ?set=personajes | poses | armas | manos (&w=rifle,smg&mods=x3,grip) | mapa&map=house&at=x,y,z,yaw,pitch&q=high
 *   Con &rotos=0.5, el escenario con esa parte de las cosas rotas alrededor de la cámara; con &medir, lo que tarda cada imagen.
 */
import { BUILTIN_MAPS } from '@wts/maps';
import { autoQuality, buildWeapon, Character, Lighting, MapView, patternPixels, PATTERNS, PRESETS, QUALITY, ViewModel, type Pose, type PatternId, type QualityId } from '@wts/render';
import { ALL_WEAPONS, chance, prepareMap, WEAPONS } from '@wts/sim';
import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const q = new URLSearchParams(location.search);
const mods = q.get('mods')?.split(',') ?? [];
const idle: Pose = { x: 0, y: 0, z: 0, yaw: Math.PI, pitch: 0, vx: 0, vz: 0, crouch: 0, grounded: true, sprinting: false, ads: 0, reload: null, throwing: null };

export async function showGame(set: string, r: T.WebGLRenderer) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 400);
  if (set === 'mapa') return map(r, scene);
  if (set === 'patrones') return patterns();
  scene.background = new T.Color('#aeb8c0');
  scene.environment = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  const sun = new T.DirectionalLight('#fff', 2.4);
  sun.position.set(-3, 6, 5);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 5, bottom: -5 });
  sun.shadow.mapSize.setScalar(2048);
  sun.shadow.normalBias = 0.02;
  scene.add(sun, new T.HemisphereLight('#fff', '#8899aa', 0.8));
  const floor = new T.Mesh(new T.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: '#8d959b' }));
  floor.receiveShadow = true;

  const poses: [string, Partial<Pose>, string][] =
    set === 'poses'
      ? [
          ['quieto', {}, 'rifle'], ['apunta', { ads: 1 }, 'rifle'], ['corre', { vz: 4.9 }, 'smg'], ['esprinta', { vz: 6.6, sprinting: true }, 'rifle'], ['de lado', { vx: -3.5 }, 'shotgun'], ['agachado', { crouch: 1 }, 'rifle'],
          ['salta', { grounded: false }, 'pistol'], ['mira arriba', { pitch: 0.8, ads: 1 }, 'pistol'], ['mira abajo', { pitch: -0.7 }, 'lmg'], ['recarga', { reload: 0.45 }, 'rifle'], ['bazuca', { ads: 1 }, 'rocket-launcher'], ['misil', {}, 'missile-launcher'],
          ['lanza', { throwing: 0.5 }, 'rifle'], ['muerto', {}, 'rifle'],
          ['congelado', {}, 'ventisca'], ['baila', {}, 'discoteca'], ['flota', { grounded: false }, 'ingravida'], ['encogido', {}, 'pulgarcito'],
        ]
      : PRESETS.map((p, i) => [p.name, {}, WEAPONS[i % WEAPONS.length]!.id]);
  if (set === 'personajes' || set === 'poses') {
    scene.add(floor);
    const n = Math.ceil(poses.length / (set === 'poses' ? 2 : 1));
    poses.forEach(([name, p, weapon], i) => {
      const c = new Character(PRESETS[set === 'poses' ? 0 : i]!);
      c.setWeapon(weapon);
      const pose = { ...idle, ...p, x: ((i % n) - (n - 1) / 2) * 1.15, z: -Math.floor(i / n) * 2.4, yaw: Math.PI + (set === 'poses' ? 0.75 : q.has('espalda') ? 3 : 0.45) };
      // Velocities are given in body space.
      const [vx, vz] = [pose.vx, pose.vz];
      pose.vx = -Math.sin(pose.yaw) * vz - Math.cos(pose.yaw) * vx;
      pose.vz = -Math.cos(pose.yaw) * vz + Math.sin(pose.yaw) * vx;
      const daze = { frozen: false, cold: false, dance: name === 'baila', float: name === 'flota' };
      for (let k = 0; k < 47; k++) {
        c.setDaze(name === 'congelado' && k > 20 ? { ...daze, frozen: true } : daze, name === 'encogido' ? 0.42 : 1, 1 / 60);
        c.setCloak(null, false);
        c.update(1 / 60, pose);
      }
      if (name === 'muerto') {
        c.die({ x: 1, z: 1 }, pose.yaw);
        for (let k = 0; k < 90; k++) c.update(1 / 60, pose);
      }
      scene.add(c.object);
    });
    camera.position.set(0, 2.1, set === 'poses' ? 12 : 11);
    camera.fov = set === 'poses' ? 27 : 24;
    camera.lookAt(0, set === 'poses' ? 1.15 : 0.95, set === 'poses' ? -1 : 0);
  } else if (set === 'armas') {
    const ids = q.get('w')?.split(',') ?? [...ALL_WEAPONS.map((w) => w.id), 'grenade', 'flash', 'sticky', 'rocket', 'ember', 'drone'];
    const cols = +(q.get('cols') ?? 6);
    const rows = Math.ceil(ids.length / cols);
    ids.forEach((id, i) => {
      const g = buildWeapon(id, null, mods);
      const holder = new T.Group();
      const box = new T.Box3().setFromObject(g.group);
      g.group.position.sub(box.getCenter(new T.Vector3()));
      holder.add(g.group);
      holder.scale.setScalar(0.95 / Math.max(0.35, g.anchors.length));
      holder.rotation.set(0.12, -Math.PI / 2 + 0.35 + Math.PI, 0, 'XYZ');
      holder.position.set(((i % cols) - (cols - 1) / 2) * 1.15, ((rows - 1) / 2 - Math.floor(i / cols)) * 0.72, 0);
      scene.add(holder);
    });
    camera.position.set(0, 0, (rows * 0.74) / 2 / Math.tan((camera.fov * Math.PI) / 360) + 0.4);
  } else {
    // First person, one weapon per tile.
    const list = q.get('w')?.split(',') ?? ALL_WEAPONS.map((w) => w.id);
    const state = { yaw: 0, pitch: 0, speed: 0, grounded: true, sprinting: q.has('sprint'), ads: +(q.get('ads') ?? 0), scoped: false, reload: q.has('reload') ? +q.get('reload')! : null, throwing: q.has('throw') ? +q.get('throw')! : null };
    const cols = Math.ceil(Math.sqrt(list.length));
    const rows = Math.ceil(list.length / cols);
    const [w, h] = [innerWidth / cols, innerHeight / rows];
    const world = new T.PerspectiveCamera(67, w / h, 0.05, 100);
    r.setScissorTest(true);
    r.autoClear = false;
    list.forEach((id, i) => {
      const vm = new ViewModel(PRESETS[+(q.get('skin') ?? 0)]!);
      vm.setWeapon(id, true, mods);
      vm.setLight(new T.Vector3(0.5, 0.8, 0.4), '#fff', 2.2, 1, scene.environment);
      vm.setExposure(1, 1);
      for (let k = 0; k < 40; k++) vm.update(1 / 60, state);
      const [x, y] = [(i % cols) * w, innerHeight - (Math.floor(i / cols) + 1) * h];
      r.setViewport(x, y, w, h);
      r.setScissor(x, y, w, h);
      r.setClearColor(i % 2 ? '#8fa0ab' : '#9aabb5');
      r.clear();
      vm.render(r, world);
    });
    return;
  }
  camera.updateProjectionMatrix();
  r.render(scene, camera);
}

async function map(r: T.WebGLRenderer, scene: T.Scene) {
  const quality = QUALITY[(q.get('q') as QualityId) ?? autoQuality()];
  const prepared = prepareMap(BUILTIN_MAPS.find((m) => m.id === (q.get('map') ?? 'house'))!.build());
  const t0 = performance.now();
  if (q.has('rotos')) prepared.world.allowBreaks(2);
  const view = new MapView(prepared.map, quality, false, prepared.world);
  const t1 = performance.now();
  scene.add(view.root);
  await view.ready;
  const light = new Lighting(r, scene, prepared.map.sky, quality, view.lamps, prepared.world.bounds);
  const camera = new T.PerspectiveCamera(67.6, innerWidth / innerHeight, 0.05, 500);
  const s = prepared.map.spawns[+(q.get('spawn') ?? 0)]!;
  const [x, y, z, yaw, pitch] = q.get('at')?.split(',').map(Number) ?? [s.p[0], 1.65, -s.p[1], s.yaw, 0];
  camera.position.set(x!, y!, z!);
  camera.rotation.set(pitch ?? 0, yaw ?? 0, 0, 'YXZ');
  if (q.has('aire')) {
    const b = prepared.world.bounds;
    camera.position.set((b.minX + b.maxX) / 2, Math.max(b.maxX - b.minX, b.maxZ - b.minZ) * 0.75, b.maxZ + 6);
    camera.lookAt((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
  }
  const { breaks } = prepared.world;
  if (breaks) {
    const much = +q.get('rotos')!;
    const near = (p: { x: number; y: number; z: number }) => camera.position.distanceTo(new T.Vector3(p.x, p.y, p.z)) < 8;
    for (let c = 0; c < breaks.state.length; c++) {
      const s = chance(c, 5);
      if (breaks.canBreak(c) && near(breaks.place(c).at) && s < much) breaks.setCell(c, s < much * 0.5 ? 2 : 1);
    }
    for (const p of breaks.pieces) if (near(p.at) && chance(p.index, 9) < much * 2) breaks.setPiece(p.index, chance(p.index, 8) < 0.6 ? 2 : 1);
    const { cells, pieces } = breaks.list();
    const t = performance.now();
    view.showBreaks(cells.map((n) => n >> 2), pieces.map((n) => n >> 2));
    console.log(`daños: ${cells.length} celdas y ${pieces.length} piezas en ${Math.round(performance.now() - t)} ms`);
  }
  for (let i = 0; i < 40; i++) light.update(1 / 30, camera.position);
  if (q.has('medir')) {
    // With the shadows of every frame, as when playing, and waiting for the card to finish.
    const gl = r.getContext();
    const px = new Uint8Array(4);
    const times: number[] = [];
    for (let i = 0; i < 260; i++) {
      r.shadowMap.needsUpdate = true;
      const t = performance.now();
      r.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (i >= 60) times.push(performance.now() - t);
    }
    times.sort((x, y) => x - y);
    console.log(`medida: ${times[100]!.toFixed(2)} ms por imagen, ${times[190]!.toFixed(2)} las peores`);
  }
  r.info.autoReset = false;
  r.info.reset();
  r.render(scene, camera);
  console.log(JSON.stringify({ build: Math.round(t1 - t0), ...view.stats, props: view.props.length, panes: view.panes.size, lamps: view.lamps.length, calls: r.info.render.calls, drawn: r.info.render.triangles }));
}

function patterns() {
  document.body.style.cssText = 'margin:0;display:grid;grid-template-columns:repeat(6,1fr);gap:8px;padding:8px;background:#ddd';
  document.body.replaceChildren();
  for (const id of Object.keys(PATTERNS) as PatternId[]) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    c.style.width = '100%';
    c.getContext('2d')!.putImageData(new ImageData(patternPixels({ pattern: id, colors: ['#5b6239', '#3a4527', '#6d5537', '#23251c'] }, 256), 256, 256), 0, 0);
    document.body.append(c);
  }
}
