import { Bone, type BufferGeometry, Group, Matrix4, Object3D, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3, type Material } from 'three';
import { bodyParts, BONES, RIG, type BoneId, type Part } from './body';
import { paintMaterial, sharedMaterial } from './materials';
import { mergeChunks } from './merge';
import type { CharacterSkin, PieceId } from './skin';
import type { Anchors } from './weapons';

/**
 * Skeleton plus the body pieces. Each piece is rigid, so the whole body is one skinned mesh per
 * material: a character costs three to six draw calls instead of dozens.
 */
export interface Rig {
  root: Group;
  bones: Record<BoneId, Bone>;
  meshes: SkinnedMesh[];
  dispose(): void;
  /** The same, leaving its surface for others. */
  release(): void;
}

const PARENT: Partial<Record<BoneId, BoneId>> = {
  chest: 'hips', head: 'chest', armL: 'chest', armR: 'chest', forearmL: 'armL', forearmR: 'armR', handL: 'forearmL', handR: 'forearmR',
  thighL: 'hips', thighR: 'hips', shinL: 'thighL', shinR: 'thighR', footL: 'shinL', footR: 'shinR',
};
const REST: Record<BoneId, [number, number, number]> = {
  hips: [0, RIG.hips, 0],
  chest: [0, RIG.chest, 0],
  head: [0, RIG.head, 0],
  armL: [RIG.shoulder.x, RIG.shoulder.y, 0],
  armR: [-RIG.shoulder.x, RIG.shoulder.y, 0],
  forearmL: [0, -RIG.arm, 0],
  forearmR: [0, -RIG.arm, 0],
  handL: [0, -RIG.forearm, 0],
  handR: [0, -RIG.forearm, 0],
  thighL: [RIG.hip.x, RIG.hip.y, 0],
  thighR: [-RIG.hip.x, RIG.hip.y, 0],
  shinL: [0, -RIG.thigh, 0],
  shinR: [0, -RIG.thigh, 0],
  footL: [0, -RIG.shin, 0],
  footR: [0, -RIG.shin, 0],
};

/** The surface of a body: what several that look the same may share. */
export type Shell = { material: Material; geometry: BufferGeometry }[];

/**
 * `separate`: one mesh per piece (userData.piece), to click on them in the character editor.
 * `shell`: that of another body just like it, which this one neither builds nor disposes of.
 */
export function buildRig(skin: CharacterSkin, pieces: PieceId[], separate = false, shell?: Shell): Rig {
  const root = new Group();
  const bones = {} as Record<BoneId, Bone>;
  for (const id of BONES) {
    const b = new Bone();
    b.name = id;
    b.position.set(...REST[id]);
    bones[id] = b;
    (PARENT[id] ? bones[PARENT[id]] : root).add(b);
  }
  // Parts are modelled in bone space, so the inverse bind matrices are the identity.
  const skeleton = new Skeleton(BONES.map((b) => bones[b]), BONES.map(() => new Matrix4()));
  const parts = shell ? [] : bodyParts(skin, pieces);
  const buckets = new Map<string, { material: Material; parts: Part[] }>();
  for (const p of parts) {
    const material = p.role === 'paint' ? paintMaterial(skin.pieces[p.piece]) : sharedMaterial(p.role);
    const key = `${material.uuid}|${separate ? p.piece : ''}`;
    const b = buckets.get(key);
    if (b) b.parts.push(p);
    else buckets.set(key, { material, parts: [p] });
  }
  const made = shell?.map((s) => ({ ...s, piece: undefined })) ?? [...buckets.values()].map(({ material, parts: list }) => ({ material, geometry: mergeChunks(list, true), piece: separate ? list[0]!.piece : undefined }));
  const meshes = made.map(({ material, geometry, piece }) => {
    const m = new SkinnedMesh(geometry, material);
    m.bind(skeleton, new Matrix4());
    m.castShadow = m.receiveShadow = true;
    m.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 1.6);
    m.userData.piece = piece;
    root.add(m);
    return m;
  });
  for (const p of parts) p.geo.dispose();
  return {
    root,
    bones,
    meshes,
    dispose() {
      root.removeFromParent();
      meshes.forEach((m) => m.geometry.dispose());
      skeleton.dispose();
    },
    release() {
      root.removeFromParent();
      skeleton.dispose();
    },
  };
}

// ---------- inverse kinematics ----------
const X = new Vector3();
const Y = new Vector3();
const Z = new Vector3();
const basis = new Matrix4();
/** Rotation whose -y points along `down` and whose +z leans towards `front`. */
function limb(down: Vector3, front: Vector3, out: Quaternion) {
  Y.copy(down).negate().normalize();
  Z.copy(front).addScaledVector(Y, -front.dot(Y));
  if (Z.lengthSq() < 1e-8) Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
  Z.normalize();
  X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
}

const D = new Vector3();
const P = new Vector3();
const E = new Vector3();
const U = new Vector3();
const F = new Vector3();
const Q = new Quaternion();

/**
 * Two-bone reach: turns `upper` and `lower` so that the end of the limb gets to `target` (in the
 * upper bone's parent space), bending towards `pole`. `sign`: whether the joint bends to the
 * limb's front (knees, 1) or back (elbows, -1).
 */
export function reach(upper: Object3D, lower: Object3D, target: Vector3, a: number, b: number, pole: Vector3, sign: 1 | -1) {
  D.copy(target).sub(upper.position);
  const l = Math.min(Math.max(D.length(), Math.abs(a - b) + 0.02), a + b - 0.002);
  D.normalize();
  P.copy(pole).addScaledVector(D, -pole.dot(D));
  if (P.lengthSq() < 1e-6) P.set(0, 0, 1).addScaledVector(D, -D.z);
  P.normalize();
  const cos = (a * a + l * l - b * b) / (2 * a * l);
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  U.copy(D).multiplyScalar(cos).addScaledVector(P, sin);
  E.copy(D).multiplyScalar(l).addScaledVector(U, -a);
  F.copy(P).multiplyScalar(sign);
  limb(U, F, upper.quaternion);
  limb(E, F, lower.quaternion);
  lower.quaternion.premultiply(Q.copy(upper.quaternion).invert());
}

// ---------- holding a weapon ----------
/** Orientation of each hand on the weapon, in weapon space (see `hand` in body.ts). */
const handBasis = (y: [number, number, number], z: [number, number, number]) => {
  const [vy, vz] = [new Vector3(...y).normalize(), new Vector3(...z).normalize()];
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(vy, vz), vy, vz));
};
const HOLD = {
  right: handBasis([0.05, -0.28, 1], [-1, 0, 0.05]),
  fist: handBasis([-0.1, -0.28, 1], [1, 0, 0.1]),
  under: handBasis([-0.62, -0.25, 0.75], [0, 1, 0.33]),
};
/** Centre of the closed fist from the wrist, in hand space. */
export const FIST = new Vector3(0, -0.076, 0.03);

const wPos = new Vector3();
const wQuat = new Quaternion();
const wScale = new Vector3();
const hq = new Quaternion();
const wrist = new Vector3();
const poleL = new Vector3(0.75, -1, -0.35);
const poleR = new Vector3(-0.75, -1, -0.35);
const parentQ = new Quaternion();

function hand(bones: Rig['bones'], side: 'L' | 'R', grip: Vector3, hold: Quaternion) {
  hq.copy(wQuat).multiply(hold);
  wrist.copy(FIST).applyQuaternion(hq).negate().add(grip);
  const [arm, fore, h] = side === 'L' ? [bones.armL, bones.forearmL, bones.handL] : [bones.armR, bones.forearmR, bones.handR];
  reach(arm, fore, wrist, RIG.arm, RIG.forearm, side === 'L' ? poleL : poleR, -1);
  h.quaternion.copy(parentQ.copy(arm.quaternion).multiply(fore.quaternion).invert()).multiply(hq);
}

const g = new Vector3();
/**
 * Puts both hands on a weapon placed by `weapon` (its matrix in chest space). `leftAt`: where the
 * left hand goes instead, in weapon space (reloading, throwing).
 */
export function holdWeapon(bones: Rig['bones'], weapon: Matrix4, a: Anchors, leftAt?: Vector3) {
  weapon.decompose(wPos, wQuat, wScale);
  hand(bones, 'R', g.set(0, -0.028, 0.022).applyQuaternion(wQuat).add(wPos), HOLD.right);
  hand(bones, 'L', g.copy(leftAt ?? a.left).applyQuaternion(wQuat).add(wPos), leftAt ? HOLD.under : HOLD[a.leftHold]);
}
