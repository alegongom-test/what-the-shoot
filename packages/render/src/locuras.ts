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

/** Two blades and an elbow, with its stripes. */
function boomerang(g: Gun, y: number, z: number, k: number) {
  for (const s of [-1, 1]) {
    const [a, b] = [Math.cos(0.95), Math.sin(0.95)];
    const at = (d: number): [number, number, number] => [s * a * d * k, y, z + (b * d - 0.1) * k];
    g.box('paint', at(0.12), [0.26 * k, 0.018 * k, 0.062 * k], [0, -s * 0.95, 0], 0.008 * k);
    for (const d of [0.09, 0.15, 0.21]) g.box('accent', at(d), [0.022 * k, 0.021 * k, 0.064 * k], [0, -s * 0.95, 0], 0.003).parts[g.parts.length - 1]!.chunk.color!.set(d === 0.15 ? '#fff3d6' : '#ffd23e');
  }
  g.put('paint', cyl(0.038 * k, 0.038 * k, 0.019 * k, 18), [0, y, z - 0.095 * k]);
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
  // A bathroom bottle with a cork: "drink me".
  pulgarcito: {
    color: '#3f8f5a',
    build: (g) => {
      g.grip('wood', 0.028, 0.095);
      g.side('paint', [[0.05, 0.028], [0.05, 0.07], [0.03, 0.084], [-0.09, 0.084], [-0.1, 0.03]], 0.034, 0, 0.007);
      g.mag(() => {
        g.put('gloss', new SphereGeometry(0.034, 18, 12).scale(1, 1.1, 1), [0, 0.116, -0.01], [0, 0, 0], '#ff7ad0');
        g.put('gloss', cyl(0.013, 0.015, 0.03, 12), [0, 0.158, -0.01], [0, 0, 0], '#ffc2ea').put('wood', cyl(0.014, 0.012, 0.018, 10), [0, 0.176, -0.01]);
      });
      // The barrel gets smaller and smaller.
      [0.03, 0.024, 0.0185, 0.0135].forEach((r, i) => g.tube(i % 2 ? 'accent' : 'paint', 0.058, -0.095 - i * 0.032, -0.128 - i * 0.032, r, r * 0.92, 0, 18));
      ball(g, [0, 0.058, -0.232], 0.012, '#ff7ad0');
      for (const s of [-1, 1]) ring(g, 0.058, -0.03, 0.013, 0.003, '#ffd23e', s * 0.0185);
      return { muzzle: v(0, 0.058, -0.245), left: v(-0.012, -0.012, 0.004), leftHold: 'fist', sight: v(0, 0.195, 0.36), stance: 'pistol', length: 0.32 };
    },
  },
  // Three reels, a lever, and lights all around.
  tragaperras: {
    color: '#b3202e',
    build: (g) => {
      g.grip();
      g.side('paint', [[0.1, 0.015], [0.1, 0.12], [0.08, 0.14], [-0.14, 0.14], [-0.17, 0.11], [-0.17, 0.015]], 0.1, 0, 0.012);
      stock(g);
      g.box('accent', [0, 0.139, 0.028], [0.092, 0.014, 0.07], [0, 0, 0], 0.003).parts[g.parts.length - 1]!.chunk.color!.set('#f0c541');
      g.mag(() => {
        [-0.025, 0, 0.025].forEach((x, i) => {
          g.put('paint', cyl(0.028, 0.028, 0.021, 18), [x, 0.14, 0.028], [0, 0, Math.PI / 2], '#fbf6e8');
          g.put('accent', new SphereGeometry(0.0085, 10, 8), [x, 0.158, 0.045], [0, 0, 0], ['#d8322a', '#f2a02c', '#3aa655'][i]);
        });
      });
      // The lever, on the right.
      g.stick('steel', [0.056, 0.05, -0.02], [0.084, 0.15, 0.0], 0.005);
      ball(g, [0.086, 0.158, 0.002], 0.016, '#ff3b30');
      for (const x of [-0.052, 0.052]) for (let i = 0; i < 5; i++) ball(g, [x, 0.116, 0.07 - i * 0.05], 0.0075, i % 2 ? '#ffe24a' : '#fff6d0');
      for (const x of [-0.027, 0.027]) {
        g.tube('steel', 0.07, -0.16, -0.42, 0.024, 0.024, x, 18);
        g.tube('accent', 0.07, -0.4, -0.43, 0.029, 0.031, x, 18);
        g.tube('black', 0.07, -0.4302, -0.4312, 0.021, 0.021, x);
      }
      g.box('wood', [0, 0.04, -0.27], [0.08, 0.03, 0.14], [0, 0, 0], 0.01);
      g.box('accent', [0, 0.148, -0.075], [0.07, 0.026, 0.05], [0, 0, 0], 0.008).parts[g.parts.length - 1]!.chunk.color!.set('#f0c541');
      return { muzzle: v(0, 0.07, -0.435), left: v(0, 0.018, -0.27), leftHold: 'under', sight: v(0, 0.19, 0.2), stance: 'shoulder', length: 0.72 };
    },
  },
  // Half crossbow, half knitting.
  aguja: {
    color: '#d9d2c4',
    build: (g) => {
      g.grip('wood', 0.016, 0.1);
      g.side('paint', [[0.1, 0.018], [0.1, 0.08], [-0.24, 0.074], [-0.26, 0.05], [-0.22, 0.018]], 0.046, 0, 0.008);
      stock(g, 'wood');
      for (const x of [-0.024, 0.024]) g.stick('steel', [x, 0.07, -0.24], [x, 0.064, -0.72], 0.0065);
      for (let i = 0; i < 5; i++) g.box('black', [0, 0.066, -0.32 - i * 0.09], [0.06, 0.02, 0.014], [0, 0, 0], 0.003);
      // The needle, already red hot.
      g.mag(() => {
        g.tube('accent', 0.076, -0.05, -0.8, 0.0055, 0.0055, 0, 10);
        g.parts[g.parts.length - 1]!.chunk.color!.set('#ff5a2a');
        g.put('accent', new ConeGeometry(0.0085, 0.07, 10), [0, 0.076, -0.83], [-Math.PI / 2, 0, 0], '#ffd27a');
        g.put('accent', new TorusGeometry(0.011, 0.0035, 8, 16).scale(0.6, 1, 1), [0, 0.076, -0.035], [0, Math.PI / 2, 0], '#ff5a2a');
      });
      // A ball of wool, because why not.
      for (const [t, a] of [[0, 0], [0.8, 0.5], [1.7, 1], [2.5, 1.6]] as const) g.put('wood', new TorusGeometry(0.026, 0.011, 8, 18), [-0.045, 0.02, -0.15], [t, a, 0], '#c0407a');
      g.put('wood', new SphereGeometry(0.03, 12, 10), [-0.045, 0.02, -0.15], [0, 0, 0], '#d85a92');
      g.scope(0.138, 0.06, -0.17, 0.018);
      return { muzzle: v(0, 0.076, -0.87), left: v(0, 0.012, -0.3), leftHold: 'under', sight: v(0, 0.138, 0.2), stance: 'shoulder', length: 1.15 };
    },
  },
  // A street party rolled up in a tube.
  traca: {
    color: '#2f6fd0',
    build: (g) => {
      g.grip('black', 0.0, 0.1);
      g.tube('paint', 0.075, 0.22, -0.4, 0.058, 0.058, 0, 24);
      ['#ff4f5e', '#ffd23e', '#ff4f5e', '#ffd23e', '#ff4f5e'].forEach((c, i) => {
        g.tube('accent', 0.075, 0.16 - i * 0.12, 0.13 - i * 0.12, 0.0595, 0.0595, 0, 24);
        g.parts[g.parts.length - 1]!.chunk.color!.set(c);
      });
      g.tube('black', 0.075, 0.22, 0.25, 0.06, 0.075, 0, 24);
      g.tube('black', 0.075, -0.4, -0.42, 0.066, 0.066, 0, 24);
      g.mag(() => {
        g.tube('accent', 0.075, -0.36, -0.44, 0.042, 0.042, 0, 18);
        g.parts[g.parts.length - 1]!.chunk.color!.set('#ff4f5e');
        g.put('accent', new ConeGeometry(0.05, 0.08, 18), [0, 0.075, -0.48], [-Math.PI / 2, 0, 0], '#ffd23e');
      });
      // A string of bangers hanging below.
      for (let i = 0; i < 7; i++) g.put('accent', cyl(0.0085, 0.0085, 0.036, 10), [0.062 + (i % 2) * 0.012, 0.03 - (i % 2) * 0.012, 0.13 - i * 0.055], [0.3, 0, (i % 2 ? 1 : -1) * 0.5], i % 2 ? '#d8322a' : '#e8772e');
      g.stick('wood', [0.066, 0.045, 0.16], [0.066, 0.045, -0.23], 0.003);
      g.side('black', [[-0.13, 0.022], [-0.165, 0.022], [-0.175, -0.066], [-0.142, -0.07]], 0.03);
      g.box('black', [0, 0.15, -0.06], [0.012, 0.03, 0.03]);
      return { muzzle: v(0, 0.075, -0.5), left: v(0, -0.026, -0.152), leftHold: 'fist', sight: v(0, 0.182, 0.2), stance: 'shoulder', length: 0.76 };
    },
  },
  // A door handle that opens anything: a lens between two prongs, and a keyhole on the side.
  portales: {
    color: '#5a3fc0',
    build: (g) => {
      g.grip('black', 0.02, 0.1);
      g.side('paint', [[0.06, 0.02], [0.06, 0.09], [0.03, 0.105], [-0.12, 0.1], [-0.15, 0.03]], 0.044, 0, 0.009);
      for (const s of [-1, 1]) {
        g.stick('steel', [s * 0.02, 0.066, -0.12], [s * 0.056, 0.066, -0.2], 0.008);
        g.stick('steel', [s * 0.056, 0.066, -0.2], [s * 0.034, 0.066, -0.29], 0.007);
        ball(g, [s * 0.033, 0.066, -0.295], 0.011, s > 0 ? '#5affc8' : '#c07bff');
        // The keyhole.
        ball(g, [s * 0.023, 0.072, -0.02], 0.009, '#ffd23e');
        g.box('accent', [s * 0.0235, 0.056, -0.02], [0.004, 0.022, 0.008], [0, 0, 0], 0.001).parts[g.parts.length - 1]!.chunk.color!.set('#ffd23e');
      }
      g.mag(() => {
        g.put('gloss', new SphereGeometry(0.026, 18, 12).scale(1, 1.25, 0.6), [0, 0.066, -0.2], [0, 0, 0], '#1b1040');
        ring(g, 0.066, -0.2, 0.034, 0.005, '#5affc8');
        ring(g, 0.066, -0.212, 0.025, 0.004, '#c07bff');
      });
      ring(g, 0.066, -0.135, 0.026, 0.006, '#c07bff');
      g.box('black', [0, 0.112, -0.05], [0.01, 0.022, 0.014]);
      return { muzzle: v(0, 0.066, -0.3), left: v(-0.012, -0.012, 0.004), leftHold: 'fist', sight: v(0, 0.14, 0.36), stance: 'pistol', length: 0.36 };
    },
  },
  // A keyboard with a barrel: the keys are the magazine, and the lid is up.
  pianista: {
    color: '#16161b',
    build: (g) => {
      g.grip('wood', 0.0, 0.1);
      g.side('paint', [[0.14, 0.0], [0.14, 0.085], [-0.3, 0.085], [-0.34, 0.05], [-0.3, 0.0]], 0.1, 0, 0.01);
      g.side('wood', [[0.14, 0.075], [0.27, 0.07], [0.285, -0.055], [0.255, -0.06], [0.21, 0.0], [0.14, 0.01]], 0.04, 0, 0.005);
      // The lid, open to one side, with its stick.
      g.box('paint', [0.066, 0.145, -0.1], [0.006, 0.12, 0.34], [0, 0, -0.35], 0.002);
      g.stick('accent', [0.02, 0.09, -0.16], [0.07, 0.17, -0.16], 0.003);
      g.mag(() => {
        for (let i = 0; i < 9; i++) g.box('paint', [-0.058, 0.055, 0.09 - i * 0.03], [0.045, 0.012, 0.027], [0, 0, 0.12], 0.002).parts[g.parts.length - 1]!.chunk.color!.set('#fbf7ea');
        for (const i of [0, 1, 3, 4, 5, 7]) g.box('black', [-0.05, 0.066, 0.075 - i * 0.03], [0.028, 0.012, 0.014], [0, 0, 0.12], 0.001);
      });
      g.tube('accent', 0.045, -0.32, -0.5, 0.03, 0.03, 0, 20);
      g.tube('accent', 0.045, -0.48, -0.56, 0.032, 0.07, 0, 24);
      g.tube('black', 0.045, -0.5605, -0.5615, 0.06, 0.06, 0, 24);
      for (const p of g.parts.slice(-3, -1)) p.chunk.color!.set('#d9a83c');
      // A candlestick for a sight.
      g.stick('accent', [0, 0.09, -0.26], [0, 0.115, -0.26], 0.005);
      return { muzzle: v(0, 0.045, -0.565), left: v(0, -0.012, -0.24), leftHold: 'under', sight: v(0, 0.15, 0.2), stance: 'shoulder', length: 0.86 };
    },
  },
  // A rod, a reel, and a duck for a float.
  cana: {
    color: '#2f7f6a',
    build: (g) => {
      g.grip('wood', 0.018, 0.1);
      g.side('paint', [[0.1, 0.018], [0.1, 0.075], [-0.2, 0.07], [-0.23, 0.045], [-0.2, 0.018]], 0.042, 0, 0.007);
      stock(g, 'wood');
      g.tube('wood', 0.05, -0.2, -0.36, 0.017, 0.014);
      g.tube('paint', 0.05, -0.36, -0.86, 0.009, 0.004, 0, 10);
      for (const [z, r] of [[-0.44, 0.014], [-0.6, 0.011], [-0.75, 0.009], [-0.86, 0.007]] as const) ring(g, 0.058, z, r, 0.0022, '#c9ced2');
      g.mag(() => {
        g.put('accent', cyl(0.042, 0.042, 0.034, 20), [0.045, 0.045, -0.09], [0, 0, Math.PI / 2], '#d8a03a');
        for (const x of [0.026, 0.065]) g.put('steel', cyl(0.05, 0.05, 0.005, 20), [x, 0.045, -0.09], [0, 0, Math.PI / 2]);
      });
      g.stick('steel', [0.068, 0.045, -0.09], [0.076, 0.01, -0.075], 0.004);
      ball(g, [0.086, 0.008, -0.075], 0.011, '#f4efe2');
      g.stick('steel', [0, 0.05, -0.86], [0, -0.03, -0.875], 0.0012);
      // The duck.
      g.put('accent', new SphereGeometry(0.022, 14, 10).scale(1, 0.85, 1.25), [0, -0.045, -0.875], [0, 0, 0], '#ffd23e');
      g.put('accent', new SphereGeometry(0.014, 12, 8), [0, -0.024, -0.893], [0, 0, 0], '#ffd23e');
      g.put('accent', new ConeGeometry(0.006, 0.014, 8), [0, -0.025, -0.911], [-Math.PI / 2, 0, 0], '#ff7a1f');
      g.box('black', [0, 0.083, -0.1], [0.01, 0.02, 0.014]);
      return { muzzle: v(0, 0.05, -0.87), left: v(0, 0.022, -0.28), leftHold: 'under', sight: v(0, 0.115, 0.2), stance: 'shoulder', length: 1.15 };
    },
  },
  // A crossbow without strings, and what it throws lying on top.
  bumeran: {
    color: '#a5482f',
    build: (g) => {
      g.grip('wood', 0.018, 0.1);
      g.side('wood', [[0.1, 0.018], [0.1, 0.062], [-0.34, 0.058], [-0.37, 0.04], [-0.3, 0.018]], 0.05, 0, 0.007);
      stock(g, 'wood');
      for (const s of [-1, 1]) {
        g.stick('steel', [s * 0.02, 0.045, -0.3], [s * 0.15, 0.045, -0.2], 0.008);
        g.stick('accent', [s * 0.15, 0.045, -0.2], [s * 0.012, 0.07, -0.02], 0.003);
        ball(g, [s * 0.152, 0.045, -0.198], 0.012, '#ffd23e');
      }
      for (let i = 0; i < 4; i++) g.box('paint', [0, 0.04, 0.06 - i * 0.1], [0.054, 0.03, 0.02], [0, 0, 0], 0.003);
      g.mag(() => boomerang(g, 0.082, -0.24, 0.62));
      g.box('black', [0, 0.1, -0.33], [0.006, 0.05, 0.008]);
      return { muzzle: v(0, 0.08, -0.4), left: v(0, 0.012, -0.24), leftHold: 'under', sight: v(0, 0.135, 0.2), stance: 'shoulder', length: 0.69 };
    },
  },
  // Two of everything, one of each colour, and each half where the other should be.
  cambiazo: {
    color: '#e9e4da',
    build: (g) => {
      g.grip('black', 0.02, 0.1);
      g.side('paint', [[0.1, 0.02], [0.1, 0.09], [-0.18, 0.09], [-0.21, 0.06], [-0.18, 0.02]], 0.054, 0, 0.009);
      stock(g, 'paint');
      const two = ['#ff9a2e', '#2ea8ff'];
      two.forEach((c, i) => {
        const s = i ? 1 : -1;
        g.box('accent', [s * 0.0285, 0.055, -0.04], [0.004, 0.036, 0.17], [0, 0, 0], 0.001).parts[g.parts.length - 1]!.chunk.color!.set(c);
        // They cross on the way.
        g.stick('steel', [s * 0.03, 0.055, -0.19], [-s * 0.03, 0.055, -0.34], 0.009).stick('steel', [-s * 0.03, 0.055, -0.34], [-s * 0.03, 0.055, -0.43], 0.011);
        ball(g, [-s * 0.03, 0.055, -0.445], 0.02, c);
      });
      g.mag(() => {
        // Two arrows chasing each other.
        two.forEach((c, i) => {
          g.put('gloss', new TorusGeometry(0.036, 0.008, 8, 18, Math.PI * 0.8), [0, 0.125, -0.05], [0, Math.PI / 2, i * Math.PI], c);
          g.put('gloss', new ConeGeometry(0.018, 0.032, 10), [0, 0.125 + (i ? 1 : -1) * 0.022, -0.05 - (i ? -1 : 1) * 0.03], [i ? 0.6 : Math.PI + 0.6, 0, 0], c);
        });
      });
      g.box('black', [0, 0.093, -0.05], [0.02, 0.012, 0.06]);
      return { muzzle: v(0, 0.055, -0.465), left: v(0, 0.012, -0.16), leftHold: 'under', sight: v(0, 0.185, 0.2), stance: 'shoulder', length: 0.75 };
    },
  },
  // What flies, and what stays there.
  boomerang: { color: '#a5482f', build: (g) => (boomerang(g, 0, 0, 1), small) },
  hen: { color: '#f6f1e4', build: (g) => (hen(g, [0, 0.2, 0], 1), [-1, 1].forEach((s) => g.stick('accent', [s * 0.04, 0.1, 0], [s * 0.045, 0.0, -0.01], 0.008)), small) },
  disco: { color: '#e8eef5', build: (g) => (g.put('steel', new IcosahedronGeometry(0.17, 3), [0, 0, 0], [0, 0, 0], '#eef4fb'), g.put('black', cyl(0.02, 0.02, 0.06, 10), [0, 0.18, 0]), small) },
  void: { color: '#08060c', build: (g) => (ball(g, [0, 0, 0], 0.13, '#08060c'), ring(g, 0, 0, 0.19, 0.01, '#c08bff'), small) },
  firework: { color: '#ff4f5e', build: (g) => (g.tube('paint', 0, 0.12, -0.1, 0.045, 0.045, 0, 16), g.put('accent', new ConeGeometry(0.056, 0.1, 16), [0, 0, -0.15], [-Math.PI / 2, 0, 0], '#ffd23e'), g.stick('wood', [0.045, 0, 0.0], [0.045, 0, 0.4], 0.006), small) },
  wasp: { color: '#ffc52e', build: (g) => { g.put('paint', new SphereGeometry(0.05, 12, 10).scale(1, 1, 1.7), [0, 0, 0.02]); for (const z of [0, 0.05]) g.tube('black', 0, z + 0.012, z - 0.012, 0.0515, 0.0515, 0, 14); ball(g, [0, 0.005, -0.085], 0.034, '#1d1a14'); g.put('steel', new ConeGeometry(0.009, 0.05, 8), [0, 0, 0.125], [Math.PI / 2, 0, 0]); for (const s of [-1, 1]) g.box('steel', [s * 0.07, 0.05, 0.01], [0.11, 0.004, 0.045], [0, s * 0.3, s * 0.45], 0.001); return small; } },
  banger: { color: '#d8322a', build: (g) => (g.tube('paint', 0, 0.06, -0.06, 0.024, 0.024, 0, 12), g.tube('accent', 0, 0.02, -0.0, 0.0255, 0.0255, 0, 12), g.stick('steel', [0, 0, 0.06], [0.01, 0.012, 0.1], 0.004), small) },
  dart: { color: '#d0d5d8', build: (g) => { g.tube('paint', 0, 0.12, -0.1, 0.021, 0.021, 0, 14).put('accent', new ConeGeometry(0.021, 0.06, 14), [0, 0, -0.13], [-Math.PI / 2, 0, 0]); for (const a of [0, Math.PI / 2]) g.box('black', [0, 0, 0.1], [0.09, 0.004, 0.04], [0, 0, a], 0.001); return small; } },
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
