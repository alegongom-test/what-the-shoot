import { ConeGeometry, DodecahedronGeometry, IcosahedronGeometry, SphereGeometry, TorusGeometry } from 'three';
import { cyl } from './body';
import { v, type Anchors, type Design, type Gun } from './gun';

/** The crazy weapons, and what comes out of them. Same rules as in weapons.ts: grip at the origin, barrel along -z. */
const ring = (g: Gun, y: number, z: number, r: number, t: number, tint: string, x = 0) => g.put('gloss', new TorusGeometry(r, t, 8, 24), [x, y, z], [0, 0, 0], tint);
const ball = (g: Gun, at: [number, number, number], r: number, tint: string, role: 'gloss' | 'accent' = 'gloss') => g.put(role, new SphereGeometry(r, 18, 12), at, [0, 0, 0], tint);
const stock = (g: Gun, role: 'black' | 'wood' | 'paint' = 'black') => g.side(role, [[0.08, 0.08], [0.27, 0.075], [0.285, -0.05], [0.255, -0.055], [0.21, 0.01], [0.08, 0.025]], 0.036, 0, 0.005);
const small: Anchors = { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.3 };

function hen(g: Gun, at: [number, number, number], k: number) {
  const [x, y, z] = at;
  g.put('paint', new SphereGeometry(0.13 * k, 16, 12).scale(0.85, 0.9, 1.15), at, [0, 0, 0], '#f6f1e4');
  g.put('paint', new ConeGeometry(0.08 * k, 0.16 * k, 10), [x, y + 0.09 * k, z + 0.14 * k], [0.9, 0, 0], '#e9e0cc');
  g.put('paint', new SphereGeometry(0.065 * k, 14, 10), [x, y + 0.15 * k, z - 0.11 * k], [0, 0, 0], '#f6f1e4');
  g.put('accent', new ConeGeometry(0.022 * k, 0.06 * k, 8), [x, y + 0.145 * k, z - 0.19 * k], [-Math.PI / 2, 0, 0], '#f2a02c');
  for (const i of [-1, 0, 1]) g.put('accent', new SphereGeometry(0.02 * k, 8, 6), [x, y + (0.215 - Math.abs(i) * 0.008) * k, z + (-0.11 + i * 0.026) * k], [0, 0, 0], '#d8322a');
  g.put('accent', new SphereGeometry(0.016 * k, 8, 6), [x, y + 0.1 * k, z - 0.17 * k], [0, 0, 0], '#d8322a');
  for (const s of [-1, 1]) {
    g.put('black', new SphereGeometry(0.011 * k, 8, 6), [x + s * 0.05 * k, y + 0.165 * k, z - 0.145 * k]);
    g.put('paint', new SphereGeometry(0.075 * k, 10, 8).scale(0.35, 0.7, 1.1), [x + s * 0.11 * k, y + 0.01 * k, z + 0.015 * k], [0, 0, 0], '#e9e0cc');
  }
}

export const MAD: Record<string, Design> = {
  // Two bottles, a hose and a mouth with its pilot light.
  dragon: {
    color: '#8e2b1f',
    build: (g) => {
      g.grip();
      g.side('paint', [[0.1, 0.025], [0.1, 0.09], [-0.2, 0.09], [-0.23, 0.07], [-0.2, 0.025]], 0.052);
      stock(g);
      g.mag(() => {
        for (const x of [-0.034, 0.034]) {
          g.tube('accent', -0.03, -0.07, -0.25, 0.031, 0.031, x, 18).put('accent', new SphereGeometry(0.031, 14, 10), [x, -0.03, -0.25]).put('steel', cyl(0.012, 0.012, 0.03, 10), [x, -0.03, -0.06], [Math.PI / 2, 0, 0]);
          g.tube('black', -0.03, -0.12, -0.135, 0.0325, 0.0325, x, 18);
        }
      });
      g.stick('black', [0.034, -0.02, -0.05], [0.03, 0.05, 0.02], 0.007);
      g.tube('steel', 0.06, -0.22, -0.52, 0.016);
      for (let i = 0; i < 6; i++) g.tube('black', 0.06, -0.3 - i * 0.03, -0.31 - i * 0.03, 0.026);
      g.tube('black', 0.06, -0.5, -0.6, 0.022, 0.036);
      // Horns, so that nobody has any doubt.
      for (const s of [-1, 1]) g.put('accent', new ConeGeometry(0.011, 0.07, 8), [s * 0.026, 0.108, -0.5], [0.9, 0, -s * 0.35], '#f0e3c0');
      g.stick('steel', [0, 0.03, -0.46], [0, 0.026, -0.6], 0.004);
      ball(g, [0, 0.03, -0.605], 0.009, '#5ab8ff');
      g.box('black', [0, 0.105, -0.16], [0.01, 0.026, 0.012]);
      return { muzzle: v(0, 0.06, -0.61), left: v(0, 0.03, -0.325), leftHold: 'under', sight: v(0, 0.13, 0.2), stance: 'shoulder', length: 0.9 };
    },
  },
  ventisca: {
    color: '#dfeaf0',
    build: (g) => {
      g.grip();
      g.side('paint', [[0.1, 0.02], [0.1, 0.075], [0.03, 0.1], [-0.24, 0.1], [-0.27, 0.05], [-0.22, 0.02]], 0.06, 0, 0.008);
      stock(g, 'paint');
      // The cold, in a glass bottle on top.
      g.mag(() => {
        g.tube('gloss', 0.142, 0.02, -0.17, 0.038, 0.038, 0, 20);
        g.parts[g.parts.length - 1]!.chunk.color!.set('#7fd4ff');
        for (const z of [0.024, -0.075, -0.174]) g.tube('steel', 0.142, z + 0.006, z - 0.006, 0.042, 0.042, 0, 20);
      });
      g.tube('steel', 0.06, -0.26, -0.46, 0.022);
      for (let i = 0; i < 5; i++) for (const a of [0, Math.PI / 3, (Math.PI * 2) / 3]) g.box('gloss', [0, 0.06, -0.29 - i * 0.035], [0.1 - i * 0.008, 0.006, 0.006], [0, 0, a], 0.001);
      g.tube('paint', 0.06, -0.45, -0.58, 0.024, 0.052, 0, 20);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        g.put('gloss', new ConeGeometry(0.009, 0.05 + (i % 3) * 0.02, 6), [Math.cos(a) * 0.045, 0.06 + Math.sin(a) * 0.045, -0.59], [-Math.PI / 2, 0, 0], '#bfeaff');
      }
      return { muzzle: v(0, 0.06, -0.61), left: v(0, 0.02, -0.33), leftHold: 'under', sight: v(0, 0.2, 0.2), stance: 'shoulder', length: 0.9 };
    },
  },
  // A coil that somebody took out of a laboratory.
  calambrazo: {
    color: '#35508f',
    build: (g) => {
      g.grip();
      g.side('paint', [[0.1, 0.02], [0.1, 0.09], [-0.16, 0.09], [-0.2, 0.06], [-0.16, 0.02]], 0.05);
      stock(g);
      g.mag(() => {
        g.box('black', [0, -0.045, -0.09], [0.05, 0.1, 0.07], [0, 0, 0], 0.008);
        for (const y of [-0.075, -0.05, -0.025]) g.box('gloss', [0, y, -0.09], [0.054, 0.012, 0.05], [0, 0, 0], 0.003).parts[g.parts.length - 1]!.chunk.color!.set('#7df0ff');
      });
      g.tube('wood', 0.06, -0.18, -0.52, 0.012);
      for (let i = 0; i < 9; i++) g.put('accent', new TorusGeometry(0.03 - i * 0.0014, 0.0065, 8, 20), [0, 0.06, -0.21 - i * 0.027], [0, 0, 0], '#c8773a');
      ring(g, 0.06, -0.47, 0.036, 0.006, '#7df0ff');
      ball(g, [0, 0.06, -0.55], 0.034, '#d9e4ea');
      for (const s of [-1, 1]) g.stick('steel', [s * 0.026, 0.085, -0.16], [s * 0.045, 0.1, -0.46], 0.004);
      g.box('black', [0, 0.1, -0.1], [0.03, 0.02, 0.09]);
      return { muzzle: v(0, 0.06, -0.585), left: v(0, 0.022, -0.28), leftHold: 'under', sight: v(0, 0.135, 0.2), stance: 'shoulder', length: 0.87 };
    },
  },
  // A dish with rings that don't touch anything.
  ingravida: {
    color: '#6a3fa0',
    build: (g) => {
      g.grip();
      g.side('paint', [[0.1, 0.02], [0.1, 0.08], [0.04, 0.095], [-0.2, 0.085], [-0.22, 0.03]], 0.05, 0, 0.01);
      stock(g, 'paint');
      g.mag(() => ball(g, [0, 0.0, -0.13], 0.042, '#c79bff'));
      g.tube('steel', 0.06, -0.2, -0.4, 0.012);
      [0.035, 0.05, 0.066, 0.082].forEach((r, i) => ring(g, 0.06, -0.27 - i * 0.055, r, 0.005, i % 2 ? '#7df0d8' : '#c79bff'));
      ball(g, [0, 0.06, -0.42], 0.022, '#f0e0ff');
      for (const a of [0.5, 2.6, 4.7]) g.stick('black', [Math.cos(a) * 0.022, 0.06 + Math.sin(a) * 0.022, -0.21], [Math.cos(a) * 0.08, 0.06 + Math.sin(a) * 0.08, -0.43], 0.0035);
      g.box('black', [0, 0.1, -0.04], [0.02, 0.02, 0.05]);
      return { muzzle: v(0, 0.06, -0.45), left: v(0, 0.012, -0.2), leftHold: 'under', sight: v(0, 0.16, 0.2), stance: 'shoulder', length: 0.73 };
    },
  },
  // A turbine with a handle.
  vendaval: {
    color: '#2f9c8c',
    build: (g) => {
      g.grip('black', 0.0, 0.1);
      g.tube('paint', 0.075, 0.12, -0.2, 0.062, 0.075, 0, 26);
      g.tube('paint', 0.075, -0.2, -0.42, 0.075, 0.095, 0, 26);
      g.tube('black', 0.075, -0.41, -0.44, 0.1, 0.1, 0, 26);
      g.tube('black', 0.075, 0.12, 0.15, 0.064, 0.04, 0, 26);
      g.mag(() => {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          g.box('steel', [Math.cos(a) * 0.05, 0.075 + Math.sin(a) * 0.05, -0.446], [0.08, 0.024, 0.004], [0.5, 0, a], 0.001);
        }
        ball(g, [0, 0.075, -0.445], 0.022, '#ffd23e');
      });
      stock(g);
      g.side('black', [[-0.2, 0.01], [-0.235, 0.01], [-0.245, -0.075], [-0.212, -0.08]], 0.03);
      for (const z of [0.03, -0.1]) g.tube('accent', 0.075, z, z - 0.018, 0.0705, 0.072, 0, 26);
      g.box('black', [0, 0.158, -0.1], [0.012, 0.03, 0.03]);
      return { muzzle: v(0, 0.075, -0.455), left: v(0, -0.035, -0.225), leftHold: 'fist', sight: v(0, 0.19, 0.2), stance: 'shoulder', length: 0.74 };
    },
  },
  // Three claws around something that shouldn't be there.
  sumidero: {
    color: '#23252e',
    build: (g) => {
      g.grip('black', 0.015, 0.1);
      g.side('paint', [[0.12, 0.0], [0.12, 0.1], [-0.24, 0.12], [-0.26, 0.0], [-0.1, -0.012]], 0.08, 0, 0.012);
      stock(g);
      for (const x of [-0.042, 0.042]) for (let i = 0; i < 4; i++) g.box('gloss', [x, 0.05, 0.06 - i * 0.07], [0.004, 0.05, 0.03], [0.3, 0, 0], 0.001).parts[g.parts.length - 1]!.chunk.color!.set('#a35cff');
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 + (i * Math.PI * 2) / 3;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        g.stick('steel', [c * 0.04, 0.055 + s * 0.04, -0.24], [c * 0.105, 0.055 + s * 0.105, -0.36], 0.011).stick('steel', [c * 0.105, 0.055 + s * 0.105, -0.36], [c * 0.05, 0.055 + s * 0.05, -0.49], 0.008);
      }
      g.mag(() => {
        ball(g, [0, 0.055, -0.37], 0.05, '#08060c');
        ring(g, 0.055, -0.37, 0.068, 0.004, '#c08bff');
      });
      g.box('black', [0, 0.13, -0.08], [0.016, 0.03, 0.03]);
      return { muzzle: v(0, 0.055, -0.5), left: v(0, -0.004, -0.19), leftHold: 'under', sight: v(0, 0.17, 0.2), stance: 'shoulder', length: 0.79 };
    },
  },
  // A blunderbuss with somebody living in it.
  gallinero: {
    color: '#9c6b3c',
    build: (g) => {
      g.grip('wood', 0.02, 0.1);
      g.side('wood', [[0.1, 0.02], [0.1, 0.075], [-0.24, 0.07], [-0.26, 0.02]], 0.06, 0, 0.007);
      stock(g, 'wood');
      g.tube('steel', 0.075, -0.1, -0.4, 0.034, 0.038, 0, 20);
      g.tube('accent', 0.075, -0.39, -0.5, 0.04, 0.082, 0, 24);
      g.tube('black', 0.075, -0.495, -0.503, 0.072, 0.072, 0, 24);
      // The coop.
      for (const x of [-0.045, 0.045]) for (const z of [0.05, -0.01, -0.07]) g.box('paint', [x, 0.12, z], [0.008, 0.09, 0.01], [0, 0, 0], 0.001);
      g.box('paint', [-0.026, 0.182, -0.01], [0.07, 0.008, 0.16], [0, 0, 0.6], 0.002).box('paint', [0.026, 0.182, -0.01], [0.07, 0.008, 0.16], [0, 0, -0.6], 0.002);
      g.mag(() => hen(g, [0, 0.1, -0.045], 0.42));
      g.box('black', [0, 0.125, -0.38], [0.008, 0.03, 0.01]);
      return { muzzle: v(0, 0.075, -0.505), left: v(0, 0.018, -0.2), leftHold: 'under', sight: v(0, 0.225, 0.2), stance: 'shoulder', length: 0.79 };
    },
  },
  discoteca: {
    color: '#d13f8f',
    build: (g) => {
      g.grip();
      g.side('paint', [[0.1, 0.02], [0.1, 0.09], [-0.22, 0.095], [-0.24, 0.02]], 0.06, 0, 0.01);
      stock(g, 'paint');
      g.tube('black', 0.06, -0.22, -0.36, 0.03, 0.05, 0, 20);
      ['#ffd23e', '#3ee0ff', '#8dff5a', '#ff5a4d'].forEach((c, i) => {
        for (const x of [-0.032, 0.032]) ball(g, [x, 0.062, 0.05 - i * 0.075], 0.011, c);
      });
      g.mag(() => g.put('steel', new IcosahedronGeometry(0.066, 2), [0, 0.06, -0.4], [0, 0, 0], '#e8eef5'));
      ring(g, 0.06, -0.37, 0.058, 0.007, '#ffd23e');
      // Speakers.
      for (const s of [-1, 1]) g.put('black', cyl(0.028, 0.028, 0.02, 16), [s * 0.036, 0.05, -0.14], [0, 0, Math.PI / 2]).put('steel', cyl(0.014, 0.014, 0.024, 12), [s * 0.036, 0.05, -0.14], [0, 0, Math.PI / 2]);
      g.box('black', [0, 0.115, -0.12], [0.012, 0.03, 0.02]);
      return { muzzle: v(0, 0.06, -0.47), left: v(0, 0.012, -0.21), leftHold: 'under', sight: v(0, 0.15, 0.2), stance: 'shoulder', length: 0.76 };
    },
  },
  // What flies, and what stays there.
  hen: { color: '#f6f1e4', build: (g) => (hen(g, [0, 0.2, 0], 1), [-1, 1].forEach((s) => g.stick('accent', [s * 0.04, 0.1, 0], [s * 0.045, 0.0, -0.01], 0.008)), small) },
  disco: { color: '#e8eef5', build: (g) => (g.put('steel', new IcosahedronGeometry(0.17, 3), [0, 0, 0], [0, 0, 0], '#eef4fb'), g.put('black', cyl(0.02, 0.02, 0.06, 10), [0, 0.18, 0]), small) },
  void: { color: '#08060c', build: (g) => (ball(g, [0, 0, 0], 0.13, '#08060c'), ring(g, 0, 0, 0.19, 0.01, '#c08bff'), small) },
};

/** The attachments of the crazy weapons, that stick out so that everybody sees them. */
export function dress(g: Gun, a: Anchors, mods: readonly string[]) {
  const { y, z } = a.muzzle;
  const CORE: Record<string, string> = { ember: '#ff7a2a', frost: '#8fe0ff', venom: '#9be23a' };
  const back = z * 0.1;
  for (const m of mods) {
    if (CORE[m]) {
      for (const s of [-1, 1]) g.box('black', [s * 0.05, y + 0.02, back], [0.022, 0.04, 0.09], [0, 0, 0], 0.006).put('gloss', new SphereGeometry(0.019, 12, 8).scale(0.7, 1, 1.9), [s * 0.062, y + 0.02, back], [0, 0, 0], CORE[m]);
    } else if (m === 'xl') {
      for (let i = 0; i < 6; i++) g.put('accent', new ConeGeometry(0.012, 0.05, 6), [Math.cos((i * Math.PI) / 3) * 0.07, y + Math.sin((i * Math.PI) / 3) * 0.07, z * 0.62], [0, 0, (i * Math.PI) / 3 - Math.PI / 2]);
      g.put('steel', new TorusGeometry(0.062, 0.009, 8, 22), [0, y, z * 0.62]);
    } else if (m === 'turbo') {
      for (const s of [-1, 1]) g.tube('steel', y - 0.035, 0.1, -0.02, 0.014, 0.014, s * 0.05).tube('accent', y - 0.035, 0.12, 0.1, 0.018, 0.013, s * 0.05);
    } else if (m === 'vampire') {
      for (const s of [-1, 1]) g.put('paint', new ConeGeometry(0.012, 0.06, 8), [s * 0.022, y - 0.07, z * 0.8], [Math.PI, 0, 0], '#f7f2e6');
      g.box('accent', [0, y - 0.042, z * 0.8], [0.066, 0.016, 0.03], [0, 0, 0], 0.004).parts[g.parts.length - 1]!.chunk.color!.set('#8f1620');
    } else if (m === 'pinata') {
      ['#ff4f9a', '#ffd23e', '#3ee0c8', '#8d6bff', '#ff8a2e'].forEach((c, i) => g.box('accent', [(i - 2) * 0.012, -0.03 - (i % 2) * 0.012, 0.19], [0.009, 0.1, 0.004], [0.12 * (i - 2), 0, 0.09 * (i - 2)], 0.001).parts[g.parts.length - 1]!.chunk.color!.set(c));
    } else if (m === 'bottomless') {
      g.put('wood', new DodecahedronGeometry(0.036, 1), [0.055, -0.015, 0.05]).put('accent', new TorusGeometry(0.02, 0.005, 6, 14), [0.055, 0.02, 0.05], [Math.PI / 2, 0, 0]);
    }
  }
}
