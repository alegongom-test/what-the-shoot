import { ACTS, foeById, WALL, type FoeAct, type FoeKind, type Wall } from '@wts/sim';
import { BoxGeometry, type BufferGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Euler, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, Quaternion, SphereGeometry, Vector3 } from 'three';
import { RIG } from './body';
import { Character, CLOAK, type Pose } from './character';
import { type Chunk, mergeChunks } from './merge';
import { reach } from './rig';
import { PIECE_KINDS, PIECES, kindOf, type CharacterSkin, type Paint, type PieceKind } from './skin';

/** How the undead look and move. They wear the same pieces as anybody else, in worse condition. */
const paint = (pattern: Paint['pattern'], colors: Paint['colors'], scale = 1, finish: Paint['finish'] = 'matte'): Paint => ({ pattern, colors, scale, finish });
const plain = (c: string, finish: Paint['finish'] = 'matte') => paint('solid', [c, c, c, c], 1, finish);
/** Cloth with old stains. */
const worn = (c: string, dark: string, stain = '#4a1a15') => paint('urban', [c, dark, stain, c], 1.6);

interface Look {
  tone: string;
  top: Paint;
  legs: Paint;
  hair?: string;
  feet?: string;
  gear?: Paint;
  models?: Partial<Record<PieceKind, string>>;
}
const RAGS: Partial<Record<PieceKind, string>> = { headgear: 'none', torso: 'shirt', back: 'none', hips: 'belt', arm: 'short', forearm: 'bare', hand: 'bare', thigh: 'trousers', shin: 'trousers', foot: 'trainer' };
const LOOKS: Record<Exclude<FoeKind, 'egg'>, Look[]> = {
  walker: [
    { tone: '#8f9a7c', top: worn('#6d7480', '#4a505a'), legs: plain('#3d4048') },
    { tone: '#9aa08c', top: worn('#a59a84', '#7d735f'), legs: plain('#4a3f35'), hair: '#8c8c8c', models: { torso: 'jacket', arm: 'sleeve' } },
    { tone: '#7f8f78', top: worn('#7a4a3f', '#553029'), legs: worn('#4e5a68', '#39434e'), hair: '#1d1713', models: { shin: 'shorts' } },
  ],
  runner: [
    { tone: '#a58f86', top: worn('#a83a2c', '#6e2219', '#2e0f0c'), legs: plain('#26282d'), models: { shin: 'shorts' } },
    { tone: '#9d8a80', top: worn('#c9852e', '#8b5417', '#3c1410'), legs: plain('#2c2a33'), models: { shin: 'shorts' } },
  ],
  spitter: [{ tone: '#8fb04c', top: worn('#5b6b34', '#3d4a22', '#a9c94a'), legs: plain('#34392a'), hair: '#4f6424', models: { torso: 'jacket', arm: 'sleeve' } }],
  armored: [
    {
      tone: '#8a9384', top: worn('#3a4048', '#2a2f36'), legs: plain('#2d3138'), gear: paint('carbon', ['#59626d', '#6d7783', '#3f464f', '#3f464f'], 1, 'metal'), feet: '#1c1e20',
      models: { headgear: 'helmet', torso: 'armor', hips: 'plates', arm: 'pad', forearm: 'bracer', thigh: 'plate', shin: 'greave', foot: 'boot', hand: 'glove' },
    },
  ],
  bloater: [{ tone: '#a877a0', top: worn('#7a6a82', '#574a5e', '#5c1d4a'), legs: plain('#3a3340'), hair: '#4a3350' }],
  leaper: [{ tone: '#86a59a', top: worn('#3f6b5c', '#29483e', '#1d2f2a'), legs: plain('#2b3a3a'), hair: '#20302c', models: { shin: 'shorts', foot: 'bare' } }],
  climber: [{ tone: '#a39bb4', top: worn('#4f4a63', '#363247', '#241d33'), legs: plain('#2a2733'), hair: '#15121d', models: { torso: 'shirt', arm: 'short', shin: 'shorts', foot: 'bare' } }],
  // Patches sewn over a body that's about to burst its seams; the ones inside are cut from the same cloth.
  stuffed: [{ tone: '#b59a86', top: paint('urban', ['#b06a3a', '#7d4526', '#d9b98a', '#b06a3a'], 1.6), legs: worn('#6b5a3c', '#4c3f29'), hair: '#5a3a22', models: { torso: 'jacket', arm: 'sleeve' } }],
  mini: [{ tone: '#c9ab94', top: paint('urban', ['#c97a42', '#8f5230', '#e6cba0', '#c97a42'], 1.6), legs: plain('#6b5a3c'), hair: '#6b4528', models: { foot: 'bare' } }],
  chameleon: [{ tone: '#5f9f8a', top: worn('#2f7f8f', '#4a3f8a', '#8fb84a'), legs: worn('#3d6f8a', '#2f4a6b', '#5a8f5a'), hair: '#3f8f6f', models: { torso: 'shirt', arm: 'short', shin: 'shorts', foot: 'bare' } }],
  butcher: [{ tone: '#a98a7c', top: worn('#5c2a24', '#3f1b17', '#2a0e0b'), legs: plain('#2e2a2a'), hair: '#1d1713', feet: '#1c1614', models: { head: 'skull', foot: 'boot', hand: 'glove', arm: 'short' } }],
  matron: [{ tone: '#c3bfae', top: worn('#7f6a74', '#5d4a54', '#8f3140'), legs: worn('#6a5862', '#4c3e46'), hair: '#d9d5c6', models: { torso: 'jacket', arm: 'sleeve' } }],
  colossus: [{ tone: '#7c7f86', top: worn('#5f6369', '#474a50', '#33353a'), legs: plain('#3c3e44'), hair: '#4a4d53', gear: plain('#55585e'), models: { torso: 'armor', arm: 'pad', forearm: 'bracer', foot: 'boot' } }],
  harpy: [{ tone: '#b7a3a8', top: worn('#4a3b52', '#33283a', '#1f1724'), legs: plain('#3a3040'), hair: '#1a1420', models: { torso: 'shirt', arm: 'short', shin: 'shorts', foot: 'bare' } }],
  blight: [{ tone: '#93a85a', top: worn('#5a5a32', '#3c3d22', '#8fc23a'), legs: worn('#4a4630', '#33311f'), hair: '#3d4a1c', feet: '#23241a', models: { torso: 'jacket', arm: 'sleeve', hand: 'glove', foot: 'boot' } }],
  chimera: [{ tone: '#b08a6a', top: worn('#6b4a34', '#4a3323', '#2c1d14'), legs: plain('#33261d'), hair: '#5a3018', models: { torso: 'shirt', arm: 'short', forearm: 'bracer', shin: 'shorts', foot: 'bare' } }],
  cinder: [{ tone: '#b0563a', top: worn('#7a2a16', '#4f1a0d', '#ff7a1f'), legs: plain('#33201a'), hair: '#ff8a2e', models: { torso: 'shirt', arm: 'short', forearm: 'bracer', shin: 'shorts', foot: 'bare' } }],
  venom: [{ tone: '#6f9a4a', top: worn('#35602c', '#23421e', '#9be04a'), legs: plain('#1f2c1c'), hair: '#a6e04a', models: { torso: 'shirt', arm: 'short', forearm: 'bracer', shin: 'shorts', foot: 'bare' } }],
  jolt: [{ tone: '#7f93b8', top: worn('#2f4470', '#203050', '#8fe8ff'), legs: plain('#1c2536'), hair: '#bff2ff', models: { torso: 'shirt', arm: 'short', forearm: 'bracer', shin: 'shorts', foot: 'bare' } }],
};
/** How wide they are, compared with their height. */
const WIDTH: Partial<Record<FoeKind, number>> = { stuffed: 1.24, mini: 1.2, chameleon: 0.9, bloater: 1.14, butcher: 1.16, colossus: 1.22, runner: 0.94, blight: 1.2, chimera: 1.1, harpy: 0.92, leaper: 0.88, climber: 0.86 };
const EYES: Record<FoeKind, string> = { stuffed: '#ffd08a', mini: '#ffe6a8', chameleon: '#ffe23a', walker: '#ffe08a', runner: '#ff6a4a', spitter: '#c8ff4a', armored: '#ffb347', bloater: '#ff8ae0', egg: '#fff', leaper: '#4affc0', climber: '#b48aff', butcher: '#ff3a2a', matron: '#e0b3ff', colossus: '#6ad6ff', harpy: '#ff5ad0', blight: '#d6ff3a', chimera: '#ffc83a', cinder: '#ffb03a', venom: '#c8ff5a', jolt: '#d8f8ff' };

export function foeSkin(kind: Exclude<FoeKind, 'egg'>, n = 0): CharacterSkin {
  const l = LOOKS[kind][n % LOOKS[kind].length]!;
  const gear = l.gear ?? l.top;
  const by: Record<PieceKind, Paint> = {
    head: plain(l.hair ?? '#3a2a1e'), headgear: gear, torso: l.gear ?? l.top, back: gear, hips: l.gear ?? plain('#2a2622'),
    arm: l.top, forearm: l.gear ?? l.top, hand: plain('#26211f'), thigh: l.legs, shin: l.gear ?? l.legs, foot: plain(l.feet ?? '#37322e'),
  };
  const models = { ...RAGS, ...l.models };
  const pieces = Object.fromEntries(PIECES.map((p) => {
    const k = kindOf(p);
    return [p, { ...structuredClone(by[k]), model: models[k] ?? Object.keys(PIECE_KINDS[k].models)[0]! }];
  })) as CharacterSkin['pieces'];
  return { name: kind, skinTone: l.tone, pieces, weapon: null };
}

// ---------- what they carry on top ----------
const FLESH = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
const place = (x: number, y: number, z: number, r: [number, number, number] = [0, 0, 0], s: [number, number, number] = [1, 1, 1]) =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(...r)), new Vector3(...s));
const chunk = (geo: BufferGeometry, color: string, at: Matrix4): Chunk => ({ geo, matrix: at, color: new Color(color) });
const ball = (r: number) => new SphereGeometry(r, 14, 10);
const rock = (r: number) => new DodecahedronGeometry(r, 0);

type On = 'head' | 'chest' | 'hips' | 'handR' | 'handL' | 'armL' | 'armR';
/** A head to one side of the real one, and what grows on the back of the neck. */
const snout = (s: number, c: string, glow: string) => [
  chunk(ball(0.1), c, place(s * 0.21, 0.46, 0.05, [0, s * 0.35, 0], [0.9, 1.05, 1])), chunk(new BoxGeometry(0.09, 0.07, 0.12), c, place(s * 0.24, 0.42, 0.14, [0.1, s * 0.35, 0])),
  ...[-1, 1].map((e) => chunk(ball(0.016), glow, place(s * 0.24 + e * 0.035, 0.485, 0.137))), ...[-1, 1].map((e) => chunk(new ConeGeometry(0.02, 0.12, 6), '#e6dcc4', place(s * 0.21 + e * 0.06, 0.57, 0, [-0.5, 0, -e * 0.4]))),
];
const mane = (c: string, d: string) => [0, 1, 2, 3, 4, 5, 6].map((i) => chunk(new ConeGeometry(0.045, 0.24, 6), i % 2 ? c : d, place(Math.sin((i - 3) * 0.5) * 0.12, 0.14 + Math.cos((i - 3) * 0.5) * 0.08, -0.07, [-0.9, 0, -(i - 3) * 0.45])));
const horns = () => [-1, 1].map((s) => chunk(new ConeGeometry(0.03, 0.2, 7), '#e6dcc4', place(s * 0.08, 0.25, 0, [-0.35, 0, -s * 0.5])));
const claws = () => [-0.03, 0, 0.03].map((x) => chunk(new ConeGeometry(0.013, 0.15, 6), '#efe9da', place(x, -0.17, 0.035, [Math.PI - 0.3, 0, 0])));
/** One of the copies: the same beast with one head and its own colour. */
const kin = (c: string, d: string) => () => ({ head: [...mane(c, d), ...horns()], handR: claws(), handL: claws(), chest: [0.34, 0.2, 0.06].map((y, i) => chunk(new ConeGeometry(0.04, 0.2 - i * 0.03, 6), c, place(0, y, -0.18, [-1.3, 0, 0]))) });

const EXTRAS: Partial<Record<FoeKind, () => Partial<Record<On, Chunk[]>>>> = {
  bloater: () => ({
    chest: [
      chunk(ball(0.25), '#a4709c', place(0, 0.1, 0.1, [0, 0, 0], [1.05, 1.1, 0.95])),
      ...[[0.12, 0.24, 0.28, 0.06], [-0.13, 0.12, 0.3, 0.075], [0.05, -0.02, 0.32, 0.05], [-0.04, 0.27, 0.3, 0.04], [0.17, 0.06, 0.24, 0.05]].map(([x, y, z, r]) => chunk(ball(r!), '#ff9ad5', place(x!, y!, z!))),
    ],
  }),
  // A belly with seams, and somebody's hands coming out of them.
  stuffed: () => ({
    chest: [
      chunk(ball(0.27), '#c9a07a', place(0, 0.06, 0.08, [0, 0, 0], [1.1, 1.1, 0.95])),
      ...[-2, -1, 0, 1, 2].map((i) => chunk(new BoxGeometry(0.09, 0.014, 0.012), '#3a241a', place(0, 0.06 + i * 0.075, 0.342 - Math.abs(i) * 0.022, [i * -0.25, 0, i % 2 ? 0.25 : -0.25]))),
      chunk(new BoxGeometry(0.014, 0.4, 0.012), '#5c1d16', place(0, 0.06, 0.332)),
      ...[[0.16, 0.13, 1], [-0.17, 0.0, -1]].flatMap(([x, y, s]) => [chunk(ball(0.045), '#d9bfa6', place(x!, y!, 0.3)), ...[-1, 0, 1].map((k) => chunk(new CylinderGeometry(0.009, 0.011, 0.075, 6), '#d9bfa6', place(x! + k * 0.024, y! + 0.03, 0.335, [0.9, 0, -k * 0.35 - s! * 0.2])))]),
    ],
    hips: [chunk(ball(0.2), '#8a6a4c', place(0, 0, 0.06, [0, 0, 0], [1.15, 0.8, 1]))],
  }),
  mini: () => ({ chest: [chunk(ball(0.2), '#d9b48c', place(0, 0.06, 0.07, [0, 0, 0], [1.05, 1, 0.9]))], head: [-1, 1].map((s) => chunk(ball(0.05), '#d9b48c', place(s * 0.1, 0.13, 0.02))) }),
  // Eyes that stick out, a casque and a curled tail.
  chameleon: () => ({
    head: [
      ...[-1, 1].flatMap((s) => [chunk(ball(0.048), '#7fc49a', place(s * 0.085, 0.17, 0.06)), chunk(ball(0.024), '#ffe23a', place(s * 0.112, 0.175, 0.09)), chunk(ball(0.011), '#14100c', place(s * 0.122, 0.176, 0.109))]),
      chunk(new ConeGeometry(0.09, 0.2, 5), '#3f8f6f', place(0, 0.26, -0.07, [-0.55, 0, 0], [0.7, 1, 1.2])),
    ],
    chest: [0.36, 0.26, 0.16, 0.06].map((y, i) => chunk(new ConeGeometry(0.028, 0.11, 5), i % 2 ? '#8fd45a' : '#3fb0a8', place(0, y, -0.17, [-1.3, 0, 0]))),
    hips: Array.from({ length: 15 }, (_, i) => {
      // Straight back first, and then round and round.
      const a = Math.max(0, i - 4) * 0.62;
      const r = 0.12 - i * 0.004;
      return chunk(ball(0.05 - i * 0.0022), i % 3 ? '#4fa58c' : '#8fb84a', i < 5 ? place(0, -0.02 - i * 0.01, -0.14 - i * 0.055) : place(0, -0.06 + r - Math.cos(a) * r, -0.36 - Math.sin(a) * r));
    }),
  }),
  spitter: () => ({ head: [chunk(ball(0.075), '#c4ea52', place(0, 0.02, 0.06, [0, 0, 0], [1.2, 0.8, 1]))] }),
  // Springs for calves, and claws.
  leaper: () => ({
    chest: [0.32, 0.18, 0.04].map((y) => chunk(new ConeGeometry(0.04, 0.17, 6), '#cfe0c8', place(0, y, -0.2, [-1.9, 0, 0]))),
    handR: [-0.03, 0, 0.03].map((x) => chunk(new ConeGeometry(0.011, 0.14, 6), '#e4e2cf', place(x, -0.17, 0.03, [Math.PI, 0, 0]))),
    armL: [chunk(new ConeGeometry(0.03, 0.13, 6), '#cfe0c8', place(0.05, -0.24, -0.03, [0, 0, -2]))],
    armR: [chunk(new ConeGeometry(0.03, 0.13, 6), '#cfe0c8', place(-0.05, -0.24, -0.03, [0, 0, 2]))],
  }),
  // Hooks for hands, and a crest of bones down its back.
  climber: () => ({
    chest: [0.36, 0.24, 0.12, 0].map((y, i) => chunk(new ConeGeometry(0.03, 0.12 - i * 0.015, 6), '#d9d2e6', place(0, y, -0.17, [-1.2, 0, 0]))),
    armL: [chunk(new ConeGeometry(0.022, 0.12, 6), '#d9d2e6', place(0.04, -0.25, -0.05, [-2, 0, 0]))],
    armR: [chunk(new ConeGeometry(0.022, 0.12, 6), '#d9d2e6', place(-0.04, -0.25, -0.05, [-2, 0, 0]))],
    handR: [-0.03, 0, 0.03].map((x) => chunk(new ConeGeometry(0.012, 0.2, 6), '#efe9da', place(x, -0.19, 0.045, [Math.PI - 0.45, 0, 0]))),
    handL: [-0.03, 0, 0.03].map((x) => chunk(new ConeGeometry(0.012, 0.2, 6), '#efe9da', place(x, -0.19, 0.045, [Math.PI - 0.45, 0, 0]))),
  }),
  butcher: () => ({
    chest: [chunk(new BoxGeometry(0.34, 0.4, 0.02), '#c9bfae', place(0, 0.14, 0.17)), chunk(new BoxGeometry(0.16, 0.2, 0.012), '#7a1d16', place(0.05, 0.1, 0.184, [0, 0, 0.3]))],
    hips: [chunk(new BoxGeometry(0.36, 0.42, 0.02), '#c9bfae', place(0, -0.16, 0.17)), chunk(new BoxGeometry(0.12, 0.26, 0.012), '#8a231a', place(-0.07, -0.18, 0.184, [0, 0, -0.2]))],
    handR: [chunk(new CylinderGeometry(0.017, 0.017, 0.2, 8), '#4a3222', place(0, -0.076, 0.06, [Math.PI / 2, 0, 0])), chunk(new BoxGeometry(0.012, 0.17, 0.3), '#aab2b8', place(0, -0.11, 0.3)), chunk(new BoxGeometry(0.014, 0.05, 0.26), '#7a1d16', place(0, -0.185, 0.3))],
  }),
  matron: () => ({
    chest: [[0, 0.3, 0.15], [0.14, 0.18, 0.13], [-0.14, 0.17, 0.14], [0.05, 0.03, 0.15], [-0.09, 0, 0.11], [0.15, 0.36, 0.08], [-0.13, 0.36, 0.09]].map(([x, y, r]) => chunk(ball(r!), '#d8c7a4', place(x!, y!, -0.2, [0, 0, 0], [1, 1.15, 0.9]))),
    head: [chunk(ball(0.12), '#d9d5c6', place(0, 0.14, -0.05)), chunk(new BoxGeometry(0.2, 0.34, 0.06), '#d9d5c6', place(0, 0, -0.1, [0.12, 0, 0]))],
  }),
  colossus: () => ({
    chest: [chunk(rock(0.19), '#6d7178', place(0.24, 0.42, -0.02)), chunk(rock(0.2), '#62666d', place(-0.24, 0.42, -0.02)), chunk(rock(0.21), '#5a5e65', place(0, 0.26, -0.2)), chunk(rock(0.05), '#6ad6ff', place(0, 0.24, 0.17))],
    armL: [chunk(rock(0.1), '#62666d', place(0.03, -0.2, 0))],
    armR: [chunk(rock(0.1), '#6d7178', place(-0.03, -0.2, 0))],
    head: [chunk(rock(0.12), '#5a5e65', place(0, 0.17, -0.02))],
  }),
  // (Its wings move: see WING.)
  harpy: () => ({
    head: [...[-2, -1, 0, 1, 2].map((i) => chunk(new ConeGeometry(0.028, 0.24, 5), i % 2 ? '#7a4f8f' : '#2a1f33', place(i * 0.035, 0.24, -0.06, [-0.6, 0, -i * 0.22]))), chunk(new ConeGeometry(0.03, 0.1, 6), '#e0b04a', place(0, 0.105, 0.125, [1.9, 0, 0]))],
    handR: claws(),
    handL: claws(),
    hips: [-1, 0, 1].map((i) => chunk(new BoxGeometry(0.08, 0.36, 0.012), i ? '#3a2b45' : '#5a3f6b', place(i * 0.07, -0.1, -0.16, [0.5, 0, i * 0.2]))),
  }),
  blight: () => ({
    chest: [
      chunk(ball(0.24), '#7f9440', place(0, 0.2, -0.13, [0, 0, 0], [1.15, 1.2, 0.9])),
      ...[[0.12, 0.36, -0.3, 0.07], [-0.12, 0.3, -0.32, 0.085], [0.04, 0.16, -0.35, 0.075], [-0.16, 0.12, -0.27, 0.055], [0.18, 0.18, -0.27, 0.06], [0.15, 0.24, 0.16, 0.045], [-0.1, 0.06, 0.18, 0.05]].map(([x, y, z, r]) => chunk(ball(r!), '#cdf04a', place(x!, y!, z!))),
    ],
    // Flasks on its belt.
    hips: [-1, 0, 1].flatMap((i) => [chunk(ball(0.05), '#b6ec3a', place(i * 0.13, -0.06, 0.18)), chunk(new CylinderGeometry(0.017, 0.017, 0.06, 8), '#dfe8e0', place(i * 0.13, 0.005, 0.18))]),
    head: [chunk(ball(0.055), '#b6ec3a', place(0.05, 0.1, 0.09)), chunk(ball(0.04), '#b6ec3a', place(-0.055, 0.06, 0.09))],
    handR: [chunk(ball(0.06), '#b6ec3a', place(0, -0.13, 0.05)), chunk(new CylinderGeometry(0.02, 0.02, 0.07, 8), '#dfe8e0', place(0, -0.065, 0.05))],
  }),
  chimera: () => ({ chest: [...snout(1, '#8f4a30', '#ff7a1f'), ...snout(-1, '#5f8a44', '#b8ff4a'), ...[0.3, 0.16].map((y) => chunk(new ConeGeometry(0.045, 0.2, 6), '#5a3018', place(0, y, -0.18, [-1.3, 0, 0])))], head: [...mane('#8a4a22', '#5a3018'), ...horns()], handR: claws(), handL: claws() }),
  cinder: kin('#ff8a2e', '#ffd25a'),
  venom: kin('#8fd43a', '#d6ff6a'),
  jolt: kin('#6fd0ff', '#e8fbff'),
};
const extras = new Map<FoeKind, Partial<Record<On, BufferGeometry>>>();
function extrasOf(kind: FoeKind) {
  let x = extras.get(kind);
  if (!x) {
    x = Object.fromEntries(Object.entries(EXTRAS[kind]?.() ?? {}).map(([k, list]) => [k, mergeChunks(list)]));
    extras.set(kind, x);
  }
  return x;
}

/** One wing, from the shoulder outwards (+x): the bone and its feathers. */
const WING = () => [
  chunk(new BoxGeometry(0.5, 0.045, 0.045), '#5a3f6b', place(0.24, 0.06, 0, [0, 0, 0.28])), chunk(new BoxGeometry(0.5, 0.035, 0.035), '#5a3f6b', place(0.7, 0.06, 0, [0, 0, -0.28])),
  ...Array.from({ length: 9 }, (_, i) => {
    const l = 0.42 + Math.sin((i / 8) * 2.4) * 0.3;
    return chunk(new BoxGeometry(0.105, l, 0.012), i % 3 === 0 ? '#6f4a86' : i % 2 ? '#33283a' : '#45344f', place(0.1 + i * 0.1, 0.06 + Math.sin((i / 8) * Math.PI) * 0.09 - l / 2, -0.01 - (i % 2) * 0.012, [0, 0, 0.05 + i * 0.055]));
  }),
];
let wing: BufferGeometry | null = null;

/** They cover the ones of the face (see `eyes` in body.ts). */
const EYE = new SphereGeometry(0.0155, 8, 6).scale(1.1, 0.8, 0.7);
const EYE_MATERIALS = new Map<FoeKind, MeshBasicMaterial>();
const EGG = { shell: new MeshStandardMaterial({ color: '#a8875a', roughness: 0.4, emissive: '#7a3a12', emissiveIntensity: 0.25 }), geo: new SphereGeometry(0.3, 20, 16).scale(1, 1.35, 1) };
const VEINS = { geo: mergeChunks([0, 1, 2, 3, 4].map((i) => chunk(ball(0.1), '#9c4a3a', place(Math.cos(i * 2.5) * 0.25, 0.16 + (i % 3) * 0.17, Math.sin(i * 2.5) * 0.25, [0, i, 0], [0.7, 1, 0.7])))) };

const ICE = new MeshStandardMaterial({ color: '#a8e2ff', emissive: '#2f7fb0', emissiveIntensity: 0.35, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88 });
const COLD = new MeshStandardMaterial({ color: '#8fb8cc', roughness: 0.5 });
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const hold = new Vector3();
const pole = new Vector3();

/** One of the undead on screen. */
export class Undead extends Character {
  private act: FoeAct = 'walk';
  /** How far into it, 0…1. */
  private far01 = 0;
  private lit: Object3D[] = [];
  /** What's on top of the body (see EXTRAS): it changes colour along with it. */
  private added: Mesh[] = [];
  private wings: Group[] = [];
  private beat = 0;
  private egg: Group | null = null;
  private clock = Math.random() * 20;
  private limp = Math.random() - 0.5;

  constructor(readonly kind: FoeKind, n = 0) {
    super(foeSkin(kind === 'egg' ? 'walker' : kind, n), { shared: `${kind === 'egg' ? 'walker' : kind}${n % (LOOKS[kind === 'egg' ? 'walker' : kind].length)}` });
    const { size } = foeById(kind);
    const w = size * (WIDTH[kind] ?? 1);
    if (kind === 'egg') {
      this.egg = new Group();
      const shell = new Mesh(EGG.geo, EGG.shell);
      shell.position.y = 0.4;
      const veins = new Mesh(VEINS.geo, FLESH);
      for (const o of [shell, veins]) {
        o.castShadow = true;
        this.egg.add(o);
      }
      this.object.add(this.egg);
      this.rig.root.visible = false;
      return;
    }
    this.object.scale.copy(this.full.set(w, size, w));
    let eye = EYE_MATERIALS.get(kind);
    if (!eye) EYE_MATERIALS.set(kind, (eye = new MeshBasicMaterial({ color: EYES[kind] })));
    for (const s of [1, -1]) {
      const o = new Mesh(EYE, eye);
      o.position.set(s * 0.031, 0.159, LOOKS[kind][0]!.models?.head === 'skull' ? 0.106 : 0.0925);
      this.rig.bones.head.add(o);
      this.lit.push(o);
    }
    for (const [k, geo] of Object.entries(extrasOf(kind))) {
      const o = new Mesh(geo, FLESH);
      o.castShadow = true;
      this.rig.bones[k as On].add(o);
      this.added.push(o);
    }
    if (!foeById(kind).flies) return;
    wing ??= mergeChunks(WING());
    for (const s of [1, -1]) {
      const joint = new Group();
      joint.position.set(s * 0.1, 0.34, -0.15);
      const o = new Mesh(wing, FLESH);
      o.scale.x = s;
      o.castShadow = true;
      joint.add(o);
      this.rig.bones.chest.add(joint);
      this.wings.push(joint);
      this.added.push(o);
    }
  }

  /** What it's doing and for how long, in seconds. */
  doing(act: FoeAct, t: number) {
    this.act = act;
    this.far01 = clamp(t / ACTS[act]);
  }
  private dancing = false;
  private lifted = 0;
  /** What the crazy weapons do to them. */
  mad(s: { frozen: boolean; cold: boolean; dance: boolean; float: boolean; veiled?: boolean }) {
    if (this.egg) return;
    const look = s.frozen ? ICE : s.veiled ? CLOAK : s.cold ? COLD : null;
    this.veiled = !!s.veiled;
    this.wear(look);
    for (const o of this.added) o.material = look ?? FLESH;
    this.dancing = s.dance;
    this.lifted = s.float ? 1 : 0;
    this.stiff = s.frozen;
  }
  private stiff = false;
  private veiled = false;
  private full = new Vector3(1, 1, 1);
  private small = 1;
  /** How tall it is next to its usual self. */
  tall(k: number, dt: number) {
    if (this.egg || Math.abs(k - this.small) < 1e-3) return;
    this.small += (k - this.small) * (1 - Math.exp(-dt * 9));
    this.object.scale.copy(this.full).multiplyScalar(this.small);
  }
  private hang = 0;
  override setHidden(on: boolean) {
    if (this.egg) this.egg.visible = !on;
    else super.setHidden(on);
  }
  override setFar(on: boolean) {
    if (this.egg) return;
    super.setFar(on);
  }
  override update(dt: number, p: Pose) {
    this.clock += dt;
    if (this.egg) {
      this.object.position.set(p.x, p.y, p.z);
      // It beats; broken, it goes flat.
      const b = 1 + Math.sin(this.clock * 5) * 0.03;
      const k = this.dead ? 0.25 : b;
      this.egg.scale.set(2 - k * 1.0, this.egg.scale.y + (k - this.egg.scale.y) * (1 - Math.exp(-dt * 14)), 2 - k * 1.0);
      return;
    }
    // Turned into ice: nothing moves until it breaks.
    if (this.stiff && !this.dead) {
      this.object.position.set(p.x, p.y, p.z);
      return;
    }
    const up = this.wings.length > 0 && !this.dead && this.act !== 'stunned';
    super.update(dt, up ? { ...p, grounded: false } : p);
    if (this.wings.length) this.flap(dt, up);
    this.hang += ((this.dead ? 0 : this.lifted) - this.hang) * (1 - Math.exp(-dt * 8));
    if (this.hang > 0.02) {
      this.object.rotateX(Math.sin(this.clock * 2.1) * 0.5 * this.hang);
      this.object.rotateZ(Math.sin(this.clock * 1.6 + 1) * 0.6 * this.hang);
    }
  }

  /** Wide and beating in the air, swept back when it dives, hanging down on the floor. */
  private flap(dt: number, up: boolean) {
    const dive = this.act === 'dive' && this.far01 > 0.25;
    this.beat += dt * (this.act === 'dive' ? 15 : 9);
    const [lift, back] = !up ? [-0.75, 0.7] : dive ? [0.5, 1.05] : [0.12 + Math.sin(this.beat) * 0.6, 0.2 + Math.cos(this.beat) * 0.18];
    const k = 1 - Math.exp(-dt * 18);
    this.wings.forEach((w, i) => {
      const s = i ? -1 : 1;
      w.rotation.z += (s * lift - w.rotation.z) * k;
      w.rotation.y += (s * back - w.rotation.y) * k;
    });
  }

  /** Both arms at a place in front of the chest, mirrored. `apart`: how far from each other. */
  private arms(x: number, y: number, z: number, wild = 0.05) {
    const { bones } = this.rig;
    for (const s of [1, -1] as const) {
      const w = this.clock * 2.3 + s * 1.4;
      hold.set(s * x + Math.sin(w) * wild, y + Math.sin(w * 1.3 + 1) * wild + s * this.limp * wild * 2, z + Math.cos(w * 0.9) * wild);
      reach(s === 1 ? bones.armL : bones.armR, s === 1 ? bones.forearmL : bones.forearmR, hold, RIG.arm, RIG.forearm, pole.set(s * 0.6, -1, -0.3), -1);
      (s === 1 ? bones.handL : bones.handR).quaternion.identity();
    }
  }
  protected override aim(_p: Pose, _lean: number, run: number) {
    const { bones } = this.rig;
    const { chest, head } = bones;
    const k = this.far01;
    const sway = Math.sin(this.clock * 1.9);
    // Hunched and lopsided.
    chest.rotation.x += this.kind === 'runner' ? 0.28 * run : 0.14;
    chest.rotation.z = this.limp * 0.16 + sway * 0.05;
    head.rotation.z = this.limp * 0.5 + Math.sin(this.clock * 1.3) * 0.08;
    head.rotation.x -= 0.08;
    /** Up during the first part, and down at once. */
    const raise = (top: number) => (k < top ? smooth(k / top) : 1 - smooth(clamp((k - top) / 0.16)));
    if (this.dancing) {
      // Everybody knows this one.
      const beat = this.clock * 7.5;
      chest.rotation.z += Math.sin(beat) * 0.28;
      chest.rotation.y += Math.sin(beat / 2) * 0.5;
      head.rotation.x += Math.abs(Math.sin(beat)) * 0.3 - 0.1;
      return this.arms(0.3 + Math.sin(beat) * 0.08, 0.55 + Math.sin(beat) * 0.28, 0.15 + Math.cos(beat) * 0.1, 0.02);
    }
    if (this.hang > 0.3) return this.arms(0.5, 0.35 + Math.sin(this.clock * 6) * 0.2, 0.08, 0.12);
    switch (this.act) {
      case 'leap': {
        // Gathers itself, and off it goes with its claws in front.
        const t = (k * ACTS.leap) / 0.35;
        if (t < 1) {
          chest.rotation.x += 0.7 * smooth(t);
          return this.arms(0.3, mix(0.1, -0.2, t), mix(0.3, -0.2, t), 0.01);
        }
        chest.rotation.x += 0.3;
        head.rotation.x -= 0.35;
        return this.arms(0.24, 0.62, 0.42, 0.03);
      }
      case 'climb': {
        // Hand over hand, with its face to the wall and looking up.
        const { armL, armR, forearmL, forearmR, handL, handR, thighL, thighR, shinL, shinR } = bones;
        const beat = this.clock * 7;
        chest.rotation.x -= 0.14;
        head.rotation.x -= 0.5;
        for (const s of [1, -1]) {
          const up = Math.sin(beat) * s;
          hold.set(s * 0.2, 0.62 + up * 0.17, 0.27);
          reach(s === 1 ? armL : armR, s === 1 ? forearmL : forearmR, hold, RIG.arm, RIG.forearm, pole.set(s, -0.4, -0.2), -1);
          (s === 1 ? handL : handR).quaternion.identity();
          const [thigh, shin] = s === 1 ? [thighL, shinL] : [thighR, shinR];
          thigh.rotation.set(-0.95 + up * 0.45, 0, s * 0.35);
          shin.rotation.set(1.35 - up * 0.4, 0, 0);
        }
        return;
      }
      case 'hit': {
        const r = raise(0.36);
        chest.rotation.x += k > 0.4 && k < 0.75 ? 0.3 : -0.18 * r;
        return this.arms(mix(0.13, 0.24, r), mix(0.12, 0.62, r), mix(0.5, 0.24, r), 0.02);
      }
      case 'spit': {
        const r = raise(0.5);
        chest.rotation.x += -0.35 * r + (k > 0.55 ? 0.25 : 0);
        head.rotation.x += -0.5 * r;
        return this.arms(0.36, 0.05, 0.05);
      }
      case 'volley': {
        const r = Math.abs(Math.sin(k * Math.PI * 3));
        chest.rotation.y += Math.sin(k * Math.PI * 6) * 0.25;
        return this.arms(mix(0.2, 0.5, r), mix(0.2, 0.55, r), mix(0.45, 0.1, r), 0.01);
      }
      case 'dive':
        // Claws first.
        chest.rotation.x += k < 0.25 ? -0.35 : 0.95;
        head.rotation.x -= k < 0.25 ? 0 : 0.7;
        return k < 0.25 ? this.arms(0.5, 0.6, 0.05, 0.02) : this.arms(0.13, 0.5, 0.5, 0.01);
      case 'douse': {
        const r = Math.abs(Math.sin(k * Math.PI * 3));
        chest.rotation.x += 0.15 - 0.4 * r;
        return this.arms(0.2, mix(0.25, 0.8, r), mix(0.5, 0.05, r), 0.01);
      }
      case 'spill': {
        const r = raise(0.55);
        chest.rotation.x += k > 0.6 ? 0.7 * (1 - smooth(clamp((k - 0.8) / 0.2))) : -0.35 * r;
        return this.arms(mix(0.15, 0.55, r), mix(-0.1, 0.5, r), 0.2, 0.02);
      }
      case 'windup':
        chest.rotation.x += 0.35 * smooth(k);
        head.rotation.x -= 0.4 * smooth(k);
        return this.arms(0.44, 0.1 + Math.sin(this.clock * 40) * 0.015, -0.12, 0.01);
      case 'charge':
        chest.rotation.x += 0.55;
        head.rotation.x -= 0.25;
        return this.arms(0.36, 0.02, 0.18, 0.03);
      case 'stunned':
        chest.rotation.x += 0.35 + Math.sin(this.clock * 3) * 0.06;
        chest.rotation.z += Math.sin(this.clock * 2.2) * 0.14;
        head.rotation.x += 0.45;
        return this.arms(0.2, -0.12, 0.12, 0.03);
      case 'lay': {
        const r = Math.sin(k * Math.PI);
        chest.rotation.x += 0.6 * r;
        return this.arms(0.16, -0.05, 0.3, 0.02);
      }
      case 'throw': {
        const r = raise(0.6);
        chest.rotation.x += -0.35 * r + (k > 0.62 ? 0.3 : 0);
        return this.arms(0.2, mix(0.3, 0.86, r), mix(0.48, 0, r), 0.01);
      }
      case 'slam': {
        const r = raise(0.62);
        chest.rotation.x += k > 0.66 ? 0.75 * (1 - smooth(clamp((k - 0.85) / 0.15))) : -0.3 * r;
        return this.arms(0.14, mix(-0.05, 0.86, r), mix(0.4, 0.05, r), 0.01);
      }
      default:
        if (this.kind === 'runner' && run > 0.4) {
          // Clawing at the air.
          const s = Math.sin(this.clock * 11);
          this.arms(0.2, 0.3 + s * 0.08, 0.4, 0.1);
        } else if (this.kind === 'bloater' || this.kind === 'stuffed' || this.kind === 'armored' || this.kind === 'blight') this.arms(0.36, 0.02, 0.16, 0.05);
        else if (this.wings.length) this.arms(0.3, 0.2 + sway * 0.05, 0.3, 0.05);
        else this.arms(0.17 + this.limp * 0.04, 0.35, 0.49, 0.04);
    }
  }
  /** Only the bodies up close show their eyes, and none that nobody is meant to see. */
  showEyes(on: boolean) {
    for (const o of this.lit) o.visible = on && !this.veiled;
  }
}

// ---------- barricades ----------
const WOOD = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
/** The barricades: they lose planks as they're hit. */
export class WallsView {
  readonly root = new Group();
  private made = new Map<number, { group: Group; planks: Mesh[] }>();

  update(walls: readonly Wall[]) {
    // Turrets are in hordeView.ts.
    walls = walls.filter((w) => !w.kind || w.kind === 'wall');
    for (const [id, w] of this.made)
      if (!walls.some((x) => x.id === id)) {
        w.group.removeFromParent();
        w.planks.forEach((p) => p.geometry.dispose());
        this.made.delete(id);
      }
    for (const w of walls) {
      let v = this.made.get(w.id);
      if (!v) this.made.set(w.id, (v = this.build(w)));
      const left = Math.ceil((w.health / WALL.health) * 3);
      v.planks.forEach((p, i) => (p.visible = i <= left));
    }
  }
  private build(w: Wall) {
    const group = new Group();
    const L = w.half * 2;
    const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, r: number, c: string) => chunk(new BoxGeometry(sx, sy, sz), c, place(x, y, z, [0, 0, r]));
    const leg = (x: number) => [box(x, 0.44, -0.05, 0.07, 0.88, 0.06, 0.04, '#5c4630'), box(x, 0.06, 0, 0.09, 0.08, 0.5, 0, '#4b3826')];
    const parts = [
      [...leg(-w.half + 0.1), ...leg(w.half - 0.1)],
      [box(0, 0.24, 0.005, L, 0.15, 0.035, 0.02, '#8a6a45')],
      [box(0, 0.53, 0.012, L * 0.98, 0.16, 0.035, -0.035, '#7a5c3a')],
      [box(0, 0.8, 0.004, L, 0.14, 0.035, 0.03, '#94744d')],
    ];
    const planks = parts.map((list) => {
      const o = new Mesh(mergeChunks(list), WOOD);
      o.castShadow = o.receiveShadow = true;
      group.add(o);
      return o;
    });
    group.position.set(w.x, w.y, w.z);
    group.rotation.y = w.yaw;
    this.root.add(group);
    return { group, planks };
  }
  dispose() {
    this.update([]);
    this.root.removeFromParent();
  }
}
