import { CABIN, DOOR, type Lift } from '@wts/sim';
import { BoxGeometry, Color, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, type BufferGeometry, type Material } from 'three';
import { place } from './body';
import { sharedMaterial } from './materials';
import { mergeChunks, type Chunk } from './merge';

const STEEL = '#8d98a3';
const DARK = '#2b3138';
const LAMP = { idle: '#3a4149', coming: '#ffb02e', here: '#3ddc84' };

/** A lift: its glass shaft, the cabin that moves inside and the doors of every floor. */
export class LiftView {
  readonly root = new Group();
  private cabin = new Group();
  private doors: { left: Group; right: Group; lamp: MeshBasicMaterial }[] = [];
  private buttons: MeshBasicMaterial[] = [];
  private geometries: BufferGeometry[] = [];
  private glass = new MeshStandardMaterial({ color: '#bfe3ee', transparent: true, opacity: 0.2, roughness: 0.08, metalness: 0.1, side: DoubleSide, depthWrite: false });
  private frosted = new MeshStandardMaterial({ color: '#d5e8ee', transparent: true, opacity: 0.42, roughness: 0.3, side: DoubleSide, depthWrite: false });
  private light = new MeshBasicMaterial({ color: '#fff6e0' });

  constructor(readonly lift: Lift) {
    const { hw, hd, top, floors, doorWidth: dw } = lift;
    this.root.position.set(lift.x, 0, lift.z);
    this.root.rotation.y = lift.spec.rot;
    this.root.add(this.cabin);

    // Shaft: posts at the corners and beside the doors, a ring at every floor.
    const frame: Chunk[] = [];
    const box = (list: Chunk[], x: number, y: number, z: number, w: number, h: number, d: number, color = STEEL) =>
      list.push({ geo: new BoxGeometry(w, h, d), matrix: place({ at: [x, y, z] }), color: new Color(color) });
    const front = hd - 0.03;
    for (const s of [-1, 1]) {
      for (const z of [-1, 1]) box(frame, s * (hw - 0.03), top / 2, z * (hd - 0.03), 0.08, top, 0.08);
      box(frame, s * (dw / 2 + 0.03), top / 2, front, 0.06, top, 0.07);
    }
    for (const y of [...floors.map((f) => f + DOOR.height + 0.14), ...floors.slice(1).map((f) => f - 0.13), top - 0.04]) {
      for (const z of [-1, 1]) box(frame, 0, y, z * (hd - 0.03), hw * 2, 0.09, 0.07);
      for (const s of [-1, 1]) box(frame, s * (hw - 0.03), y, 0, 0.07, 0.09, hd * 2);
    }
    box(frame, 0, top + 0.06, 0, hw * 2 + 0.1, 0.12, hd * 2 + 0.1, DARK);
    // Thresholds: they reach from the cabin to the floor of the building.
    for (const f of floors) box(frame, 0, f - 0.028, hd + 0.005, dw + 0.12, 0.06, 0.24, DARK);
    // Rails of the cabin, on the back.
    for (const s of [-1, 1]) box(frame, s * hw * 0.45, top / 2, -hd + 0.08, 0.05, top, 0.05, DARK);
    this.add(this.root, frame, sharedMaterial('metal'), true);

    const panes: Chunk[] = [];
    const pane = (list: Chunk[], x: number, y: number, z: number, w: number, h: number, d: number) => box(list, x, y, z, w, h, d, '#ffffff');
    for (const s of [-1, 1]) {
      pane(panes, s * (hw - 0.03), top / 2, 0, 0.015, top, hd * 2 - 0.1);
      const jamb = hw - dw / 2;
      if (jamb > 0.12) pane(panes, s * (hw - jamb / 2), top / 2, front, jamb - 0.06, top, 0.015);
    }
    pane(panes, 0, top / 2, -hd + 0.03, hw * 2 - 0.1, top, 0.015);
    floors.forEach((f, i) => {
      const [a, b] = [f + DOOR.height + 0.18, (floors[i + 1] ?? top) - 0.08];
      if (b - a > 0.05) pane(panes, 0, (a + b) / 2, front, dw, b - a, 0.015);
    });
    this.add(this.root, panes, this.glass).renderOrder = 2;

    // Doors: two leaves that slide apart, and a lamp above.
    const leaf: Chunk[] = [];
    const leafFrame: Chunk[] = [];
    const w = dw / 2;
    pane(leaf, 0, DOOR.height / 2, 0, w - 0.05, DOOR.height - 0.08, 0.02);
    for (const y of [0.04, DOOR.height - 0.04]) box(leafFrame, 0, y, 0, w, 0.08, 0.035);
    for (const s of [-1, 1]) box(leafFrame, s * (w / 2 - 0.02), DOOR.height / 2, 0, 0.04, DOOR.height, 0.035);
    const [glassGeo, frameGeo] = [this.merge(leaf), this.merge(leafFrame)];
    for (const f of floors) {
      const make = () => {
        const g = new Group();
        const pane = new Mesh(glassGeo, this.frosted);
        pane.renderOrder = 2;
        g.add(pane, new Mesh(frameGeo, sharedMaterial('metal')));
        this.root.add(g);
        return g;
      };
      const lamp = new MeshBasicMaterial({ color: LAMP.idle });
      const m = new Mesh(this.keep(new BoxGeometry(0.24, 0.05, 0.03)), lamp);
      m.position.set(0, f + DOOR.height + 0.14, hd + 0.02);
      this.root.add(m);
      const [left, right] = [make(), make()];
      for (const g of [left, right]) g.position.set(0, f, front - 0.03);
      this.doors.push({ left, right, lamp });
    }

    // Cabin.
    const [cw, cd] = [hw - 0.1, hd - 0.12];
    const body: Chunk[] = [];
    box(body, 0, -0.05, 0, cw * 2, 0.1, cd * 2, DARK);
    box(body, 0, 0.004, 0, cw * 2 - 0.12, 0.008, cd * 2 - 0.12, '#565f68');
    box(body, 0, CABIN + 0.05, 0, cw * 2, 0.1, cd * 2, DARK);
    for (const s of [-1, 1]) {
      for (const z of [-1, 1]) box(body, s * (cw - 0.025), CABIN / 2, z * (cd - 0.025), 0.05, CABIN, 0.05);
      box(body, s * (cw - 0.07), 0.95, 0, 0.035, 0.045, cd * 2 - 0.3, '#c9b27a');
    }
    box(body, 0, 0.95, -cd + 0.07, cw * 2 - 0.3, 0.045, 0.035, '#c9b27a');
    // Panel with a button per floor.
    const panel = { x: cw - 0.045, z: cd - 0.3 };
    box(body, panel.x, 1.35, panel.z, 0.03, 0.2 + floors.length * 0.1, 0.18, DARK);
    this.add(this.cabin, body, sharedMaterial('plain'), true);
    const lampGeo = this.keep(new BoxGeometry(cw * 1.1, 0.02, cd * 1.1));
    const lamp = new Mesh(lampGeo, this.light);
    lamp.position.y = CABIN - 0.012;
    this.cabin.add(lamp);
    const button = this.keep(new BoxGeometry(0.02, 0.06, 0.06));
    floors.forEach((_, i) => {
      const material = new MeshBasicMaterial({ color: LAMP.idle });
      const m = new Mesh(button, material);
      m.position.set(panel.x - 0.02, 1.35 + (i - (floors.length - 1) / 2) * 0.1, panel.z);
      this.cabin.add(m);
      this.buttons.push(material);
    });
    this.update(lift);
  }

  private keep<T extends BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }
  private merge(chunks: Chunk[]) {
    const g = mergeChunks(chunks);
    g.computeBoundingSphere();
    return this.keep(g);
  }
  private add(to: Group, chunks: Chunk[], material: Material, shadow = false): Mesh {
    const m = new Mesh(this.merge(chunks), material);
    m.castShadow = m.receiveShadow = shadow;
    to.add(m);
    return m;
  }

  /** Shows a lift as it is, `k` (0…1) of the way through the last step. */
  update(lift: Lift = this.lift, k = 1) {
    const { state: s, floors, doorWidth } = lift;
    this.cabin.position.y = lift.last + (lift.y - lift.last) * k;
    const here = lift.openAt ?? (lift.y === floors[s.to] ? s.to : lift.y === floors[s.at] ? s.at : null);
    this.doors.forEach((d, i) => {
      // Each leaf slides behind the glass beside the doors, and folds into what there is of it.
      const open = i === here ? lift.open : 0;
      const inner = (doorWidth / 2) * open * 0.96;
      const outer = doorWidth / 2 + (lift.hw - 0.08 - doorWidth / 2) * open;
      for (const [g, side] of [[d.left, -1], [d.right, 1]] as const) {
        g.position.x = (side * (inner + outer)) / 2;
        g.scale.x = (outer - inner) / (doorWidth / 2);
      }
      d.lamp.color.set(i === here ? LAMP.here : s.calls.includes(i) || (s.shut !== null && s.to === i) ? LAMP.coming : LAMP.idle);
    });
    this.buttons.forEach((b, i) => b.color.set(i === (s.pick ?? (s.shut !== null ? s.to : -1)) ? LAMP.coming : i === here ? LAMP.here : '#7b8791'));
  }

  dispose() {
    this.root.removeFromParent();
    this.geometries.forEach((g) => g.dispose());
    for (const m of [this.glass, this.frosted, this.light, ...this.buttons, ...this.doors.map((d) => d.lamp)]) m.dispose();
  }
}
