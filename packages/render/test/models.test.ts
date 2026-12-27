import { ALL_WEAPONS, MOD_SLOTS, modsFor } from '@wts/sim';
import { Box3, Matrix4, Mesh, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildRig, buildWeapon, Character, CharacterSkin, kindOf, parseSkin, patternPixels, PATTERNS, PIECE_KINDS, PIECES, PRESETS, randomSkin, RIG, teamSkin, twinOf, weaponAnchors, type PatternId, type Pose,
} from '../src';
import { bodyParts } from '../src/body';

/** Signed volume: negative when the faces look inwards. */
function volume(g: BufferGeometry, m = new Matrix4()) {
  const p = g.getAttribute('position');
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const n = g.index?.count ?? p.count;
  let v = 0;
  for (let i = 0; i < n; i += 3) {
    [a, b, c].forEach((x, k) => x.fromBufferAttribute(p, g.index ? g.index.getX(i + k) : i + k).applyMatrix4(m));
    v += a.dot(b.cross(c)) / 6;
  }
  return v;
}

const idle: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0, crouch: 0, grounded: true, sprinting: false, ads: 0, reload: null, throwing: null };
const rnd = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

describe('skins', () => {
  it('presets and random ones are valid and survive saving', () => {
    const r = rnd(7);
    for (const s of [...PRESETS, ...Array.from({ length: 20 }, () => randomSkin(r))]) {
      expect(() => CharacterSkin.parse(s)).not.toThrow();
      expect(parseSkin(JSON.parse(JSON.stringify(s)))).toEqual(s);
    }
  });
  it('replaces unknown models and rejects anything else', () => {
    const s = structuredClone(PRESETS[0]!);
    s.pieces.torso.model = 'toString';
    expect(parseSkin(s)?.pieces.torso.model).toBe('vest');
    expect(parseSkin({ hola: 1 })).toBeNull();
    expect(parseSkin(null)).toBeNull();
  });
  it('team skins always carry the team colour on the head', () => {
    for (const s of PRESETS) expect(teamSkin(s, 'a').pieces.headgear.model).not.toBe('none');
  });
  it('knows the pieces of each side', () => {
    expect(PIECES).toHaveLength(17);
    expect(twinOf('thighL')).toBe('thighR');
    expect(twinOf('torso')).toBeNull();
  });
});

describe('patterns', () => {
  const colors = ['#ff0000', '#00ff00', '#0000ff', '#ffffff'] as [string, string, string, string];
  it.each(Object.entries(PATTERNS))('%s shows every colour it declares, each on at least 3 %% of it', (id, def) => {
    const px = patternPixels({ pattern: id as PatternId, colors }, 128);
    const n = [0, 0, 0, 0];
    for (let i = 0; i < px.length; i += 4) {
      const [r, g, b] = [px[i]! > 100, px[i + 1]! > 100, px[i + 2]! > 100];
      n[r && g && b ? 3 : r ? 0 : g ? 1 : 2]!++;
    }
    expect(n.filter((x) => x / (128 * 128) > 0.03)).toHaveLength(def.colors);
  });
});

describe('body', () => {
  const every = (Object.keys(PIECE_KINDS) as (keyof typeof PIECE_KINDS)[]).flatMap((k) => Object.keys(PIECE_KINDS[k].models).map((m) => [k, m] as const));
  it.each(every)('%s: %s builds on both sides, facing outwards', (kind, model) => {
    for (const id of PIECES.filter((p) => kindOf(p) === kind)) {
      const s = structuredClone(PRESETS[0]!);
      s.pieces[id].model = model;
      const parts = bodyParts(s, [id]);
      if (model !== 'none') expect(parts.length).toBeGreaterThan(0);
      for (const p of parts) {
        expect(Number.isFinite(p.geo.getAttribute('position').getX(0))).toBe(true);
        // A mirrored matrix turns the faces inside out; merging flips them back.
        const v = volume(p.geo, p.matrix) * (p.matrix && p.matrix.determinant() < 0 ? -1 : 1);
        expect(v).toBeGreaterThan(0);
      }
    }
  });

  it('stands 1.8 m tall and is drawn in a few calls', () => {
    const rig = buildRig(PRESETS[0]!, PIECES);
    expect(rig.meshes.length).toBeLessThanOrEqual(9);
    const c = new Character(PRESETS[0]!);
    c.setWeapon('rifle');
    for (let i = 0; i < 30; i++) c.update(1 / 60, idle);
    c.object.updateMatrixWorld(true);
    const box = new Box3();
    for (const m of c.rig.meshes) {
      m.computeBoundingBox();
      box.union(m.boundingBox!);
    }
    expect(box.max.y).toBeGreaterThan(1.72);
    expect(box.max.y).toBeLessThan(1.87);
    expect(box.min.y).toBeGreaterThan(-0.03);
    expect(box.min.y).toBeLessThan(0.03);
  });

  it('keeps both hands on every weapon, aiming or not', () => {
    for (const w of ALL_WEAPONS)
      for (const ads of [0, 1]) {
        const c = new Character(PRESETS[0]!);
        c.setWeapon(w.id);
        for (let i = 0; i < 20; i++) c.update(1 / 60, { ...idle, ads, pitch: 0.2 });
        c.object.updateMatrixWorld(true);
        const fist = (b: 'handL' | 'handR') => new Vector3(0, -0.076, 0.03).applyMatrix4(c.rig.bones[b].matrixWorld);
        const at = (p: Vector3) => p.clone().applyMatrix4(c.weapon!.group.matrixWorld);
        expect(fist('handR').distanceTo(at(new Vector3(0, -0.028, 0.022))), `${w.id} right`).toBeLessThan(0.02);
        expect(fist('handL').distanceTo(at(weaponAnchors(w.id).left)), `${w.id} left, ads ${ads}`).toBeLessThan(0.06);
      }
  }, 20_000);

  it('points the weapon where the player looks', () => {
    for (const [yaw, pitch] of [[0, 0], [1.2, 0.5], [-2, -0.6]] as const) {
      const c = new Character(PRESETS[0]!);
      c.setWeapon('rifle');
      for (let i = 0; i < 60; i++) c.update(1 / 60, { ...idle, yaw, pitch, ads: 1 });
      c.object.updateMatrixWorld(true);
      const d = new Vector3(0, 0, -1).transformDirection(c.weapon!.group.matrixWorld);
      const want = new Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      expect(d.angleTo(want)).toBeLessThan(0.12);
    }
  });

  it('knees and elbows never stretch', () => {
    const c = new Character(PRESETS[3]!);
    c.setWeapon('smg');
    for (let i = 0; i < 200; i++) {
      c.update(1 / 60, { ...idle, vx: 5, vz: -3, crouch: (i % 60) / 60, grounded: i % 90 < 60, sprinting: i > 100 });
      expect(c.rig.bones.shinL.position.length()).toBeCloseTo(RIG.thigh, 5);
      for (const b of Object.values(c.rig.bones)) expect(Number.isFinite(b.quaternion.x + b.quaternion.w)).toBe(true);
    }
  });
});

describe('weapons', () => {
  it.each([...ALL_WEAPONS.map((w) => w.id), 'grenade', 'flash', 'sticky', 'ember', 'drone', 'rocket', 'missile', 'shell', 'hen', 'disco', 'void'])('%s has a model with its faces outwards', (id) => {
    const { group, anchors } = buildWeapon(id);
    let v = 0;
    group.traverse((o) => {
      if (o instanceof Mesh) v += volume(o.geometry);
    });
    expect(v).toBeGreaterThan(0);
    const box = new Box3().setFromObject(group);
    if (ALL_WEAPONS.some((w) => w.id === id)) {
      expect(anchors.muzzle.z).toBeLessThan(box.min.z + 0.05);
      expect(box.max.z - box.min.z).toBeCloseTo(anchors.length, 0.5);
      expect(anchors.sight.y).toBeGreaterThan(0.05);
    }
  });

  it.each(ALL_WEAPONS.map((w) => w.id).filter((id) => modsFor(id).length))('%s: every attachment shows, and what it moves makes sense', (id) => {
    const count = (mods: string[]) => {
      let n = 0;
      buildWeapon(id, null, mods).group.traverse((o) => o instanceof Mesh && (n += o.geometry.getAttribute('position').count));
      return n;
    };
    const plain = weaponAnchors(id);
    const box = (mods: string[]) => new Box3().setFromObject(buildWeapon(id, null, mods).group);
    const magBottom = (mods: string[]) => new Box3().setFromObject(buildWeapon(id, null, mods).mag).min.y;
    for (const { id: m, slot } of modsFor(id)) {
      const a = weaponAnchors(id, [m]);
      if (m === 'short') expect(a.muzzle.z).toBeGreaterThan(plain.muzzle.z);
      else if (m === 'long' || m === 'silencer') expect(a.muzzle.z).toBeLessThan(plain.muzzle.z);
      else expect(a.muzzle.z).toBe(plain.muzzle.z);
      expect(a.muzzle.z).toBeLessThan(box([m]).min.z + 0.05);
      if (slot === 'sight') expect(a.sight.y).toBeGreaterThan(plain.muzzle.y);
      if (m === 'extended') expect(magBottom([m])).toBeLessThan(magBottom([]) - 0.01);
      if (!['short', 'long', 'extended', 'skeleton'].includes(m) && slot !== 'sight') expect(count([m]), m).toBeGreaterThan(count([]));
      if (m === 'skeleton') expect(count([m]), m).not.toBe(count([]));
      expect(!!a.laser).toBe(m === 'laser');
    }
    // One of each, all at once.
    expect(() => buildWeapon(id, null, MOD_SLOTS.flatMap((s) => modsFor(id).filter((m) => m.slot === s.id).slice(-1).map((m) => m.id)))).not.toThrow();
  });
});
