// Yarn people: characters made of balls of wool (the user's own pick for the Bucket film, 2026-12-12). A body ball and a
// head ball, each wound with real strands; sewing buttons for eyes, yarn brows, an embroidered mouth; arms and legs
// are single strands with a pom-pom at the end. Two tricks of their own: they UNRAVEL when they're frightened (a loose
// strand runs off the body ball and piles on the ground) and they get TANGLED (loops round the arms and legs).
// Built from real geometry (not a billboard): the ink pass outlines every strand, so they read as hand-made.
// Everything that changes per frame is a rotation, a scale, a visibility or a draw range: no geometry is rebuilt, so the
// ink pass (core.collect, run once) keeps working.
import * as THREE from 'three';
import { canvasTexture } from './paint';
import { clamp01, rng } from './util';

export type YarnFace = 'neutral' | 'happy' | 'laugh' | 'angry' | 'shock' | 'worried' | 'smug' | 'sad';
export type YarnArms = 'down' | 'up' | 'point' | 'hips' | 'flail' | 'cross' | 'wave' | 'carry';

export interface YarnSpec {
  wool: string; // the main colour of the wool
  wool2: string; // a second strand wound in (a few windings)
  button: string; // button eyes' colour
  hat?: 'none' | 'helmet' | 'beanie' | 'cap';
  hatColor?: string;
  plume?: string; // a pom-pom / plume on the hat (a city's colour)
  height?: number; // metres to the top of the head (default 1.2)
  seed: number;
}

export interface YarnPose {
  face: YarnFace;
  arms?: YarnArms;
  armsFrom?: YarnArms; // ease from armsFrom to arms as armsK runs 0..1
  armsK?: number;
  talk?: number; // 0 closed .. 1 open: the mouth opens to an "o" while talking
  turn?: number; // -1..1 extra yaw away from the camera (radians * 0.8)
  walk?: number; // walk cycle phase in cycles; undefined = standing
  bob?: number; // metres up
  lean?: number; // radians forward
  tilt?: number; // head tilt, radians
  unravel?: number; // 0..1 a strand runs off the body ball and piles up behind
  tangle?: number; // 0..1 loops round the arms and legs
  blink?: boolean;
  phase?: number; // gesture phase (flail, wave)
}

const INK = '#1a1418';

/** A yarn-ball texture: strands wound in bands at several angles, a dark groove between them, little fibres. */
export function woolTex(base: string, seed: number) {
  const r = rng(seed);
  return canvasTexture(512, 256, (c) => {
    const col = new THREE.Color(base);
    const dark = col.clone().multiplyScalar(0.62).getStyle();
    const light = col.clone().lerp(new THREE.Color('#ffffff'), 0.22).getStyle();
    c.fillStyle = dark;
    c.fillRect(0, 0, 512, 256);
    for (let band = 0; band < 7; band++) {
      const ang = (r() - 0.5) * 1.6;
      const off = r() * 256;
      c.save();
      c.translate(256, 128);
      c.rotate(ang);
      for (let i = -40; i < 40; i++) {
        const y = i * 7 + off * 0.1;
        c.strokeStyle = r() < 0.5 ? base : light;
        c.lineWidth = 4.2;
        c.beginPath();
        for (let x = -420; x <= 420; x += 20) {
          const yy = y + Math.sin(x * 0.02 + i) * 1.5;
          if (x === -420) c.moveTo(x, yy);
          else c.lineTo(x, yy);
        }
        c.stroke();
      }
      c.restore();
    }
    // fibres
    c.globalAlpha = 0.25;
    for (let i = 0; i < 900; i++) {
      c.strokeStyle = r() < 0.5 ? light : dark;
      c.lineWidth = 0.8;
      const x = r() * 512;
      const y = r() * 256;
      const a = r() * 6.28;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5);
      c.stroke();
    }
    c.globalAlpha = 1;
  });
}

/** A sewing button: a disc with a rim, four holes and a cross of thread. */
function buttonTex(color: string) {
  return canvasTexture(128, 128, (c) => {
    const col = new THREE.Color(color);
    c.fillStyle = col.clone().multiplyScalar(0.7).getStyle();
    c.beginPath();
    c.arc(64, 64, 62, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = color;
    c.beginPath();
    c.arc(64, 64, 50, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath();
    c.ellipse(46, 40, 16, 9, -0.6, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = INK;
    for (const [x, y] of [[50, 50], [78, 50], [50, 78], [78, 78]]) {
      c.beginPath();
      c.arc(x, y, 7, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = '#f4ead8';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(50, 50);
    c.lineTo(78, 78);
    c.moveTo(78, 50);
    c.lineTo(50, 78);
    c.stroke();
  });
}

const mats = new Map<string, THREE.Material>();
function flat(color: string, rough = 0.95) {
  const k = color + rough;
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, roughness: rough }));
  return mats.get(k)!;
}

/** A tube along points (a strand of yarn). */
function strand(pts: THREE.Vector3[], r: number, mat: THREE.Material, seg = 24) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 6, false);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

/** Wind strands round a ball: rings just over the surface. Great circles on the body; on a head (`face`), small
 *  circles round axes pointing back, up or to the sides, so no strand ever crosses the buttons or the mouth. */
function windings(parent: THREE.Object3D, radius: number, n: number, tube: number, mats: THREE.Material[], r: () => number, face = false) {
  for (let i = 0; i < n; i++) {
    let axis: THREE.Vector3;
    let th = Math.PI / 2; // angular radius of the ring: PI/2 is a great circle
    if (face) {
      do axis = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
      while (axis.lengthSq() > 1 || axis.lengthSq() < 0.05);
      axis.normalize();
      if (axis.z > -0.15) axis.z = -0.15 - r() * 0.8; // lean every ring's centre behind the face
      axis.normalize();
      th = 0.5 + r() * 0.45; // a ring this small round a backward axis stays off the front
    } else {
      do axis = new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
      while (axis.lengthSq() > 1 || axis.lengthSq() < 0.05);
      axis.normalize();
    }
    const g = new THREE.TorusGeometry(radius * 1.004 * Math.sin(th), tube, 5, 44);
    const m = new THREE.Mesh(g, mats[i % mats.length]);
    m.position.copy(axis.clone().multiplyScalar(radius * 1.004 * Math.cos(th)));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
    m.castShadow = true;
    parent.add(m);
  }
}

interface Limb {
  pivot: THREE.Group; // at the shoulder / hip
  hand: THREE.Mesh;
}

export const ARM_POSE: Record<YarnArms, [number, number, number, number]> = {
  // [left raise, left forward, right raise, right forward] in radians; raise: 0 hangs down, PI points up
  down: [0.25, 0, 0.25, 0],
  up: [2.7, 0.2, 2.7, 0.2],
  point: [0.3, 0, 1.55, 0.9],
  hips: [0.9, -0.5, 0.9, -0.5],
  flail: [2.2, 0.6, 2.2, 0.6],
  cross: [0.9, 1.25, 0.9, 1.25],
  wave: [0.25, 0, 2.6, 0.1],
  carry: [1.1, 1.2, 1.1, 1.2],
};

export class YarnPerson {
  readonly group = new THREE.Group();
  private inner = new THREE.Group(); // turns and leans; group is placed
  private body = new THREE.Group();
  private head = new THREE.Group();
  private arms: Limb[] = [];
  private legs: Limb[] = [];
  private mouths: Record<string, THREE.Object3D> = {};
  private brows: THREE.Mesh[] = [];
  private eyes: THREE.Mesh[] = [];
  private lids: THREE.Mesh[] = [];
  private loose: THREE.Mesh; // the unravelling strand
  private looseCount: number;
  private loops: THREE.Mesh[] = []; // tangles
  private h: number;
  private rb: number;
  private rh: number;
  private hipY: number;

  constructor(readonly spec: YarnSpec) {
    const r = rng(spec.seed);
    const h = (this.h = spec.height ?? 1.2);
    const rb = (this.rb = h * 0.24);
    const rh = (this.rh = h * 0.19);
    const legLen = h * 0.22;
    this.hipY = legLen;
    const woolM = new THREE.MeshStandardMaterial({ map: woolTex(spec.wool, spec.seed), roughness: 1 });
    const strandA = flat(spec.wool);
    const strandB = flat(spec.wool2);
    // the windings: the wool in three close shades (a ball of yarn is never one flat colour) and now and then the second
    const base = new THREE.Color(spec.wool);
    const shades = [strandA, flat('#' + base.clone().multiplyScalar(0.85).getHexString()), flat('#' + base.clone().lerp(new THREE.Color('#ffffff'), 0.15).getHexString())];
    const windMats = [shades[0], shades[1], shades[2], shades[0], shades[1], shades[2], strandB];
    this.group.add(this.inner);
    this.inner.add(this.body);

    // the body ball
    const bodyBall = new THREE.Mesh(new THREE.SphereGeometry(rb, 28, 20), woolM);
    bodyBall.castShadow = true;
    bodyBall.position.y = legLen + rb * 0.92;
    this.body.add(bodyBall);
    windings(bodyBall, rb, 34, rb * 0.026, windMats, r);

    // the head ball, on top
    this.head.position.y = legLen + rb * 1.84 + rh * 0.9;
    this.body.add(this.head);
    const headBall = new THREE.Mesh(new THREE.SphereGeometry(rh, 28, 20), woolM);
    headBall.castShadow = true;
    this.head.add(headBall);
    windings(headBall, rh, 22, rh * 0.03, windMats, r, true);

    // button eyes, sewn on the front (+z), a little apart
    const bt = new THREE.MeshStandardMaterial({ map: buttonTex(spec.button), roughness: 0.4, metalness: 0.05 });
    const btG = new THREE.CylinderGeometry(rh * 0.24, rh * 0.24, rh * 0.06, 24);
    btG.rotateX(Math.PI / 2);
    // the cylinder's cap UVs show the texture on the front face
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(btG, [flat(spec.button, 0.4), bt, bt]);
      const dir = new THREE.Vector3(s * 0.36, 0.18, 0.92).normalize();
      e.position.copy(dir.clone().multiplyScalar(rh * 1.0));
      e.lookAt(dir.clone().multiplyScalar(rh * 3));
      this.head.add(e);
      this.eyes.push(e);
      // a blink: a wool lid over the button
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(rh * 0.26, rh * 0.26, rh * 0.03, 24).rotateX(Math.PI / 2), strandA);
      lid.position.copy(dir.clone().multiplyScalar(rh * 1.05));
      lid.lookAt(dir.clone().multiplyScalar(rh * 3));
      lid.visible = false;
      this.head.add(lid);
      this.lids.push(lid);
      // a brow: a short thick strand above the button
      const brow = strand([new THREE.Vector3(-rh * 0.16, 0, 0), new THREE.Vector3(0, rh * 0.03, 0), new THREE.Vector3(rh * 0.16, 0, 0)], rh * 0.045, flat(INK, 0.9), 8);
      const bd = new THREE.Vector3(s * 0.36, 0.5, 0.79).normalize();
      brow.position.copy(bd.multiplyScalar(rh * 1.03));
      this.head.add(brow);
      this.brows.push(brow);
    }

    // embroidered mouths: one per shape, only one shown. Stitched in dark thread on the head's front, low
    const mouthM = flat(INK, 0.9);
    const front = (x: number, y: number) => {
      // a point on the head's surface at screen-ish (x, y), as fractions of rh
      const v = new THREE.Vector3(x, y, Math.sqrt(Math.max(0.05, 1 - x * x - y * y)));
      return v.normalize().multiplyScalar(rh * 1.02);
    };
    const curve = (bend: number, w = 0.3, y = -0.32) =>
      strand([front(-w, y + bend * 0.1), front(-w * 0.5, y - bend * 0.06), front(0, y - bend * 0.1), front(w * 0.5, y - bend * 0.06), front(w, y + bend * 0.1)], rh * 0.035, mouthM, 16);
    this.mouths.happy = curve(1);
    this.mouths.neutral = curve(0.15, 0.22);
    this.mouths.sad = curve(-0.9, 0.24);
    this.mouths.worried = strand([front(-0.24, -0.33), front(-0.12, -0.29), front(0, -0.34), front(0.12, -0.29), front(0.24, -0.33)], rh * 0.035, mouthM, 16);
    this.mouths.smug = strand([front(-0.22, -0.34), front(0, -0.36), front(0.2, -0.3), front(0.28, -0.22)], rh * 0.035, mouthM, 12);
    // open shapes: a dark felt patch with a thread rim
    const openG = new THREE.CircleGeometry(rh * 0.16, 24);
    const openM = new THREE.MeshStandardMaterial({ color: '#3a1420', roughness: 1 });
    const open = (sx: number, sy: number, y: number) => {
      const g = new THREE.Group();
      const p = new THREE.Mesh(openG, openM);
      const at = front(0, y);
      p.position.copy(at);
      p.lookAt(at.clone().multiplyScalar(3));
      p.scale.set(sx, sy, 1);
      g.add(p);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(rh * 0.16, rh * 0.03, 5, 24), mouthM);
      rim.position.copy(at);
      rim.lookAt(at.clone().multiplyScalar(3));
      rim.scale.set(sx, sy, 1);
      g.add(rim);
      return g;
    };
    this.mouths.o = open(0.75, 0.9, -0.34);
    this.mouths.shock = open(0.9, 1.25, -0.36);
    this.mouths.laugh = open(1.5, 0.85, -0.33);
    this.mouths.angry = strand([front(-0.24, -0.38), front(-0.1, -0.32), front(0.1, -0.32), front(0.24, -0.38)], rh * 0.04, mouthM, 12);
    for (const m of Object.values(this.mouths)) {
      m.visible = false;
      this.head.add(m);
    }

    // arms: a strand from the shoulder, a pom-pom hand
    const armLen = h * 0.3;
    const pomG = new THREE.SphereGeometry(h * 0.045, 12, 10);
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * rb * 0.82, legLen + rb * 1.25, 0);
      const arm = strand([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * 0.02, -armLen * 0.5, 0.02), new THREE.Vector3(0, -armLen, 0)], h * 0.024, strandA, 10);
      pivot.add(arm);
      const hand = new THREE.Mesh(pomG, woolM);
      hand.position.y = -armLen;
      hand.castShadow = true;
      pivot.add(hand);
      this.body.add(pivot);
      this.arms.push({ pivot, hand });
    }
    // legs: two strands, pom-pom feet, a little wider at the base
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * rb * 0.4, legLen + rb * 0.2, 0);
      const len = legLen + rb * 0.2;
      pivot.add(strand([new THREE.Vector3(0, 0, 0), new THREE.Vector3(s * 0.01, -len * 0.5, 0), new THREE.Vector3(0, -len + h * 0.04, 0)], h * 0.026, strandA, 8));
      const foot = new THREE.Mesh(pomG, woolM);
      foot.scale.set(1.3, 0.8, 1.6);
      foot.position.set(0, -len + h * 0.035, h * 0.02);
      foot.castShadow = true;
      pivot.add(foot);
      this.inner.add(pivot);
      this.legs.push({ pivot, hand: foot });
    }

    // a hat
    if (spec.hat && spec.hat !== 'none') {
      const hc = spec.hatColor ?? '#888';
      if (spec.hat === 'helmet') {
        const helm = new THREE.Mesh(new THREE.SphereGeometry(rh * 0.95, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), flat(hc, 0.35));
        helm.position.y = rh * 0.42;
        helm.castShadow = true;
        this.head.add(helm);
        const brim = new THREE.Mesh(new THREE.TorusGeometry(rh * 0.92, rh * 0.06, 6, 32), flat(hc, 0.35));
        brim.rotation.x = Math.PI / 2;
        brim.scale.setScalar(1.08);
        brim.position.y = rh * 0.68;
        this.head.add(brim);
      } else {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(rh * 1.04, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.36), new THREE.MeshStandardMaterial({ map: woolTex(hc, spec.seed + 5), roughness: 1 }));
        cap.position.y = rh * 0.28;
        cap.castShadow = true;
        this.head.add(cap);
      }
      if (spec.plume) {
        const pom = new THREE.Mesh(new THREE.SphereGeometry(rh * 0.24, 14, 10), new THREE.MeshStandardMaterial({ map: woolTex(spec.plume, spec.seed + 9), roughness: 1 }));
        pom.position.y = spec.hat === 'helmet' ? rh * 1.4 : rh * 1.36;
        pom.castShadow = true;
        this.head.add(pom);
      }
    }

    // the loose strand: off the body ball's side, down, then curling on the ground behind. Revealed by draw range
    const pts: THREE.Vector3[] = [];
    const by = legLen + rb * 0.92;
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 1.2;
      pts.push(new THREE.Vector3(Math.cos(a) * rb * 1.02, by + Math.sin(a) * rb * 0.3 - i * 0.01, Math.sin(a) * rb * 1.02 - i * 0.004));
    }
    pts.push(new THREE.Vector3(-rb * 1.2, by * 0.5, -rb * 0.6));
    for (let i = 0; i < 36; i++) {
      const a = i * 0.9;
      pts.push(new THREE.Vector3(-rb * 1.4 - i * 0.05 + Math.cos(a) * 0.12, 0.02, -rb * 0.8 - i * 0.03 + Math.sin(a) * 0.14));
    }
    const lg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, h * 0.016, 6, false);
    this.loose = new THREE.Mesh(lg, strandA);
    this.loose.castShadow = true;
    this.looseCount = lg.index!.count;
    lg.setDrawRange(0, 0);
    this.group.add(this.loose);

    // tangles: loops round the arms and legs, a strand between them
    for (let i = 0; i < 6; i++) {
      const lp = new THREE.Mesh(new THREE.TorusGeometry(h * 0.05, h * 0.012, 5, 18), strandA);
      lp.visible = false;
      this.loops.push(lp);
      this.group.add(lp);
    }

    this.group.visible = false;
  }

  /** Stand at p, facing the camera (yaw only), plus pose.turn. */
  place(p: THREE.Vector3, camera: THREE.Camera, pose: YarnPose) {
    const g = this.group;
    g.visible = true;
    g.position.copy(p);
    const cp = new THREE.Vector3();
    camera.getWorldPosition(cp);
    g.rotation.y = Math.atan2(cp.x - p.x, cp.z - p.z) + (pose.turn ?? 0) * 0.8;
    this.pose(pose);
  }

  hide() {
    this.group.visible = false;
  }

  /** Where a hand (0 left, 1 right) or both hands' middle (-1) is in the world, after place(): to hand them a prop. */
  handPos(i: number, out = new THREE.Vector3()) {
    this.group.updateMatrixWorld(true);
    if (i >= 0) return this.arms[i].hand.getWorldPosition(out);
    const b = new THREE.Vector3();
    this.arms[0].hand.getWorldPosition(out);
    this.arms[1].hand.getWorldPosition(b);
    return out.add(b).multiplyScalar(0.5);
  }

  private pose(p: YarnPose) {
    const h = this.h;
    // body: bob, lean, a squash with the walk
    const walking = p.walk !== undefined;
    const ph = (p.walk ?? 0) * Math.PI * 2;
    this.inner.position.y = (p.bob ?? 0) + (walking ? Math.abs(Math.sin(ph)) * h * 0.04 : 0);
    this.inner.rotation.x = p.lean ?? 0;
    this.head.rotation.z = p.tilt ?? 0;
    // legs swing
    this.legs.forEach((l, i) => {
      l.pivot.rotation.x = walking ? Math.sin(ph + i * Math.PI) * 0.6 : 0;
    });
    // arms: ease between two poses
    const A = ARM_POSE[p.arms ?? 'down'];
    const B = ARM_POSE[p.armsFrom ?? p.arms ?? 'down'];
    const k = clamp01(p.armsK ?? 1);
    const t = (p.phase ?? 0) * Math.PI * 2;
    this.arms.forEach((a, i) => {
      const s = i === 0 ? -1 : 1;
      let raise = B[i * 2] + (A[i * 2] - B[i * 2]) * k;
      let fwd = B[i * 2 + 1] + (A[i * 2 + 1] - B[i * 2 + 1]) * k;
      if (p.arms === 'flail') raise += Math.sin(t * 3 + i * 2) * 0.5 * k;
      if (p.arms === 'wave' && i === 1) raise += Math.sin(t * 4) * 0.35 * k;
      if (walking && (p.arms ?? 'down') === 'down') fwd += Math.sin(ph + i * Math.PI + Math.PI) * 0.5;
      a.pivot.rotation.set(-fwd, 0, s * raise);
    });
    // face
    for (const m of Object.values(this.mouths)) m.visible = false;
    const talking = (p.talk ?? 0) > 0.35 && p.face !== 'shock' && p.face !== 'laugh';
    const mouth = talking ? 'o' : p.face;
    (this.mouths[mouth] ?? this.mouths.neutral).visible = true;
    if (talking) (this.mouths.o as THREE.Group).scale.set(1, 0.6 + 0.6 * (p.talk ?? 0), 1);
    const brow: Record<YarnFace, [number, number]> = {
      // [angle, lift]: angle >0 = inner ends down (angry)
      neutral: [0, 0], happy: [-0.1, 0.02], laugh: [-0.15, 0.03], angry: [0.45, -0.02], shock: [-0.2, 0.06],
      worried: [-0.45, 0.03], smug: [0.15, 0], sad: [-0.35, 0.01],
    };
    const [ang, lift] = brow[p.face];
    this.brows.forEach((b, i) => {
      const s = i === 0 ? -1 : 1;
      b.rotation.set(0, 0, -s * ang);
      b.position.y = this.rh * (0.5 * 0.85) + lift * h;
    });
    const wide = p.face === 'shock' ? 1.25 : 1;
    this.eyes.forEach((e) => e.scale.setScalar(wide));
    this.lids.forEach((l) => (l.visible = !!p.blink || p.face === 'laugh'));
    // unravel: the loose strand appears from the body outwards; the body ball shrinks a little
    const u = clamp01(p.unravel ?? 0);
    (this.loose.geometry as THREE.BufferGeometry).setDrawRange(0, Math.floor((this.looseCount * u) / 6) * 6);
    this.loose.visible = u > 0.001;
    this.body.children[0].scale.setScalar(1 - 0.12 * u);
    // tangle: loops round the wrists and ankles
    const tg = clamp01(p.tangle ?? 0);
    const spots = [...this.arms.map((a) => a.hand), ...this.legs.map((l) => l.hand)];
    this.group.updateMatrixWorld(true);
    this.loops.forEach((lp, i) => {
      lp.visible = tg > i / 6;
      if (!lp.visible) return;
      const s = spots[i % spots.length];
      const w = new THREE.Vector3();
      s.getWorldPosition(w);
      this.group.worldToLocal(w);
      lp.position.copy(w).add(new THREE.Vector3(0, (i >= 4 ? 0.08 : 0.04) * h, 0));
      lp.rotation.set(Math.PI / 2 + i * 0.4, i * 0.7, 0);
      lp.scale.setScalar(0.8 + 0.4 * tg);
    });
  }
}
