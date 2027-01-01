import { Color, DoubleSide, MeshLambertMaterial, MeshStandardMaterial, type Material } from 'three';

/** Seconds, for every water at once. */
const clock = { value: 0 };
export const flowWater = (dt: number) => {
  // (Kept small: phones lose precision with big numbers.)
  clock.value = (clock.value + dt) % 628.3185;
};

const HEAD = /* glsl */ `
uniform float uFlow;
varying vec2 vWater;
vec2 ripple(vec2 p, vec2 d, float k, float w) {
  float a = dot(p, d) * k + uFlow * w;
  return d * cos(a);
}
`;
/** Tilts the surface with four little waves, and shows more of the sky the lower one looks at it. */
const SURFACE = /* glsl */ `
#include <normal_fragment_maps>
vec2 bend = vWater + 0.12 * vec2(sin(vWater.y * 2.3 + uFlow * 0.6), sin(vWater.x * 1.9 - uFlow * 0.5));
vec2 tilt = ripple(bend, vec2(0.8, 0.6), 7.0, 1.7) + ripple(bend, vec2(-0.45, 0.89), 10.0, -2.1) + 0.7 * ripple(bend, vec2(0.96, -0.28), 17.0, 2.9) + 0.5 * ripple(bend, vec2(-0.7, -0.71), 26.0, 3.7);
normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz * 0.055);
float low = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
float crest = smoothstep(1.5, 2.6, tilt.x + tilt.y);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.74, 0.8), min(0.75, low * 0.7 + crest * 0.14));
diffuseColor.a = mix(diffuseColor.a, 0.95, low);
`;

/** One material for all the water of a map (its colour goes in the vertices): a few sines per pixel, no extra passes nor textures. */
export function waterMaterial(source: Material, detail: boolean): Material {
  const common = { color: new Color(1, 1, 1), vertexColors: true, transparent: true, opacity: source.opacity, depthWrite: false, side: DoubleSide };
  const m = detail ? new MeshStandardMaterial({ ...common, roughness: 0.12, metalness: 0.1 }) : new MeshLambertMaterial(common);
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlow = clock;
    // The map's geometry is already where it goes.
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vWater;\nvoid main() {\n  vWater = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${HEAD}\nvoid main() {`).replace('#include <normal_fragment_maps>', SURFACE);
  };
  m.customProgramCacheKey = () => 'water';
  return m;
}

/** The sea: a slow swell, with the little waves only close by (farther away they'd be noise), and the sky on it at a distance. */
const SEA = /* glsl */ `
#include <normal_fragment_maps>
float away = length(vViewPosition);
float close = smoothstep(38.0, 4.0, away);
vec2 bend = vWater + 0.5 * vec2(sin(vWater.y * 0.31 + uFlow * 0.3), sin(vWater.x * 0.27 - uFlow * 0.25));
vec2 swell = 1.5 * ripple(bend, vec2(0.9, 0.43), 0.5, 0.8) + 1.1 * ripple(bend, vec2(-0.34, 0.94), 0.83, -1.0) + 0.8 * ripple(bend, vec2(0.6, -0.8), 1.7, 1.5);
vec2 tilt = swell * smoothstep(150.0, 20.0, away) + close * (ripple(bend, vec2(0.8, 0.6), 4.1, 1.9) + 0.7 * ripple(bend, vec2(-0.45, 0.89), 7.3, -2.4) + 0.5 * ripple(bend, vec2(0.96, -0.28), 13.0, 3.3));
normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz * 0.06);
float low = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);
float crest = smoothstep(2.1, 3.6, tilt.x + tilt.y);
diffuseColor.rgb = mix(diffuseColor.rgb, uSky, min(0.62, low * 0.62 + crest * 0.14));
diffuseColor.a = mix(diffuseColor.a, 1.0, low);
`;
export function seaMaterial(color: Color, sky: Color, detail: boolean): Material {
  const common = { color, transparent: true, opacity: 0.93 };
  const m = detail ? new MeshStandardMaterial({ ...common, roughness: 0.2, metalness: 0.05 }) : new MeshLambertMaterial(common);
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlow = clock;
    s.uniforms.uSky = { value: sky };
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vWater;\nvoid main() {\n  vWater = position.xz;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec3 uSky;\n${HEAD}\nvoid main() {`).replace('#include <normal_fragment_maps>', SEA);
  };
  m.customProgramCacheKey = () => 'sea';
  return m;
}

/** What the sea leaves against what it hits. Needs uv: metres along, and 0…1 across. */
export function foamMaterial(strength: number): Material {
  const m = new MeshLambertMaterial({ color: '#eef6f7', transparent: true, depthWrite: false, side: DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlow = clock;
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec2 vFoam;\nvoid main() {\n  vFoam = uv;');
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uFlow;\nvarying vec2 vFoam;\nvoid main() {').replace(
      '#include <alphatest_fragment>',
      `float lap = 0.45 + 0.2 * sin(vFoam.x * 0.9 + uFlow * 0.9) + 0.15 * sin(vFoam.x * 2.7 - uFlow * 1.3);
      float torn = 0.5 + 0.5 * sin(vFoam.x * 9.0 + sin(vFoam.y * 14.0 + uFlow) * 1.6) * sin(vFoam.y * 21.0 - uFlow * 1.7 + vFoam.x * 3.0);
      diffuseColor.a = ${strength.toFixed(2)} * smoothstep(lap, lap * 0.3, vFoam.y) * (0.45 + 0.55 * torn);
      #include <alphatest_fragment>`,
    );
  };
  m.customProgramCacheKey = () => `foam${strength}`;
  return m;
}
