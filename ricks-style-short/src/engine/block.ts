// Block people: the user's pick for "In This Town" (2026-12-14, "the same look as the reference videos"). A generic
// blocky avatar: a rounded cube head with a flat drawn face, a box torso with a printed shirt, box arms and legs that
// swing from the shoulder and hip, hair or a hat made of a few blocks, and a coloured name tag floating above.
// Same public face as YarnPerson (place, hide, handPos, the same pose fields), so a film can swap one for the other.
// Per frame only rotations, visibility and the face plane's texture change: no geometry is rebuilt.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture } from './paint';
import { clamp01, rng } from './util';
import { ARM_POSE, YarnFace, YarnPose } from './yarn';

export type BlockHair = 'spiky' | 'messy' | 'tophat' | 'cap' | 'bob' | 'none';

export interface BlockSpec {
  skin: string;
  shirt: string;
  shirt2?: string; // stripes / a print in a second colour
  print?: 'plain' | 'stripes' | 'suit' | 'hoodie';
  pants: string;
  hair: BlockHair;
  hairColor: string;
  tag?: string; // the floating name tag
  tagColors?: [string, string]; // its two alternating letter colours
  height?: number; // metres to the top of the head (default 1.2)
  seed: number;
}

const INK = '#141014';
const FACE_PX = 256;

/** a face drawn the way blocky avatar games draw them: black oval eyes with a white glint, thick brows, a line mouth */
function faceTex(face: YarnFace | 'o', blink: boolean, open = 1) {
  return canvasTexture(FACE_PX, FACE_PX, (c) => {
    c.clearRect(0, 0, FACE_PX, FACE_PX);
    c.fillStyle = INK;
    c.strokeStyle = INK;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const ex = [86, 170];
    const ey = 118;
    const wide = face === 'shock' ? 1.3 : 1;
    // eyes
    for (const x of ex) {
      if (blink || face === 'laugh') {
        c.lineWidth = 10;
        c.beginPath();
        if (face === 'laugh') c.arc(x, ey + 8, 16, Math.PI * 1.1, Math.PI * 1.9);
        else {
          c.moveTo(x - 16, ey + 2);
          c.lineTo(x + 16, ey + 2);
        }
        c.stroke();
        continue;
      }
      c.beginPath();
      c.ellipse(x, ey, 13 * wide, 22 * wide, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(x - 4, ey - 9 * wide, 5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = INK;
    }
    // brows: [inner end dy, outer end dy] in px, + = down
    const brow: Record<string, [number, number]> = {
      neutral: [0, 0], happy: [-2, 4], laugh: [-4, 4], angry: [14, -6], shock: [-14, -10], worried: [-14, 6],
      smug: [6, -4], sad: [-12, 8], o: [-2, 0],
    };
    const [bi, bo] = brow[face] ?? [0, 0];
    c.lineWidth = 11;
    for (const [s, x] of [[-1, ex[0]], [1, ex[1]]] as const) {
      c.beginPath();
      c.moveTo(x + (s < 0 ? 18 : -18), ey - 40 + bi); // inner end
      c.lineTo(x + (s < 0 ? -20 : 20), ey - 40 + bo); // outer end
      c.stroke();
    }
    // mouth
    const my = 186;
    c.lineWidth = 9;
    c.beginPath();
    switch (face) {
      case 'happy':
        c.arc(128, my - 26, 34, Math.PI * 0.2, Math.PI * 0.8);
        c.stroke();
        break;
      case 'laugh':
        c.moveTo(88, my - 10);
        c.quadraticCurveTo(128, my + 48, 168, my - 10);
        c.closePath();
        c.fill();
        break;
      case 'sad':
        c.arc(128, my + 26, 30, Math.PI * 1.2, Math.PI * 1.8);
        c.stroke();
        break;
      case 'worried':
        c.moveTo(98, my + 4);
        c.quadraticCurveTo(113, my - 8, 128, my + 2);
        c.quadraticCurveTo(143, my + 10, 158, my - 2);
        c.stroke();
        break;
      case 'angry':
        c.moveTo(96, my + 6);
        c.quadraticCurveTo(128, my - 10, 160, my + 6);
        c.stroke();
        break;
      case 'smug':
        c.moveTo(100, my);
        c.quadraticCurveTo(135, my + 8, 162, my - 14);
        c.stroke();
        break;
      case 'shock':
        c.ellipse(128, my + 4, 17, 26, 0, 0, Math.PI * 2);
        c.fill();
        break;
      case 'o':
        c.ellipse(128, my, 15, 8 + 14 * open, 0, 0, Math.PI * 2);
        c.fill();
        break;
      default:
        c.moveTo(104, my);
        c.lineTo(152, my);
        c.stroke();
    }
  });
}

function shirtTex(spec: BlockSpec) {
  const a = spec.shirt;
  const b = spec.shirt2 ?? '#ffffff';
  return canvasTexture(128, 128, (c) => {
    c.fillStyle = a;
    c.fillRect(0, 0, 128, 128);
    if (spec.print === 'stripes') {
      c.fillStyle = b;
      for (let y = 8; y < 128; y += 28) c.fillRect(0, y, 128, 12);
    } else if (spec.print === 'suit') {
      c.fillStyle = b; // the shirt under the jacket, a tie
      c.beginPath();
      c.moveTo(44, 0);
      c.lineTo(64, 60);
      c.lineTo(84, 0);
      c.fill();
      c.fillStyle = '#b8282a';
      c.fillRect(59, 6, 10, 46);
    } else if (spec.print === 'hoodie') {
      c.fillStyle = b;
      c.fillRect(30, 80, 68, 30);
      c.fillRect(50, 0, 4, 40);
      c.fillRect(74, 0, 4, 40);
    }
  });
}

/** a name tag: bold letters in two alternating colours with a dark outline, on a transparent canvas */
export function tagTex(text: string, cols: [string, string]) {
  const W = 512;
  const H = 128;
  const tex = canvasTexture(W, H, (c) => {
    c.clearRect(0, 0, W, H);
    c.font = '900 84px CapSans, Arial Black, sans-serif';
    c.textBaseline = 'middle';
    const widths = [...text].map((ch) => c.measureText(ch).width);
    let x = (W - widths.reduce((s, w) => s + w, 0)) / 2;
    c.lineJoin = 'round';
    [...text].forEach((ch, i) => {
      c.lineWidth = 14;
      c.strokeStyle = '#101010';
      c.strokeText(ch, x, H / 2 + 4);
      c.fillStyle = cols[i % 2];
      c.fillText(ch, x, H / 2 + 4);
      x += widths[i];
    });
  });
  return tex;
}

interface Limb {
  pivot: THREE.Group;
  hand: THREE.Object3D;
}

export class BlockPerson {
  readonly group = new THREE.Group();
  private inner = new THREE.Group();
  private head = new THREE.Group();
  private arms: Limb[] = [];
  private legs: Limb[] = [];
  private faceMat: THREE.MeshBasicMaterial;
  private faces = new Map<string, THREE.Texture>();
  private tag?: THREE.Sprite;
  private h: number;
  private u: number;

  constructor(readonly spec: BlockSpec) {
    const h = (this.h = spec.height ?? 1.2);
    // proportions in units: legs 2, torso 2, head 1.45; width: torso 2, arm 1, head 1.5
    const u = (this.u = h / 5.55);
    const rb = (w: number, hh: number, d: number, rad = 0.12) => new RoundedBoxGeometry(w * u, hh * u, d * u, 3, rad * u);
    const plastic = (c: string, map?: THREE.Texture) => new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : c, map, roughness: 0.55, metalness: 0 });
    const skin = plastic(spec.skin);
    const shirt = plastic(spec.shirt, shirtTex(spec));
    const shirtPlain = plastic(spec.shirt);
    const pants = plastic(spec.pants);
    const hairM = plastic(spec.hairColor);
    const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x * u, y * u, z * u);
      o.castShadow = true;
      o.receiveShadow = true;
      parent.add(o);
      return o;
    };
    this.group.add(this.inner);
    // torso
    add(this.inner, rb(2, 2, 1, 0.1), shirt, 0, 3, 0);
    // legs from the hips
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 0.5 * u, 2 * u, 0);
      add(pivot, rb(0.96, 2, 1, 0.1), pants, 0, -1, 0);
      add(pivot, rb(1.0, 0.35, 1.1, 0.1), plastic('#2a2a30'), 0, -1.85, 0.04);
      const foot = new THREE.Object3D();
      foot.position.y = -2 * u;
      pivot.add(foot);
      this.inner.add(pivot);
      this.legs.push({ pivot, hand: foot });
    }
    // arms from the shoulders
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(s * 1.5 * u, 3.75 * u, 0);
      add(pivot, rb(0.96, 0.8, 0.98, 0.1), shirtPlain, 0, -0.35, 0);
      add(pivot, rb(0.92, 1.3, 0.94, 0.12), spec.print === 'suit' || spec.print === 'hoodie' ? shirtPlain : skin, 0, -1.3, 0);
      if (spec.print === 'suit' || spec.print === 'hoodie') add(pivot, rb(0.9, 0.35, 0.92, 0.1), skin, 0, -1.85, 0);
      const hand = new THREE.Object3D();
      hand.position.y = -1.95 * u;
      pivot.add(hand);
      this.inner.add(pivot);
      this.arms.push({ pivot, hand });
    }
    // head
    this.head.position.y = 4 * u;
    this.inner.add(this.head);
    add(this.head, new THREE.CylinderGeometry(0.42 * u, 0.42 * u, 0.3 * u, 12), skin, 0, 0.1, 0); // neck
    add(this.head, rb(1.5, 1.45, 1.45, 0.28), skin, 0, 0.95, 0);
    this.faceMat = new THREE.MeshBasicMaterial({ map: faceTex('neutral', false), transparent: true, alphaTest: 0.4, depthWrite: false, toneMapped: false });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.3 * u, 1.3 * u), this.faceMat);
    face.position.set(0, 0.92 * u, 0.735 * u);
    face.renderOrder = 2;
    this.head.add(face);
    // hair / hat
    const top = 0.95 + 0.725; // the head's top in units
    switch (spec.hair) {
      case 'spiky': {
        add(this.head, rb(1.62, 0.5, 1.6, 0.15), hairM, 0, top, -0.02);
        add(this.head, rb(1.62, 0.9, 0.4, 0.12), hairM, 0, top - 0.5, -0.62);
        for (let i = 0; i < 7; i++) {
          const g = new THREE.ConeGeometry(0.32 * u, 0.9 * u, 4);
          const m = add(this.head, g, hairM, -0.6 + (i % 4) * 0.4, top + 0.45, -0.45 + Math.floor(i / 4) * 0.55);
          m.rotation.set(-0.3 + (i % 3) * 0.2, i, (i % 2 ? 1 : -1) * 0.35);
        }
        // a fringe
        for (let i = 0; i < 3; i++) {
          const m = add(this.head, new THREE.ConeGeometry(0.22 * u, 0.6 * u, 4), hairM, -0.45 + i * 0.45, top - 0.15, 0.68);
          m.rotation.set(Math.PI - 0.4, 0, (i - 1) * 0.3);
        }
        break;
      }
      case 'messy':
        add(this.head, rb(1.66, 0.55, 1.62, 0.2), hairM, 0, top + 0.05, -0.02);
        add(this.head, rb(1.66, 1.0, 0.4, 0.15), hairM, 0, top - 0.55, -0.62);
        add(this.head, rb(1.0, 0.35, 0.5, 0.12), hairM, -0.3, top - 0.12, 0.62);
        add(this.head, rb(0.6, 0.3, 0.5, 0.12), hairM, 0.45, top - 0.08, 0.6);
        break;
      case 'bob':
        add(this.head, rb(1.68, 0.6, 1.66, 0.22), hairM, 0, top, 0);
        for (const s of [-1, 1]) add(this.head, rb(0.3, 1.3, 1.5, 0.12), hairM, s * 0.82, top - 0.8, -0.05);
        add(this.head, rb(1.68, 1.4, 0.35, 0.12), hairM, 0, top - 0.8, -0.7);
        break;
      case 'cap':
        add(this.head, rb(1.62, 0.5, 1.6, 0.2), hairM, 0, top + 0.05, 0);
        add(this.head, rb(1.4, 0.12, 0.8, 0.05), hairM, 0, top - 0.12, 0.95);
        break;
      case 'tophat':
        add(this.head, new THREE.CylinderGeometry(1.25 * u, 1.25 * u, 0.12 * u, 24), hairM, 0, top + 0.06, 0);
        add(this.head, new THREE.CylinderGeometry(0.75 * u, 0.78 * u, 1.3 * u, 24), hairM, 0, top + 0.75, 0);
        add(this.head, new THREE.CylinderGeometry(0.79 * u, 0.79 * u, 0.22 * u, 24), plastic('#b8282a'), 0, top + 0.25, 0);
        break;
    }
    if (spec.tag) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex(spec.tag, spec.tagColors ?? ['#ffe14a', '#4ab8ff']), depthTest: false, transparent: true }));
      sp.renderOrder = 10;
      sp.scale.set(h * 0.62, h * 0.155, 1);
      sp.position.y = h + (spec.hair === 'tophat' ? 1.3 * u : 0.45 * u) + h * 0.05;
      this.group.add(sp);
      this.tag = sp;
    }
    this.group.visible = false;
  }

  /** the name tag on or off (on by default) */
  showTag(on: boolean) {
    if (this.tag) this.tag.visible = on;
  }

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

  handPos(i: number, out = new THREE.Vector3()) {
    this.group.updateMatrixWorld(true);
    if (i >= 0) return this.arms[i].hand.getWorldPosition(out);
    const b = new THREE.Vector3();
    this.arms[0].hand.getWorldPosition(out);
    this.arms[1].hand.getWorldPosition(b);
    return out.add(b).multiplyScalar(0.5);
  }

  private faceFor(face: YarnFace | 'o', blink: boolean, open: number) {
    const k = `${face}|${blink ? 1 : 0}|${Math.round(open * 3)}`;
    let t = this.faces.get(k);
    if (!t) {
      t = faceTex(face, blink, Math.round(open * 3) / 3);
      this.faces.set(k, t);
    }
    return t;
  }

  private pose(p: YarnPose) {
    const h = this.h;
    const walking = p.walk !== undefined;
    const ph = (p.walk ?? 0) * Math.PI * 2;
    this.inner.position.y = (p.bob ?? 0) + (walking ? Math.abs(Math.sin(ph)) * h * 0.03 : 0);
    this.inner.rotation.x = p.lean ?? 0;
    this.head.rotation.z = p.tilt ?? 0;
    this.legs.forEach((l, i) => {
      l.pivot.rotation.x = walking ? Math.sin(ph + i * Math.PI) * 0.7 : 0;
    });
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
      if (walking && (p.arms ?? 'down') === 'down') fwd += Math.sin(ph + i * Math.PI + Math.PI) * 0.6;
      // blocky arms hang straight: a smaller sideways raise than the yarn people's
      a.pivot.rotation.set(-fwd, 0, s * Math.max(0, raise - 0.18));
    });
    const talking = (p.talk ?? 0) > 0.35 && p.face !== 'shock' && p.face !== 'laugh';
    this.faceMat.map = talking ? this.faceFor('o', false, p.talk ?? 0) : this.faceFor(p.face, !!p.blink, 0);
    this.faceMat.needsUpdate = true;
  }
}

export interface BlockCrowdSpec {
  shirts: string[];
  pants: string[];
  skins: string[];
  hair: string[];
  n: number;
  height?: number;
  seed: number;
}

export interface BlockMember {
  x: number;
  z: number;
  yaw: number;
  run?: number;
  march?: number;
  scale?: number;
  pike?: boolean;
  y?: number;
  lean?: number;
}

const CPARTS = ['torso', 'head', 'hair', 'face', 'legL', 'legR', 'armL', 'armR'] as const;

/** a crowd of block people: instanced parts, one shared face, each a different shirt, skin and hair */
export class BlockCrowd {
  readonly group = new THREE.Group();
  private meshes: Record<string, THREE.InstancedMesh> = {};
  private used = 0;
  private n: number;
  private h: number;
  private u: number;
  private cols: { shirt: THREE.Color; pants: THREE.Color; skin: THREE.Color; hair: THREE.Color }[] = [];
  private M = new THREE.Matrix4();
  private T = new THREE.Matrix4();
  private R = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private E = new THREE.Euler();
  private S = new THREE.Vector3();
  private P = new THREE.Vector3();

  constructor(spec: BlockCrowdSpec) {
    const h = (this.h = spec.height ?? 1.15);
    const u = (this.u = h / 5.55);
    this.n = spec.n;
    const r = rng(spec.seed);
    const mat = () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 });
    const mk = (name: string, g: THREE.BufferGeometry, m: THREE.Material) => {
      const im = new THREE.InstancedMesh(g, m, spec.n);
      im.castShadow = true;
      im.receiveShadow = true;
      im.count = 0;
      im.frustumCulled = false;
      this.meshes[name] = im;
      this.group.add(im);
    };
    const rb = (w: number, hh: number, d: number, rad = 0.12) => new RoundedBoxGeometry(w * u, hh * u, d * u, 2, rad * u);
    mk('torso', rb(2, 2, 1, 0.1), mat());
    mk('head', rb(1.5, 1.45, 1.45, 0.28), mat());
    mk('hair', rb(1.62, 0.5, 1.6, 0.18), mat());
    mk('face', new THREE.PlaneGeometry(1.3 * u, 1.3 * u), new THREE.MeshBasicMaterial({ map: faceTex('happy', false), transparent: true, alphaTest: 0.4, depthWrite: false, toneMapped: false }));
    // limbs hang from their pivot (geometry translated down)
    mk('legL', rb(0.96, 2, 1, 0.1).translate(0, -u, 0), mat());
    mk('legR', rb(0.96, 2, 1, 0.1).translate(0, -u, 0), mat());
    mk('armL', rb(0.96, 2, 1, 0.1).translate(0, -u, 0), mat());
    mk('armR', rb(0.96, 2, 1, 0.1).translate(0, -u, 0), mat());
    const pick = (a: string[]) => new THREE.Color(a[Math.floor(r() * a.length)]);
    for (let i = 0; i < spec.n; i++) this.cols.push({ shirt: pick(spec.shirts), pants: pick(spec.pants), skin: pick(spec.skins), hair: pick(spec.hair) });
  }

  begin() {
    this.used = 0;
  }

  put(m: BlockMember) {
    if (this.used >= this.n) return;
    const i = this.used++;
    const u = this.u;
    const h = this.h;
    const k = m.scale ?? 1;
    const run = m.run !== undefined;
    const marching = m.march !== undefined;
    const ph = ((m.run ?? m.march ?? 0) as number) * Math.PI * 2;
    const bob = run ? Math.abs(Math.sin(ph)) * h * 0.06 : marching ? Math.abs(Math.sin(ph)) * h * 0.03 : 0;
    const swing = run ? 0.9 : marching ? 0.5 : 0;
    this.E.set(m.lean ?? (run ? 0.2 : 0), m.yaw, 0, 'YXZ');
    this.Q.setFromEuler(this.E);
    this.M.compose(this.P.set(m.x, (m.y ?? 0) + bob, m.z), this.Q, this.S.setScalar(k));
    const c = this.cols[i];
    const at = (x: number, y: number, z: number, rx = 0) => {
      this.T.copy(this.M).multiply(this.R.makeTranslation(x * u, y * u, z * u));
      if (rx) this.T.multiply(this.R.makeRotationX(rx));
      return this.T;
    };
    const set = (name: string, mtx: THREE.Matrix4, col?: THREE.Color) => {
      const im = this.meshes[name];
      im.setMatrixAt(i, mtx);
      if (col) im.setColorAt(i, col);
    };
    set('torso', at(0, 3, 0), c.shirt);
    set('head', at(0, 4.95, 0), c.skin);
    set('hair', at(0, 5.72, -0.02), c.hair);
    set('face', at(0, 4.92, 0.735));
    set('legL', at(-0.5, 2, 0, Math.sin(ph) * swing), c.pants);
    set('legR', at(0.5, 2, 0, -Math.sin(ph) * swing), c.pants);
    set('armL', at(-1.5, 4, 0, -Math.sin(ph) * swing), c.shirt);
    set('armR', at(1.5, 4, 0, Math.sin(ph) * swing), c.shirt);
  }

  end() {
    for (const name of CPARTS) {
      const im = this.meshes[name];
      im.count = this.used;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }
}
