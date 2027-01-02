import { loft, metricUVs, type Section } from '@wts/three-builder';
import { modById } from '@wts/sim';
import { ConeGeometry, DodecahedronGeometry, Box3, BufferGeometry, Color, ExtrudeGeometry, Group, LatheGeometry, Mesh, Shape, SphereGeometry, TorusGeometry, Vector2, type Material } from 'three';
import { MORE } from './arsenal';
import { dress, MAD } from './locuras';
import { cyl, place, rbox } from './body';
import { COLORS, Gun, v, type Anchors, type Design, type Role } from './gun';
import { mergeChunks, thin, type Chunk } from './merge';
import { paintMaterial, sharedMaterial } from './materials';
import type { Paint } from './skin';

export type { Anchors } from './gun';

export interface WeaponModel {
  group: Group;
  /** Moves while reloading. */
  mag: Group;
  anchors: Anchors;
  /** The whole of it in one light piece, to be seen from afar. */
  far: () => Mesh;
}

/** Profile of a rocket head: [radius, height], base first. */
const WARHEAD = [[0.001, 0], [0.03, 0], [0.05, 0.02], [0.06, 0.06], [0.056, 0.085], [0.03, 0.15], [0.012, 0.19], [0, 0.2]];

/** Those of what's driven are never in anybody's hands: this is only their picture. */
const LIKE: Record<string, string> = { 'drone-gun': 'smg', 'tank-cannon': 'rocket-launcher', 'tank-gun': 'lmg', montero: 'vigia', alcion: 'missile-launcher', ariete: 'rocket-launcher' };
const DESIGNS: Record<string, Design> = {
  ...MORE,
  ...MAD,
  pistol: {
    color: '#4a5058',
    build: (g) => {
      g.grip('black', 0.03, 0.1);
      g.side('black', [[0.03, 0.026], [0.03, 0.05], [-0.145, 0.05], [-0.145, 0.034], [-0.05, 0.026]], 0.026);
      g.side('paint', [[0.04, 0.05], [0.04, 0.078], [0.03, 0.084], [-0.15, 0.084], [-0.158, 0.076], [-0.158, 0.05]], 0.028);
      for (let i = 0; i < 6; i++) g.box('steel', [0, 0.067, 0.03 - i * 0.007], [0.0295, 0.024, 0.0025], [0, 0, 0], 0.0005);
      g.box('steel', [0.0135, 0.074, -0.04], [0.003, 0.016, 0.045], [0, 0, 0], 0.001);
      g.tube('steel', 0.066, -0.15, -0.164, 0.0075);
      g.box('accent', [0, 0.087, -0.148], [0.004, 0.007, 0.007], [0, 0, 0], 0.001);
      for (const x of [-0.008, 0.008]) g.box('black', [x, 0.088, 0.03], [0.006, 0.009, 0.007], [0, 0, 0], 0.001);
      g.mount(0.086, 0.004);
      g.mag(() => g.side('steel', [[0.004, 0.02], [0.022, 0.02], [0.05, -0.078], [0.014, -0.086]], 0.02).side('black', [[0.01, -0.076], [0.054, -0.068], [0.056, -0.078], [0.01, -0.087]], 0.032));
      return { muzzle: v(0, 0.066, -0.17), left: v(-0.012, -0.012, 0.004), leftHold: 'fist', sight: v(0, 0.092, 0.36), stance: 'pistol', length: 0.21 };
    },
  },
  revolver: {
    color: '#8b9096',
    build: (g) => {
      g.side('wood', [[-0.008, 0.04], [0.026, 0.045], [0.034, 0.0], [0.06, -0.062], [0.024, -0.078], [0.004, -0.02]], 0.032, 0, 0.006);
      g.put('steel', new TorusGeometry(0.021, 0.003, 6, 16, Math.PI), [0, 0.028, -0.034], [Math.PI, Math.PI / 2, 0]);
      g.box('steel', [0, 0.02, -0.03], [0.006, 0.022, 0.006], [0.3, 0, 0], 0.002);
      g.side('paint', [[0.026, 0.03], [0.03, 0.085], [0.012, 0.098], [-0.075, 0.098], [-0.075, 0.03]], 0.02);
      g.mag(() => {
        g.tube('paint', 0.065, -0.012, -0.062, 0.024);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          g.tube('black', 0.065 + Math.sin(a) * 0.015, -0.0625, -0.064, 0.006, 0.006, Math.cos(a) * 0.015, 8);
          g.box('steel', [Math.cos(a + 0.52) * 0.0235, 0.065 + Math.sin(a + 0.52) * 0.0235, -0.046], [0.006, 0.006, 0.03], [0, 0, a], 0.002);
        }
      });
      g.tube('paint', 0.08, -0.07, -0.235, 0.0115);
      g.box('paint', [0, 0.06, -0.15], [0.014, 0.024, 0.15]);
      g.box('paint', [0, 0.095, -0.155], [0.01, 0.008, 0.155]);
      g.box('accent', [0, 0.105, -0.225], [0.004, 0.014, 0.014], [0, 0, 0], 0.001);
      g.box('steel', [0, 0.1, 0.03], [0.008, 0.03, 0.012], [-0.5, 0, 0]);
      g.mount(0.1, -0.03);
      return { muzzle: v(0, 0.08, -0.24), left: v(-0.012, -0.004, 0.006), leftHold: 'fist', sight: v(0, 0.113, 0.36), stance: 'pistol', length: 0.3 };
    },
  },
  smg: {
    color: '#3d4b52',
    build: (g) => {
      g.grip();
      g.side('paint', [[0.1, 0.03], [0.1, 0.085], [-0.2, 0.085], [-0.21, 0.07], [-0.21, 0.04], [-0.1, 0.03]], 0.044);
      g.rail(0.09, 0.09, -0.19);
      g.tube('steel', 0.062, -0.2, -0.29, 0.016);
      for (let i = 0; i < 4; i++) g.tube('black', 0.062, -0.215 - i * 0.018, -0.222 - i * 0.018, 0.0175);
      g.box('black', [0, 0.012, -0.078], [0.034, 0.05, 0.052]);
      g.mag(() => g.box('steel', [0, -0.07, -0.082], [0.024, 0.18, 0.036], [0.06, 0, 0]).box('black', [0, -0.162, -0.088], [0.028, 0.012, 0.042], [0.06, 0, 0]));
      g.side('black', [[-0.15, 0.032], [-0.185, 0.032], [-0.195, -0.045], [-0.165, -0.05]], 0.028);
      // Wire stock.
      for (const x of [-0.016, 0.016]) g.stick('steel', [x, 0.07, 0.1], [x, 0.06, 0.27], 0.0055);
      g.side('black', [[0.265, 0.085], [0.285, 0.085], [0.29, -0.03], [0.27, -0.035]], 0.04);
      g.redDot(0.094, -0.03);
      g.box('steel', [0.024, 0.072, -0.11], [0.02, 0.009, 0.012]);
      return { muzzle: v(0, 0.062, -0.295), left: v(0, -0.004, -0.178), leftHold: 'fist', sight: v(0, 0.124, 0.2), stance: 'shoulder', length: 0.58 };
    },
  },
  shotgun: {
    color: '#33363a',
    build: (g) => {
      g.side('wood', [[0.03, 0.07], [0.08, 0.062], [0.33, 0.045], [0.345, -0.07], [0.31, -0.078], [0.075, -0.012], [0.03, -0.045], [0.0, -0.045], [-0.01, 0.02]], 0.036, 0, 0.007);
      g.box('black', [0, -0.012, 0.334], [0.038, 0.125, 0.014], [0.12, 0, 0]);
      g.side('paint', [[0.045, 0.025], [0.045, 0.075], [0.02, 0.09], [-0.16, 0.09], [-0.16, 0.02], [-0.02, 0.014]], 0.04);
      g.put('steel', new TorusGeometry(0.022, 0.003, 6, 16, Math.PI), [0, 0.016, -0.036], [Math.PI, Math.PI / 2, 0]);
      g.box('steel', [0, 0.008, -0.034], [0.006, 0.02, 0.006], [0.25, 0, 0], 0.002);
      g.tube('steel', 0.074, -0.15, -0.64, 0.0125);
      g.tube('steel', 0.043, -0.15, -0.56, 0.0125);
      g.box('steel', [0, 0.058, -0.55], [0.018, 0.05, 0.014]);
      g.mag(() => {
        g.put('wood', loft([{ y: 0, rx: 0.024, rz: 0.021, p: 2.6 }, { y: 0.02, rx: 0.028, rz: 0.025, p: 2.8 }, { y: 0.15, rx: 0.028, rz: 0.025, p: 2.8 }, { y: 0.17, rx: 0.024, rz: 0.021, p: 2.6 }] as Section[], { seg: 16 }), [0, 0.042, -0.29], [-Math.PI / 2, 0, 0]);
        for (let i = 0; i < 7; i++) g.box('black', [0, 0.042, -0.315 - i * 0.018], [0.0575, 0.012, 0.004], [0, 0, 0], 0.001);
      });
      g.box('black', [0.02, 0.066, -0.085], [0.006, 0.024, 0.07]);
      g.put('accent', new SphereGeometry(0.0045, 8, 6), [0, 0.091, -0.63]);
      g.mount(0.092, -0.06);
      return { muzzle: v(0, 0.074, -0.65), left: v(0, 0.018, -0.33), leftHold: 'under', sight: v(0, 0.102, 0.2), stance: 'shoulder', length: 0.99 };
    },
  },
  rifle: {
    color: '#4d5247',
    build: (g) => {
      g.grip();
      g.side('paint', [[0.085, 0.025], [0.085, 0.078], [-0.17, 0.082], [-0.17, 0.03], [-0.1, 0.022]], 0.042);
      g.side('black', [[-0.055, 0.03], [-0.118, 0.03], [-0.122, -0.018], [-0.062, -0.018]], 0.036);
      g.rail(0.087, 0.07, -0.4);
      // Handguard with vents.
      g.put('paint', loft([{ y: 0, rx: 0.026, rz: 0.027, p: 4 }, { y: 0.24, rx: 0.024, rz: 0.025, p: 4 }], { seg: 16, sub: 0 }), [0, 0.056, -0.17], [-Math.PI / 2, 0, 0]);
      for (let i = 0; i < 5; i++) for (const x of [-1, 1]) g.box('black', [x * 0.0245, 0.058, -0.205 - i * 0.042], [0.005, 0.015, 0.026], [0, 0, 0], 0.002);
      g.tube('steel', 0.058, -0.4, -0.56, 0.009);
      g.tube('black', 0.058, -0.55, -0.605, 0.0135);
      for (const z of [-0.565, -0.582]) g.box('steel', [0, 0.058, z], [0.028, 0.006, 0.007], [0, 0, 0], 0.001);
      g.box('black', [0, 0.1, -0.385], [0.008, 0.03, 0.01]);
      g.mag(() => g.side('steel', [[-0.062, 0.0], [-0.113, 0.0], [-0.135, -0.1], [-0.158, -0.165], [-0.112, -0.18], [-0.084, -0.1]], 0.026).side('black', [[-0.105, -0.17], [-0.162, -0.152], [-0.168, -0.168], [-0.108, -0.188]], 0.031));
      // Stock.
      g.tube('black', 0.058, 0.08, 0.2, 0.015);
      g.side('paint', [[0.14, 0.08], [0.31, 0.082], [0.32, -0.045], [0.295, -0.05], [0.25, 0.012], [0.14, 0.028]], 0.034, 0, 0.005);
      g.box('black', [0, 0.018, 0.32], [0.034, 0.128, 0.014], [0.06, 0, 0]);
      g.redDot(0.092, -0.02);
      g.box('steel', [0.023, 0.062, -0.03], [0.004, 0.022, 0.07], [0, 0, 0], 0.001);
      return { muzzle: v(0, 0.058, -0.615), left: v(0, 0.026, -0.29), leftHold: 'under', sight: v(0, 0.122, 0.2), stance: 'shoulder', length: 0.94 };
    },
  },
  lmg: {
    color: '#565a48',
    build: (g) => {
      g.grip('black', 0.015, 0.1);
      g.side('paint', [[0.11, 0.015], [0.11, 0.085], [0.09, 0.1], [-0.22, 0.1], [-0.23, 0.02]], 0.056);
      g.box('black', [0, 0.106, -0.05], [0.05, 0.012, 0.2]);
      g.rail(0.115, 0.03, -0.14);
      g.tube('steel', 0.066, -0.22, -0.7, 0.0125);
      g.tube('black', 0.066, -0.7, -0.76, 0.0165, 0.02);
      g.tube('steel', 0.034, -0.22, -0.55, 0.009);
      g.side('black', [[-0.23, 0.012], [-0.23, 0.052], [-0.44, 0.052], [-0.44, 0.02]], 0.05);
      for (let i = 0; i < 8; i++) g.tube('black', 0.066, -0.46 - i * 0.028, -0.47 - i * 0.028, 0.0185);
      // Carry handle and folded bipod.
      g.stick('black', [0.03, 0.105, -0.16], [0.045, 0.15, -0.2], 0.006).stick('black', [0.045, 0.15, -0.2], [0.045, 0.15, -0.3], 0.011);
      for (const x of [-1, 1]) g.stick('steel', [x * 0.018, 0.04, -0.56], [x * 0.036, 0.012, -0.3], 0.0065);
      g.box('steel', [0, 0.05, -0.56], [0.05, 0.034, 0.02]);
      g.mag(() => {
        g.box('paint', [0, -0.065, -0.115], [0.09, 0.125, 0.15], [0, 0, 0], 0.012);
        g.box('black', [0, 0.004, -0.115], [0.07, 0.02, 0.1]);
        for (let i = 0; i < 5; i++) g.put('accent', cyl(0.0045, 0.0045, 0.05, 8), [-0.034 - i * 0.004, 0.07 - i * 0.015, -0.115], [Math.PI / 2, 0, 0], '#c79a3e');
      });
      g.side('black', [[0.11, 0.085], [0.33, 0.075], [0.345, -0.06], [0.315, -0.065], [0.24, 0.0], [0.11, 0.02]], 0.04, 0, 0.006);
      g.optic(() => g.box('black', [0, 0.128, -0.12], [0.026, 0.02, 0.012]));
      g.mount(0.12, -0.05);
      g.box('accent', [0, 0.1, -0.69], [0.004, 0.056, 0.006], [0, 0, 0], 0.001);
      return { muzzle: v(0, 0.066, -0.765), left: v(0, 0.006, -0.3), leftHold: 'under', sight: v(0, 0.14, 0.22), stance: 'shoulder', length: 1.11 };
    },
  },
  sniper: {
    color: '#57604c',
    build: (g) => {
      g.grip('black', 0.015, 0.1);
      g.side('paint', [[0.36, 0.07], [0.375, -0.06], [0.33, -0.064], [0.25, -0.02], [0.09, -0.012], [0.05, 0.012], [-0.1, 0.008], [-0.38, 0.026], [-0.39, 0.055], [0.06, 0.058], [0.12, 0.066]], 0.044, 0, 0.007);
      g.box('black', [0, 0.004, 0.372], [0.046, 0.135, 0.016], [0.1, 0, 0]);
      g.box('paint', [0, 0.088, 0.23], [0.034, 0.03, 0.12], [0, 0, 0], 0.01);
      g.tube('steel', 0.07, 0.07, -0.2, 0.019);
      g.tube('steel', 0.07, -0.2, -0.86, 0.0135, 0.0105);
      g.tube('black', 0.07, -0.85, -0.93, 0.019);
      for (const z of [-0.87, -0.89, -0.91]) g.box('steel', [0, 0.07, z], [0.04, 0.012, 0.007], [0, 0, 0], 0.001);
      g.mag(() => g.box('black', [0, -0.022, -0.09], [0.028, 0.07, 0.085]));
      g.stick('steel', [0.018, 0.072, 0.03], [0.055, 0.045, 0.045], 0.0055).put('black', new SphereGeometry(0.011, 10, 8), [0.06, 0.04, 0.048]);
      g.scope(0.138, 0.06, -0.2, 0.019);
      for (const x of [-1, 1]) g.stick('black', [x * 0.02, 0.03, -0.37], [x * 0.03, 0.012, -0.16], 0.006);
      return { muzzle: v(0, 0.07, -0.935), left: v(0, 0.02, -0.26), leftHold: 'under', sight: v(0, 0.138, 0.2), stance: 'shoulder', length: 1.31 };
    },
  },
  'grenade-launcher': {
    color: '#5a5f3c',
    build: (g) => {
      g.grip('black', 0.015, 0.1);
      g.box('paint', [0, 0.06, 0.02], [0.046, 0.075, 0.13], [0, 0, 0], 0.012);
      g.mag(() => {
        g.tube('paint', 0.065, -0.045, -0.195, 0.068, 0.068, 0, 24);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + 0.5;
          g.tube('black', 0.065 + Math.sin(a) * 0.043, -0.194, -0.1965, 0.0195, 0.0195, Math.cos(a) * 0.043, 14);
          g.tube('accent', 0.065 + Math.sin(a) * 0.043, -0.0445, -0.042, 0.0195, 0.0195, Math.cos(a) * 0.043, 14);
          g.box('black', [Math.cos(a + 0.52) * 0.067, 0.065 + Math.sin(a + 0.52) * 0.067, -0.12], [0.012, 0.012, 0.11], [0, 0, a + 0.52]);
        }
      });
      g.box('steel', [0, 0.142, -0.11], [0.03, 0.012, 0.22]);
      g.tube('steel', 0.108, -0.2, -0.43, 0.026);
      g.tube('black', 0.108, -0.42, -0.45, 0.031);
      g.side('black', [[-0.2, 0.09], [-0.33, 0.09], [-0.325, 0.066], [-0.2, 0.066]], 0.04);
      g.side('black', [[-0.255, 0.07], [-0.29, 0.07], [-0.3, -0.02], [-0.268, -0.024]], 0.03);
      for (const x of [-0.016, 0.016]) g.stick('steel', [x, 0.075, 0.08], [x, 0.06, 0.26], 0.0065);
      g.side('black', [[0.255, 0.09], [0.28, 0.09], [0.285, -0.04], [0.262, -0.044]], 0.042);
      g.redDot(0.148, -0.06);
      return { muzzle: v(0, 0.108, -0.455), left: v(0, 0.022, -0.282), leftHold: 'fist', sight: v(0, 0.178, 0.2), stance: 'shoulder', length: 0.74 };
    },
  },
  'rocket-launcher': {
    color: '#5f6b45',
    build: (g) => {
      const y = 0.14;
      g.grip('black', 0.03, 0.11);
      g.box('steel', [0, 0.055, -0.01], [0.034, 0.06, 0.13]);
      g.tube('paint', y, 0.52, -0.42, 0.052, 0.052, 0, 24);
      g.tube('black', y, 0.52, 0.64, 0.053, 0.078, 0, 24);
      g.tube('black', y, -0.36, -0.44, 0.058, 0.058, 0, 24);
      for (const z of [0.36, 0.1, -0.2]) g.tube('black', y, z, z - 0.025, 0.0555, 0.0555, 0, 24);
      g.tube('wood', y, 0.3, 0.12, 0.057, 0.057, 0, 24);
      g.box('accent', [0.045, y + 0.03, -0.3], [0.012, 0.03, 0.06], [0, 0, 0.6]);
      g.side('black', [[-0.18, 0.09], [-0.215, 0.09], [-0.225, -0.005], [-0.19, -0.01]], 0.03);
      // Warhead sticking out of the front.
      g.mag(() => {
        g.put('accent', metricUVs(new LatheGeometry(WARHEAD.map(([r, h]) => new Vector2(Math.max(r!, 1e-4), h!)), 20), [1, 1]), [0, y, -0.44], [-Math.PI / 2, 0, 0], '#6d3b22');
        g.tube('steel', y, -0.625, -0.655, 0.009);
      });
      g.box('black', [-0.052, y + 0.05, -0.08], [0.02, 0.07, 0.02]).put('black', new TorusGeometry(0.017, 0.003, 6, 18), [-0.052, y + 0.1, -0.08]);
      return { muzzle: v(0, y, -0.66), left: v(0, 0.035, -0.202), leftHold: 'fist', sight: v(-0.052, y + 0.1, 0.12), stance: 'bazooka', length: 1.3 };
    },
  },
  'missile-launcher': {
    color: '#6a7178',
    build: (g) => {
      const y = 0.15;
      g.grip('black', 0.03, 0.11);
      g.box('steel', [0, 0.06, -0.01], [0.036, 0.06, 0.15]);
      g.put('paint', loft([{ y: 0, rx: 0.066, rz: 0.066, p: 5 }, { y: 1.02, rx: 0.066, rz: 0.066, p: 5 }], { seg: 24, sub: 0 }), [0, y, 0.5], [-Math.PI / 2, 0, 0]);
      for (const z of [0.5, 0.05, -0.5]) g.put('black', loft([{ y: 0, rx: 0.076, rz: 0.076, p: 5 }, { y: 0.055, rx: 0.076, rz: 0.076, p: 5 }], { seg: 24, sub: 0 }), [0, y, z + 0.0275], [-Math.PI / 2, 0, 0]);
      g.mag(() => g.put('accent', new SphereGeometry(0.05, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), [0, y, -0.522], [-Math.PI / 2, 0, 0]));
      // Tracking unit on the left, under an open frame to see the target through.
      g.box('black', [-0.105, y - 0.005, -0.08], [0.07, 0.04, 0.16], [0, 0, 0], 0.01);
      g.tube('lens', y - 0.005, -0.16, -0.162, 0.015, 0.015, -0.105);
      for (const x of [-0.035, 0.035]) g.box('black', [-0.105 + x, y + 0.05, -0.06], [0.006, 0.08, 0.03], [0, 0, 0], 0.002);
      g.box('black', [-0.105, y + 0.088, -0.06], [0.076, 0.006, 0.03], [0, 0, 0], 0.002);
      g.side('black', [[-0.19, 0.09], [-0.225, 0.09], [-0.235, -0.005], [-0.2, -0.01]], 0.03);
      for (const z of [0.3, -0.32]) g.box('accent', [0.0665, y, z], [0.003, 0.03, 0.12], [0, 0, 0], 0.001);
      return { muzzle: v(0, y, -0.56), left: v(0, 0.035, -0.21), leftHold: 'fist', sight: v(-0.105, y + 0.05, 0.12), stance: 'bazooka', length: 1.05 };
    },
  },
  grenade: {
    color: '#4c5a36',
    build: (g) => {
      g.put('paint', metricUVs(new LatheGeometry([[0, -0.045], [0.018, -0.044], [0.031, -0.026], [0.034, 0], [0.031, 0.024], [0.016, 0.042], [0.013, 0.05], [0, 0.05]].map(([r, h]) => new Vector2(Math.max(r!, 1e-4), h!)), 16), [1, 1]));
      for (const h of [-0.018, 0, 0.018]) g.put('black', new TorusGeometry(0.0325, 0.0015, 5, 18), [0, h, 0], [Math.PI / 2, 0, 0]);
      g.box('steel', [0, 0.056, 0], [0.018, 0.016, 0.018]).box('steel', [0.018, 0.03, 0], [0.004, 0.06, 0.012], [0, 0, 0.3], 0.001);
      g.put('steel', new TorusGeometry(0.011, 0.0018, 5, 14), [-0.02, 0.056, 0], [0, 0.4, 0]);
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.1 };
    },
  },
  flash: {
    color: '#c9ced2',
    build: (g) => {
      g.put('paint', cyl(0.026, 0.026, 0.09, 16));
      for (const h of [-0.047, 0.047]) g.put('black', cyl(0.029, 0.029, 0.008, 16), [0, h, 0]);
      for (let i = 0; i < 8; i++) g.box('black', [Math.cos((i * Math.PI) / 4) * 0.0255, 0, Math.sin((i * Math.PI) / 4) * 0.0255], [0.007, 0.05, 0.007], [0, 0, 0], 0.002);
      g.put('accent', cyl(0.0265, 0.0265, 0.01, 16), [0, 0.033, 0], [0, 0, 0], '#3b8fd0');
      g.box('steel', [0, 0.06, 0], [0.018, 0.016, 0.018]).box('steel', [0.02, 0.035, 0], [0.004, 0.06, 0.012], [0, 0, 0.2], 0.001);
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.11 };
    },
  },
  sticky: {
    color: '#a63a2b',
    build: (g) => {
      g.put('paint', new SphereGeometry(0.036, 16, 12));
      g.put('black', new TorusGeometry(0.036, 0.005, 6, 20), [0, 0, 0], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 14; i++) {
        // Spread evenly over the ball.
        const y = 1 - (2 * (i + 0.5)) / 14;
        const a = i * 2.4;
        const k = Math.sqrt(1 - y * y) * 0.037;
        g.put('steel', new SphereGeometry(0.007, 8, 6), [Math.cos(a) * k, y * 0.037, Math.sin(a) * k]);
      }
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.09 };
    },
  },
  spit: {
    color: '#b8e04a',
    build: (g) => {
      g.put('accent', new SphereGeometry(0.09, 10, 8), [0, 0, 0], [0, 0, 0], '#b8e04a');
      g.put('accent', new SphereGeometry(0.05, 8, 6), [0.05, 0.03, 0.1], [0, 0, 0], '#8fb83a');
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.2 };
    },
  },
  feather: {
    color: '#6f4a86',
    build: (g) => {
      g.put('accent', new ConeGeometry(0.035, 0.42, 4).scale(1, 1, 0.3), [0, 0, -0.05], [-Math.PI / 2, 0, 0], '#6f4a86');
      g.put('accent', new SphereGeometry(0.02, 6, 5), [0, 0, 0.16], [0, 0, 0], '#ff8ae0');
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.4 };
    },
  },
  flask: {
    color: '#b6ec3a',
    build: (g) => {
      g.put('accent', new SphereGeometry(0.1, 12, 9), [0, 0, 0], [0, 0, 0], '#b6ec3a');
      g.put('accent', new SphereGeometry(0.045, 8, 6), [0, 0.13, 0], [0, 0, 0], '#dfe8e0');
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.3 };
    },
  },
  rock: {
    color: '#62666d',
    build: (g) => {
      g.put('paint', new DodecahedronGeometry(0.3, 0));
      g.put('paint', new DodecahedronGeometry(0.2, 0), [0.14, 0.1, 0.06], [0.4, 0.8, 0]);
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.6 };
    },
  },
  ember: {
    color: '#ff8a2b',
    build: (g) => {
      g.put('black', new SphereGeometry(0.16, 12, 8));
      for (let i = 0; i < 6; i++) g.put('accent', new SphereGeometry(0.07, 8, 6), [Math.cos(i * 2.4) * 0.11, Math.sin(i * 1.7) * 0.11, Math.sin(i * 2.4) * 0.11], [0, 0, 0], '#ffb347');
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.4 };
    },
  },
  // The barrel points forwards, like that of a weapon.
  drone: {
    color: '#e3e6e8',
    build: (g) => {
      g.put('paint', new SphereGeometry(0.13, 20, 12).scale(1, 0.55, 1.25));
      g.box('black', [0, -0.05, 0], [0.12, 0.06, 0.2], [0, 0, 0], 0.02);
      g.put('gloss', new SphereGeometry(0.045, 14, 10), [0, 0.005, -0.14], [0, 0, 0], '#ff4a3a');
      g.tube('steel', -0.07, -0.05, -0.24, 0.013);
      g.tube('black', -0.07, -0.21, -0.25, 0.019);
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        g.stick('black', [x * 0.08, 0.01, z * 0.08], [x * 0.25, 0.04, z * 0.23], 0.013);
        g.put('black', cyl(0.024, 0.02, 0.06, 12), [x * 0.25, 0.055, z * 0.23]);
        g.put('black', new TorusGeometry(0.135, 0.008, 6, 26), [x * 0.25, 0.09, z * 0.23], [Math.PI / 2, 0, 0]);
      }
      g.mag(() => {
        for (const x of [-1, 1]) for (const z of [-1, 1]) for (const a of [0, 1.57]) g.box('steel', [x * 0.25, 0.09, z * 0.23], [0.25, 0.004, 0.018], [0, a + x * z * 0.4, 0], 0.001);
      });
      return { muzzle: v(0, -0.07, -0.26), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.74 };
    },
  },
  // What flies out of the launchers.
  rocket: {
    color: '#5f6b45',
    build: (g) => {
      g.put('accent', new LatheGeometry(WARHEAD.map(([r, h]) => new Vector2(Math.max(r!, 1e-4), h!)), 20), [0, 0, -0.05], [-Math.PI / 2, 0, 0], '#6d3b22');
      g.tube('steel', 0, -0.05, 0.3, 0.024);
      for (let i = 0; i < 4; i++) g.box('black', [Math.cos((i * Math.PI) / 2) * 0.04, Math.sin((i * Math.PI) / 2) * 0.04, 0.26], [0.05, 0.003, 0.07], [0, 0, (i * Math.PI) / 2], 0.001);
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.55 };
    },
  },
  missile: {
    color: '#dfe3e6',
    build: (g) => {
      g.tube('paint', 0, -0.2, 0.35, 0.042);
      g.put('accent', new SphereGeometry(0.042, 16, 10), [0, 0, -0.2]);
      g.tube('accent', 0, -0.06, -0.09, 0.0425);
      for (const z of [0.3, -0.02]) for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + 0.785;
        g.box('black', [Math.cos(a) * 0.065, Math.sin(a) * 0.065, z], [0.07, 0.004, 0.08], [0, 0, a], 0.001);
      }
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.6 };
    },
  },
  shell: {
    color: '#c79a3e',
    build: (g) => {
      g.tube('paint', 0, 0.04, -0.03, 0.02);
      g.put('steel', new SphereGeometry(0.02, 12, 8), [0, 0, -0.03]);
      return { muzzle: v(0, 0, 0), left: v(0, 0, 0), leftHold: 'fist', sight: v(0, 0, 0), stance: 'pistol', length: 0.1 };
    },
  },
};

type Merged = [string, BufferGeometry][];
const geometries = new Map<string, { body: Merged; mag: Merged; anchors: Anchors; far: Map<string, BufferGeometry> }>();

/** Roles that share a material once merged (colours are in the vertices). */
const group = (r: Role): 'paint' | 'metal' | 'plain' | 'gloss' => (r === 'paint' ? 'paint' : r === 'steel' ? 'metal' : r === 'lens' || r === 'gloss' ? 'gloss' : 'plain');

/** Moves the vertices of a geometry along one axis. */
function bend(g: BufferGeometry, axis: 'Y' | 'Z', f: (n: number) => number) {
  const a = g.getAttribute('position');
  for (let i = 0; i < a.count; i++) a[`set${axis}`](i, f(a[`get${axis}`](i)));
}
const stretch = (mods: readonly string[]) => (mods.includes('short') ? 0.72 : mods.includes('long') ? 1.28 : 1);
/** The barrel grows or shrinks from a bit ahead of the left hand. */
const pivot = (a: Anchors) => a.left.z - 0.05;

/** Adds the attachments that are pieces of their own, and moves the anchors. */
const boxOf = (p: Gun['parts'][number]) => {
  p.chunk.geo.computeBoundingBox();
  const b = p.chunk.geo.boundingBox!.clone();
  return p.chunk.matrix ? b.applyMatrix4(p.chunk.matrix) : b;
};
/** What goes against the shoulder: a thick pad on it, or a frame of rods instead of all of it. */
function butt(gun: Gun, bare: boolean) {
  const end = new Box3();
  const parts = gun.parts.map((p) => ({ p, b: boxOf(p) }));
  const z = Math.max(...parts.map((x) => x.b.max.z));
  for (const { b } of parts) if (b.max.z > z - 0.03) end.union(b);
  const [top, low] = [Math.min(end.max.y, 0.1), Math.max(end.min.y, -0.07)];
  if (!bare) {
    gun.box('black', [0, (top + low) / 2, z + 0.012], [0.044, top - low + 0.012, 0.03], [0, 0, 0], 0.009).box('accent', [0, (top + low) / 2, z - 0.006], [0.046, top - low + 0.014, 0.006], [0, 0, 0], 0.002);
    return;
  }
  const gone = parts.filter((x) => !x.p.mag && x.b.min.z > 0.06 && x.b.max.z > z - 0.03).map((x) => x.p);
  gun.parts = gun.parts.filter((p) => !gone.includes(p));
  if (!gone.length) {
    // All in one piece: they cut a window through it.
    const [wide, tall] = [end.max.x - end.min.x, top - low];
    gun.box('black', [0, (top + low) / 2 + tall * 0.05, z - 0.075], [wide + 0.003, tall * 0.42, 0.07], [0, 0, 0], 0.001).box('black', [0, (top + low) / 2, z + 0.004], [wide, tall, 0.012]);
    return;
  }
  const y = top - 0.02;
  gun.stick('steel', [0, y, 0.03], [0, y, z - 0.01], 0.007).stick('steel', [0, 0.01, 0.04], [0, low + 0.02, z - 0.01], 0.006).stick('steel', [0, y, z * 0.55], [0, low * 0.5 + 0.02, z * 0.72], 0.005);
  gun.box('black', [0, (top + low) / 2, z - 0.006], [0.03, top - low, 0.014], [0, 0, 0], 0.004);
}

function fit(gun: Gun, a: Anchors, mods: readonly string[]): Anchors {
  const out: Anchors = { ...a, muzzle: a.muzzle.clone(), left: a.left.clone(), sight: a.sight.clone() };
  const sight = mods.find((m) => modById(m)?.slot === 'sight');
  if (sight && gun.at) {
    gun.parts = gun.parts.filter((p) => !p.optic);
    const [y, z] = gun.at;
    if (sight === 'reddot') gun.redDot(y, z);
    else if (sight === 'holo') gun.holo(y, z);
    else gun.scope(y + 0.034, z + 0.05, z - 0.1, 0.015);
    out.sight.set(0, y + (sight === 'reddot' ? 0.03 : 0.034), a.sight.z);
  }
  out.muzzle.z = pivot(a) + (a.muzzle.z - pivot(a)) * stretch(mods);
  if (mods.includes('silencer')) {
    const { y, z } = out.muzzle;
    const [r, l] = a.stance === 'pistol' ? [0.0155, 0.13] : [0.0195, 0.18];
    gun.tube('black', y, z + 0.022, z + 0.006, r * 0.8).tube('black', y, z + 0.006, z - l, r);
    for (const t of [0.12, 0.88]) gun.tube('steel', y, z - l * t, z - l * t - 0.006, r * 1.04);
    out.muzzle.z = z - l - 0.005;
  }
  if (mods.includes('grip')) {
    const { y, z } = a.left;
    if (a.leftHold === 'fist') gun.box('accent', [0, y - 0.012, z], [0.034, 0.012, 0.04]).box('black', [0, y - 0.055, z + 0.004], [0.036, 0.018, 0.046], [0, 0, 0], 0.006);
    else {
      gun.box('black', [0, y - 0.004, z], [0.034, 0.018, 0.05]).put('black', cyl(0.0155, 0.018, 0.085, 14), [0, y - 0.052, z]).put('accent', cyl(0.0185, 0.0185, 0.007, 14), [0, y - 0.094, z]);
      out.left.set(0, y - 0.05, z);
      out.leftHold = 'fist';
    }
  }
  if (mods.includes('laser')) {
    const p = a.stance === 'pistol' ? v(0, a.muzzle.y - 0.046, a.muzzle.z * 0.62) : v(0.03, a.left.y + 0.036, a.left.z - 0.075);
    gun.box('black', [p.x, p.y, p.z], [0.02, 0.022, 0.06]).put('gloss', cyl(0.0055, 0.0055, 0.006, 10), [p.x, p.y, p.z - 0.031], [Math.PI / 2, 0, 0], '#ff3b30');
    out.laser = v(p.x, p.y, p.z - 0.035);
  }
  if (mods.includes('brake')) {
    const { y, z } = out.muzzle;
    gun.tube('steel', y, z + 0.062, z + 0.002, 0.019);
    for (const t of [0.014, 0.032, 0.05]) gun.box('black', [0, y, z + t], [0.044, 0.02, 0.009], [0, 0, 0], 0.001);
  }
  if (mods.includes('bipod')) {
    const { y, z } = a.left;
    gun.box('black', [0, y + 0.008, z - 0.06], [0.036, 0.018, 0.03]);
    for (const s of [-1, 1]) gun.stick('steel', [s * 0.016, y + 0.004, z - 0.06], [s * 0.05, y - 0.05, z - 0.19], 0.006).box('black', [s * 0.051, y - 0.052, z - 0.194], [0.016, 0.014, 0.022]);
  }
  if (mods.includes('padded') || mods.includes('skeleton')) butt(gun, mods.includes('skeleton'));
  dress(gun, a, mods);
  out.length = a.length + a.muzzle.z - out.muzzle.z;
  return out;
}

function geometryOf(id: string, mods: readonly string[] = []) {
  const key = mods.length ? `${id}+${mods.join('+')}` : id;
  let g = geometries.get(key);
  if (g) return g;
  const d = DESIGNS[LIKE[id] ?? id] ?? DESIGNS.pistol!;
  const gun = new Gun(d.color);
  const own = d.build(gun);
  const original = new Set(gun.parts);
  const anchors = fit(gun, own, mods);
  const bucket = (list: Gun['parts']): Merged => {
    const by = new Map<string, Chunk[]>();
    for (const p of list) by.set(group(p.role), [...(by.get(group(p.role)) ?? []), p.chunk]);
    return [...by].map(([k, chunks]) => [k, mergeChunks(chunks)]);
  };
  const k = stretch(mods);
  if (k !== 1) for (const p of gun.parts) {
    // What has just been added is already in its place.
    if (!original.has(p)) continue;
    const geo = p.chunk.geo.clone();
    if (p.chunk.matrix) geo.applyMatrix4(p.chunk.matrix);
    geo.computeBoundingBox();
    // Magazines stay as they are, but the barrels of a break-action are what swings open.
    if (p.mag && geo.boundingBox!.min.z > own.muzzle.z + 0.03) continue;
    bend(geo, 'Z', (z) => (z < pivot(own) ? pivot(own) + (z - pivot(own)) * k : z));
    p.chunk = { ...p.chunk, geo, matrix: undefined };
  }
  const mag = bucket(gun.parts.filter((p) => p.mag));
  if (mods.includes('extended') || mods.includes('quick')) {
    const box = new Box3();
    for (const [, geo] of mag) {
      geo.computeBoundingBox();
      box.union(geo.boundingBox!);
    }
    if (mods.includes('extended')) {
      const top = Math.min(box.max.y, 0);
      for (const [, geo] of mag) {
        bend(geo, 'Y', (y) => (y < top ? top + (y - top) * 1.45 : y));
        geo.boundingBox = null;
      }
    } else {
      // A strap to pull from.
      const strap = new Gun(d.color);
      const [w, h, l] = [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z];
      strap.box('accent', [0, box.min.y - 0.004, (box.min.z + box.max.z) / 2 - (h > 0.12 ? l * 0.15 : 0)], [Math.min(w, 0.04) + 0.004, 0.02, Math.min(l * 0.6, 0.04)]);
      mag.push(...bucket(strap.parts));
    }
  }
  g = { body: bucket(gun.parts.filter((p) => !p.mag)), mag, anchors, far: new Map() };
  geometries.set(key, g);
  return g;
}

/** A weapon (or projectile) ready to be added to a scene, with its attachments. `paint` replaces its own colour. */
export function buildWeapon(id: string, paint: Paint | null = null, mods: readonly string[] = []): WeaponModel {
  const g = geometryOf(id, mods);
  const base = new Color((DESIGNS[LIKE[id] ?? id] ?? DESIGNS.pistol!).color);
  const material = (k: string): Material => {
    if (k !== 'paint') return sharedMaterial(k as 'metal' | 'plain' | 'gloss');
    // The own colour is in the vertices; divide it out under a paint job.
    return paint ? paintMaterial(paint, { divide: base }) : sharedMaterial('coat');
  };
  const make = (list: Merged) => {
    const o = new Group();
    for (const [k, geo] of list) {
      const m = new Mesh(geo, material(k));
      m.castShadow = true;
      m.userData.keepResources = true;
      o.add(m);
    }
    return o;
  };
  const far = () => {
    // A paint job, only by its main colour.
    const main = paint?.colors[0] ?? '';
    let geo = g.far.get(main);
    if (!geo) {
      const over = main ? new Color(main) : base;
      const color = new Color(over.r / Math.max(base.r, 0.01), over.g / Math.max(base.g, 0.01), over.b / Math.max(base.b, 0.01));
      const all = mergeChunks([...g.body, ...g.mag].map(([k, geo]) => ({ geo, color: k === 'paint' ? color : undefined })));
      g.far.set(main, (geo = thin(all, 0.02)));
      all.dispose();
    }
    const m = new Mesh(geo, sharedMaterial('plain'));
    m.castShadow = true;
    m.userData.keepResources = true;
    return m;
  };
  const group = make(g.body);
  const mag = make(g.mag);
  group.add(mag);
  group.name = id;
  return { group, mag, anchors: g.anchors, far };
}

export const weaponAnchors = (id: string, mods: readonly string[] = []): Anchors => geometryOf(id, mods).anchors;
const FLYING: Record<string, string> = { 'tank-cannon': 'shell', 'rocket-launcher': 'rocket', 'missile-launcher': 'missile', 'grenade-launcher': 'shell', flash: 'flash', sticky: 'sticky', storm: 'ember', spit: 'spit', rock: 'rock', feather: 'feather', flask: 'flask', sumidero: 'void', gallinero: 'hen', discoteca: 'disco', 'turret-rocket': 'missile', tirachinas: 'dart', enjambre: 'dart', traca: 'firework', petardo: 'banger', wasp: 'wasp', bumeran: 'boomerang', alcion: 'missile', ariete: 'rocket', smoke: 'flash' };
/** Model that flies when a launcher fires or somebody throws something. */
export const projectileModel = (weapon: string) => FLYING[weapon] ?? 'grenade';

/** Combat knife for the left hand, in hand space: held in the fist, blade towards the thumb. */
export function buildKnife(): Group {
  const tint = (c: string) => new Color(c);
  const blade = new Shape([new Vector2(0, -0.013), new Vector2(0.12, -0.013), new Vector2(0.165, 0.006), new Vector2(0.13, 0.013), new Vector2(0, 0.013)]);
  const chunks: Chunk[] = [
    { geo: metricUVs(new ExtrudeGeometry(blade, { depth: 0.002, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.001, bevelSegments: 1 }), [1, 1]), matrix: place({ at: [0.062, 0, -0.001] }), color: tint('#c3cad0') },
    { geo: rbox(0.01, 0.05, 0.02, 0.003), matrix: place({ at: [0.057, 0, 0] }), color: tint(COLORS.steel) },
    { geo: rbox(0.115, 0.027, 0.022, 0.008), matrix: place({ at: [0, 0, 0] }), color: tint(COLORS.black) },
  ];
  const g = new Group();
  const m = new Mesh(mergeChunks(chunks), sharedMaterial('metal'));
  m.castShadow = true;
  g.add(m);
  chunks.forEach((c) => c.geo.dispose());
  return g;
}
