// The Tower film's sets (Paris, 1925), on their own ground north of the Rail film's fields (whose railway is the line
// to Vienna): a cobbled plaza under a knitted-iron tower (four leaning legs, two platforms, a lattice shaft, a spire),
// rows of houses, a cafe table, a hotel with its meeting room (a chandelier, a long table, a window on the tower), the
// Poissons' front door, a police post, a station platform by the line, and the props: the newspaper, the letterhead,
// an envelope, a suitcase of cash, a SOLD sign, a whistle.
import * as THREE from 'three';
import { canvasTexture, paint } from '../../engine/paint';
import { woolTex } from '../../engine/yarn';
import { rng } from '../../engine/util';
import { box, buildWorld, cottage, flat, mesh, PLASTER, World as RailWorld, WOOD } from '../rail/world';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const PARIS = V(0, 0, 1200); // the plaza's centre
export const TOWER = V(0, 0, 1130); // the tower's foot (centre)
export const TOWER_H = 62;
export const CAFE = V(-22, 0, 1206); // the cafe table
export const HOTEL = V(24, 0, 1222); // the hotel's front door (the facade faces -z, the plaza)
export const ROOM = V(0, 0, 1560); // the meeting room's floor centre (a room alone, out of every other shot)
export const HOME = V(-30.4, 0, 1243.4); // the Poissons' front door (a house on the plaza's south row, facing -z)
export const POLICE = V(40, 0, 1180); // the police post's door (faces -x)
export const PLATFORM = V(80, 0, 3.6); // the station platform's edge by the line (z = 0)

function signTex(lines: string[], bg = '#efe2c2', fg = '#2a2018', w = 512, h = 256, frame = true) {
  return canvasTexture(w, h, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    if (frame) {
      c.strokeStyle = fg;
      c.lineWidth = Math.max(4, w / 60);
      c.strokeRect(w / 40, w / 40, w - w / 20, h - w / 20);
    }
    c.fillStyle = fg;
    c.textAlign = 'center';
    const fs = Math.floor((h * 0.6) / lines.length);
    lines.forEach((l, i) => {
      c.font = `bold ${i === 0 ? fs : Math.floor(fs * 0.8)}px serif`;
      c.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * fs * 1.1 + fs * 0.35);
    });
  });
}
/** the tower's knitted lattice: crossed bars on transparent */
function latticeTex() {
  return canvasTexture(256, 256, (c) => {
    c.clearRect(0, 0, 256, 256);
    c.strokeStyle = '#ffffff';
    c.lineWidth = 22;
    c.strokeRect(0, 0, 256, 256);
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(256, 256);
    c.moveTo(256, 0);
    c.lineTo(0, 256);
    c.stroke();
  }, [1, 1]);
}

export interface World extends RailWorld {
  paper: THREE.Mesh;
  letter: THREE.Mesh;
  envelope: THREE.Mesh;
  suitcase: THREE.Group;
  sold: THREE.Mesh;
  whistle: THREE.Mesh;
  balcony: THREE.Group; // the last carriage's open rear platform (placed with the train)
  chandelier: THREE.PointLight;
}

export function buildTower(scene: THREE.Scene): World {
  const base = buildWorld(scene);
  const root = new THREE.Group();
  scene.add(root);
  const r = rng(1925);
  const P = PARIS;
  // ground: grass round the city, the cobbled plaza
  mesh(new THREE.PlaneGeometry(1400, 1000).rotateX(-Math.PI / 2), paint('grass', { base: '#5e7a3e', seed: 31 }), root, 0, 0, 1200, false).receiveShadow = true;
  mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), paint('cobbles', { base: '#9a9088', seed: 32 }), root, P.x, 0.02, P.z - 20, false).receiveShadow = true;

  // the tower
  {
    const T = TOWER;
    const tex = latticeTex();
    const iron = (rep: [number, number]) => {
      const t = tex.clone();
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rep[0], rep[1]);
      t.needsUpdate = true;
      const m = new THREE.MeshStandardMaterial({ color: '#7a5a42', map: t, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 });
      return m;
    };
    const solid = new THREE.MeshStandardMaterial({ map: woolTex('#6a4a36', 33), roughness: 1 });
    // four legs leaning in: from (±13, 0, ±13) to (±4.6, 21, ±4.6)
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const a = V(T.x + sx * 13, 0, T.z + sz * 13);
        const b = V(T.x + sx * 4.6, 21, T.z + sz * 4.6);
        const L = a.distanceTo(b);
        const leg = mesh(new THREE.CylinderGeometry(1.3, 2.6, L, 4, 1, true).rotateY(Math.PI / 4), iron([2, 6]), root, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        leg.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
        // a knitted arch between this leg and its neighbour along x
        if (sz < 0) {
          const arch = mesh(new THREE.TorusGeometry(8.6, 0.45, 6, 18, Math.PI), solid, root, T.x, 0, T.z + sx * 11.6);
          arch.scale.set(1, 0.9, 1);
        }
      }
    // the first platform and its parapet
    box(21, 1.1, 21, solid, root, T.x, 8.6, T.z);
    box(11.5, 0.9, 11.5, solid, root, T.x, 21.4, T.z);
    // the shaft: a four-sided lattice frustum, then the top and the spire
    const shaft = mesh(new THREE.CylinderGeometry(1.8, 6.6, 32, 4, 1, true).rotateY(Math.PI / 4), iron([3, 10]), root, T.x, 21.9 + 16, T.z);
    shaft.castShadow = true;
    box(3.2, 1.4, 3.2, solid, root, T.x, 54.6, T.z);
    mesh(new THREE.CylinderGeometry(0.25, 0.9, 7, 6), solid, root, T.x, 58.8, T.z);
    mesh(new THREE.SphereGeometry(0.45, 10, 8), flat('#d8b04a', 0.3, 0.6), root, T.x, 62.4, T.z);
    // a flag on top
    mesh(new THREE.PlaneGeometry(1.6, 1.0).translate(0.8, 0, 0), new THREE.MeshStandardMaterial({ map: canvasTexture(90, 60, (c) => {
      ['#23367a', '#f4f0e6', '#b8282a'].forEach((col, i) => {
        c.fillStyle = col;
        c.fillRect(i * 30, 0, 30, 60);
      });
    }), side: THREE.DoubleSide, roughness: 0.9 }), root, T.x + 0.1, 60.6, T.z, false);
  }

  // houses round the plaza (doors to the plaza), trees along it
  const ring: [number, number, number][] = [];
  for (let i = 0; i < 6; i++) ring.push([-70 + i * 9.5, P.z + 46, Math.PI]);
  for (let i = 0; i < 6; i++) ring.push([22 + i * 9.5, P.z + 46, Math.PI]);
  for (let i = 0; i < 7; i++) ring.push([-58, P.z + 34 - i * 9, Math.PI / 2]);
  for (let i = 0; i < 7; i++) ring.push([58, P.z + 34 - i * 9, -Math.PI / 2]);
  for (let i = 0; i < 10; i++) ring.push([-90 + i * 20, TOWER.z - 60 - r() * 10, 0]);
  for (const [x, z, y] of ring) cottage(root, x, z, y);
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.4, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), 40);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 2.4, 6).translate(0, 1.2, 0), flat('#5a4232'), 40);
  const M = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  let nt = 0;
  for (const sx of [-1, 1])
    for (let i = 0; i < 12; i++) {
      const x = TOWER.x + sx * 30;
      const z = TOWER.z + 20 + i * 7;
      trunks.setMatrixAt(nt, M.makeTranslation(x, 0, z));
      trees.setMatrixAt(nt, M.compose(V(x, 3.2, z), q, V(1, 1.1, 1)));
      trees.setColorAt(nt++, col.set(['#3e5a2e', '#4a6a34', '#557a3a'][i % 3]));
    }
  trees.count = trunks.count = nt;
  for (const m of [trees, trunks]) {
    m.castShadow = true;
    root.add(m);
  }

  // the cafe: a round table, two chairs, an awning
  {
    const C = CAFE;
    mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 18), flat('#e8e2d4', 0.5), root, C.x, 0.78, C.z);
    mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.76, 8), flat('#2a2a2e', 0.4, 0.5), root, C.x, 0.38, C.z);
    mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.1, 10), flat('#f4f0e6', 0.3), root, C.x + 0.2, 0.86, C.z + 0.1);
    for (const s of [-1, 1]) box(0.45, 0.05, 0.45, WOOD, root, C.x + s * 0.8, 0.48, C.z);
    const stripes = canvasTexture(256, 64, (c) => {
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i % 2 ? '#f4f0e6' : '#3a6a4a';
        c.fillRect(i * 32, 0, 32, 64);
      }
    });
    const aw = mesh(new THREE.PlaneGeometry(6, 2), new THREE.MeshStandardMaterial({ map: stripes, side: THREE.DoubleSide, roughness: 0.9 }), root, C.x, 3.4, C.z + 1.6, false);
    aw.rotation.x = -Math.PI / 2 + 0.45;
  }

  // the hotel: a grand plaster front with a sign
  {
    const H = HOTEL;
    box(16, 11, 8, PLASTER[0], root, H.x, 5.5, H.z + 4);
    box(16.6, 0.6, 8.6, flat('#4a4a52', 0.6), root, H.x, 11.2, H.z + 4);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) box(1.2, 1.6, 0.08, flat('#3a3a4a', 0.3), root, H.x - 6 + i * 3, 3.2 + j * 2.8, H.z - 0.02);
    box(1.8, 2.6, 0.1, DARK_DOOR(), root, H.x, 1.3, H.z - 0.04);
    mesh(new THREE.PlaneGeometry(6, 1.2), new THREE.MeshStandardMaterial({ map: signTex(['GRAND HOTEL'], '#2a2018', '#e8c86a', 512, 100, false), roughness: 0.6 }), root, H.x, 10.0, H.z - 0.06, false).rotation.y = Math.PI;
  }
  // the Poissons' door and the police post
  {
    const Pp = POLICE;
    box(6, 4, 6, PLASTER[1], root, Pp.x + 3, 2, Pp.z);
    box(0.1, 2.2, 1.1, DARK_DOOR(), root, Pp.x - 0.02, 1.1, Pp.z);
    const s = mesh(new THREE.PlaneGeometry(2.4, 0.7), new THREE.MeshStandardMaterial({ map: signTex(['POLICE'], '#23367a', '#f4f0e6', 400, 110), roughness: 0.6 }), root, Pp.x - 0.06, 3.2, Pp.z, false);
    s.rotation.y = -Math.PI / 2;
    mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color: '#4a7ad8', emissive: '#4a7ad8', emissiveIntensity: 0.6 }), root, Pp.x - 0.3, 2.6, Pp.z + 0.9, false);
  }

  // the meeting room: four walls, a ceiling, a long table, a window with the tower in it, a chandelier
  let chandelier: THREE.PointLight;
  {
    const R = ROOM;
    const wall = paint('plaster', { base: '#e8d8b4', seed: 34 });
    box(10, 0.1, 8, paint('wood', { base: '#5a3a2a', seed: 35 }), root, R.x, 0.05, R.z);
    box(10, 4.4, 0.2, wall, root, R.x, 2.2, R.z - 4);
    box(10, 4.4, 0.2, wall, root, R.x, 2.2, R.z + 4);
    for (const s of [-1, 1]) box(0.2, 4.4, 8, wall, root, R.x + s * 5, 2.2, R.z);
    box(10, 0.2, 8, wall, root, R.x, 4.5, R.z);
    // a red runner of wool, the table, gold frames
    box(5.6, 0.08, 1.4, paint('wood', { base: '#4a2a1a', seed: 36 }), root, R.x, 0.95, R.z);
    for (const sx of [-2.5, 2.5]) for (const sz of [-0.5, 0.5]) box(0.1, 0.92, 0.1, WOOD, root, R.x + sx, 0.46, R.z + sz);
    box(5.4, 0.01, 0.5, new THREE.MeshStandardMaterial({ map: woolTex('#8a2a2a', 37), roughness: 1 }), root, R.x, 1.0, R.z);
    // the window: a bright pane with the tower drawn on it
    const view = canvasTexture(256, 384, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 384);
      g.addColorStop(0, '#9ac4e4');
      g.addColorStop(1, '#e8eef0');
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 384);
      c.fillStyle = '#6a4a36';
      c.beginPath();
      c.moveTo(70, 384);
      c.quadraticCurveTo(118, 220, 124, 40);
      c.lineTo(132, 40);
      c.quadraticCurveTo(138, 220, 186, 384);
      c.lineTo(160, 384);
      c.quadraticCurveTo(128, 300, 96, 384);
      c.fill();
    });
    mesh(new THREE.PlaneGeometry(1.8, 2.6), new THREE.MeshStandardMaterial({ map: view, emissive: '#ffffff', emissiveMap: view, emissiveIntensity: 0.55, roughness: 0.9 }), root, R.x, 2.3, R.z - 3.88, false);
    box(2.0, 0.12, 0.1, WOOD, root, R.x, 3.62, R.z - 3.86);
    box(2.0, 0.12, 0.1, WOOD, root, R.x, 0.98, R.z - 3.86);
    box(0.08, 2.6, 0.1, WOOD, root, R.x, 2.3, R.z - 3.86);
    for (const sx of [-3, 3]) {
      box(1.2, 1.5, 0.06, flat('#c8a040', 0.4, 0.5), root, R.x + sx, 2.4, R.z - 3.88);
      box(1.0, 1.3, 0.04, flat(sx < 0 ? '#5a6a4a' : '#6a4a5a', 0.8), root, R.x + sx, 2.4, R.z - 3.84);
    }
    mesh(new THREE.SphereGeometry(0.35, 14, 10), new THREE.MeshStandardMaterial({ color: '#fff0c0', emissive: '#ffe0a0', emissiveIntensity: 1.2 }), root, R.x, 3.7, R.z, false);
    chandelier = new THREE.PointLight('#ffe0b0', 14, 12, 1.5);
    chandelier.position.set(R.x, 3.4, R.z);
    root.add(chandelier);
  }

  // the station platform by the line, a sign
  box(40, 0.9, 3, paint('slabs', { base: '#a8a098', seed: 38 }), root, PLATFORM.x, 0.45, PLATFORM.z + 1.5);
  box(0.12, 2.6, 0.12, WOOD, root, PLATFORM.x - 6, 2.2, PLATFORM.z + 2.4);
  mesh(new THREE.PlaneGeometry(2.6, 0.7), new THREE.MeshStandardMaterial({ map: signTex(['PARIS - VIENNE'], '#23367a', '#f4f0e6', 512, 130), roughness: 0.6, side: THREE.DoubleSide }), root, PLATFORM.x - 6, 3.4, PLATFORM.z + 2.4, false);

  // props
  const prop = (w: number, h: number, tex: THREE.Texture) => mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide }), root, 0, -60, 0, false);
  const paper = prop(0.62, 0.44, signTex(['LE JOURNAL', 'THE TOWER IS RUSTING', 'REPAIRS COST A FORTUNE'], '#efe8d8', '#2a2018', 520, 370));
  const letter = prop(0.36, 0.48, signTex(['MINISTRY', 'OF POSTS', 'CONFIDENTIAL', 'TOWER FOR SALE'], '#f6f0e2', '#23367a', 300, 400));
  const envelope = prop(0.3, 0.18, signTex(['$$$'], '#e8d8b0', '#6a4a2a', 300, 180));
  const sold = prop(0.9, 0.5, signTex(['SOLD'], '#efe2c2', '#b8282a', 400, 220));
  const suitcase = new THREE.Group();
  box(0.6, 0.42, 0.18, new THREE.MeshStandardMaterial({ map: woolTex('#6a3a22', 39), roughness: 1 }), suitcase, 0, 0, 0);
  mesh(new THREE.TorusGeometry(0.08, 0.018, 6, 12, Math.PI), flat('#2a2018'), suitcase, 0, 0.21, 0, false);
  for (let i = 0; i < 3; i++) box(0.16, 0.06, 0.02, flat('#7a9a6a', 0.8), suitcase, -0.18 + i * 0.18, 0.12, 0.1);
  suitcase.position.set(0, -60, 0);
  root.add(suitcase);
  const whistle = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10).rotateZ(Math.PI / 2), flat('#c8c8d0', 0.3, 0.8), root, 0, -60, 0, false);

  const balcony = new THREE.Group();
  box(0.9, 0.08, 2.0, WOOD, balcony, 0, 0, 0);
  balcony.position.set(0, -60, 0);
  root.add(balcony);

  return { ...base, balcony, paper, letter, envelope, suitcase, sold, whistle, chandelier };
}

function DARK_DOOR() {
  return flat('#3a2a22', 0.7);
}
