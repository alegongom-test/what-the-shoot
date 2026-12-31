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
