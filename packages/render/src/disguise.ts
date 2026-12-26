import type { Form, Thing } from '@wts/sim';
import { DoubleSide, Group, Mesh, MeshBasicMaterial, type Material } from 'three';
import type { MapView } from './mapView';

/** Around the object somebody is about to copy, and through the walls when it's all over. */
const AIMED = new MeshBasicMaterial({ color: '#ffc247', transparent: true, opacity: 0.42, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
const SHOWN = new MeshBasicMaterial({ color: '#5fe08f', transparent: true, opacity: 0.4, depthTest: false, depthWrite: false, fog: false });

interface Worn {
  thing: Thing;
  object: Group;
  shown: Group | null;
  /** Leaning from a blow, 0…1. */
  knock: number;
}

/**
 * People in the shape of objects. Each one is made out of the very pieces the map is, with its
 * materials: nothing in the picture tells one from the other.
 */
export class Disguises {
  readonly root = new Group();
  private worn = new Map<string, Worn>();
  private aimed: { index: number; object: Group } | null = null;

  constructor(private view: MapView) {}

  private dressed(t: Thing, material?: Material): Group {
    const g = this.view.copy(t);
    g.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      if (material) Object.assign(o, { material, castShadow: false, receiveShadow: false, renderOrder: material === SHOWN ? 20 : 3 });
    });
    g.rotation.order = 'YXZ';
    return g;
  }

  /** Puts somebody's shape in its place. `hidden`: the camera is inside it. */
  place(id: string, form: Form, at: { x: number; y: number; z: number; yaw: number }, dt: number, o: { hidden: boolean; shown: boolean }) {
    let w = this.worn.get(id);
    if (w && w.thing !== form.thing) {
      this.remove(id);
      w = undefined;
    }
    if (!w) {
      w = { thing: form.thing, object: this.dressed(form.thing), shown: null, knock: 0 };
      this.worn.set(id, w);
      this.root.add(w.object);
    }
    w.knock = Math.max(0, w.knock - dt * 4);
    w.object.visible = !o.hidden;
    w.object.position.set(at.x, at.y, at.z);
    w.object.rotation.set(0, at.yaw, 0);
    w.object.scale.setScalar(1 + Math.sin(w.knock * Math.PI) * 0.09);
    if (o.shown && !w.shown) w.object.add((w.shown = this.dressed(form.thing, SHOWN)));
    if (w.shown) w.shown.visible = o.shown;
  }
  knock(id: string) {
    const w = this.worn.get(id);
    if (w) w.knock = 1;
  }
  remove(id: string) {
    this.worn.get(id)?.object.removeFromParent();
    this.worn.delete(id);
  }
  /** Those who aren't in the list have gone, or are people again. */
  keep(ids: ReadonlySet<string>) {
    for (const id of [...this.worn.keys()]) if (!ids.has(id)) this.remove(id);
  }

  /** Lights up the object under the crosshair. */
  aim(t: Thing | null, time: number) {
    if (t?.index !== this.aimed?.index) {
      this.aimed?.object.removeFromParent();
      this.aimed = t ? { index: t.index, object: this.dressed(t, AIMED) } : null;
      if (t && this.aimed) {
        this.aimed.object.position.set(t.x, t.y, t.z);
        this.aimed.object.rotation.y = t.yaw;
        this.root.add(this.aimed.object);
      }
    }
    AIMED.opacity = 0.34 + Math.sin(time * 6) * 0.1;
  }

  dispose() {
    // (The geometries belong to the map.)
    this.root.removeFromParent();
    this.worn.clear();
  }
}

