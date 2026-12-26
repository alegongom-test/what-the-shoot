import { BufferGeometry, LatheGeometry, SphereGeometry, TorusGeometry, Vector2 } from 'three';
import { glass, glow, shade, type Builder } from './furniture';
import { loft, type Section } from './loft';

/**
 * Models of the game's own objects (core/objects.ts), in the same unit box as the furniture:
 * x ∈ [-.5,.5], y ∈ [0,1], z ∈ [-.5,.5], front = +z. Organic shapes are lofted in metres and
 * brought into the unit box with `fit`.
 */

const METAL = '#9aa1a8';
const DARK = '#1e1f22';
const WHITE = '#f5f3ef';
const RUBBER = '#2a2a2c';

/** Metres → unit box of the item. */
const fit = (b: Builder, g: BufferGeometry) => g.scale(1 / b.s.w, 1 / b.s.h, 1 / b.s.d);

/** A solid of revolution from [radius, height] pairs in metres, standing at (x, z) metres. */
function lathe(b: Builder, pts: [number, number][], color: Parameters<Builder['mesh']>[1], x = 0, z = 0, seg = 20) {
  const g = new LatheGeometry(pts.map(([r, y]) => new Vector2(Math.max(r, 1e-4), y)), seg);
  return b.mesh(fit(b, g.translate(x, 0, z)), color, [0, 0, 0]);
}

/** Lofted along the item's depth: sections are given heel (y = 0) → toe, in metres. */
function shoePart(b: Builder, sections: Section[], x: number, z0: number, color: string, mirror = false) {
  // Loft axis +y → +z; its z → up (y).
  const g = loft(sections.map((s) => ({ ...s, cx: (mirror ? -1 : 1) * (s.cx ?? 0) })), { seg: 18, sub: 3 });
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, -p.getX(i) + x, p.getZ(i), p.getY(i) + z0);
    n.setXYZ(i, -n.getX(i), n.getZ(i), n.getY(i));
  }
  return b.mesh(fit(b, g), color, [0, 0, 0]);
}

/** One trainer, 28 cm long, centred at x (metres). */
function sneaker(b: Builder, x: number, c: string, mirror: boolean) {
  const z0 = -b.s.d / 2 + 0.005;
  const L = 0.28;
  const sole = (y0: number, y1: number, grow: number, color: string) =>
    shoePart(
      b,
      [
        { y: 0, rx: 0.022 + grow, rz: (y1 - y0) / 2, cz: (y0 + y1) / 2 + 0.004, p: 3.4 },
        { y: 0.03, rx: 0.037 + grow, rz: (y1 - y0) / 2, cz: (y0 + y1) / 2, p: 4 },
        { y: 0.12, rx: 0.036 + grow, rz: (y1 - y0) / 2, cz: (y0 + y1) / 2, p: 4 },
        { y: 0.2, rx: 0.046 + grow, rz: (y1 - y0) / 2, cz: (y0 + y1) / 2, cx: 0.004, p: 4 },
        { y: 0.255, rx: 0.036 + grow, rz: (y1 - y0) / 2, cz: (y0 + y1) / 2 + 0.003, cx: 0.007, p: 3.4 },
        { y: L, rx: 0.012, rz: (y1 - y0) / 3, cz: (y0 + y1) / 2 + 0.008, cx: 0.007 },
      ],
      x,
      z0,
      color,
      mirror,
    );
  sole(0, 0.012, 0.002, RUBBER);
  sole(0.01, 0.034, 0.003, WHITE);
  // Upper: high at the heel, dropping over the tongue to the toe box.
  shoePart(
    b,
    [
      { y: 0.006, rx: 0.02, rz: 0.03, cz: 0.065 },
      { y: 0.025, rx: 0.033, rz: 0.041, cz: 0.068, p: 2.4 },
      { y: 0.07, rx: 0.035, rz: 0.04, cz: 0.068, p: 2.5 },
      { y: 0.12, rx: 0.036, rz: 0.038, cz: 0.063, p: 2.5 },
      { y: 0.17, rx: 0.041, rz: 0.028, cz: 0.052, cx: 0.003, p: 2.5 },
      { y: 0.22, rx: 0.042, rz: 0.019, cz: 0.043, cx: 0.006, p: 2.5 },
      { y: 0.26, rx: 0.03, rz: 0.013, cz: 0.037, cx: 0.007 },
      { y: 0.275, rx: 0.01, rz: 0.006, cz: 0.033, cx: 0.007 },
    ],
    x,
    z0,
    c,
    mirror,
  );
  // Opening (dark lining), tongue, laces and the side stripe.
  const at = (m: number) => m / b.s.d;
  const [w, h] = [b.s.w, b.s.h];
  const lining = b.mesh(fit(b, new SphereGeometry(1, 16, 10).scale(0.026, 0.008, 0.042).translate(x, 0.106, z0 + 0.062)), shade(c, -0.65), [0, 0, 0]);
  lining.name = 'lining';
  b.beam([x / w, 0.098 / h, at(z0 + 0.1)], [x / w, 0.066 / h, at(z0 + 0.19)], 0.034 / w, 0.05, shade(c, -0.25));
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const y = 0.103 - 0.036 * t;
    const z = z0 + 0.105 + 0.075 * t;
    b.rod([(x - 0.02) / w, y / h, at(z)], [(x + 0.02) / w, (y + 0.001) / h, at(z + 0.006)], 0.018, WHITE);
  }
  for (const s of [-1, 1]) b.beam([(x + s * 0.0365) / w, 0.045 / h, at(z0 + 0.09)], [(x + s * 0.038) / w, 0.085 / h, at(z0 + 0.125)], 0.004 / w, 0.05, WHITE);
}

function boot(b: Builder, x: number, c: string, mirror: boolean) {
  const z0 = -b.s.d / 2 + 0.01;
  shoePart(
    b,
    [
      { y: 0, rx: 0.03, rz: 0.012, cz: 0.014, p: 4 },
      { y: 0.05, rx: 0.04, rz: 0.014, cz: 0.014, p: 4 },
      { y: 0.2, rx: 0.049, rz: 0.014, cz: 0.014, p: 4 },
      { y: 0.27, rx: 0.03, rz: 0.013, cz: 0.016, p: 3 },
    ],
    x,
    z0,
    RUBBER,
    mirror,
  );
  shoePart(
    b,
    [
      { y: 0.008, rx: 0.026, rz: 0.04, cz: 0.065 },
      { y: 0.04, rx: 0.039, rz: 0.05, cz: 0.072, p: 2.6 },
      { y: 0.11, rx: 0.041, rz: 0.044, cz: 0.066, p: 2.6 },
      { y: 0.18, rx: 0.046, rz: 0.031, cz: 0.055, p: 2.6 },
      { y: 0.24, rx: 0.042, rz: 0.024, cz: 0.047, p: 2.6 },
      { y: 0.268, rx: 0.015, rz: 0.012, cz: 0.042 },
    ],
    x,
    z0,
    c,
    mirror,
  );
  const shaft = loft([
    { y: 0.07, rx: 0.04, rz: 0.052, cz: 0.003 },
    { y: 0.14, rx: 0.042, rz: 0.05 },
    { y: 0.25, rx: 0.049, rz: 0.056, cz: -0.002 },
    { y: 0.268, rx: 0.05, rz: 0.057, cz: -0.002 },
  ]);
  b.mesh(fit(b, shaft.translate(x, 0, z0 + 0.065)), c, [0, 0, 0]);
  b.mesh(fit(b, new SphereGeometry(1, 16, 8).scale(0.043, 0.003, 0.05).translate(x, 0.268, z0 + 0.063)), shade(c, -0.7), [0, 0, 0]);
  for (let i = 0; i < 6; i++) {
    const y = 0.105 + i * 0.026;
    const z = z0 + 0.065 + 0.055 - (i < 2 ? -0.012 + i * 0.008 : 0);
    b.rod([(x - 0.022) / b.s.w, y / b.s.h, z / b.s.d], [(x + 0.022) / b.s.w, (y + 0.006) / b.s.h, z / b.s.d], 0.012, shade(c, 0.45));
  }
}

function crate(b: Builder, c: string) {
  b.box([-0.47, 0.47, 0.03, 0.97, -0.47, 0.47], shade(c, -0.12));
  const t = 0.09;
  for (const s of [-1, 1]) {
    const f = (a: number, d: number): [number, number] => (s < 0 ? [-0.5, -0.5 + d] : [0.5 - d, 0.5 - a]);
    const [z0, z1] = f(0, 0.03);
    // Frame of planks and a diagonal brace on each side.
    b.box([-0.5, 0.5, 0, t, z0, z1], c);
    b.box([-0.5, 0.5, 1 - t, 1, z0, z1], c);
    b.box([z0, z1, 0, t, -0.47, 0.47], c);
    b.box([z0, z1, 1 - t, 1, -0.47, 0.47], c);
    for (const e of [-1, 1]) {
      const [x0, x1]: [number, number] = e < 0 ? [-0.5, -0.5 + t] : [0.5 - t, 0.5];
      b.box([x0, x1, t, 1 - t, z0, z1], c);
      b.box([z0, z1, t, 1 - t, x0, x1], c);
    }
    for (const y of [0.35, 0.65]) {
      b.box([-0.41, 0.41, y - 0.004, y + 0.004, s * 0.473 - 0.002, s * 0.473 + 0.002], shade(c, -0.55));
      b.box([s * 0.473 - 0.002, s * 0.473 + 0.002, y - 0.004, y + 0.004, -0.41, 0.41], shade(c, -0.55));
    }
  }
}

/** Closed book lying flat: cover, spine and pages. */
function book(b: Builder, x: number, z: number, w: number, d: number, y0: number, y1: number, c: string) {
  b.box([x - w / 2 + 0.02, x + w / 2 - 0.015, y0 + 0.02, y1 - 0.02, z - d / 2 + 0.015, z + d / 2 - 0.015], '#efe8d8', 0.95);
  b.box([x - w / 2, x + w / 2, y0, y0 + 0.025, z - d / 2, z + d / 2], c, 0.6);
  b.box([x - w / 2, x + w / 2, y1 - 0.025, y1, z - d / 2, z + d / 2], c, 0.6);
  b.box([x - w / 2, x - w / 2 + 0.02, y0, y1, z - d / 2, z + d / 2], c, 0.6);
}

export const OBJECT_MODELS: Record<string, (b: Builder, c: string) => void> = {
  // ---- Everyday objects ----
  sneakers: (b, c) => {
    sneaker(b, -0.063, c, false);
    sneaker(b, 0.063, c, true);
  },
  boots: (b, c) => {
    boot(b, -0.068, c, false);
    boot(b, 0.068, c, true);
  },
  slippers: (b, c) => {
    for (const s of [-1, 1]) {
      const x = s * 0.055;
      shoePart(
        b,
        [
          { y: 0, rx: 0.02, rz: 0.007, cz: 0.008, p: 3 },
          { y: 0.05, rx: 0.034, rz: 0.008, cz: 0.008, p: 4 },
          { y: 0.18, rx: 0.045, rz: 0.008, cz: 0.008, p: 4 },
          { y: 0.265, rx: 0.02, rz: 0.007, cz: 0.009, p: 3 },
        ],
        x,
        -0.133,
        shade(c, -0.35),
        s > 0,
      );
      for (const e of [-1, 1]) b.rod([(x + e * 0.038) / b.s.w, 0.25, 0.05], [x / b.s.w, 0.85, 0.28], 0.03, c);
      b.rod([x / b.s.w, 0.85, 0.28], [x / b.s.w, 0.25, 0.33], 0.02, c);
    }
  },
  backpack: (b, c) => {
    const body = loft(
      [
        { y: 0, rx: 0.13, rz: 0.065, p: 3 },
        { y: 0.04, rx: 0.15, rz: 0.078, p: 3.2 },
        { y: 0.3, rx: 0.145, rz: 0.075, p: 3 },
        { y: 0.41, rx: 0.11, rz: 0.055, p: 2.6 },
        { y: 0.44, rx: 0.04, rz: 0.02 },
      ],
      { seg: 24, sub: 3 },
    );
    b.mesh(fit(b, body.translate(0, 0, -0.008)), c, [0, 0, 0]);
    const pocket = loft(
      [
        { y: 0.03, rx: 0.09, rz: 0.022, p: 3 },
        { y: 0.06, rx: 0.108, rz: 0.034, p: 3.4 },
        { y: 0.18, rx: 0.105, rz: 0.032, p: 3.4 },
        { y: 0.215, rx: 0.08, rz: 0.015, p: 3 },
      ],
      { seg: 20 },
    );
    b.mesh(fit(b, pocket.translate(0, 0, 0.068)), shade(c, -0.15), [0, 0, 0]);
    b.rod([-0.28, 0.44, 0.41], [0.28, 0.44, 0.41], 0.012, METAL);
    for (const x of [-0.24, 0.24]) {
      b.beam([x, 0.88, -0.38], [x * 1.25, 0.5, -0.43], 0.14, 0.05, shade(c, -0.4));
      b.beam([x * 1.25, 0.5, -0.43], [x * 1.4, 0.12, -0.36], 0.09, 0.04, shade(c, -0.4));
    }
    b.metric(new TorusGeometry(0.028, 0.006, 8, 16, Math.PI), shade(c, -0.4), [0, 0.94, -0.12]);
  },
  handbag: (b, c) => {
    const body = loft([
      { y: 0, rx: 0.15, rz: 0.06, p: 4 },
      { y: 0.02, rx: 0.158, rz: 0.066, p: 4 },
      { y: 0.13, rx: 0.145, rz: 0.05, p: 3.5 },
      { y: 0.2, rx: 0.125, rz: 0.02, p: 3 },
    ]);
    b.mesh(fit(b, body), c, [0, 0, 0]);
    b.box([-0.37, 0.37, 0.6, 0.66, -0.17, 0.17], '#c9a545', 0.3);
    for (const z of [-0.12, 0.12]) b.metric(new TorusGeometry(0.075, 0.006, 8, 20, Math.PI).scale(1, 1.45, 1), shade(c, -0.3), [0, 0.64, z]);
  },
  cap: (b, c) => {
    const dome = loft(
      [
        { y: 0.01, rx: 0.09, rz: 0.098 },
        { y: 0.05, rx: 0.091, rz: 0.099 },
        { y: 0.09, rx: 0.076, rz: 0.084 },
        { y: 0.115, rx: 0.045, rz: 0.05 },
        { y: 0.123, rx: 0.008, rz: 0.008 },
      ],
      { seg: 24, sub: 3 },
    );
    b.mesh(fit(b, dome.translate(0, 0, -0.04)), c, [0, 0, 0]);
    const brim = new SphereGeometry(1, 24, 8).scale(0.08, 0.007, 0.095);
    b.mesh(fit(b, brim.translate(0, 0.016, 0.042)), shade(c, -0.25), [0, 0, 0]);
    b.metric(new SphereGeometry(0.007, 10, 8), shade(c, -0.25), [0, 0.96, -0.143]);
  },
  umbrella: (b, c) => {
    lathe(b, [[0, 0], [0.004, 0.0], [0.004, 0.08], [0.022, 0.12], [0.032, 0.3], [0.026, 0.55], [0.012, 0.68], [0.005, 0.69], [0, 0.69]], c);
    b.rod([0, 0.8, 0], [0, 0.95, 0], 0.05, METAL);
    b.metric(new TorusGeometry(0.022, 0.007, 8, 16, Math.PI), '#6b4a2e', [0.22, 0.95, 0]);
    b.box([-0.3, 0.3, 0.42, 0.44, -0.3, 0.3], shade(c, -0.4));
  },
  bottle: (b, c) => {
    lathe(b, [[0, 0.004], [0.03, 0], [0.036, 0.006], [0.036, 0.18], [0.03, 0.212], [0.015, 0.235], [0.0135, 0.29], [0.016, 0.292], [0.016, 0.3], [0, 0.3]], b.paint(c, 0.15));
    lathe(b, [[0.0366, 0.06], [0.0366, 0.15]], '#eee6d2');
    lathe(b, [[0.0148, 0.24], [0.0168, 0.3], [0.0165, 0.31], [0, 0.31]], '#7c1f2b');
  },
  'water-bottle': (b, c) => {
    lathe(b, [[0, 0.004], [0.028, 0], [0.033, 0.01], [0.031, 0.05], [0.034, 0.07], [0.031, 0.1], [0.034, 0.12], [0.033, 0.16], [0.014, 0.205], [0.013, 0.215]], glass(c, 0.45));
    lathe(b, [[0.0345, 0.105], [0.0345, 0.15]], '#2f6fb0');
    lathe(b, [[0.015, 0.21], [0.015, 0.238], [0, 0.24]], '#2f6fb0');
  },
  can: (b, c) => {
    lathe(b, [[0, 0.004], [0.024, 0], [0.032, 0.012], [0.0325, 0.105], [0.027, 0.117], [0.027, 0.12]], c, 0, 0, 24);
    lathe(b, [[0.0275, 0.1195], [0.0245, 0.1165], [0, 0.1165]], '#c9ccd0');
    lathe(b, [[0.0329, 0.045], [0.0329, 0.065]], WHITE, 0, 0, 24);
  },
  mug: (b, c) => {
    lathe(b, [[0, 0.003], [0.035, 0], [0.041, 0.008], [0.0415, 0.095], [0.0375, 0.095], [0.0365, 0.075]], c, -0.017);
    lathe(b, [[0.0372, 0.074], [0, 0.074]], '#3b2417', -0.017);
    b.metric(new TorusGeometry(0.024, 0.0055, 8, 18, Math.PI).rotateZ(-Math.PI / 2), c, [0.19, 0.5, 0]);
  },
  plate: (b, c) => {
    lathe(b, [[0, 0.004], [0.07, 0.002], [0.085, 0.008], [0.13, 0.022], [0.132, 0.025], [0.128, 0.026], [0.084, 0.012], [0, 0.009]], c, 0, 0, 32);
    b.box([-0.47, -0.44, 0.05, 0.15, -0.35, 0.36], METAL, 0.3);
    b.box([-0.485, -0.425, 0.05, 0.15, -0.36, -0.15], METAL, 0.3);
    b.box([0.42, 0.45, 0.05, 0.15, -0.36, 0.36], METAL, 0.3);
    b.box([0.415, 0.465, 0.05, 0.14, -0.36, 0], METAL, 0.3);
  },
  'cooking-pot': (b, c) => {
    lathe(b, [[0, 0.004], [0.108, 0], [0.114, 0.008], [0.114, 0.14], [0.118, 0.145]], b.paint(c, 0.25), 0, 0, 28);
    lathe(b, [[0.118, 0.145], [0.1, 0.16], [0.05, 0.172], [0, 0.175]], shade(c, 0.15), 0, 0, 28);
    b.metric(new SphereGeometry(0.014, 12, 8), DARK, [0, 0.93, 0]);
    for (const s of [-1, 1]) b.metric(new TorusGeometry(0.028, 0.006, 8, 14, Math.PI).rotateX(Math.PI / 2).rotateY((s * Math.PI) / 2), DARK, [s * 0.34, 0.6, 0]);
  },
  'frying-pan': (b, c) => {
    lathe(b, [[0, 0.004], [0.1, 0], [0.128, 0.04], [0.131, 0.042], [0.126, 0.043], [0.099, 0.007], [0, 0.007]], c, 0, -0.105, 28);
    b.beam([0, 0.55, 0.05], [0, 0.85, 0.48], 0.1, 0.09, DARK);
  },
  'fruit-bowl': (b, c) => {
    lathe(b, [[0, 0.004], [0.06, 0], [0.065, 0.012], [0.1, 0.03], [0.155, 0.095], [0.158, 0.1], [0.15, 0.098], [0.095, 0.036], [0, 0.028]], c, 0, 0, 28);
    const fruit: [number, number, number, number, string][] = [
      [-0.06, 0.085, 0.03, 0.04, '#c8322b'],
      [0.05, 0.085, 0.05, 0.042, '#e08a1e'],
      [0.03, 0.085, -0.06, 0.04, '#7fa63a'],
      [-0.055, 0.085, -0.055, 0.039, '#e08a1e'],
      [0, 0.135, 0, 0.041, '#c8322b'],
    ];
    for (const [x, y, z, r, col] of fruit) b.metric(new SphereGeometry(r, 16, 12), col, [x / b.s.w, y / b.s.h, z / b.s.d]);
  },
  'pizza-box': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.48, -0.5, 0.5], c, 0.95);
    b.box([-0.495, 0.495, 0.52, 1, -0.495, 0.495], shade(c, 0.1), 0.95);
    b.cyl(0, 0, 0.3, 0.99, 1, '#b8362a');
    b.cyl(0, 0, 0.24, 0.995, 1.004, shade(c, 0.35));
  },
  books: (b, c) => {
    book(b, 0, 0, 0.98, 0.98, 0, 0.26, c);
    book(b, 0.03, -0.02, 0.86, 0.9, 0.26, 0.48, '#2e5b73');
    book(b, -0.04, 0.02, 0.9, 0.82, 0.48, 0.78, '#c9a545');
    book(b, 0.04, 0, 0.7, 0.8, 0.78, 1, '#3f6b4a');
  },
  'book-row': (b, c) => {
    const cols = [c, '#8a2c2c', '#c9a545', '#3f6b4a', '#4a3b5c', '#d9d2c3', '#2b2d31'];
    let x = -0.5;
    cols.forEach((col, i) => {
      const w = 0.075 + ((i * 37) % 5) * 0.012;
      const h = 0.8 + ((i * 53) % 7) * 0.033;
      const d = 0.78 + ((i * 29) % 5) * 0.05;
      b.box([x, x + w, 0, h, -0.5, -0.5 + d], col, 0.65);
      b.box([x + 0.012, x + w - 0.012, h * 0.7, h * 0.76, -0.5 + d, -0.5 + d + 0.008], shade(col, 0.5), 0.5);
      x += w + 0.004;
    });
    // The last one leans on the rest.
    b.beam([x + 0.17, 0.02, -0.08], [x + 0.045, 0.8, -0.08], 0.07, 0.8, '#6a2f4a', 0.65).rotation.set(0, 0, 0.27);
  },
  phone: (b, c) => {
    b.box([-0.5, 0.5, 0, 0.9, -0.5, 0.5], c, 0.3);
    b.box([-0.46, 0.46, 0.9, 1, -0.48, 0.48], glow('#1c3b5a', 0.7));
  },
  headphones: (b, c) => {
    b.metric(new TorusGeometry(0.078, 0.008, 10, 28, Math.PI), c, [0, 0.5, 0]);
    for (const s of [-1, 1]) {
      b.metric(new SphereGeometry(0.038, 18, 12).scale(0.5, 1, 0.9), c, [s * 0.41, 0.35, 0]);
      b.metric(new TorusGeometry(0.026, 0.011, 10, 20).rotateY(Math.PI / 2), DARK, [s * 0.32, 0.35, 0]);
    }
  },
  'game-console': (b, c) => {
    b.box([-0.5, 0.1, 0, 0.72, -0.5, 0.45], c, 0.35);
    b.box([-0.5, 0.1, 0.3, 0.42, 0.45, 0.46], DARK, 0.3);
    b.box([-0.46, -0.42, 0.5, 0.58, 0.45, 0.462], glow('#5ad1ff', 1));
    // Controller: two grips joined by the body.
    const pad = loft([
      { y: -0.075, rx: 0.018, rz: 0.03, cz: 0.02, p: 2.4 },
      { y: -0.045, rx: 0.02, rz: 0.038, p: 2.6 },
      { y: 0.045, rx: 0.02, rz: 0.038, p: 2.6 },
      { y: 0.075, rx: 0.018, rz: 0.03, cz: 0.02, p: 2.4 },
    ]);
    b.mesh(fit(b, pad.rotateZ(-Math.PI / 2).translate(0.155, 0.022, 0.03)), DARK, [0, 0, 0]);
    for (const x of [0.12, 0.185]) b.metric(new SphereGeometry(0.009, 12, 8), '#4a4d52', [x / b.s.w, 0.5, 0.12]);
  },
  keyboard: (b, c) => {
    b.box([-0.5, 0.24, 0, 0.55, -0.42, 0.42], c, 0.5);
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 12; i++) b.box([-0.48 + i * 0.0592, -0.43 + i * 0.0592, 0.55, 0.78, -0.36 + r * 0.19, -0.2 + r * 0.19], shade(c, 0.16), 0.6);
    b.metric(new SphereGeometry(0.03, 18, 12).scale(1, 0.55, 1.75), shade(c, 0.05), [0.42, 0.45, 0]);
  },
  radio: (b, c) => {
    b.box([-0.5, 0.5, 0, 0.78, -0.45, 0.4], c, 0.5);
    b.cyl(-0.24, 0.41, 0.001, 0.1, 0.11, DARK);
    for (const x of [-0.25]) {
      const m = b.metric(new TorusGeometry(0.05, 0.008, 8, 24), METAL, [x, 0.4, 0.42]);
      m.name = 'speaker';
      b.box([x - 0.14, x + 0.14, 0.22, 0.58, 0.4, 0.42], DARK, 0.9);
    }
    b.box([0.02, 0.44, 0.45, 0.66, 0.4, 0.43], glow('#f4d58a', 0.5));
    for (const x of [0.1, 0.23, 0.36]) b.metric(new SphereGeometry(0.014, 12, 8), METAL, [x, 0.25, 0.42]);
    b.rod([0.42, 0.78, -0.2], [0.2, 0.99, -0.2], 0.008, METAL);
    b.box([-0.3, 0.3, 0.86, 0.9, -0.06, 0.06], DARK);
    for (const x of [-0.3, 0.3]) b.box([x - 0.02, x + 0.02, 0.76, 0.9, -0.06, 0.06], DARK);
  },
  'alarm-clock': (b, c) => {
    const disc = (r: number, t: number, z: number, color: Parameters<Builder['mesh']>[1]) => {
      const g = new LatheGeometry([new Vector2(1e-4, -t), new Vector2(r, -t), new Vector2(r, t), new Vector2(1e-4, t)], 28).rotateX(Math.PI / 2);
      return b.metric(g, color, [0, 0.46, z]);
    };
    disc(0.052, 0.022, 0, c);
    disc(0.045, 0.001, 0.34, WHITE);
    b.rod([0, 0.46, 0.37], [0, 0.66, 0.37], 0.012, DARK);
    b.rod([0, 0.46, 0.38], [0.18, 0.53, 0.38], 0.012, DARK);
    for (const s of [-1, 1]) {
      b.metric(new SphereGeometry(0.022, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-s * 0.5), METAL, [s * 0.27, 0.8, 0]);
      b.rod([s * 0.2, 0.14, 0], [s * 0.34, 0, 0], 0.035, METAL);
    }
    b.box([-0.03, 0.03, 0.82, 0.99, -0.06, 0.06], METAL);
  },
  'wall-clock': (b, c) => {
    const ring = new LatheGeometry([new Vector2(0.135, -0.02), new Vector2(0.158, -0.02), new Vector2(0.158, 0.02), new Vector2(0.135, 0.02)], 36).rotateX(Math.PI / 2);
    b.metric(ring, c, [0, 0.5, 0]);
    const face = new LatheGeometry([new Vector2(0.137, 0), new Vector2(1e-4, 0)], 36).rotateX(Math.PI / 2);
    b.metric(face, b.paint('#ffffff', 0.6), [0, 0.5, 0.1]);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const [s, k] = [Math.sin(a), Math.cos(a)];
      b.rod([s * 0.36, 0.5 + k * 0.36, 0.12], [s * 0.4, 0.5 + k * 0.4, 0.12], i % 3 ? 0.006 : 0.012, DARK);
    }
    b.rod([0, 0.5, 0.2], [0.17, 0.62, 0.2], 0.013, DARK);
    b.rod([0, 0.5, 0.26], [-0.12, 0.83, 0.26], 0.009, DARK);
    b.rod([0, 0.44, 0.3], [0.05, 0.2, 0.3], 0.005, '#c8202f');
  },
  vase: (b, c) => {
    lathe(b, [[0, 0.004], [0.035, 0], [0.05, 0.03], [0.074, 0.12], [0.06, 0.2], [0.03, 0.25], [0.028, 0.27], [0.042, 0.3], [0.036, 0.299], [0.022, 0.265]], b.paint(c, 0.2), 0, 0, 28);
    lathe(b, [[0.0752, 0.112], [0.0752, 0.13]], '#e9e2d0', 0, 0, 28);
  },
  'photo-frame': (b, c) => {
    // Leaning back on its stand.
    b.beam([0, 0.01, 0.3], [0, 0.98, -0.1], 0.98, 0.09, c);
    b.beam([0, 0.12, 0.33], [0, 0.88, 0.02], 0.74, 0.06, '#7fa9bd', 0.4);
    b.beam([0, 0.13, 0.375], [0, 0.42, 0.255], 0.74, 0.03, '#5f8a4f', 0.6);
    b.beam([0, 0.55, 0], [0, 0.01, -0.45], 0.2, 0.05, shade(c, -0.3));
  },
  football: (b, c) => {
    b.metric(new SphereGeometry(0.11, 28, 20), c, [0, 0.5, 0], 0.5);
    // Twelve dark patches at the vertices of an icosahedron.
    const t = (1 + Math.sqrt(5)) / 2;
    const l = Math.hypot(1, t);
    for (const [x, y, z] of [[0, 1, t], [0, 1, -t], [0, -1, t], [0, -1, -t], [1, t, 0], [1, -t, 0], [-1, t, 0], [-1, -t, 0], [t, 0, 1], [t, 0, -1], [-t, 0, 1], [-t, 0, -1]] as const) {
      const [nx, ny, nz] = [x / l, y / l, z / l];
      const g = new SphereGeometry(0.1105, 5, 3, 0, Math.PI * 2, 0, 0.36);
      const m = b.metric(g, DARK, [0, 0.5, 0], 0.5);
      // Turn the pole of the patch towards the vertex.
      m.rotation.set(Math.acos(Math.max(-1, Math.min(1, ny))), Math.atan2(nx, nz), 0, 'YXZ');
    }
  },
  basketball: (b, c) => {
    b.metric(new SphereGeometry(0.12, 28, 20), c, [0, 0.5, 0], 0.75);
    const line = (g: BufferGeometry) => b.metric(g, DARK, [0, 0.5, 0], 0.8);
    line(new TorusGeometry(0.1192, 0.0018, 6, 48));
    line(new TorusGeometry(0.1192, 0.0018, 6, 48).rotateY(Math.PI / 2));
    line(new TorusGeometry(0.1192, 0.0018, 6, 48).rotateX(Math.PI / 2));
    for (const s of [-1, 1]) line(new TorusGeometry(0.095, 0.0018, 6, 40).rotateY(Math.PI / 2).translate(s * 0.0724, 0, 0));
  },
  skateboard: (b, c) => {
    b.box([-0.5, 0.5, 0.68, 0.76, -0.34, 0.34], c, 0.6);
    b.beam([0, 0.72, 0.33], [0, 0.93, 0.5], 1, 0.012, c);
    b.beam([0, 0.72, -0.33], [0, 0.93, -0.5], 1, 0.012, c);
    b.box([-0.48, 0.48, 0.76, 0.78, -0.33, 0.33], RUBBER, 1);
    for (const z of [-0.26, 0.26]) {
      b.box([-0.12, 0.12, 0.35, 0.68, z - 0.03, z + 0.03], METAL);
      b.rod([-0.42, 0.2, z], [0.42, 0.2, z], 0.02, METAL);
      for (const x of [-0.38, 0.38]) b.wheel([x, 0.21, z], 0.027, 0.032, WHITE, 'x');
    }
  },
  dumbbells: (b, c) => {
    for (const z of [-0.27, 0.27]) {
      b.rod([-0.44, 0.45, z], [0.44, 0.45, z], 0.04, METAL);
      for (const s of [-1, 1]) {
        b.wheel([s * 0.3, 0.45, z], 0.067, 0.03, c, 'x');
        b.wheel([s * 0.39, 0.4, z], 0.055, 0.026, shade(c, 0.12), 'x');
      }
    }
  },
  guitar: (b, c) => {
    // Body: two bouts and a waist, lofted across its outline and tilted back on the stand.
    const body = loft(
      [
        { y: 0, rx: 0.08, rz: 0.044, p: 5 },
        { y: 0.03, rx: 0.16, rz: 0.048, p: 5 },
        { y: 0.12, rx: 0.19, rz: 0.049, p: 5 },
        { y: 0.24, rx: 0.13, rz: 0.047, p: 5 },
        { y: 0.35, rx: 0.145, rz: 0.044, p: 5 },
        { y: 0.42, rx: 0.1, rz: 0.042, p: 5 },
        { y: 0.44, rx: 0.03, rz: 0.04, p: 5 },
      ],
      { seg: 28, sub: 5 },
    );
    const lean = -0.16;
    const put = (g: BufferGeometry, color: Parameters<Builder['mesh']>[1]) => b.mesh(fit(b, g.rotateX(lean).translate(0, 0.11, 0.05)), color, [0, 0, 0]);
    put(body, c);
    const hole = new LatheGeometry([new Vector2(1e-4, 0), new Vector2(0.045, 0)], 24).rotateX(-Math.PI / 2).scale(1, 1, -1);
    put(hole.translate(0, 0.27, 0.0485), b.paint('#1a120c', 1));
    const plank = (w: number, y0: number, y1: number, z: number, t: number, color: string) =>
      put(loft([{ y: y0, rx: w / 2, rz: t / 2, cz: z, p: 8 }, { y: y1, rx: w / 2, rz: t / 2, cz: z, p: 8 }], { sub: 0 }), color);
    plank(0.05, 0.4, 0.78, 0.04, 0.026, '#3b2417');
    plank(0.07, 0.77, 0.9, 0.03, 0.02, c);
    plank(0.1, 0.13, 0.15, 0.053, 0.012, '#3b2417');
    for (let i = 0; i < 6; i++) plank(0.0016, 0.14, 0.8, 0.0585, 0.0016, METAL).position.x = ((i - 2.5) * 0.0065) / b.s.w;
    // Stand.
    b.rod([0, 0.45, -0.25], [0, 0.06, -0.46], 0.02, DARK);
    for (const s of [-1, 1]) b.rod([0, 0.3, -0.2], [s * 0.42, 0.012, 0.42], 0.018, DARK);
    b.rod([-0.3, 0.09, 0.26], [0.3, 0.09, 0.26], 0.018, DARK);
  },
  fan: (b, c) => {
    lathe(b, [[0, 0.004], [0.19, 0], [0.19, 0.015], [0.04, 0.035], [0.015, 0.05], [0.012, 0.95], [0, 0.95]], c, 0, 0, 28);
    b.box([-0.12, 0.12, 0.74, 0.86, -0.35, 0.02], c, 0.4);
    const Y = 0.81;
    for (const z of [0.05, 0.25]) for (const r of [0.215, 0.15, 0.08]) b.metric(new TorusGeometry(r, 0.0028, 6, 36), METAL, [0, Y, z]);
    b.metric(new TorusGeometry(0.218, 0.006, 8, 40), c, [0, Y, 0.15]);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const [x, y] = [(Math.cos(a) * 0.215) / b.s.w, (Math.sin(a) * 0.215) / b.s.h];
      b.rod([0, Y, 0.28], [x, Y + y, 0.25], 0.005, METAL);
    }
    for (let i = 0; i < 4; i++) {
      const blade = new SphereGeometry(1, 14, 8).scale(0.05, 0.085, 0.006).rotateY(0.5).translate(0, 0.1, 0).rotateZ((i * Math.PI) / 2);
      b.metric(blade, '#7fb0c8', [0, Y, 0.15]);
    }
    b.metric(new SphereGeometry(0.028, 14, 10), c, [0, Y, 0.18]);
  },
  'fire-extinguisher': (b, c) => {
    lathe(b, [[0, 0.004], [0.07, 0], [0.075, 0.01], [0.075, 0.36], [0.06, 0.41], [0.025, 0.435], [0.022, 0.46], [0, 0.46]], b.paint(c, 0.25), 0, 0, 24);
    lathe(b, [[0.0757, 0.16], [0.0757, 0.29]], WHITE, 0, 0, 24);
    b.box([-0.12, 0.12, 0.83, 0.9, -0.12, 0.12], METAL, 0.3);
    b.beam([0, 0.9, -0.1], [0, 0.99, 0.42], 0.14, 0.05, DARK);
    b.beam([0, 0.87, -0.1], [0, 0.84, 0.42], 0.14, 0.05, DARK);
    b.rod([0.1, 0.86, 0], [0.42, 0.7, 0], 0.05, DARK);
    b.rod([0.42, 0.7, 0], [0.43, 0.3, 0], 0.055, DARK);
  },
  'first-aid': (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.42], c, 0.4);
    b.box([-0.47, 0.47, 0.03, 0.97, 0.42, 0.48], shade(c, 0.4), 0.35);
    b.box([-0.09, 0.09, 0.24, 0.76, 0.48, 0.5], '#d3222a', 0.5);
    b.box([-0.26, 0.26, 0.41, 0.59, 0.48, 0.5], '#d3222a', 0.5);
  },
  'paint-bucket': (b, c) => {
    lathe(b, [[0, 0.004], [0.105, 0], [0.11, 0.006], [0.12, 0.24], [0.124, 0.243], [0.124, 0.25], [0.114, 0.25], [0.112, 0.215]], b.paint(c, 0.35), 0, 0, 28);
    lathe(b, [[0.113, 0.216], [0, 0.216]], b.paint('#3a7bd5', 0.25), 0, 0, 28);
    b.beam([0.2, 0.96, 0.44], [0.26, 0.55, 0.47], 0.16, 0.012, '#3a7bd5', 0.3);
  },
  // ---- Cover ----
  crate,
  'crate-small': crate,
  'military-crate': (b, c) => {
    b.box([-0.5, 0.5, 0.04, 0.74, -0.48, 0.48], c);
    b.box([-0.51, 0.51, 0.74, 1, -0.5, 0.5], shade(c, 0.06));
    for (const x of [-0.3, 0.3]) {
      b.box([x - 0.025, x + 0.025, 0.02, 1.004, -0.5, 0.5], shade(c, -0.35));
      b.box([x - 0.03, x + 0.03, 0.62, 0.84, 0.48, 0.52], METAL, 0.4);
    }
    b.box([-0.18, 0.18, 0.3, 0.42, 0.48, 0.485], '#d8cf9a');
    for (const s of [-1, 1]) b.box([s * 0.51 - 0.01, s * 0.51 + 0.01, 0.42, 0.5, -0.2, 0.2], DARK);
  },
  'cardboard-boxes': (b, c) => {
    const carton = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: string) => {
      b.box([x0, x1, y0, y1, z0, z1], col, 0.95);
      const xm = (x0 + x1) / 2;
      b.box([xm - 0.03, xm + 0.03, y1 - 0.12 * (y1 - y0), y1 + 0.003, z0 - 0.004, z1 + 0.004], shade(col, 0.3), 0.5);
    };
    carton(-0.5, 0.1, 0, 0.48, -0.5, 0.45, c);
    carton(0.14, 0.5, 0, 0.36, -0.42, 0.3, shade(c, 0.08));
    carton(-0.42, 0.06, 0.48, 0.82, -0.4, 0.3, shade(c, -0.08));
    carton(0.17, 0.46, 0.36, 0.6, -0.36, 0.14, c);
    carton(-0.34, -0.04, 0.82, 1, -0.3, 0.12, shade(c, 0.12));
  },
  pallet: (b, c) => {
    for (let i = 0; i < 6; i++) b.box([-0.5, 0.5, 0.84, 1, -0.5 + i * 0.1755, -0.378 + i * 0.1755], i % 2 ? c : shade(c, -0.08));
    for (const x of [-0.44, 0, 0.44]) {
      b.box([x - 0.045, x + 0.045, 0.7, 0.84, -0.5, 0.5], shade(c, -0.1));
      for (const z of [-0.42, 0, 0.42]) b.box([x - 0.045, x + 0.045, 0.14, 0.7, z - 0.07, z + 0.07], shade(c, -0.2));
      b.box([x - 0.045, x + 0.045, 0, 0.14, -0.5, 0.5], shade(c, -0.1));
    }
  },
  'pallet-goods': (b, c) => {
    b.box([-0.5, 0.5, 0.075, 0.1, -0.5, 0.5], '#b0936a');
    for (const x of [-0.44, 0, 0.44]) b.box([x - 0.05, x + 0.05, 0, 0.075, -0.5, 0.5], '#94784f');
    for (let l = 0; l < 3; l++)
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
          const y = 0.1 + l * 0.3;
          b.box([-0.48 + i * 0.485, -0.005 + i * 0.485, y, y + 0.295, -0.48 + j * 0.485, -0.005 + j * 0.485], shade(c, (((i + j + l) % 3) - 1) * 0.07), 0.95);
        }
    for (const x of [-0.24, 0.24]) b.box([x - 0.012, x + 0.012, 0.1, 1, -0.485, 0.485], '#2b2d31', 0.4);
  },
  barrel: (b, c) => {
    const rib = (y: number): [number, number][] => [[0.278, y - 0.02], [0.288, y - 0.008], [0.288, y + 0.008], [0.278, y + 0.02]];
    lathe(b, [[0, 0.015], [0.27, 0.015], [0.285, 0], [0.288, 0.012], [0.278, 0.025], ...rib(0.3), ...rib(0.58), [0.278, 0.855], [0.288, 0.868], [0.285, 0.88], [0.27, 0.865], [0, 0.865]], b.paint(c, 0.45), 0, 0, 32);
    b.cyl(0.24, 0.1, 0.07, 0.982, 0.998, METAL);
    lathe(b, [[0.2795, 0.38], [0.2795, 0.5]], '#e3c23a', 0, 0, 32);
  },
  sandbags: (b, c) => {
    const bag = (x: number, y: number, z: number, len: number, k: number) => {
      const g = loft(
        [
          { y: -len / 2, rx: 0.05, rz: 0.05, p: 3 },
          { y: -len / 2 + 0.05, rx: 0.085, rz: 0.12, p: 2.8 },
          { y: 0, rx: 0.1, rz: 0.142, p: 2.8 },
          { y: len / 2 - 0.05, rx: 0.085, rz: 0.12, p: 2.8 },
          { y: len / 2, rx: 0.05, rz: 0.05, p: 3 },
        ],
        { seg: 14, sub: 2 },
      ).rotateZ(Math.PI / 2);
      b.mesh(fit(b, g.translate(x, y, z)), shade(c, k), [0, 0, 0]);
    };
    const H = 0.185;
    for (let r = 0; r < 5; r++) {
      const n = r % 2 ? 3 : 4;
      const len = 0.47;
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 0.445;
        const k = (((i * 7 + r * 5) % 5) - 2) * 0.05;
        bag(x, 0.1 + r * H, r < 3 ? -0.125 : 0, len, k);
        if (r < 3) bag(x, 0.1 + r * H, 0.125, len, -k);
      }
    }
  },
  'concrete-barrier': (b, c) => {
    // Jersey profile, extruded along x.
    const prof: [number, number][] = [[0.3, 0], [0.3, 0.08], [0.2, 0.28], [0.1, 0.85]];
    const g = loft(prof.map(([hz, y]) => ({ y, rx: 1, rz: hz, p: 24 })), { seg: 32, sub: 0 }).toNonIndexed();
    g.computeVertexNormals();
    b.mesh(fit(b, g), c, [0, 0, 0]);
    for (const s of [-1, 1]) b.beam([s * 0.36, 0.42, 0.285], [s * 0.36, 0.72, 0.21], 0.14, 0.01, '#d8a02a', 0.7);
  },
  container: (b, c) => {
    b.box([-0.49, 0.49, 0.03, 0.985, -0.495, 0.495], shade(c, -0.1), 0.6);
    const [n, m] = [26, 9];
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const z = -0.475 + (i * 0.95) / (n - 1);
        b.box([s * 0.49 - (s < 0 ? 0.01 : 0), s * 0.49 + (s > 0 ? 0.01 : 0), 0.07, 0.94, z - 0.01, z + 0.01], c, 0.6);
      }
      b.box([s * 0.48 - 0.02, s * 0.48 + 0.02, 0, 0.06, -0.5, 0.5], shade(c, -0.2), 0.6);
      b.box([s * 0.48 - 0.02, s * 0.48 + 0.02, 0.94, 1, -0.5, 0.5], shade(c, -0.2), 0.6);
      for (const z of [-0.49, 0.49]) b.box([s * 0.48 - 0.02, s * 0.48 + 0.02, 0, 1, z - 0.01, z + 0.01], shade(c, -0.2), 0.6);
    }
    for (let i = 0; i < m; i++) {
      const x = -0.42 + (i * 0.84) / (m - 1);
      b.box([x - 0.025, x + 0.025, 0.07, 0.94, -0.5, -0.495], c, 0.6);
    }
    // Doors with their locking bars.
    for (const x of [-0.235, 0.235]) {
      b.box([x - 0.225, x + 0.225, 0.07, 0.94, 0.495, 0.498], c, 0.6);
      for (const d of [-0.1, 0.1]) {
        b.rod([x + d, 0.06, 0.502], [x + d, 0.95, 0.502], 0.006, METAL);
        b.box([x + d - 0.05, x + d + 0.01, 0.42, 0.45, 0.5, 0.506], METAL, 0.4);
      }
    }
  },
  dumpster: (b, c) => {
    const body = loft([{ y: 0.14, rx: 0.6, rz: 0.3, p: 14 }, { y: 0.95, rx: 0.69, rz: 0.38, p: 14 }], { seg: 32, sub: 0 }).toNonIndexed();
    body.computeVertexNormals();
    b.mesh(fit(b, body), c, [0, 0, 0]);
    b.box([-0.5, 0.5, 0.77, 0.82, -0.5, 0.5], shade(c, -0.15));
    b.beam([0, 0.99, -0.46], [0, 0.84, 0.5], 1, 0.05, shade(c, 0.12), 0.5);
    for (const x of [-0.36, 0.36]) for (const z of [-0.28, 0.28]) b.wheel([x, 0.07, z], 0.08, 0.05, RUBBER, 'x');
    for (const s of [-1, 1]) b.rod([s * 0.46, 0.6, -0.3], [s * 0.46, 0.6, 0.3], 0.02, METAL);
  },
  'traffic-cone': (b, c) => {
    b.box([-0.5, 0.5, 0, 0.06, -0.5, 0.5], shade(c, -0.25), 0.7);
    lathe(b, [[0.13, 0.036], [0.027, 0.59], [0.02, 0.6], [0, 0.6]], c, 0, 0, 24);
    lathe(b, [[0.098, 0.216], [0.071, 0.36]], '#f7f7f7', 0, 0, 24);
  },
  generator: (b, c) => {
    b.box([-0.42, 0.42, 0.14, 0.82, -0.42, 0.42], c, 0.5);
    b.box([-0.42, 0.42, 0.82, 0.88, -0.36, 0.36], shade(c, -0.6), 0.5);
    for (const x of [-0.47, 0.47]) for (const z of [-0.45, 0.45]) b.rod([x, 0, z], [x, 0.97, z], 0.022, DARK);
    for (const y of [0.05, 0.97]) {
      for (const z of [-0.45, 0.45]) b.rod([-0.47, y, z], [0.47, y, z], 0.022, DARK);
      for (const x of [-0.47, 0.47]) b.rod([x, y, -0.45], [x, y, 0.45], 0.022, DARK);
    }
    for (let i = 0; i < 6; i++) b.box([-0.36, 0.02, 0.26 + i * 0.08, 0.3 + i * 0.08, 0.42, 0.43], DARK);
    b.box([0.1, 0.38, 0.45, 0.76, 0.42, 0.44], '#2b2d31');
    for (const x of [0.17, 0.3]) b.box([x - 0.04, x + 0.04, 0.5, 0.6, 0.44, 0.45], '#d9d4cc');
    b.box([0.14, 0.18, 0.66, 0.7, 0.44, 0.45], glow('#63e06a', 1.2));
  },
  pipes: (b, c) => {
    const r = 0.17;
    const rows = [3, 2, 1];
    const g = () =>
      new LatheGeometry([new Vector2(r * 0.82, -1.48), new Vector2(r, -1.48), new Vector2(r, 1.48), new Vector2(r * 0.82, 1.48), new Vector2(r * 0.82, -1.48)], 22).rotateX(Math.PI / 2);
    rows.forEach((n, l) => {
      for (let i = 0; i < n; i++) b.metric(g(), shade(c, (((i + l) % 3) - 1) * 0.08), [((i - (n - 1) / 2) * 2 * r) / b.s.w, (r + l * r * 1.732) / b.s.h, 0], 0.5);
    });
    for (const s of [-1, 1]) for (const z of [-0.3, 0.3]) b.box([s * 0.48 - 0.02, s * 0.48 + 0.02, 0, 0.3, z - 0.015, z + 0.015], '#94784f');
  },
  locker: (b, c) => {
    b.box([-0.5, 0.5, 0, 1, -0.5, 0.44], shade(c, -0.15), 0.5);
    for (let i = 0; i < 4; i++) {
      const x0 = -0.495 + i * 0.2475;
      b.box([x0 + 0.004, x0 + 0.2435, 0.04, 0.985, 0.44, 0.48], c, 0.45);
      for (const y of [0.82, 0.86, 0.9]) b.box([x0 + 0.06, x0 + 0.19, y, y + 0.012, 0.48, 0.49], DARK);
      b.box([x0 + 0.2, x0 + 0.225, 0.46, 0.55, 0.48, 0.5], METAL, 0.3);
    }
  },
  'vending-machine': (b, c) => {
    b.box([-0.5, 0.5, 0.03, 1, -0.5, 0.42], c, 0.4);
    b.box([-0.44, 0.22, 0.26, 0.92, 0.42, 0.43], glow('#dfe9ee', 0.35));
    const drinks = ['#c8202f', '#2f6fb0', '#3f8f4a', '#e08a1e', '#f2f2f2'];
    for (let r = 0; r < 4; r++) {
      b.box([-0.44, 0.22, 0.27 + r * 0.16, 0.28 + r * 0.16, 0.43, 0.48], METAL);
      for (let i = 0; i < 6; i++) b.box([-0.42 + i * 0.106, -0.345 + i * 0.106, 0.28 + r * 0.16, 0.38 + r * 0.16, 0.43, 0.47], drinks[(i + r * 2) % 5]!, 0.4);
    }
    b.box([-0.46, 0.24, 0.24, 0.94, 0.48, 0.49], glass('#cfe4ee', 0.16));
    b.box([0.28, 0.45, 0.5, 0.8, 0.42, 0.45], DARK, 0.3);
    b.box([0.31, 0.42, 0.7, 0.76, 0.45, 0.455], glow('#63e06a', 0.9));
    b.box([-0.4, 0.18, 0.08, 0.19, 0.42, 0.46], '#141518', 0.5);
  },
  target: (b, c) => {
    for (const x of [-0.36, 0.36]) b.box([x - 0.035, x + 0.035, 0, 0.62, -0.05, 0.05], '#94784f');
    b.box([-0.42, 0.42, 0, 0.025, -0.5, 0.5], '#94784f');
    b.box([-0.5, 0.5, 0.45, 1, 0.05, 0.1], c, 0.9);
    // Human silhouette with scoring rings.
    const flat = (g: BufferGeometry, col: string, z: number) => b.metric(g, col, [0, 0, z], 0.9);
    flat(loft([{ y: 0.8, rx: 0.2, rz: 0.003, p: 6 }, { y: 1.28, rx: 0.2, rz: 0.003, p: 6 }, { y: 1.36, rx: 0.12, rz: 0.003 }, { y: 1.4, rx: 0.05, rz: 0.003 }], { seg: 20 }), DARK, 0.11);
    flat(loft([{ y: 1.38, rx: 0.04, rz: 0.003 }, { y: 1.5, rx: 0.09, rz: 0.003 }, { y: 1.6, rx: 0.075, rz: 0.003 }, { y: 1.65, rx: 0.02, rz: 0.003 }], { seg: 20 }), DARK, 0.11);
    for (const [r, col] of [[0.13, '#e8e2d4'], [0.09, '#c8322b'], [0.045, '#f0d048']] as const)
      flat(new LatheGeometry([new Vector2(r, 0), new Vector2(1e-4, 0)], 28).rotateX(Math.PI / 2).translate(0, 1.08, 0), col, 0.125 + (0.14 - r) * 0.08);
  },
};
