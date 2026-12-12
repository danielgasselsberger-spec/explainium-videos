// The Bucket's sets (1325, the Po valley in autumn), all in one world, far apart so the fog keeps them apart:
// - GATE: Bologna's brick city wall and the gate tower (Porta San Felice), the road out, the stone well with the
//   wooden bucket, the city's leaning towers over the wall, autumn trees and cypresses;
// - FIELD: the Zappolino battlefield, rolling hills, the village on its hill, where the armies meet at sunset;
// - TOWNS: the two walled cities seen from the air, Modena (its pale bell tower) and Bologna (its two towers);
// - PIAZZA: Modena's town hall with its arcade, the cathedral and the tall pale bell tower;
// - MUSEUM: a room in the town hall, the bucket hanging in a glass case;
// - STUDY: the poet's room three hundred years later, a desk, a candle, the poem.
// Units are metres, y is up. Built once; the film moves the props (the bucket, the banners, the sack, the book).
import * as THREE from 'three';
import { boxUVs, canvasTexture, paint, planeUVs } from '../../engine/paint';
import { rng } from '../../engine/util';

const R = rng(1325);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- the places
export const GATE = V(0, 0, 0); // the gate's foot, front face of the wall at z = 1.25
export const WELL = V(4.5, 0, 9);
export const BUCKET_REST = WELL.clone().add(V(0, 0.82, 0.74)); // on the well's rim, front
export const FIELD = V(170, 0, 0); // between the two armies
export const VILLAGE = FIELD.clone().add(V(14, 0, -78)); // the hill's centre; the village sits on its top
export const VILLAGE_R = 42;
export const VILLAGE_H = 13;
export const MODENA_T = V(-55, 0, 270);
export const BOLOGNA_T = V(55, 0, 270);
export const PIAZZA = V(-170, 0, 0); // in front of the town hall
export const TOWER = PIAZZA.clone().add(V(19, 0, -16));
export const MUSEUM = V(-170, 0, -130); // the room's floor centre
export const CASE = MUSEUM.clone().add(V(0, 0, -2.2));
export const STUDY = V(-170, 0, -210);
export const DESK = STUDY.clone().add(V(0, 0, -2.2));
export const SUN_DIR = V(-0.4, 0.62, 0.68).normalize();
export const SUNSET_DIR = V(-0.82, 0.1, -0.56).normalize();
export const NIGHT_DIR = V(0.45, 0.5, 0.74).normalize();
export const MOON_SKY = V(0.3, 0.38, 0.87).normalize();

/** the hill's height at (x, z): the village hill, an ellipsoid */
export function villageY(x: number, z: number) {
  const d = Math.hypot(x - VILLAGE.x, z - VILLAGE.z) / VILLAGE_R;
  return d >= 1 ? 0 : VILLAGE_H * Math.sqrt(1 - d * d);
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  boxUVs(g, w, h, d, R);
  return mesh(g, m, parent, x, y, z);
}
const flat = (color: string, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
const WOOD = paint('wood', { base: '#7a5236' });
const BRICK = paint('brick', { base: '#a8583e', grime: 0.3 });
const BRICK2 = paint('brick', { base: '#b8664a', seed: 3, grime: 0.2 });
const STONE = paint('stone', { base: '#cfc6b4' });
const PALE = paint('stone', { base: '#e0d8c6', seed: 4, scale: 0.7 });
const ROOF = paint('tiles', { base: '#a85a3a', rotate: true });
const PLASTER = [paint('plaster', { base: '#e8c48a' }), paint('plaster', { base: '#d89a6a', seed: 2 }), paint('plaster', { base: '#ecd8b4', seed: 3 }), paint('plaster', { base: '#c8805a', seed: 4 })];
const DARK = flat('#2a1e1a', 1);

/** a pitched roof: a triangular prism, ridge along x, its eaves at y = 0 */
function roof(w: number, d: number, rise: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, yaw = 0) {
  const s = new THREE.Shape([new THREE.Vector2(-d / 2 - 0.3, 0), new THREE.Vector2(d / 2 + 0.3, 0), new THREE.Vector2(0, rise)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: w + 0.5, bevelEnabled: false });
  g.translate(0, 0, -(w + 0.5) / 2);
  g.rotateY(Math.PI / 2);
  const o = mesh(g, m, parent, x, y, z);
  o.rotation.y = yaw;
  return o;
}
/** a house: plaster walls, a tile roof, a dark door and two windows on the front (+z, turned by yaw) */
function house(parent: THREE.Object3D, x: number, y: number, z: number, w: number, d: number, h: number, yaw = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  parent.add(g);
  box(w, h, d, PLASTER[Math.floor(R() * PLASTER.length)], g, 0, h / 2, 0);
  roof(w, d, Math.min(w, d) * 0.32, ROOF, g, 0, h, 0);
  box(0.9, 1.7, 0.08, DARK, g, -w * 0.2, 0.85, d / 2 + 0.02);
  for (const s of [-1, 1]) if (w > 3) box(0.6, 0.8, 0.08, DARK, g, s * w * 0.28 + 0.4, h * 0.62, d / 2 + 0.02);
  return g;
}

// ---------------------------------------------------------------- painted pictures
/** wooden staves with dark seams, for the bucket */
function staveTex() {
  const r = rng(5);
  return canvasTexture(512, 256, (c) => {
    for (let i = 0; i < 16; i++) {
      const x = i * 32;
      const v = 0.85 + r() * 0.3;
      c.fillStyle = `rgb(${Math.round(150 * v)},${Math.round(98 * v)},${Math.round(56 * v)})`;
      c.fillRect(x, 0, 32, 256);
      c.strokeStyle = 'rgba(70,40,20,0.35)';
      c.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) {
        c.beginPath();
        const gx = x + 4 + r() * 24;
        c.moveTo(gx, 0);
        c.bezierCurveTo(gx + (r() - 0.5) * 8, 80, gx + (r() - 0.5) * 8, 170, gx + (r() - 0.5) * 6, 256);
        c.stroke();
      }
      c.fillStyle = '#3a2214';
      c.fillRect(x, 0, 3, 256);
    }
  });
}
/** a banner's cloth */
function bannerTex(kind: 'pope' | 'emperor' | 'bologna' | 'modena') {
  return canvasTexture(256, 360, (c) => {
    if (kind === 'pope') {
      c.fillStyle = '#f4ecd8';
      c.fillRect(0, 0, 128, 360);
      c.fillStyle = '#e8b83a';
      c.fillRect(128, 0, 128, 360);
      // crossed keys
      c.lineCap = 'round';
      for (const [s, col] of [[1, '#c89a2a'], [-1, '#d8d8d0']] as [number, string][]) {
        c.save();
        c.translate(128, 170);
        c.rotate(s * 0.7);
        c.strokeStyle = '#2a1e1a';
        c.lineWidth = 22;
        c.beginPath();
        c.moveTo(0, -110);
        c.lineTo(0, 90);
        c.stroke();
        c.strokeStyle = col;
        c.lineWidth = 14;
        c.stroke();
        c.lineWidth = 8;
        c.beginPath();
        c.arc(0, 104, 22, 0, Math.PI * 2);
        c.strokeStyle = '#2a1e1a';
        c.lineWidth = 16;
        c.stroke();
        c.strokeStyle = col;
        c.lineWidth = 9;
        c.stroke();
        c.fillStyle = col;
        c.strokeStyle = '#2a1e1a';
        c.lineWidth = 4;
        c.fillRect(0, -110, 34, 14);
        c.strokeRect(0, -110, 34, 14);
        c.fillRect(0, -84, 26, 12);
        c.strokeRect(0, -84, 26, 12);
        c.restore();
      }
    } else if (kind === 'emperor') {
      c.fillStyle = '#e8b83a';
      c.fillRect(0, 0, 256, 360);
      // a black eagle, wings spread
      c.fillStyle = '#1a1418';
      c.save();
      c.translate(128, 175);
      c.beginPath();
      c.ellipse(0, 10, 26, 60, 0, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.arc(0, -62, 18, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(14, -66);
      c.lineTo(36, -58);
      c.lineTo(14, -54);
      c.fill();
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(0, -20);
        for (let k = 0; k < 5; k++) {
          c.lineTo(s * (40 + k * 18), -60 + k * 8);
          c.lineTo(s * (36 + k * 18), -30 + k * 14);
        }
        c.lineTo(0, 20);
        c.fill();
        c.beginPath();
        c.moveTo(s * 8, 60);
        c.lineTo(s * 30, 100);
        c.lineTo(s * 4, 80);
        c.fill();
      }
      c.fillStyle = '#c8423a';
      c.fillRect(36, -64, 6, 6);
      c.restore();
    } else if (kind === 'bologna') {
      c.fillStyle = '#f4ecd8';
      c.fillRect(0, 0, 256, 360);
      c.fillStyle = '#c8423a';
      c.fillRect(100, 0, 56, 360);
      c.fillRect(0, 140, 256, 56);
    } else {
      c.fillStyle = '#e8b83a';
      c.fillRect(0, 0, 256, 360);
      c.fillStyle = '#2f5aa8';
      c.fillRect(0, 180, 256, 180);
    }
    // the cloth's folds
    for (let x = 0; x < 256; x += 2) {
      const v = Math.sin(x * 0.06) * 0.12;
      c.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
      c.fillRect(x, 0, 2, 360);
    }
  });
}
/** the poem's page, in brown ink */
function pageTex() {
  const r = rng(17);
  return canvasTexture(512, 700, (c) => {
    c.fillStyle = '#efe2c2';
    c.fillRect(0, 0, 512, 700);
    c.fillStyle = 'rgba(150,110,60,0.15)';
    for (let i = 0; i < 60; i++) c.fillRect(r() * 512, r() * 700, 20 + r() * 60, 3 + r() * 6);
    c.fillStyle = '#3a2414';
    c.font = 'italic bold 54px serif';
    c.textAlign = 'center';
    c.fillText('La Secchia', 256, 110);
    c.fillText('Rapita', 256, 175);
    c.strokeStyle = '#3a2414';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(150, 205);
    c.bezierCurveTo(220, 225, 300, 190, 362, 210);
    c.stroke();
    c.lineWidth = 2.2;
    for (let y = 270; y < 660; y += 34) {
      let x = 60 + r() * 20;
      c.beginPath();
      c.moveTo(x, y);
      while (x < 440 - r() * 60) {
        x += 6;
        c.lineTo(x, y + Math.sin(x * 0.4) * 2.5 + (r() - 0.5) * 2);
      }
      c.stroke();
    }
  });
}
/** the clock face on the town hall */
function clockTex() {
  return canvasTexture(256, 256, (c) => {
    c.fillStyle = '#1e2a4a';
    c.beginPath();
    c.arc(128, 128, 124, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#e8c070';
    c.lineWidth = 8;
    c.stroke();
    c.fillStyle = '#e8c070';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.beginPath();
      c.arc(128 + Math.sin(a) * 100, 128 - Math.cos(a) * 100, 7, 0, Math.PI * 2);
      c.fill();
    }
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(128, 128);
    c.lineTo(128 + 50, 128 - 30);
    c.moveTo(128, 128);
    c.lineTo(128 - 10, 128 - 85);
    c.stroke();
  });
}
/** the museum's label card */
function labelTex() {
  return canvasTexture(512, 192, (c) => {
    c.fillStyle = '#efe6d2';
    c.fillRect(0, 0, 512, 192);
    c.fillStyle = '#2a2018';
    c.font = 'bold 44px serif';
    c.textAlign = 'center';
    c.fillText('SECCHIA RAPITA', 256, 82);
    c.font = '34px serif';
    c.fillText('1325', 256, 140);
  });
}

// ---------------------------------------------------------------- props
/** the wooden bucket: tapered staves, two iron bands, an iron handle. Its origin is its bottom's centre. */
export function makeBucket() {
  const g = new THREE.Group();
  const H = 0.46;
  const r0 = 0.17;
  const r1 = 0.215;
  const st = new THREE.MeshStandardMaterial({ map: staveTex(), roughness: 0.8, side: THREE.DoubleSide });
  mesh(new THREE.CylinderGeometry(r1, r0, H, 24, 1, true), st, g, 0, H / 2, 0);
  const bottom = mesh(new THREE.CircleGeometry(r0, 24), flat('#4a2c18'), g, 0, 0.04, 0);
  bottom.rotation.x = -Math.PI / 2;
  const iron = flat('#3a3634', 0.45, 0.5);
  for (const [y, w] of [[0.08, 0.05], [H - 0.07, 0.05]]) {
    const rr = r0 + ((r1 - r0) * y) / H + 0.008;
    mesh(new THREE.CylinderGeometry(rr + 0.003, rr, w, 24, 1, true), iron, g, 0, y, 0);
  }
  const handle = mesh(new THREE.TorusGeometry(r1 * 1.02, 0.013, 6, 28, Math.PI), iron, g, 0, H - 0.04, 0);
  handle.rotation.y = 0;
  for (const s of [-1, 1]) box(0.04, 0.09, 0.03, iron, g, s * r1 * 1.0, H - 0.05, 0);
  return g;
}
export const BUCKET_H = 0.46;

/** a banner on a pole (the cloth flaps by turning a little about the pole) */
function makeBanner(kind: 'pope' | 'emperor' | 'bologna' | 'modena') {
  const g = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.03, 0.035, 3.2, 8), flat('#5a3a24'), g, 0, 1.6, 0);
  mesh(new THREE.SphereGeometry(0.07, 10, 8), flat('#d8b04a', 0.3, 0.6), g, 0, 3.24, 0);
  const cloth = new THREE.Group();
  cloth.position.set(0, 3.05, 0);
  g.add(cloth);
  const cg = new THREE.PlaneGeometry(1.0, 1.4, 8, 1);
  // a soft wave baked into the cloth
  const p = cg.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + 0.5) * 5) * 0.06 * (p.getX(i) + 0.5));
  cg.computeVertexNormals();
  cg.translate(0.52, -0.7, 0);
  mesh(cg, new THREE.MeshStandardMaterial({ map: bannerTex(kind), roughness: 0.9, side: THREE.DoubleSide }), cloth);
  mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 6).rotateZ(Math.PI / 2), flat('#5a3a24'), cloth, 0.52, 0, 0);
  return { group: g, cloth };
}

// ---------------------------------------------------------------- the world
export interface World {
  bucket: THREE.Group; // the hero bucket (on the well, carried, marched home)
  rope: THREE.Mesh; // the well's rope down to the bucket at rest
  banners: Record<'pope' | 'emperor' | 'bologna' | 'modena', { group: THREE.Group; cloth: THREE.Group }>;
  sack: THREE.Mesh;
  book: THREE.Group;
  torches: THREE.PointLight[];
  flames: THREE.MeshStandardMaterial;
  candle: THREE.PointLight;
  windowLight: THREE.MeshStandardMaterial;
  museumWindow: THREE.MeshStandardMaterial;
}

export function buildWorld(scene: THREE.Scene): World {
  const root = new THREE.Group();
  scene.add(root);

  // the ground: grass everywhere, a dirt road out of the gate
  const gg = new THREE.PlaneGeometry(1400, 1400);
  gg.rotateX(-Math.PI / 2);
  mesh(gg, paint('grass', { base: '#6e7a44' }), root, 0, 0, 0, false);
  const roadG = new THREE.PlaneGeometry(5, 60);
  planeUVs(roadG, 5, 60);
  const road = mesh(roadG, paint('cobbles', { base: '#9a8a70' }), root, 0, 0.02, 31, false);
  road.rotation.x = -Math.PI / 2;
  const dirtG = new THREE.PlaneGeometry(12, 14);
  planeUVs(dirtG, 12, 14);
  const dirt = mesh(dirtG, paint('cobbles', { base: '#a8957a', seed: 3 }), root, 2, 0.015, 7, false);
  dirt.rotation.x = -Math.PI / 2;

  // ------------------------------------------------ GATE: Bologna's wall, the gate tower, the towers behind
  const WALL_H = 8;
  for (const [x0, x1] of [[-60, -4], [4, 60]]) box(x1 - x0, WALL_H, 2.5, BRICK, root, (x0 + x1) / 2, WALL_H / 2, 0);
  // the gate tower: two piers and a lintel round the opening, doors closed inside
  const TW = 8;
  const TH = 15;
  box(2.4, TH, 6, BRICK2, root, -2.8, TH / 2, 0);
  box(2.4, TH, 6, BRICK2, root, 2.8, TH / 2, 0);
  box(3.2, TH - 4.8, 6, BRICK2, root, 0, 4.8 + (TH - 4.8) / 2, 0);
  box(3.2, 4.8, 0.25, WOOD, root, 0, 2.4, -0.4); // the doors
  box(0.08, 4.6, 0.3, DARK, root, 0, 2.3, -0.25); // the doors' seam
  for (const y of [1.2, 3.4]) box(3.1, 0.12, 0.32, flat('#3a3634', 0.5, 0.5), root, 0, y, -0.22); // iron straps
  const arch = mesh(new THREE.TorusGeometry(1.85, 0.32, 8, 24, Math.PI), STONE, root, 0, 4.4, 3.05);
  arch.scale.set(1, 0.6, 1);
  box(3.8, 0.4, 0.5, STONE, root, 0, 9.5, 3.05); // a string course
  box(1.6, 1.1, 0.1, flat('#efe6d2'), root, 0, 7.4, 3.06); // the city's shield
  box(0.35, 1.1, 0.11, flat('#c8423a'), root, 0, 7.4, 3.07);
  box(1.6, 0.3, 0.11, flat('#c8423a'), root, 0, 7.5, 3.07);
  // square merlons (Bologna was Guelph) on the wall and the tower
  const merG = new THREE.BoxGeometry(0.9, 1.1, 2.5);
  boxUVs(merG, 0.9, 1.1, 2.5, R);
  const mer = new THREE.InstancedMesh(merG, BRICK, 120);
  mer.castShadow = mer.receiveShadow = true;
  let nm = 0;
  const Mx = new THREE.Matrix4();
  for (let x = -59; x <= 59; x += 1.8) if (Math.abs(x) > 4.6) mer.setMatrixAt(nm++, Mx.makeTranslation(x, WALL_H + 0.55, 0));
  for (let x = -3.4; x <= 3.4; x += 1.7) for (const z of [-2.2, 2.2]) mer.setMatrixAt(nm++, Mx.compose(V(x, TH + 0.55, z), new THREE.Quaternion(), V(1, 1, 0.6)));
  for (const x of [-3.6, 3.6]) mer.setMatrixAt(nm++, Mx.compose(V(x, TH + 0.55, 0), new THREE.Quaternion(), V(1, 1, 0.6)));
  mer.count = nm;
  root.add(mer);
  // torches either side of the gate
  const flames = new THREE.MeshStandardMaterial({ color: '#ffb050', emissive: '#ff8a2a', emissiveIntensity: 0, roughness: 1 });
  const torches: THREE.PointLight[] = [];
  for (const s of [-1, 1]) {
    box(0.12, 0.7, 0.12, flat('#3a3634', 0.5, 0.5), root, s * 2.6, 3.4, 3.25);
    mesh(new THREE.ConeGeometry(0.16, 0.45, 8), flames, root, s * 2.6, 3.95, 3.25, false);
    const L = new THREE.PointLight('#ff9a4a', 0, 16, 1.6);
    L.position.set(s * 2.6, 4.1, 3.7);
    root.add(L);
    torches.push(L);
  }
  // the city behind the wall: roofs and its two towers, one leaning
  for (let i = 0; i < 26; i++) {
    const x = -40 + R() * 80;
    const z = -6 - R() * 40;
    if (Math.abs(x + 4) < 4 && z > -40 && z < -24) continue;
    house(root, x, 0, z, 5 + R() * 4, 5 + R() * 3, 6 + R() * 7, R() < 0.5 ? 0 : Math.PI / 2);
  }
  box(3, 46, 3, BRICK2, root, -6, 23, -32);
  box(3.6, 0.8, 3.6, BRICK, root, -6, 46.2, -32);
  const gar = box(2.6, 24, 2.6, BRICK, root, -1.6, 12, -30);
  gar.rotation.z = 0.07;
  gar.position.x -= 0.8;
  // the well: a stone ring, two posts and a beam, a little tiled roof, the windlass and the rope
  const W = WELL;
  const ring = mesh(new THREE.CylinderGeometry(0.85, 0.9, 0.8, 28, 1, true), new THREE.MeshStandardMaterial({ map: (STONE as THREE.MeshStandardMaterial).map, color: '#ffffff', roughness: 0.95, side: THREE.DoubleSide }), root, W.x, 0.4, W.z);
  ring.receiveShadow = true;
  const rim = mesh(new THREE.RingGeometry(0.6, 0.92, 28), STONE, root, W.x, 0.8, W.z);
  rim.rotation.x = -Math.PI / 2;
  const water = mesh(new THREE.CircleGeometry(0.62, 24), flat('#1a2a2e', 0.2), root, W.x, 0.35, W.z);
  water.rotation.x = -Math.PI / 2;
  for (const s of [-1, 1]) box(0.14, 2.0, 0.14, WOOD, root, W.x + s * 0.78, 1.0, W.z);
  box(1.8, 0.14, 0.16, WOOD, root, W.x, 2.0, W.z);
  roof(1.9, 1.5, 0.55, ROOF, root, W.x, 2.07, W.z);
  mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.4, 12).rotateZ(Math.PI / 2), WOOD, root, W.x, 1.55, W.z);
  mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.4, 12).rotateZ(Math.PI / 2), flat('#c8b088', 1), root, W.x, 1.55, W.z);
  const crank = box(0.06, 0.4, 0.06, WOOD, root, W.x + 0.82, 1.4, W.z);
  crank.rotation.z = 0.2;
  const bucket = makeBucket();
  bucket.position.copy(BUCKET_REST);
  root.add(bucket);
  const rope = mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), flat('#c8b088', 1), root);
  {
    // from the windlass to the handle at rest
    const a = V(W.x, 1.55, W.z + 0.08);
    const b = BUCKET_REST.clone().add(V(0, BUCKET_H + 0.18, 0));
    rope.position.copy(a).add(b).multiplyScalar(0.5);
    rope.scale.y = a.distanceTo(b);
    rope.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
  }
  // a cart by the road, barrels, a bench
  for (const [x, z] of [[-4.6, 6.5], [-5.4, 7.4], [-4.2, 7.8]]) mesh(new THREE.CylinderGeometry(0.38, 0.34, 0.9, 14), WOOD, root, x, 0.45, z);
  box(1.8, 0.12, 0.45, WOOD, root, 7.5, 0.5, 4.2);
  for (const s of [-1, 1]) box(0.12, 0.5, 0.4, WOOD, root, 7.5 + s * 0.75, 0.25, 4.2);

  // ------------------------------------------------ trees: autumn broadleaves and dark cypresses, round every place
  const R2 = rng(4242);
  const clear = (x: number, z: number) => {
    if (z < 4 && z > -60 && Math.abs(x) < 64) return false; // the wall and the city (gate)
    if (Math.abs(x) < 6 && z > 0 && z < 62) return false; // the road
    if (Math.abs(x) < 36 && z > 0 && z < 72) return false; // where Bologna's army musters
    if (Math.hypot(x - W.x, z - W.z) < 5) return false;
    if (Math.abs(x - FIELD.x) < 55 && Math.abs(z - FIELD.z) < 22) return false; // the battle ground
    if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 20) return false; // the village
    if (Math.abs(x - PIAZZA.x) < 50 && z > -60 && z < 25) return false; // the piazza and its buildings
    if (Math.abs(x - PIAZZA.x) < 30 && z < -60) return false; // the rooms
    if (Math.hypot(x - MODENA_T.x, z - MODENA_T.z) < 20 || Math.hypot(x - BOLOGNA_T.x, z - BOLOGNA_T.z) < 20) return false;
    return true;
  };
  const spots: [number, number][] = [];
  const near: [number, number, number][] = [[GATE.x, 18, 45], [FIELD.x, 0, 95], [MODENA_T.x, MODENA_T.z, 45], [BOLOGNA_T.x, BOLOGNA_T.z, 45], [0, 270, 70], [PIAZZA.x, 28, 40]];
  for (const [cx, cz, rad] of near)
    for (let i = 0; i < 70; i++) {
      const a = R2() * Math.PI * 2;
      const rr = rad * (0.25 + 0.75 * Math.sqrt(R2()));
      const x = cx + Math.cos(a) * rr;
      const z = cz + Math.sin(a) * rr;
      if (clear(x, z)) spots.push([x, z]);
    }
  const clumpG = new THREE.IcosahedronGeometry(1, 1);
  const leafCols = ['#c8782a', '#d89a3a', '#a8582a', '#b8a03a', '#7a8a3a', '#d8b04a'];
  const canopy = new THREE.InstancedMesh(clumpG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), spots.length * 5);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.24, 1, 6).translate(0, 0.5, 0), flat('#5a4232'), spots.length);
  const cyp = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 12).scale(0.55, 1, 0.55), new THREE.MeshStandardMaterial({ color: '#2e4a2a', roughness: 0.9, flatShading: true }), spots.length);
  let nc = 0;
  let nt = 0;
  let ny = 0;
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  for (const [x, z] of spots) {
    const y0 = villageY(x, z);
    if (R2() < 0.38) {
      const h = 3.5 + R2() * 3.5;
      cyp.setMatrixAt(ny++, Mx.compose(V(x, y0 + h, z), q, V(1 + R2() * 0.3, h, 1 + R2() * 0.3)));
      continue;
    }
    const h = 2.6 + R2() * 2.4;
    trunks.setMatrixAt(nt++, Mx.compose(V(x, y0, z), q, V(1, h, 1)));
    const base = leafCols[Math.floor(R2() * leafCols.length)];
    for (let k = 0; k < 5; k++) {
      const s = 1.1 + R2() * 1.2;
      canopy.setMatrixAt(nc, Mx.compose(V(x + (R2() - 0.5) * 2.4, y0 + h + 0.6 + R2() * 1.8, z + (R2() - 0.5) * 2.4), q.setFromEuler(new THREE.Euler(R2(), R2() * 6, R2())), V(s, s * 0.85, s)));
      canopy.setColorAt(nc++, col.set(base).multiplyScalar(0.85 + R2() * 0.3));
    }
  }
  q.identity();
  canopy.count = nc;
  trunks.count = nt;
  cyp.count = ny;
  for (const im of [canopy, trunks, cyp]) {
    im.castShadow = im.receiveShadow = true;
    root.add(im);
  }
  // grass tufts and fallen leaves near the places the camera goes low
  const tuftG = new THREE.ConeGeometry(0.018, 0.14, 3).translate(0, 0.07, 0);
  const tufts = new THREE.InstancedMesh(tuftG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), 40000);
  let nf = 0;
  const tuftCols = ['#5e6a34', '#7a7a3a', '#8a7a44', '#4e5a2e'];
  for (const [cx, cz, rad, n] of [[GATE.x, 16, 24, 12000], [FIELD.x, 0, 48, 22000], [VILLAGE.x, VILLAGE.z + 20, 26, 6000]] as [number, number, number, number][])
    for (let i = 0; i < n; i++) {
      const x = cx + (R2() - 0.5) * 2 * rad;
      const z = cz + (R2() - 0.5) * 2 * rad;
      if (z < 3.5 && Math.abs(x) < 64) continue;
      if (Math.abs(x) < 3 && z > 0 && z < 62) continue;
      if (Math.hypot(x - 2, z - 7) < 6.5) continue;
      const s = 0.6 + R2() * 0.9;
      tufts.setMatrixAt(nf, Mx.compose(V(x, villageY(x, z), z), q.setFromEuler(new THREE.Euler((R2() - 0.5) * 0.5, R2() * 6, (R2() - 0.5) * 0.5)), V(s, s, s)));
      tufts.setColorAt(nf++, col.set(tuftCols[Math.floor(R2() * 4)]));
    }
  q.identity();
  tufts.count = nf;
  // fallen leaves on the grass round the gate and the field: small flat discs in autumn colours
  const leafG = new THREE.CircleGeometry(0.06, 5).rotateX(-Math.PI / 2);
  const leaves = new THREE.InstancedMesh(leafG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), 16000);
  let nl = 0;
  for (const [cx, cz, rad, n2] of [[GATE.x + 4, 16, 22, 10000], [FIELD.x, 0, 40, 6000]] as [number, number, number, number][])
    for (let i = 0; i < n2; i++) {
      const x = cx + (R2() - 0.5) * 2 * rad;
      const z = cz + (R2() - 0.5) * 2 * rad;
      if (z < 2 && Math.abs(x) < 64) continue;
      const s = 0.7 + R2() * 0.8;
      leaves.setMatrixAt(nl, Mx.compose(V(x, 0.012 + R2() * 0.01, z), q.setFromEuler(new THREE.Euler(0, R2() * 6, 0)), V(s, 1, s * 0.7)));
      leaves.setColorAt(nl++, col.set(leafCols[Math.floor(R2() * 4)]).multiplyScalar(0.8 + R2() * 0.3));
    }
  q.identity();
  leaves.count = nl;
  leaves.receiveShadow = true;
  root.add(leaves);
  tufts.receiveShadow = true;
  root.add(tufts);

  // ------------------------------------------------ FIELD: rolling hills round the battle ground, the village on its hill
  const hillG = new THREE.SphereGeometry(1, 32, 16);
  const hillM = paint('grass', { base: '#7a7a44', seed: 5 });
  mesh(hillG, hillM, root, VILLAGE.x, 0, VILLAGE.z, false).scale.set(VILLAGE_R, VILLAGE_H, VILLAGE_R);
  for (let i = 0; i < 26; i++) {
    const a = -Math.PI * 0.1 - R2() * Math.PI * 1.2;
    const d = 95 + R2() * 160;
    const x = FIELD.x + Math.cos(a) * d;
    const z = FIELD.z + Math.sin(a) * d * 0.9;
    const rr = 30 + R2() * 45;
    if (x < 90) continue; // not over the gate
    const h = mesh(hillG, hillM, root, x, 0, z, false);
    h.scale.set(rr, rr * (0.18 + R2() * 0.22), rr * (0.7 + R2() * 0.5));
  }
  // the village: houses and a church with a bell tower on the hilltop
  for (let i = 0; i < 12; i++) {
    const a = R2() * Math.PI * 2;
    const d = 4 + R2() * 13;
    const x = VILLAGE.x + Math.cos(a) * d;
    const z = VILLAGE.z + Math.sin(a) * d;
    house(root, x, villageY(x, z) - 0.6, z, 4 + R2() * 3, 4 + R2() * 2, 3.5 + R2() * 2.5, a + Math.PI / 2);
  }
  {
    const x = VILLAGE.x - 2;
    const z = VILLAGE.z + 4;
    const y = villageY(x, z) - 0.5;
    box(5, 6, 11, PLASTER[2], root, x, y + 3, z);
    roof(11, 5, 1.8, ROOF, root, x, y + 6, z, Math.PI / 2);
    box(2.6, 13, 2.6, BRICK, root, x + 3.6, y + 6.5, z - 3);
    mesh(new THREE.ConeGeometry(2, 2.6, 4).rotateY(Math.PI / 4), ROOF, root, x + 3.6, y + 14.3, z - 3);
  }
  // a little castle on a knoll at the field's far side
  {
    const x = FIELD.x + 70;
    const z = FIELD.z - 40;
    mesh(hillG, hillM, root, x, 0, z, false).scale.set(16, 5, 16);
    box(9, 6, 9, STONE, root, x, 7, z);
    box(3.4, 11, 3.4, STONE, root, x + 3, 9.5, z - 3);
  }

  // ------------------------------------------------ TOWNS: the two cities from the air
  const town = (c: THREE.Vector3, which: 'modena' | 'bologna') => {
    const rr = 17;
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      const seg = box(3.8, 4.2, 1.2, BRICK, root, c.x + Math.cos(a) * rr, 2.1, c.z + Math.sin(a) * rr);
      seg.rotation.y = -a + Math.PI / 2;
    }
    for (let i = 0; i < 46; i++) {
      const a = R2() * Math.PI * 2;
      const d = 2 + R2() * 13;
      const x = c.x + Math.cos(a) * d;
      const z = c.z + Math.sin(a) * d;
      if (Math.hypot(x - c.x, z - c.z) < 4) continue;
      house(root, x, 0, z, 3 + R2() * 2.5, 3 + R2() * 2, 3 + R2() * 4, Math.round(R2() * 3) * (Math.PI / 2));
    }
    if (which === 'modena') {
      box(3, 26, 3, PALE, root, c.x + 1.5, 13, c.z - 1);
      mesh(new THREE.ConeGeometry(1.7, 7, 8), PALE, root, c.x + 1.5, 29.5, c.z - 1);
      box(5, 9, 14, PALE, root, c.x - 3, 4.5, c.z + 1);
      roof(14, 5, 2, ROOF, root, c.x - 3, 9, c.z + 1, Math.PI / 2);
    } else {
      box(2.2, 34, 2.2, BRICK2, root, c.x - 1, 17, c.z);
      const t2 = box(2, 18, 2, BRICK, root, c.x + 1.6, 9, c.z + 0.5);
      t2.rotation.z = 0.08;
    }
  };
  town(MODENA_T, 'modena');
  town(BOLOGNA_T, 'bologna');
  // the plain between: field patches and a river
  const patchCols = ['#8a8a44', '#b0963e', '#6e7a3e', '#9a6a3e', '#c8a24a', '#7a8a4a'];
  const patches = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.06, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), 260);
  let np = 0;
  for (let i = 0; i < 400 && np < 260; i++) {
    const x = (R2() - 0.5) * 300;
    const z = 270 + (R2() - 0.5) * 220;
    if (Math.hypot(x - MODENA_T.x, z - MODENA_T.z) < 22 || Math.hypot(x - BOLOGNA_T.x, z - BOLOGNA_T.z) < 22) continue;
    patches.setMatrixAt(np, Mx.compose(V(x, 0.03, z), q.setFromEuler(new THREE.Euler(0, (R2() - 0.5) * 0.4, 0)), V(14 + R2() * 14, 1, 9 + R2() * 10)));
    patches.setColorAt(np++, col.set(patchCols[Math.floor(R2() * patchCols.length)]));
  }
  q.identity();
  patches.count = np;
  patches.receiveShadow = true;
  root.add(patches);
  const river = new THREE.Mesh(new THREE.PlaneGeometry(6, 320).rotateX(-Math.PI / 2), flat('#4a8a9a', 0.25));
  river.position.set(4, 0.07, 270);
  river.rotation.y = 0.25;
  river.receiveShadow = true;
  root.add(river);

  // ------------------------------------------------ PIAZZA: Modena's town hall, the cathedral, the pale bell tower
  {
    const P = PIAZZA;
    const slabG = new THREE.PlaneGeometry(90, 60);
    planeUVs(slabG, 90, 60);
    const sl = mesh(slabG, paint('slabs', { base: '#b8a48a' }), root, P.x, 0.03, P.z - 5, false);
    sl.rotation.x = -Math.PI / 2;
    // the town hall: 30 wide, its front at z = P.z - 7; an arcade on the ground floor, brick above, a clock
    const fz = P.z - 7;
    box(30, 9, 9, BRICK2, root, P.x - 6, 4.5 + 4.6, fz - 4.5);
    box(30, 4.6, 7, PLASTER[2], root, P.x - 6, 2.3, fz - 5.5);
    box(30.4, 0.5, 1.8, STONE, root, P.x - 6, 4.8, fz - 0.4); // over the arcade
    for (let i = 0; i < 9; i++) box(0.7, 4.6, 0.7, STONE, root, P.x - 20 + i * 3.5, 2.3, fz);
    for (let i = 0; i < 8; i++) {
      const a = mesh(new THREE.TorusGeometry(1.4, 0.2, 6, 16, Math.PI), STONE, root, P.x - 18.25 + i * 3.5, 3.4, fz);
      a.scale.set(1, 0.7, 1);
    }
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 8; i++) {
        box(1.0, 1.8, 0.1, DARK, root, P.x - 18.25 + i * 3.5, 7.2 + row * 3.6, fz + 0.02);
        box(1.3, 0.18, 0.3, STONE, root, P.x - 18.25 + i * 3.5, 6.2 + row * 3.6, fz + 0.1);
      }
    // swallowtail merlons (Modena was Ghibelline) along the roof
    for (let i = 0; i < 16; i++) {
      const x = P.x - 20.4 + i * 1.92;
      box(0.9, 0.9, 0.5, BRICK2, root, x, 14.05, fz - 0.3);
      for (const s of [-1, 1]) box(0.32, 0.5, 0.5, BRICK2, root, x + s * 0.29, 14.75, fz - 0.3);
    }
    // the clock tower on the middle
    box(5, 6, 4, BRICK, root, P.x - 6, 16.6, fz - 2.5);
    const clock = mesh(new THREE.CircleGeometry(1.6, 32), new THREE.MeshStandardMaterial({ map: clockTex(), roughness: 0.6 }), root, P.x - 6, 17, fz - 0.47);
    clock.castShadow = false;
    roof(5, 4, 1.6, ROOF, root, P.x - 6, 19.6, fz - 2.5);
    // the cathedral beside it and the bell tower
    box(13, 17, 30, PALE, root, TOWER.x + 1, 8.5, TOWER.z - 19);
    roof(30, 13, 4, ROOF, root, TOWER.x + 1, 17, TOWER.z - 19, Math.PI / 2);
    const T = TOWER;
    box(6.4, 52, 6.4, PALE, root, T.x, 26, T.z);
    for (let y = 10; y < 52; y += 10) box(6.9, 0.5, 6.9, STONE, root, T.x, y, T.z);
    for (let y = 30; y < 50; y += 10) for (const [dx, dz] of [[0, 3.22], [3.22, 0], [0, -3.22], [-3.22, 0]]) box(dz ? 1.2 : 0.08, 3, dz ? 0.08 : 1.2, DARK, root, T.x + dx, y + 5, T.z + dz);
    mesh(new THREE.CylinderGeometry(2.6, 3, 6, 8), PALE, root, T.x, 55, T.z);
    mesh(new THREE.ConeGeometry(2.4, 14, 8), PALE, root, T.x, 65, T.z);
    mesh(new THREE.SphereGeometry(0.4, 10, 8), flat('#d8b04a', 0.3, 0.6), root, T.x, 72.3, T.z);
    // houses closing the square's other sides
    for (let i = 0; i < 7; i++) house(root, P.x - 30 + i * 6.5, 0, P.z + 22, 6, 6, 8 + R2() * 4, Math.PI);
    for (let i = 0; i < 4; i++) house(root, P.x - 32, 0, P.z - 2 + i * 6.5, 6, 6, 9 + R2() * 3, Math.PI / 2);
  }

  // ------------------------------------------------ rooms: the museum and the poet's study
  const room = (c: THREE.Vector3, w: number, d: number, h: number, wall: THREE.Material, floor: THREE.Material) => {
    box(w, 0.2, d, floor, root, c.x, -0.08, c.z);
    box(w, h, 0.3, wall, root, c.x, h / 2, c.z - d / 2);
    for (const s of [-1, 1]) box(0.3, h, d, wall, root, c.x + (s * w) / 2, h / 2, c.z);
    box(w, 0.3, d, flat('#4a3226'), root, c.x, h + 0.15, c.z);
    for (let x = -w / 2 + 1; x < w / 2; x += 1.6) box(0.25, 0.3, d, WOOD, root, c.x + x, h - 0.15, c.z); // beams
  };
  // the museum: the bucket hangs from a chain in a glass case on a pedestal
  room(MUSEUM, 12, 10, 5.5, paint('plaster', { base: '#e8d4b4', seed: 7 }), paint('slabs', { base: '#a86a4a', seed: 2 }));
  box(1.1, 1.0, 1.1, STONE, root, CASE.x, 0.5, CASE.z);
  const frame = flat('#3a2a20', 0.5);
  for (const [dx, dz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) box(0.05, 1.5, 0.05, frame, root, CASE.x + dx, 1.75, CASE.z + dz);
  box(1.08, 0.08, 1.08, frame, root, CASE.x, 2.52, CASE.z);
  const glassM = new THREE.MeshStandardMaterial({ color: '#cfe4ea', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false });
  for (const [dx, dz, ry] of [[0, 0.5, 0], [0, -0.5, 0], [0.5, 0, Math.PI / 2], [-0.5, 0, Math.PI / 2]]) {
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.5), glassM);
    gp.position.set(CASE.x + dx, 1.75, CASE.z + dz);
    gp.rotation.y = ry;
    gp.layers.set(1); // not in the ink pass's normals: the bucket inside keeps its lines
    root.add(gp);
  }
  const shown = makeBucket();
  shown.position.set(CASE.x, 1.3, CASE.z);
  shown.rotation.y = 0.5;
  root.add(shown);
  mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.5, 5), flat('#3a3634', 0.4, 0.6), root, CASE.x, 2.24, CASE.z);
  const lab = mesh(new THREE.PlaneGeometry(0.5, 0.19), new THREE.MeshStandardMaterial({ map: labelTex(), roughness: 0.8 }), root, CASE.x, 0.75, CASE.z + 0.56, false);
  lab.rotation.x = -0.2;
  const mb = makeBanner('modena');
  mb.group.position.set(MUSEUM.x - 4.2, 0, MUSEUM.z - 4.6);
  root.add(mb.group);
  const museumWindow = new THREE.MeshStandardMaterial({ color: '#dfeef4', emissive: '#dfeef4', emissiveIntensity: 1.2 });
  box(0.1, 2.2, 1.6, museumWindow, root, MUSEUM.x + 5.84, 2.6, MUSEUM.z - 1.5);
  const winLight = new THREE.PointLight('#e8f2ff', 8, 12, 1.5);
  winLight.position.set(MUSEUM.x + 4.5, 2.8, MUSEUM.z - 1);
  root.add(winLight);
  // the study: a desk, a candle, the page, a quill in an inkpot, books, a night window
  room(STUDY, 8, 7, 4.2, paint('plaster', { base: '#c8a47a', seed: 8 }), paint('wood', { base: '#6a4a32', seed: 3 }));
  const D = DESK;
  box(2.2, 0.08, 1.0, WOOD, root, D.x, 0.82, D.z);
  for (const [dx, dz] of [[-1, -0.42], [1, -0.42], [-1, 0.42], [1, 0.42]]) box(0.08, 0.82, 0.08, WOOD, root, D.x + dx, 0.41, D.z + dz);
  const page = mesh(new THREE.PlaneGeometry(0.42, 0.57), new THREE.MeshStandardMaterial({ map: pageTex(), roughness: 0.9 }), root, D.x + 0.2, 0.865, D.z + 0.1, false);
  page.rotation.set(-Math.PI / 2, 0, 0.12);
  for (let i = 0; i < 3; i++) {
    const p2 = mesh(new THREE.PlaneGeometry(0.42, 0.57), flat('#e8dcc0', 1), root, D.x - 0.45 - i * 0.03, 0.862 + i * 0.002, D.z, false);
    p2.rotation.set(-Math.PI / 2, 0, -0.2 + i * 0.15);
  }
  mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 12), flat('#1a1418', 0.3), root, D.x + 0.65, 0.91, D.z - 0.15);
  const quill = mesh(new THREE.ConeGeometry(0.035, 0.42, 6).scale(1, 1, 0.25), flat('#f4f0e6', 0.9), root, D.x + 0.68, 1.12, D.z - 0.16);
  quill.rotation.z = -0.35;
  const candleX = D.x - 0.75;
  mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.26, 10), flat('#f0e6d0', 0.8), root, candleX, 0.99, D.z - 0.2);
  mesh(new THREE.ConeGeometry(0.025, 0.07, 8), flames, root, candleX, 1.16, D.z - 0.2, false);
  const candle = new THREE.PointLight('#ffb060', 0, 8, 1.3);
  candle.position.set(candleX, 1.3, D.z - 0.1);
  root.add(candle);
  const bookCols = ['#6a2a2a', '#2a4a6a', '#5a4a2a', '#3a5a3a', '#7a5a2a'];
  for (let i = 0; i < 4; i++) box(0.36, 0.07, 0.26, flat(bookCols[i], 0.8), root, D.x + 0.85, 0.9 + i * 0.07, D.z + 0.25 + (i % 2) * 0.02);
  // shelves of books on the side wall
  for (let row = 0; row < 3; row++) {
    box(0.3, 0.05, 2.4, WOOD, root, STUDY.x - 3.7, 1.2 + row * 0.7, STUDY.z - 0.6);
    for (let i = 0; i < 12; i++) box(0.24, 0.32 + R2() * 0.16, 0.12, flat(bookCols[Math.floor(R2() * 5)], 0.8), root, STUDY.x - 3.68, 1.42 + row * 0.7, STUDY.z - 1.7 + i * 0.19);
  }
  const windowLight = new THREE.MeshStandardMaterial({ color: '#1a2a5a', emissive: '#3a5aa8', emissiveIntensity: 0.8 });
  box(1.4, 1.6, 0.1, windowLight, root, STUDY.x + 1.8, 2.3, STUDY.z - 3.33);
  box(0.06, 1.6, 0.14, WOOD, root, STUDY.x + 1.8, 2.3, STUDY.z - 3.3);
  box(1.4, 0.06, 0.14, WOOD, root, STUDY.x + 1.8, 2.3, STUDY.z - 3.3);
  const chair = new THREE.Group();
  box(0.5, 0.06, 0.5, WOOD, chair, 0, 0.5, 0);
  box(0.5, 0.7, 0.06, WOOD, chair, 0, 0.85, -0.24);
  chair.position.set(D.x - 1.7, 0, D.z + 0.3);
  chair.rotation.y = 0.8;
  root.add(chair);

  // ------------------------------------------------ movable props
  const banners = { pope: makeBanner('pope'), emperor: makeBanner('emperor'), bologna: makeBanner('bologna'), modena: makeBanner('modena') };
  for (const b of Object.values(banners)) {
    b.group.position.set(0, -60, 0);
    root.add(b.group);
  }
  const sack = mesh(new THREE.SphereGeometry(0.22, 14, 10).scale(1, 1.2, 0.9), paint('burlap', { base: '#c8a874' }), root, 0, -60, 0);
  const book = new THREE.Group();
  box(0.34, 0.06, 0.26, flat('#6a2a2a', 0.8), book, 0, 0, 0);
  box(0.32, 0.05, 0.25, flat('#efe2c2', 0.9), book, 0.01, 0.0, 0);
  book.position.set(0, -60, 0);
  root.add(book);

  return { bucket, rope, banners, sack, book, torches, flames, candle, windowLight, museumWindow };
}
