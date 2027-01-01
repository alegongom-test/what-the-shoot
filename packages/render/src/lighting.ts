import type { Sky } from '@wts/maps';
import {
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  Mesh,
  PMREMGenerator,
  PointLight,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { LampSpot } from './mapView';
import type { Quality } from './quality';

interface SkyLook {
  top: string;
  horizon: string;
  ground: string;
  sun: string;
  sunPower: number;
  /** Where the light comes from. */
  dir: [number, number, number];
  hemi: number;
  env: number;
  exposure: number;
  lamps: number;
  fog: [number, number];
  stars: boolean;
  /** No air: no clouds nor glow at the horizon, many more stars, and the Earth up there. */
  space?: boolean;
}

const LOOKS: Record<Sky, SkyLook> = {
  day: { top: '#3f7fc4', horizon: '#cfe0ea', ground: '#8d8a80', sun: '#fff3df', sunPower: 3, dir: [0.55, 0.85, 0.35], hemi: 0.95, env: 0.4, exposure: 1, lamps: 0.5, fog: [30, 210], stars: false },
  sunset: { top: '#3d4a7c', horizon: '#f3a56a', ground: '#6a5a55', sun: '#ffb26b', sunPower: 3, dir: [-0.85, 0.42, 0.3], hemi: 0.95, env: 0.45, exposure: 1.08, lamps: 0.9, fog: [25, 190], stars: false },
  night: { top: '#070b18', horizon: '#1f2b45', ground: '#10131c', sun: '#8fb0ff', sunPower: 0.75, dir: [0.4, 0.8, -0.5], hemi: 0.42, env: 0.22, exposure: 1.3, lamps: 1.7, fog: [20, 150], stars: true },
  space: { top: '#010206', horizon: '#05070d', ground: '#4a4a4e', sun: '#fffaf0', sunPower: 3, dir: [0.6, 0.62, 0.38], hemi: 1.15, env: 0.5, exposure: 1.1, lamps: 1.2, fog: [80, 320], stars: true, space: true },
};

/** Colour of the sky where it meets the ground. */
export const horizonOf = (sky: Sky) => LOOKS[sky].horizon;

const skyMaterial = (l: SkyLook) =>
  new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new Color(l.top) },
      horizon: { value: new Color(l.horizon) },
      ground: { value: new Color(l.ground) },
      sun: { value: new Color(l.sun) },
      dir: { value: new Vector3(...l.dir).normalize() },
      stars: { value: l.stars ? 1 : 0 },
      space: { value: l.space ? 1 : 0 },
      earth: { value: new Vector3(-0.62, 0.42, -0.66).normalize() },
    },
    vertexShader: 'varying vec3 v; void main() { v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: `
      varying vec3 v;
      uniform vec3 top, horizon, ground, sun, dir, earth;
      uniform float stars, space;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = hash(vec3(i, 1.0)), b = hash(vec3(i + vec2(1, 0), 1.0)), c = hash(vec3(i + vec2(0, 1), 1.0)), d = hash(vec3(i + vec2(1, 1), 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      void main() {
        vec3 d = normalize(v);
        float h = d.y;
        vec3 c = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 1.35), 0.55)) : mix(horizon, ground, min(1.0, -h * 9.0));
        float s = max(0.0, dot(d, dir));
        c += sun * (pow(s, 900.0) * 2.5 + pow(s, 24.0) * 0.16 * (1.0 - stars * 0.6) * (1.0 - space * 0.7));
        if (space > 0.5) {
          vec3 g = floor(d * 210.0);
          float n = hash(g);
          c += step(0.9955, n) * (0.25 + 0.75 * hash(g + 3.0)) * mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), hash(g + 9.0));
          // The Earth: a ball lit by the same sun.
          vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), earth)), e2 = cross(earth, e1);
          vec2 q = vec2(dot(d, e1), dot(d, e2)) / 0.17;
          float r2 = dot(q, q);
          if (dot(d, earth) > 0.0 && r2 < 1.2) {
            float z = sqrt(max(0.0, 1.0 - r2));
            vec3 nn = e1 * q.x + e2 * q.y - earth * z;
            float lit = max(0.0, dot(nn, dir) + 0.12);
            vec2 m = vec2(atan(q.x, z + 0.2), asin(clamp(q.y, -1.0, 1.0))) * 2.4 + 4.0;
            float land = smoothstep(0.52, 0.58, noise(m) * 0.65 + noise(m * 2.7) * 0.35);
            float cloud = smoothstep(0.5, 0.75, noise(m * vec2(1.6, 3.2) + 11.0) * 0.6 + noise(m * 6.0) * 0.4);
            vec3 ball = mix(vec3(0.03, 0.14, 0.42), mix(vec3(0.12, 0.3, 0.1), vec3(0.45, 0.36, 0.2), noise(m * 1.7 + 5.0)), land);
            ball = mix(ball, vec3(0.95), max(cloud, smoothstep(0.86, 0.95, abs(q.y)))) * lit * 1.5 + vec3(0.15, 0.4, 0.9) * pow(1.0 - z, 3.0) * lit;
            c = mix(c, ball, smoothstep(1.0, 0.97, r2));
            c += vec3(0.2, 0.45, 1.0) * smoothstep(1.2, 1.0, r2) * step(1.0, r2) * 0.25;
          }
        } else if (h > 0.02) {
          vec2 p = d.xz / (h + 0.18) * 1.6;
          float n = noise(p) * 0.5 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.2;
          c = mix(c, mix(horizon, vec3(1.0), 0.45) * (1.0 - stars * 0.82), smoothstep(0.52, 0.8, n) * smoothstep(0.02, 0.25, h) * 0.65);
          if (stars > 0.5) { vec3 g = floor(d * 170.0); c += step(0.9975, hash(g)) * 0.75; }
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

/** Sky, sun with its shadow, and the lamps closest to the camera. */
export class Lighting {
  readonly root = new Group();
  readonly sun: DirectionalLight;
  readonly look: SkyLook;
  readonly sunDir: Vector3;
  private dome: Mesh;
  private env: Texture;
  private slots: { light: PointLight; lamp: LampSpot | null; level: number }[] = [];
  /** One-off flashes: gunfire and explosions. Always in the scene, so shaders don't recompile. */
  private flashes: { light: PointLight; left: number; time: number; power: number }[] = [];
  private frame = 0;

  constructor(
    private renderer: WebGLRenderer,
    scene: Scene,
    sky: Sky,
    private quality: Quality,
    private lamps: LampSpot[],
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
  ) {
    const l = (this.look = LOOKS[sky]);
    this.sunDir = new Vector3(...l.dir).normalize();
    this.dome = new Mesh(new SphereGeometry(300, 32, 20), skyMaterial(l));
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -1;
    // Reflections and ambient light from the sky itself.
    const pmrem = new PMREMGenerator(renderer);
    const probe = new Scene();
    probe.add(this.dome);
    const tone = renderer.toneMapping;
    renderer.toneMapping = 0;
    this.env = pmrem.fromScene(probe, 0.02, 0.1, 400).texture;
    renderer.toneMapping = tone;
    pmrem.dispose();
    this.root.add(this.dome);
    scene.environment = this.env;
    scene.environmentIntensity = l.env;
    scene.fog = new Fog(l.horizon, ...l.fog);
    renderer.toneMappingExposure = l.exposure;

    this.root.add(new HemisphereLight(new Color(l.horizon).lerp(new Color('#ffffff'), 0.5), new Color(l.ground).lerp(new Color('#ffffff'), 0.25), l.hemi));
    this.sun = new DirectionalLight(l.sun, l.sunPower);
    const [cx, cz] = [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2];
    const r = Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2;
    this.sun.position.set(cx + this.sunDir.x * (r + 30), this.sunDir.y * (r + 30), cz + this.sunDir.z * (r + 30));
    this.sun.target.position.set(cx, 0, cz);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality.shadowSize);
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: r * 2 + 60 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = (r / quality.shadowSize) * 2.2;
    this.root.add(this.sun, this.sun.target);

    for (let i = 0; i < Math.min(quality.lights, lamps.length); i++) {
      const light = new PointLight('#ffffff', 0, 8, 1.7);
      this.slots.push({ light, lamp: null, level: 0 });
      this.root.add(light);
    }
    for (let i = 0; i < 2; i++) {
      const light = new PointLight('#ffb45e', 0, 9, 1.8);
      this.flashes.push({ light, left: 0, time: 1, power: 0 });
      this.root.add(light);
    }
    scene.add(this.root);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = quality.shadows === 'live' && quality.id === 'high';
    renderer.shadowMap.needsUpdate = true;
  }

  flash(at: { x: number; y: number; z: number }, power: number, range: number, time: number, color = '#ffb45e') {
    const f = this.flashes.reduce((a, b) => (b.left < a.left ? b : a));
    f.light.position.set(at.x, at.y, at.z);
    f.light.color.set(color);
    f.light.distance = range;
    f.left = f.time = time;
    f.power = power;
  }

  update(dt: number, eye: Vector3) {
    this.dome.position.copy(eye);
    this.frame++;
    if (this.quality.id === 'medium' && this.frame % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
    for (const f of this.flashes) {
      f.left = Math.max(0, f.left - dt);
      f.light.intensity = f.power * (f.left / f.time) ** 2;
    }
    if (!this.slots.length) return;
    // The closest lamps; another floor counts as far.
    const score = (l: LampSpot) => l.at.distanceTo(eye) + Math.abs(l.at.y - eye.y - 0.8) * 2.5;
    const wanted = this.frame % 6 === 1 ? new Set([...this.lamps].sort((a, b) => score(a) - score(b)).slice(0, this.slots.length)) : this.wanted;
    this.wanted = wanted;
    const free = [...wanted].filter((l) => !this.slots.some((s) => s.lamp === l));
    for (const s of this.slots) {
      const keep = s.lamp && wanted.has(s.lamp);
      s.level = Math.max(0, Math.min(1, s.level + (keep ? dt : -dt) * 4));
      if (!keep && s.level === 0 && free.length) {
        s.lamp = free.shift()!;
        s.light.position.copy(s.lamp.at);
        s.light.color.copy(s.lamp.color);
        s.light.distance = s.lamp.range * 1.3;
      }
      s.light.intensity = s.lamp ? s.lamp.intensity * this.look.lamps * s.level : 0;
    }
  }
  private wanted = new Set<LampSpot>();

  dispose() {
    this.root.removeFromParent();
    this.env.dispose();
    this.sun.shadow.map?.dispose();
    this.dome.geometry.dispose();
    (this.dome.material as ShaderMaterial).dispose();
  }
}
