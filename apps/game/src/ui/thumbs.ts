import { buildWeapon, patternPixels, type Paint } from '@wts/render';
import { ALL_WEAPONS } from '@wts/sim';
import { Box3, Color, DirectionalLight, Group, HemisphereLight, OrthographicCamera, PMREMGenerator, Scene, Vector3, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

let weapons: Record<string, string> | null = null;

/** Side views of every weapon, drawn once from their 3D models. */
export function weaponThumbs(): Record<string, string> {
  if (weapons) return weapons;
  weapons = {};
  try {
    const [W, H] = [320, 140];
    const r = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setSize(W, H, false);
    const scene = new Scene();
    const pmrem = new PMREMGenerator(r);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const sun = new DirectionalLight('#fff', 3);
    sun.position.set(-2, 3, 1);
    scene.add(sun, new HemisphereLight('#fff', '#99a', 1.6));
    for (const w of ALL_WEAPONS) {
      const g = buildWeapon(w.id).group;
      const box = new Box3().setFromObject(g);
      const c = box.getCenter(new Vector3());
      const s = box.getSize(new Vector3());
      const holder = new Group();
      g.position.sub(c);
      holder.add(g);
      scene.add(holder);
      // Seen from the left: barrel to the left of the picture.
      const half = Math.max(s.z / 2, (s.y / 2) * (W / H), 0.2) * 1.06;
      const cam = new OrthographicCamera(-half, half, (half * H) / W, (-half * H) / W, 0.1, 10);
      cam.position.set(-3, 0.5, -0.5);
      cam.lookAt(0, 0, 0);
      r.render(scene, cam);
      weapons[w.id] = r.domElement.toDataURL('image/webp', 0.9);
      scene.remove(holder);
    }
    pmrem.dispose();
    r.dispose();
    r.forceContextLoss();
  } catch {
    // Without WebGL there's nothing to play either; the menu says so.
  }
  return weapons;
}

/** A plain paint has the same colour four times: gives the patterns some contrast to show. */
export function contrasted(c: Paint['colors']): Paint['colors'] {
  if (new Set(c).size > 1) return c;
  const shade = (k: number) => `#${new Color(c[0]).offsetHSL(0, 0, k).getHexString()}`;
  const dark = new Color(c[0]).getHSL({ h: 0, s: 0, l: 0 }).l < 0.2;
  return [c[0], shade(dark ? 0.12 : -0.1), shade(dark ? 0.24 : 0.14), shade(dark ? -0.08 : -0.2)];
}

const swatches = new Map<string, string>();
/** Data URL of a pattern tile. */
export function swatch(p: Pick<Paint, 'pattern' | 'colors'>, size = 72): string {
  const key = `${p.pattern}${p.colors.join()}`;
  let url = swatches.get(key);
  if (!url) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    c.getContext('2d')!.putImageData(new ImageData(patternPixels(p, size), size, size), 0, 0);
    url = c.toDataURL();
    if (swatches.size > 200) swatches.clear();
    swatches.set(key, url);
  }
  return url;
}
