import { dist, pointInRing, type Light, type PlanContent } from '@wts/core';
import { CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PointLight } from 'three';

/**
 * Calibration from bulb lumens to three.js PointLight candela. An isotropic bulb gives
 * lm / 4π cd; this factor maps that to scene units so that 800 lm at 100 % lights a 12 m² room
 * well under ACES tone mapping at exposure 1 without burning the walls.
 */
export const LUMEN_CALIBRATION = 0.125;
/** Candela for a light at its current dimmer and power. */
export const lightCandela = (l: { lumens?: number; intensity: number; on?: boolean }) =>
  l.on === false ? 0 : ((l.lumens ?? 800) * Math.max(0, Math.min(1, l.intensity)) * LUMEN_CALIBRATION) / (4 * Math.PI);
/** Range for a light that isn't inside any room. */
export const LIGHT_RANGE = 6;

/**
 * How far a light reaches: the farthest corner of the room containing it (× 1.15), so light
 * doesn't spill into neighbouring rooms even without shadows.
 */
export function lightRange(content: PlanContent, l: Light): number {
  const p: [number, number] = [l.position[0], l.position[1]];
  const room = content.rooms.find((r) => r.id === l.roomId && pointInRing(p, r.polygon)) ?? content.rooms.find((r) => pointInRing(p, r.polygon));
  if (!room) return LIGHT_RANGE;
  const h = content.settings.wallHeight;
  const far = Math.max(...room.polygon.map((q) => dist(p, q)));
  return Math.hypot(far, h) * 1.15;
}

const FIXTURE_COLOR = '#f3f1ec';
const POLE_COLOR = '#3a3a3a';

/**
 * A light fixture plus its PointLight. Ceiling: flat disc (plafón) just under the ceiling.
 * Floor: standing lamp (base, pole, shade) whose bulb sits at position[2].
 * The PointLight carries userData.planLight = true so the viewport can budget active lights.
 */
export function buildLight(l: Light, opts: { range?: number } = {}): Group {
  const g = new Group();
  const on = l.on !== false;
  const y = l.position[2];
  const glow = new MeshStandardMaterial({
    color: FIXTURE_COLOR,
    emissive: on ? l.color : '#000000',
    // Fixture glow follows the light output (relative to a 800 lm bulb at 100 %).
    emissiveIntensity: on ? Math.max(0.15, Math.min(3, 1.2 * Math.sqrt(lightCandela(l) / lightCandela({ lumens: 800, intensity: 1 })))) : 0,
    roughness: 0.4,
  });
  const add = (m: Mesh) => {
    m.userData = { kind: 'light', id: l.id };
    m.castShadow = false;
    g.add(m);
    return m;
  };
  if (l.kind === 'ceiling') {
    const disc = add(new Mesh(new CylinderGeometry(0.18, 0.2, 0.05, 28), glow));
    disc.position.y = y;
    disc.name = 'Plafón';
  } else {
    const dark = new MeshStandardMaterial({ color: POLE_COLOR, roughness: 0.5, metalness: 0.3 });
    const base = add(new Mesh(new CylinderGeometry(0.14, 0.16, 0.03, 24), dark));
    base.position.y = 0.015;
    const poleH = Math.max(0.1, y - 0.03);
    const pole = add(new Mesh(new CylinderGeometry(0.012, 0.012, poleH, 10), dark.clone()));
    pole.position.y = 0.03 + poleH / 2;
    glow.side = DoubleSide;
    glow.transparent = true;
    glow.opacity = 0.92;
    const shade = add(new Mesh(new CylinderGeometry(0.12, 0.2, 0.28, 24, 1, true), glow));
    shade.position.y = y;
    shade.name = 'Pantalla';
  }
  const range = opts.range ?? LIGHT_RANGE;
  const light = new PointLight(l.color, lightCandela(l), range, 2);
  // Shadow settings used when the viewport enables castShadow on this light (budgeted).
  light.shadow.bias = -0.003;
  light.shadow.normalBias = 0.03;
  light.shadow.camera.near = 0.05;
  light.shadow.camera.far = range;
  light.position.y = l.kind === 'ceiling' ? y - 0.08 : y;
  light.visible = on;
  light.userData = { kind: 'light', id: l.id, planLight: true };
  g.add(light);
  g.position.set(l.position[0], 0, -l.position[1]);
  g.name = `Luz - ${l.kind === 'ceiling' ? 'techo' : 'pie'}`;
  g.userData = { kind: 'light', id: l.id };
  return g;
}
