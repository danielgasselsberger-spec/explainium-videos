// The cast: blocky toy-like people built from boxes. Our own design (rounded cube head with big drawn eyes,
// box torso and limbs), not any game's avatar. Faces are drawn on a canvas and swapped per frame.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Action, Face, Look } from '../types';
import { canvasTex, clamp, col, hash, roundRect, shade, strHash, textPlane } from './util';

export interface Blocky {
  root: THREE.Group; // on the ground; position, turn, scale
  body: THREE.Group; // bob and lean
  torso: THREE.Mesh;
  head: THREE.Group;
  face: THREE.Mesh;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  handR: THREE.Object3D; // where held props go
  label: THREE.Mesh | null;
  mats: THREE.MeshStandardMaterial[];
  look: Required<Pick<Look, 'skin' | 'shirt' | 'pants'>> & Look;
  seed: number;
  height: number;
  headY: number; // head centre above the root at scale 1
  headSize: number; // head width at scale 1 (close shots frame on it)
}

const SKINS = ['#f2c9a0', '#e0ac7e', '#c68a5a', '#9a6440', '#6e4428', '#f5d6b8', '#d9a066'];
const SHIRTS = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#f06292', '#3949ab', '#ffffff', '#212121'];
const PANTS = ['#263238', '#3e2723', '#1a237e', '#424242', '#5d4037', '#0d47a1', '#2e7d32'];
const HAIRS = ['#2b1b12', '#4a2f1b', '#d9a441', '#111111', '#a0522d', '#e8e0d0', '#b71c1c'];

/** Fill in a look from a seed so every unnamed extra still looks different. */
export function fullLook(look: Look, seed: number): Blocky['look'] {
  const pick = <T,>(a: T[], k: number) => a[Math.floor(hash(seed * 13.7 + k) * a.length)];
  return {
    skin: look.skin ?? pick(SKINS, 1),
    shirt: look.shirt ?? pick(SHIRTS, 2),
    pants: look.pants ?? pick(PANTS, 3),
    shoes: look.shoes ?? '#1b1b1b',
    hair: look.hair ?? (['short', 'swoop', 'long', 'cap', 'bun', 'messy', 'spiky'] as const)[Math.floor(hash(seed * 7.1 + 4) * 7)],
    hairColor: look.hairColor ?? pick(HAIRS, 5),
    glasses: look.glasses ?? false,
    beard: look.beard ?? false,
    shirtText: look.shirtText,
    height: look.height ?? 1,
    width: look.width ?? 1,
    jacket: look.jacket ?? false,
    gloves: look.gloves,
    scarf: look.scarf,
    faceStyle: look.faceStyle ?? 'simple',
    kind: look.kind ?? 'person',
  };
}

function mat(c: string, rough = 0.55) {
  return new THREE.MeshStandardMaterial({ color: col(c), roughness: rough, metalness: 0.02 });
}

function box(w: number, h: number, d: number, m: THREE.Material, r = 0.06) {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(g, m);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function makeBlocky(lookIn: Look, key: string): Blocky {
  const seed = strHash(key);
  const look = fullLook(lookIn, seed);
  if (look.kind === 'dog' || look.kind === 'cat') return makePet(look, seed);
  const height = look.height ?? 1;
  const W = look.width ?? 1;
  const mats: THREE.MeshStandardMaterial[] = [];
  const M = (c: string, r?: number) => {
    const m = mat(c, r);
    mats.push(m);
    return m;
  };
  const skin = M(look.skin);
  const shirt = M(look.shirt);
  const pants = M(look.pants);
  const shoes = M(look.shoes ?? '#1b1b1b', 0.4);

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // legs: pivots at the hips
  const mkLeg = (sx: number) => {
    const p = new THREE.Group();
    p.position.set(sx * 0.25 * W, 1.0, 0);
    const leg = box(0.47 * W, 0.86, 0.5, pants, 0.05);
    leg.position.y = -0.43;
    const shoe = box(0.5 * W, look.jacket ? 0.3 : 0.18, 0.58, shoes, 0.05);
    shoe.position.set(0, look.jacket ? -0.85 : -0.91, 0.03);
    p.add(leg, shoe);
    body.add(p);
    return p;
  };
  const legR = mkLeg(-1);
  const legL = mkLeg(1);

  // torso with an optional chest print
  const torso = box(1.02 * W, 0.98, 0.52, shirt, 0.07);
  torso.position.y = 1.47;
  body.add(torso);
  if (look.jacket) {
    // puffy jacket: a thicker shell, a darker hem band, a collar and a zip line
    const shell = box(1.1 * W, 0.62, 0.6, shirt, 0.12);
    shell.position.y = 1.62;
    const hem = box(1.08 * W, 0.2, 0.58, M(shade(look.shirt, 0.72)), 0.06);
    hem.position.y = 1.06;
    const zip = box(0.04, 0.9, 0.02, M('#f2f2f2', 0.3), 0);
    zip.position.set(0, 1.46, 0.31);
    body.add(shell, hem, zip);
  }
  if (look.scarf) {
    const sm = M(look.scarf, 0.9);
    const ring = box(0.8, 0.2, 0.62, sm, 0.08);
    ring.position.y = 1.98;
    const tail = box(0.22, 0.6, 0.08, sm, 0.04);
    tail.position.set(0.18, 1.66, 0.34);
    tail.rotation.z = 0.08;
    body.add(ring, tail);
  }
  if (look.shirtText) {
    const t = textPlane(look.shirtText, { w: 0.7 * W, h: 0.4, bg: 'none', fg: shade(look.shirt, 0.45) === look.shirt ? '#fff' : contrast(look.shirt) });
    t.position.set(0, 1.5, 0.265);
    body.add(t);
  }

  // arms: pivots at the shoulders; the last 0.22 m is the hand (skin)
  const mkArm = (sx: number) => {
    const p = new THREE.Group();
    p.position.set(sx * (0.51 * W + (look.jacket ? 0.27 : 0.21)), 1.86, 0);
    const sleeve = box(look.jacket ? 0.46 : 0.4, 0.7, look.jacket ? 0.5 : 0.44, shirt, look.jacket ? 0.1 : 0.05);
    sleeve.position.y = -0.32;
    const hand = box(look.gloves ? 0.44 : 0.38, 0.3, look.gloves ? 0.46 : 0.42, look.gloves ? M(look.gloves, 0.85) : skin, 0.1);
    hand.position.y = -0.8;
    p.add(sleeve, hand);
    body.add(p);
    return { p, hand };
  };
  const R = mkArm(-1);
  const L = mkArm(1);
  const handR = new THREE.Object3D();
  handR.position.set(0, -0.95, 0.15);
  R.p.add(handR);

  // head: a rounded cube with the face drawn on a plane just in front
  const head = new THREE.Group();
  head.position.y = 1.97;
  const hs = 1 + (1 - height) * 0.55; // children get relatively bigger heads
  head.scale.setScalar(hs);
  const skull = box(0.86, 0.84, 0.82, skin, 0.16);
  skull.position.y = 0.44;
  head.add(skull);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 0.8),
    new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  face.position.set(0, 0.42, 0.413);
  face.userData.style = look.faceStyle;
  face.renderOrder = 2;
  head.add(face);
  addHair(head, look, M);
  if (look.glasses) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.26), new THREE.MeshBasicMaterial({ map: glassesTex(), transparent: true, depthWrite: false }));
    g.position.set(0, 0.5, 0.422);
    g.renderOrder = 3;
    head.add(g);
  }
  if (look.beard) {
    const b = box(0.88, 0.26, 0.2, M(look.hairColor ?? '#2b1b12', 0.9), 0.08);
    b.position.set(0, 0.1, 0.36);
    head.add(b);
  }
  body.add(head);

  root.scale.setScalar(height);
  return { root, body, torso, head, face, armL: L.p, armR: R.p, legL, legR, handR, label: null, mats, look, seed, height, headY: 2.42 * (1 + (1 - height) * 0.15), headSize: 0.86 * hs };
}

function contrast(hex: string) {
  const c = col(hex);
  return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 > 0.55 ? '#111111' : '#ffffff';
}

function addHair(head: THREE.Group, look: Look, M: (c: string, r?: number) => THREE.MeshStandardMaterial) {
  const hc = look.hairColor ?? '#2b1b12';
  const hm = M(hc, 0.8);
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, m = hm, r = 0.06) => {
    const b = box(w, h, d, m, r);
    b.position.set(x, y, z);
    head.add(b);
    return b;
  };
  switch (look.hair) {
    case 'short':
      add(0.92, 0.2, 0.88, 0, 0.9, -0.02);
      add(0.92, 0.42, 0.2, 0, 0.7, -0.36);
      break;
    case 'swoop': {
      // a big chunky fringe swept to one side, spikes on top: the toy-hair look
      add(0.96, 0.26, 0.92, 0, 0.9, -0.03);
      add(0.96, 0.5, 0.24, 0, 0.66, -0.38);
      add(0.18, 0.5, 0.8, -0.48, 0.66, -0.06);
      add(0.18, 0.5, 0.8, 0.48, 0.66, -0.06);
      const fr = add(0.7, 0.26, 0.24, -0.12, 0.8, 0.36);
      fr.rotation.z = 0.25;
      const fr2 = add(0.4, 0.22, 0.22, 0.28, 0.84, 0.36);
      fr2.rotation.z = -0.35;
      for (let i = 0; i < 6; i++) {
        const sp = add(0.24, 0.34, 0.3, -0.36 + i * 0.145, 1.08 + (i % 2) * 0.05, -0.1 + ((i * 37) % 3) * 0.08);
        sp.rotation.z = (i - 2.5) * 0.25;
        sp.rotation.x = -0.25;
      }
      break;
    }
    case 'messy': {
      add(0.94, 0.24, 0.9, 0, 0.9, -0.02);
      add(0.94, 0.48, 0.22, 0, 0.68, -0.37);
      for (let i = 0; i < 7; i++) {
        const sp = add(0.3, 0.26, 0.3, -0.36 + (i % 4) * 0.24, 1.02 + Math.floor(i / 4) * 0.08, -0.25 + Math.floor(i / 4) * 0.35);
        sp.rotation.set((i % 3) * 0.3 - 0.3, i * 0.7, (i % 2 ? 1 : -1) * 0.3);
      }
      break;
    }
    case 'spiky':
      add(0.92, 0.16, 0.88, 0, 0.9, -0.02);
      for (let i = 0; i < 5; i++) {
        const s = add(0.2, 0.32, 0.2, -0.34 + i * 0.17, 1.06, -0.05 + (i % 2) * 0.12);
        s.rotation.z = (i - 2) * 0.22;
      }
      break;
    case 'long':
      add(0.94, 0.2, 0.9, 0, 0.9, -0.02);
      add(0.94, 1.0, 0.22, 0, 0.45, -0.38);
      add(0.16, 0.85, 0.7, -0.47, 0.5, -0.05);
      add(0.16, 0.85, 0.7, 0.47, 0.5, -0.05);
      break;
    case 'bun':
      add(0.92, 0.2, 0.88, 0, 0.9, -0.02);
      add(0.36, 0.34, 0.34, 0, 1.1, -0.18, hm, 0.15);
      break;
    case 'pigtails':
      add(0.92, 0.2, 0.88, 0, 0.9, -0.02);
      add(0.26, 0.5, 0.26, -0.56, 0.55, -0.1, hm, 0.1);
      add(0.26, 0.5, 0.26, 0.56, 0.55, -0.1, hm, 0.1);
      break;
    case 'mohawk':
      add(0.2, 0.36, 0.86, 0, 1.0, -0.02);
      break;
    case 'cap': {
      const cm = M(look.shirt ?? '#e53935', 0.6);
      add(0.92, 0.24, 0.9, 0, 0.92, -0.02, cm);
      add(0.84, 0.06, 0.4, 0, 0.82, 0.55, cm, 0.02);
      break;
    }
    case 'beanie': {
      const cm = M(shade(look.shirt ?? '#3949ab', 0.8), 0.95);
      add(0.94, 0.34, 0.9, 0, 0.92, -0.02, cm, 0.12);
      break;
    }
    case 'hood': {
      const cm = M(look.shirt ?? '#424242', 0.9);
      add(1.0, 0.18, 0.96, 0, 0.94, -0.04, cm);
      add(0.16, 0.86, 0.9, -0.52, 0.44, -0.06, cm);
      add(0.16, 0.86, 0.9, 0.52, 0.44, -0.06, cm);
      add(1.0, 0.86, 0.16, 0, 0.44, -0.48, cm);
      break;
    }
    case 'tophat': {
      const cm = M('#151515', 0.5);
      add(1.1, 0.06, 1.06, 0, 0.88, 0, cm, 0.02);
      add(0.72, 0.62, 0.7, 0, 1.2, 0, cm, 0.04);
      break;
    }
    case 'crown': {
      const cm = new THREE.MeshStandardMaterial({ color: '#ffc928', metalness: 0.8, roughness: 0.25, emissive: '#5a3a00', emissiveIntensity: 0.3 });
      add(0.9, 0.18, 0.86, 0, 0.95, 0, cm, 0.02);
      for (let i = 0; i < 4; i++) {
        const p = add(0.16, 0.2, 0.16, -0.33 + i * 0.22, 1.12, 0.36, cm, 0.02);
        p.rotation.y = Math.PI / 4;
      }
      break;
    }
    case 'helmet': {
      const cm = M('#fbc02d', 0.35);
      add(0.98, 0.42, 0.96, 0, 0.88, -0.02, cm, 0.18);
      break;
    }
    default:
      break;
  }
}

function glassesTex() {
  return canvasTex('glasses', 256, 86, (g, W, H) => {
    g.strokeStyle = '#111';
    g.lineWidth = 9;
    roundRect(g, 14, 10, 98, 66, 16);
    g.stroke();
    roundRect(g, 144, 10, 98, 66, 16);
    g.stroke();
    g.beginPath();
    g.moveTo(112, 36);
    g.lineTo(144, 36);
    g.stroke();
    g.fillStyle = 'rgba(200,230,255,0.25)';
    roundRect(g, 18, 14, 90, 58, 14);
    g.fill();
    roundRect(g, 148, 14, 90, 58, 14);
    g.fill();
  });
}

// ---------- faces ----------

/** The face texture for an expression, a mouth opening (0-1, talking) and a blink. */
export function faceTex(face: Face, open: number, blink: boolean, style = 'simple') {
  const o = Math.round(clamp(open) * 3); // 4 mouth steps
  const key = `face|${style}|${face}|${o}|${blink ? 1 : 0}`;
  return canvasTex(key, 256, 256, (g) => (style === 'toon' ? drawFace(g, face, o / 3, blink) : drawSimple(g, face, o / 3, blink)));
}

/** The simple toy face (round 1 against the reference): small dark oval eyes with a glint, thin brows, a small
 * mouth. Expressions live mostly in the brows and the mouth. */
function drawSimple(g: CanvasRenderingContext2D, face: Face, open: number, blink: boolean) {
  const ink = '#1d1410';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const EY = 122;
  const EX = [94, 162];
  const big = face === 'shock' || face === 'scared';
  if (face === 'love' || face === 'excited' || face === 'nervous') {
    g.fillStyle = 'rgba(255,110,120,0.3)';
    g.beginPath();
    g.ellipse(62, 160, 18, 10, 0, 0, Math.PI * 2);
    g.ellipse(194, 160, 18, 10, 0, 0, Math.PI * 2);
    g.fill();
  }
  const dot = (x: number, lid = 0) => {
    if (big) {
      g.fillStyle = '#fff';
      g.strokeStyle = ink;
      g.lineWidth = 5;
      g.beginPath();
      g.ellipse(x, EY, 20, 25, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = ink;
      g.beginPath();
      g.arc(x, EY + 2, 7, 0, Math.PI * 2);
      g.fill();
      return;
    }
    g.save();
    g.beginPath();
    g.ellipse(x, EY, 14, 21, 0, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = ink;
    g.fillRect(x - 15, EY - 22, 30, 44);
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x - 4, EY - 8, 5, 0, Math.PI * 2);
    g.fill();
    if (lid > 0) {
      g.globalCompositeOperation = 'destination-out';
      g.fillRect(x - 15, EY - 22, 30, 44 * lid);
      g.globalCompositeOperation = 'source-over';
    }
    g.restore();
  };
  const arc = (x: number, up: boolean) => {
    g.strokeStyle = ink;
    g.lineWidth = 7;
    g.beginPath();
    if (up) g.arc(x, EY + 8, 14, Math.PI * 1.15, Math.PI * 1.85);
    else g.arc(x, EY - 6, 14, Math.PI * 0.15, Math.PI * 0.85);
    g.stroke();
  };
  if (face === 'love') {
    for (const x of EX) {
      g.fillStyle = '#ff2d55';
      g.beginPath();
      g.moveTo(x, EY + 16);
      g.bezierCurveTo(x - 26, EY, x - 14, EY - 22, x, EY - 8);
      g.bezierCurveTo(x + 14, EY - 22, x + 26, EY, x, EY + 16);
      g.fill();
    }
  } else if (face === 'dead') {
    g.strokeStyle = ink;
    g.lineWidth = 7;
    for (const x of EX) {
      g.beginPath();
      g.moveTo(x - 12, EY - 12);
      g.lineTo(x + 12, EY + 12);
      g.moveTo(x + 12, EY - 12);
      g.lineTo(x - 12, EY + 12);
      g.stroke();
    }
  } else if (blink || face === 'sleepy') {
    arc(EX[0], false);
    arc(EX[1], false);
  } else if (face === 'wink') {
    dot(EX[0]);
    arc(EX[1], true);
  } else {
    const lid = face === 'smug' || face === 'evil' ? 0.42 : face === 'sad' || face === 'cry' ? 0.2 : 0;
    dot(EX[0], lid);
    dot(EX[1], lid);
  }
  // brows
  if (face !== 'dead') {
    g.strokeStyle = ink;
    g.lineWidth = 6;
    const by = EY - (big ? 40 : 34);
    let inner = by;
    let outer = by;
    if (face === 'angry' || face === 'evil') (inner = by + 12), (outer = by - 6);
    if (face === 'sad' || face === 'cry' || face === 'scared' || face === 'nervous') (inner = by - 8), (outer = by + 6);
    if (face === 'shock' || face === 'excited') (inner = by - 8), (outer = by - 8);
    const br = (x: number, side: number, i: number, o: number) => {
      g.beginPath();
      g.moveTo(x - side * 18, o);
      g.quadraticCurveTo(x, Math.min(i, o) - 4, x + side * 18, i);
      g.stroke();
    };
    if (face === 'smug') {
      br(EX[0], 1, by + 2, by + 2);
      br(EX[1], -1, by - 10, by - 12);
    } else {
      br(EX[0], 1, inner, outer);
      br(EX[1], -1, inner, outer);
    }
  }
  if (face === 'cry') {
    g.fillStyle = 'rgba(80,170,255,0.85)';
    g.fillRect(EX[0] - 5, EY + 22, 10, 90);
    g.fillRect(EX[1] - 5, EY + 22, 10, 90);
  }
  if (face === 'nervous' || face === 'scared') {
    g.fillStyle = 'rgba(120,200,255,0.95)';
    g.beginPath();
    g.moveTo(214, 60);
    g.quadraticCurveTo(230, 88, 214, 96);
    g.quadraticCurveTo(198, 88, 214, 60);
    g.fill();
  }
  // mouth
  const MY = 182;
  g.strokeStyle = ink;
  g.lineWidth = 6;
  if (open > 0) {
    const sad = face === 'sad' || face === 'cry' || face === 'scared' || face === 'angry';
    const w = 14 + 6 * open;
    const h = 8 + 18 * open;
    g.fillStyle = '#4a1a1a';
    g.beginPath();
    if (sad || face === 'shock') g.ellipse(128, MY + 4, w * 0.8, h * 0.6, 0, 0, Math.PI * 2);
    else {
      g.moveTo(128 - w, MY - 2);
      g.lineTo(128 + w, MY - 2);
      g.quadraticCurveTo(128 + w, MY + h, 128, MY + h);
      g.quadraticCurveTo(128 - w, MY + h, 128 - w, MY - 2);
    }
    g.fill();
    return;
  }
  g.beginPath();
  switch (face) {
    case 'happy':
    case 'love':
    case 'wink':
    case 'excited':
      g.arc(128, MY - 16, 22, Math.PI * 0.2, Math.PI * 0.8);
      break;
    case 'evil':
      g.arc(128, MY - 20, 26, Math.PI * 0.15, Math.PI * 0.85);
      break;
    case 'sad':
    case 'cry':
      g.arc(128, MY + 18, 18, Math.PI * 1.2, Math.PI * 1.8);
      break;
    case 'shock':
      g.fillStyle = '#4a1a1a';
      g.ellipse(128, MY + 2, 9, 12, 0, 0, Math.PI * 2);
      g.fill();
      break;
    case 'scared':
    case 'nervous':
      g.moveTo(110, MY + 2);
      for (let i = 0; i <= 6; i++) g.lineTo(110 + i * 6, MY + 2 + (i % 2 ? -4 : 4));
      break;
    case 'angry':
      g.moveTo(114, MY + 4);
      g.lineTo(142, MY + 4);
      break;
    case 'smug':
      g.moveTo(114, MY + 2);
      g.quadraticCurveTo(134, MY + 6, 146, MY - 6);
      break;
    case 'dead':
    case 'sleepy':
      g.moveTo(118, MY + 2);
      g.lineTo(138, MY + 2);
      break;
    default:
      g.moveTo(116, MY);
      g.quadraticCurveTo(128, MY + 6, 140, MY);
  }
  g.stroke();
}

/** A four-legged blocky pet. Uses the same rig names so the director can drive it: armL/armR are the front legs,
 * legL/legR the back legs. skin is the fur, shirt the collar. */
function makePet(look: Blocky['look'], seed: number): Blocky {
  const mats: THREE.MeshStandardMaterial[] = [];
  const M = (c: string, r = 0.8) => {
    const m = mat(c, r);
    mats.push(m);
    return m;
  };
  const fur = M(look.skin === undefined ? '#c9a27a' : look.skin);
  const dark = M(shade(look.skin, 0.7));
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const s = look.kind === 'cat' ? 0.8 : 1;
  const torso = box(0.7 * s, 0.6 * s, 1.2 * s, fur, 0.18);
  torso.position.set(0, 0.85 * s, 0);
  body.add(torso);
  const leg = (x: number, z: number) => {
    const p = new THREE.Group();
    p.position.set(x * s, 0.7 * s, z * s);
    const l = box(0.22 * s, 0.6 * s, 0.24 * s, fur, 0.08);
    l.position.y = -0.33 * s;
    const paw = box(0.25 * s, 0.1 * s, 0.3 * s, M('#f3e9dd'), 0.04);
    paw.position.set(0, -0.62 * s, 0.03);
    p.add(l, paw);
    body.add(p);
    return p;
  };
  const armR = leg(-0.22, 0.42);
  const armL = leg(0.22, 0.42);
  const legR = leg(-0.22, -0.42);
  const legL = leg(0.22, -0.42);
  const head = new THREE.Group();
  head.position.set(0, 1.15 * s, 0.6 * s);
  const skull = box(0.78 * s, 0.68 * s, 0.66 * s, fur, 0.2);
  skull.position.y = 0.2 * s;
  head.add(skull);
  if (look.kind === 'dog') {
    const snout = box(0.42, 0.28, 0.3, M('#f3e9dd'), 0.12);
    snout.position.set(0, 0.06, 0.42);
    const nose = box(0.16, 0.1, 0.08, M('#1b1b1b', 0.3), 0.04);
    nose.position.set(0, 0.17, 0.58);
    const earL = box(0.14, 0.42, 0.24, dark, 0.07);
    earL.position.set(0.42, 0.18, 0);
    earL.rotation.z = 0.25;
    const earR = earL.clone();
    earR.position.x = -0.42;
    earR.rotation.z = -0.25;
    head.add(snout, nose, earL, earR);
  } else {
    for (const x of [-0.24, 0.24]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.26, 4), fur);
      ear.position.set(x, 0.62, 0);
      ear.rotation.y = Math.PI / 4;
      head.add(ear);
    }
  }
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7 * s, 0.7 * s),
    new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  face.position.set(0, 0.12 * s, 0.335 * s);
  face.userData.style = 'simple';
  face.renderOrder = 2;
  head.add(face);
  if (look.shirt) {
    const collar = box(0.74 * s, 0.12 * s, 0.4 * s, M(look.shirt, 0.5), 0.05);
    collar.position.set(0, 1.0 * s, 0.5 * s);
    body.add(collar);
  }
  const tail = box(0.12 * s, 0.12 * s, 0.5 * s, fur, 0.05);
  tail.position.set(0, 1.05 * s, -0.75 * s);
  tail.rotation.x = 0.7;
  body.add(tail);
  body.add(head);
  const handR = new THREE.Object3D();
  handR.position.set(0, 0.05, 0.6);
  head.add(handR); // pets carry things in the mouth
  return { root, body, torso, head, face, armL, armR, legL, legR, handR, label: null, mats, look, seed, height: 1, headY: 1.35 * s, headSize: 0.78 * s };
}

function drawFace(g: CanvasRenderingContext2D, face: Face, open: number, blink: boolean) {
  const ink = '#141414';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const EY = 112; // eye line
  const EX = [80, 176];
  const big = face === 'shock' || face === 'scared' || face === 'excited';
  const ew = big ? 34 : 28;
  const eh = big ? 44 : 36;

  // cheeks
  if (face === 'love' || face === 'happy' || face === 'excited' || face === 'nervous') {
    g.fillStyle = 'rgba(255,110,120,0.35)';
    g.beginPath();
    g.ellipse(48, 160, 22, 13, 0, 0, Math.PI * 2);
    g.ellipse(208, 160, 22, 13, 0, 0, Math.PI * 2);
    g.fill();
  }

  // eyes
  const closedArc = (x: number, up: boolean) => {
    g.strokeStyle = ink;
    g.lineWidth = 9;
    g.beginPath();
    if (up) g.arc(x, EY + 10, 22, Math.PI * 1.1, Math.PI * 1.9);
    else g.arc(x, EY - 6, 22, Math.PI * 0.1, Math.PI * 0.9);
    g.stroke();
  };
  const openEye = (x: number, lid = 0, pupil = 1, look = 0) => {
    g.fillStyle = '#ffffff';
    g.strokeStyle = ink;
    g.lineWidth = 7;
    g.beginPath();
    g.ellipse(x, EY, ew, eh, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.save();
    g.beginPath();
    g.ellipse(x, EY, ew - 3, eh - 3, 0, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = ink;
    const pr = (big ? 13 : 17) * pupil;
    g.beginPath();
    g.ellipse(x + look, EY + 4, pr, pr * 1.15, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(x + look - pr * 0.35, EY - pr * 0.35, pr * 0.35, 0, Math.PI * 2);
    g.fill();
    if (face === 'excited') {
      g.beginPath();
      g.arc(x + look + pr * 0.4, EY + pr * 0.45, pr * 0.2, 0, Math.PI * 2);
      g.fill();
    }
    if (lid > 0) {
      g.fillStyle = '#00000000';
      g.globalCompositeOperation = 'destination-out';
      g.fillRect(x - ew, EY - eh, ew * 2, eh * 2 * lid);
      g.globalCompositeOperation = 'source-over';
    }
    g.restore();
    if (lid > 0) {
      g.strokeStyle = ink;
      g.lineWidth = 8;
      g.beginPath();
      g.moveTo(x - ew, EY - eh + eh * 2 * lid);
      g.lineTo(x + ew, EY - eh + eh * 2 * lid);
      g.stroke();
    }
  };
  const heart = (x: number, y: number, s: number) => {
    g.fillStyle = '#ff2d55';
    g.beginPath();
    g.moveTo(x, y + s * 0.9);
    g.bezierCurveTo(x - s * 1.4, y - s * 0.1, x - s * 0.7, y - s * 1.2, x, y - s * 0.35);
    g.bezierCurveTo(x + s * 0.7, y - s * 1.2, x + s * 1.4, y - s * 0.1, x, y + s * 0.9);
    g.fill();
  };
  const xEye = (x: number) => {
    g.strokeStyle = ink;
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(x - 18, EY - 18);
    g.lineTo(x + 18, EY + 18);
    g.moveTo(x + 18, EY - 18);
    g.lineTo(x - 18, EY + 18);
    g.stroke();
  };

  if (face === 'love') {
    heart(EX[0], EY, 30);
    heart(EX[1], EY, 30);
  } else if (face === 'dead') {
    xEye(EX[0]);
    xEye(EX[1]);
  } else if (blink || face === 'sleepy') {
    closedArc(EX[0], false);
    closedArc(EX[1], false);
  } else if (face === 'wink') {
    openEye(EX[0]);
    closedArc(EX[1], true);
  } else if (face === 'happy' && open === 0) {
    openEye(EX[0], 0, 1);
    openEye(EX[1], 0, 1);
  } else {
    const lid = face === 'smug' || face === 'evil' ? 0.38 : face === 'sad' || face === 'cry' ? 0.22 : 0;
    const pupil = face === 'shock' || face === 'scared' || face === 'nervous' ? 0.55 : 1;
    const look = face === 'smug' ? 6 : face === 'nervous' ? -6 : 0;
    openEye(EX[0], lid, pupil, look);
    openEye(EX[1], lid, pupil, look);
  }

  // brows
  g.strokeStyle = ink;
  g.lineWidth = 12;
  const brow = (x: number, side: number, inner: number, outer: number) => {
    // side -1 = left eye (inner end is at +x)
    g.beginPath();
    const xi = x + 26 * (side < 0 ? 1 : -1);
    const xo = x - 26 * (side < 0 ? 1 : -1);
    g.moveTo(xo, outer);
    g.lineTo(xi, inner);
    g.stroke();
  };
  const by = EY - (big ? 62 : 54);
  let inner = by;
  let outer = by;
  switch (face) {
    case 'angry':
    case 'evil':
      inner = by + 18;
      outer = by - 8;
      break;
    case 'sad':
    case 'cry':
    case 'scared':
    case 'nervous':
      inner = by - 12;
      outer = by + 8;
      break;
    case 'shock':
    case 'excited':
      inner = by - 12;
      outer = by - 12;
      break;
    case 'happy':
    case 'love':
      inner = by - 4;
      outer = by - 4;
      break;
  }
  if (face !== 'dead' && face !== 'sleepy') {
    if (face === 'smug') {
      brow(EX[0], -1, by + 4, by + 4);
      brow(EX[1], 1, by - 12, by - 16);
    } else {
      brow(EX[0], -1, inner, outer);
      brow(EX[1], 1, inner, outer);
    }
  }

  // tears / sweat
  if (face === 'cry') {
    g.fillStyle = 'rgba(80,170,255,0.85)';
    g.fillRect(EX[0] - 10, EY + 30, 20, 110);
    g.fillRect(EX[1] - 10, EY + 30, 20, 110);
  }
  if (face === 'nervous' || face === 'scared') {
    g.fillStyle = 'rgba(120,200,255,0.95)';
    g.beginPath();
    g.moveTo(224, 40);
    g.quadraticCurveTo(244, 74, 224, 84);
    g.quadraticCurveTo(204, 74, 224, 40);
    g.fill();
  }

  // mouth
  const MY = 188;
  g.strokeStyle = ink;
  g.lineWidth = 9;
  const openMouth = (w: number, h: number, smile: number) => {
    // a dark mouth with a tongue; smile > 0 makes a D shape, < 0 a frown
    g.fillStyle = '#3a0f14';
    g.beginPath();
    if (smile >= 0) {
      g.moveTo(128 - w, MY - h * 0.2);
      g.quadraticCurveTo(128, MY - h * 0.35 - smile * 4, 128 + w, MY - h * 0.2);
      g.quadraticCurveTo(128 + w * 0.9, MY + h, 128, MY + h);
      g.quadraticCurveTo(128 - w * 0.9, MY + h, 128 - w, MY - h * 0.2);
    } else {
      g.ellipse(128, MY + h * 0.2, w * 0.8, h * 0.7, 0, 0, Math.PI * 2);
    }
    g.fill();
    g.stroke();
    g.save();
    g.clip();
    g.fillStyle = '#ff6f7d';
    g.beginPath();
    g.ellipse(128, MY + h * 0.95, w * 0.55, h * 0.45, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    if (face === 'evil' || face === 'angry') g.fillRect(128 - w, MY - h * 0.3, w * 2, h * 0.3);
    g.restore();
  };
  if (open > 0) {
    const smile = face === 'sad' || face === 'cry' || face === 'scared' || face === 'shock' || face === 'angry' ? -1 : 1;
    openMouth(face === 'shock' ? 18 + 10 * open : 26 + 8 * open, 14 + 26 * open, smile);
    return;
  }
  switch (face) {
    case 'happy':
    case 'love':
    case 'wink':
      g.beginPath();
      g.arc(128, MY - 22, 36, Math.PI * 0.18, Math.PI * 0.82);
      g.stroke();
      break;
    case 'excited':
      openMouth(36, 30, 1);
      break;
    case 'evil':
      openMouth(40, 18, 1);
      break;
    case 'sad':
    case 'cry':
      g.beginPath();
      g.arc(128, MY + 26, 30, Math.PI * 1.2, Math.PI * 1.8);
      g.stroke();
      break;
    case 'shock':
      g.fillStyle = '#3a0f14';
      g.beginPath();
      g.ellipse(128, MY + 4, 16, 22, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      break;
    case 'scared':
    case 'nervous':
      g.beginPath();
      g.moveTo(96, MY + 4);
      for (let i = 0; i <= 8; i++) g.lineTo(96 + i * 8, MY + 4 + (i % 2 ? -7 : 7));
      g.stroke();
      break;
    case 'angry':
      g.beginPath();
      g.moveTo(100, MY + 8);
      g.lineTo(156, MY + 8);
      g.stroke();
      break;
    case 'smug':
      g.beginPath();
      g.moveTo(104, MY + 4);
      g.quadraticCurveTo(140, MY + 10, 160, MY - 10);
      g.stroke();
      break;
    case 'dead':
    case 'sleepy':
      g.beginPath();
      g.moveTo(112, MY + 4);
      g.lineTo(144, MY + 4);
      g.stroke();
      break;
    default:
      g.beginPath();
      g.moveTo(108, MY + 2);
      g.quadraticCurveTo(128, MY + 10, 148, MY + 2);
      g.stroke();
  }
}

// ---------- poses ----------

/** A pose for an action at time t (seconds since the scene started); speed is walking speed in m/s if moving. */
export function pose(b: Blocky, act: Action, t: number, moving: number) {
  const s = b.seed * 10;
  const T = Math.PI * 2;
  const breathe = Math.sin(t * 2.2 + s) * 0.02;
  // reset
  b.body.position.set(0, 0, 0);
  b.body.rotation.set(0, 0, 0);
  b.head.rotation.set(Math.sin(t * 0.9 + s) * 0.04, Math.sin(t * 0.6 + s) * 0.08, 0);
  b.armL.rotation.set(0, 0, 0.08 + breathe);
  b.armR.rotation.set(0, 0, -0.08 - breathe);
  b.legL.rotation.set(0, 0, 0);
  b.legR.rotation.set(0, 0, 0);
  b.torso.scale.set(1, 1 + breathe * 0.5, 1);

  const walkCycle = (f: number, amp: number) => {
    const p = Math.sin(t * T * f + s);
    b.legL.rotation.x = p * amp;
    b.legR.rotation.x = -p * amp;
    b.armL.rotation.x = -p * amp * 0.9;
    b.armR.rotation.x = p * amp * 0.9;
    b.body.position.y = Math.abs(Math.cos(t * T * f + s)) * 0.08 * amp;
  };

  if (moving > 0.05 && act !== 'float' && act !== 'fall' && act !== 'lie') {
    const run = act === 'run' || act === 'panic' || moving > 2.2;
    walkCycle(run ? 2.6 : 1.7, run ? 0.95 : 0.6);
    if (run) b.body.rotation.x = 0.2;
    if (act === 'panic') {
      b.armL.rotation.set(-2.8 + Math.sin(t * 20) * 0.3, 0, 0.3);
      b.armR.rotation.set(-2.8 - Math.sin(t * 20) * 0.3, 0, -0.3);
    }
    if (act === 'hold') b.armR.rotation.set(-1.2, 0, 0);
    return;
  }

  switch (act) {
    case 'walk':
      walkCycle(1.7, 0.6);
      break;
    case 'run':
      walkCycle(2.6, 0.95);
      b.body.rotation.x = 0.2;
      break;
    case 'talk':
      b.armR.rotation.set(-0.6 + Math.sin(t * 5 + s) * 0.25, 0, -0.25);
      b.armL.rotation.set(-0.3 + Math.sin(t * 4 + 1 + s) * 0.15, 0, 0.2);
      b.head.rotation.x = Math.sin(t * 7 + s) * 0.06;
      break;
    case 'wave':
      b.armR.rotation.set(0, 0, -2.6 + Math.sin(t * 10) * 0.35);
      break;
    case 'point':
      b.armR.rotation.set(-1.55, 0, 0);
      b.body.rotation.y = 0.1;
      break;
    case 'jump': {
      const p = (t * 1.3) % 1;
      const h = Math.max(0, Math.sin(p * Math.PI)) * 1.3;
      b.body.position.y = h;
      b.armL.rotation.set(0, 0, 2.4 * Math.min(1, h * 2));
      b.armR.rotation.set(0, 0, -2.4 * Math.min(1, h * 2));
      b.legL.rotation.x = -0.4 * Math.min(1, h * 2);
      b.legR.rotation.x = 0.3 * Math.min(1, h * 2);
      break;
    }
    case 'fall': {
      const p = clamp(t / 0.6);
      b.body.rotation.x = -p * Math.PI * 0.5;
      b.body.position.y = 0.26 * p;
      b.body.position.z = -1.0 * p;
      b.armL.rotation.set(-2.8 * p, 0, 0.4);
      b.armR.rotation.set(-2.8 * p, 0, -0.4);
      break;
    }
    case 'lie':
    case 'sleep':
      b.body.rotation.x = -Math.PI * 0.5;
      b.body.position.set(0, 0.3, -1.0);
      b.head.rotation.set(0, 0, act === 'sleep' ? 0.2 : 0);
      break;
    case 'sit':
      b.legL.rotation.x = -1.5;
      b.legR.rotation.x = -1.5;
      b.body.position.y = -0.55;
      b.armL.rotation.set(-0.6, 0, 0.1);
      b.armR.rotation.set(-0.6, 0, -0.1);
      break;
    case 'kneel':
      b.legL.rotation.x = -1.5;
      b.legR.rotation.x = 0.1;
      b.body.position.y = -0.55;
      b.armR.rotation.set(-0.9, 0, 0);
      break;
    case 'cheer':
      b.armL.rotation.set(0, 0, 2.7 + Math.sin(t * 12) * 0.2);
      b.armR.rotation.set(0, 0, -2.7 - Math.sin(t * 12) * 0.2);
      b.body.position.y = Math.abs(Math.sin(t * 6)) * 0.3;
      break;
    case 'clap': {
      const c = Math.abs(Math.sin(t * 9));
      b.armL.rotation.set(-1.3, 0, -0.35 * c);
      b.armR.rotation.set(-1.3, 0, 0.35 * c);
      break;
    }
    case 'shrug':
      b.armL.rotation.set(-0.4, 0, 1.0);
      b.armR.rotation.set(-0.4, 0, -1.0);
      b.head.rotation.z = 0.15;
      b.body.position.y = 0.05;
      break;
    case 'cry':
      b.armL.rotation.set(-2.6, 0, -0.5);
      b.armR.rotation.set(-2.6, 0, 0.5);
      b.head.rotation.x = 0.25;
      b.body.position.y = Math.sin(t * 14) * 0.02;
      break;
    case 'facepalm':
      b.armR.rotation.set(-2.7, 0, 0.55);
      b.head.rotation.x = 0.3;
      break;
    case 'think':
      b.armR.rotation.set(-2.4, 0, 0.6);
      b.armL.rotation.set(-0.9, 0, -0.5);
      b.head.rotation.z = 0.12;
      b.head.rotation.x = -0.1;
      break;
    case 'dance': {
      const p = t * 4.2 + s;
      b.body.rotation.z = Math.sin(p) * 0.15;
      b.body.position.y = Math.abs(Math.sin(p)) * 0.18;
      b.armL.rotation.set(Math.sin(p) * 0.8, 0, 1.4 + Math.cos(p) * 0.6);
      b.armR.rotation.set(-Math.sin(p) * 0.8, 0, -1.4 + Math.cos(p) * 0.6);
      b.legL.rotation.x = Math.max(0, Math.sin(p)) * -0.6;
      b.legR.rotation.x = Math.max(0, -Math.sin(p)) * -0.6;
      b.head.rotation.z = Math.sin(p + 1) * 0.2;
      break;
    }
    case 'float':
      b.body.position.y = 0.6 + Math.sin(t * 2) * 0.2;
      b.armL.rotation.set(0, 0, 0.9 + Math.sin(t * 2) * 0.1);
      b.armR.rotation.set(0, 0, -0.9 - Math.sin(t * 2) * 0.1);
      b.legL.rotation.x = -0.15;
      b.legR.rotation.x = 0.15;
      break;
    case 'shake':
      b.body.position.x = Math.sin(t * 45) * 0.05;
      b.armL.rotation.set(-0.2, 0, 0.3);
      b.armR.rotation.set(-0.2, 0, -0.3);
      break;
    case 'panic':
      b.armL.rotation.set(-2.8 + Math.sin(t * 20) * 0.3, 0, 0.3);
      b.armR.rotation.set(-2.8 - Math.sin(t * 20) * 0.3, 0, -0.3);
      b.body.position.y = Math.abs(Math.sin(t * 10)) * 0.15;
      b.body.position.x = Math.sin(t * 5) * 0.2;
      break;
    case 'hold':
      b.armR.rotation.set(-1.2, 0, 0);
      break;
    case 'push':
      b.armL.rotation.set(-1.5, 0, 0);
      b.armR.rotation.set(-1.5, 0, 0);
      b.body.rotation.x = 0.25;
      walkCycle(1.0, 0.3);
      break;
    case 'flex':
      b.armL.rotation.set(0, 0, 1.6);
      b.armR.rotation.set(0, 0, -1.6);
      b.body.rotation.y = Math.sin(t * 3) * 0.1;
      break;
    case 'bow':
      b.body.rotation.x = 0.6 * Math.min(1, t * 2);
      break;
    default:
      break;
  }
}

/** A floating tag above the head (stays the same size on screen-ish: it lives on the root). */
export function setLabel(b: Blocky, text: string | undefined, color = '#ffffff') {
  if (b.label && (b.label.userData.text !== text || b.label.userData.color !== color)) {
    b.root.remove(b.label);
    b.label = null;
  }
  if (!text || b.label) return;
  const p = textPlane(text, { w: 1.9, h: 0.5, bg: 'rgba(0,0,0,0.72)', fg: color, pad: 0.16 });
  p.position.set(0, 3.45, 0);
  p.userData = { text, color };
  p.renderOrder = 5;
  (p.material as THREE.Material).depthTest = false;
  b.root.add(p);
  b.label = p;
}
