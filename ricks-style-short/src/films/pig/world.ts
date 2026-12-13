// The Pig film's sets (San Juan Island, 1859), far out on the sea north of the Rail film's ground (whose fields read as
// the mainland on the horizon): an island of grass and sand, the American farmer's cottage and potato patch, the
// British company's farm, the two camps (blue tents and cannons; white tents), the two flags, five knitted warships, a
// party table with lanterns, the Kaiser's study, the pig (and its little grave), and the props: banknotes, a rifle, a
// letter, a stamp.
import * as THREE from 'three';
import { canvasTexture, paint } from '../../engine/paint';
import { woolTex } from '../../engine/yarn';
import { rng } from '../../engine/util';
import { box, buildWorld, cottage, flat, mesh, PLASTER, World as RailWorld, WOOD } from '../rail/world';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const ISLE = V(0, 0, 1500); // the island's centre
export const ISLE_R = 110;
export const FARM = V(-20, 0, 1500); // the potato patch's centre
export const HBC = V(14, 0, 1488); // the company's farmhouse (door to +z)
export const US_CAMP = V(-60, 0, 1530);
export const UK_CAMP = V(55, 0, 1530);
export const PARTY = V(0, 0, 1545); // the long table between the camps
export const SHORE_N = 1500 - ISLE_R; // the north shore's z (ships lie off it)
export const FLAG = V(-8, 0, 1470); // the two flagpoles, 6 m apart on x
export const STUDY = V(0, 0, 2300); // the Kaiser's study (a room alone on the sea, out of every other shot)
export const GRAVE = FARM.clone().add(V(6, 0, -4));
export const YEARS = Array.from({ length: 13 }, (_, i) => 1860 + i);

export interface Pig {
  group: THREE.Group;
  legs: THREE.Object3D[];
  head: THREE.Object3D;
}
function makePig(root: THREE.Object3D): Pig {
  const g = new THREE.Group();
  root.add(g);
  const pink = new THREE.MeshStandardMaterial({ map: woolTex('#e8a0a0', 61), roughness: 1 });
  const dark = flat('#2a1e1a', 0.5);
  mesh(new THREE.SphereGeometry(0.42, 18, 14).scale(1.35, 0.95, 1), pink, g, 0, 0.52, 0);
  const head = new THREE.Group();
  head.position.set(0.55, 0.62, 0);
  g.add(head);
  mesh(new THREE.SphereGeometry(0.26, 16, 12), pink, head, 0, 0, 0);
  mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.12, 14).rotateZ(Math.PI / 2), pink, head, 0.25, -0.04, 0);
  for (const s of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.022, 8, 6), dark, head, 0.315, -0.03, s * 0.045, false);
    mesh(new THREE.SphereGeometry(0.04, 10, 8), dark, head, 0.18, 0.08, s * 0.13, false);
    const ear = mesh(new THREE.ConeGeometry(0.09, 0.16, 8), pink, head, -0.02, 0.22, s * 0.14);
    ear.rotation.x = s * 0.5;
  }
  const legs: THREE.Object3D[] = [];
  for (const x of [0.3, -0.3])
    for (const s of [-1, 1]) {
      const l = new THREE.Group();
      l.position.set(x, 0.32, s * 0.2);
      g.add(l);
      mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.32, 10).translate(0, -0.16, 0), pink, l, 0, 0, 0);
      legs.push(l);
    }
  mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 12, Math.PI * 1.6), pink, g, -0.6, 0.62, 0);
  g.position.set(0, -60, 0);
  return { group: g, legs, head };
}

export interface Ship {
  group: THREE.Group;
}
function makeShip(root: THREE.Object3D, seed: number): Ship {
  const g = new THREE.Group();
  root.add(g);
  const hull = new THREE.MeshStandardMaterial({ map: woolTex('#2a2428', seed), roughness: 1 });
  const stripe = flat('#d8c89a', 0.8);
  const deck = paint('wood', { base: '#8a6a48', seed });
  const sail = new THREE.MeshStandardMaterial({ map: woolTex('#efe6d2', seed + 1), roughness: 1, side: THREE.DoubleSide });
  // the hull: a long box narrowing to a bow (+x)
  const s = new THREE.Shape([new THREE.Vector2(-9, -2.2), new THREE.Vector2(7, -2.2), new THREE.Vector2(10, 0), new THREE.Vector2(7, 2.2), new THREE.Vector2(-9, 2.2)]);
  const hg = new THREE.ExtrudeGeometry(s, { depth: 3.2, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 2.2, 0);
  mesh(hg, hull, g, 0, 0, 0);
  box(18.6, 0.3, 4.3, stripe, g, -0.6, 1.5, 0);
  mesh(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), deck, g, 0, 2.22, 0, false);
  // gun ports
  for (let i = 0; i < 7; i++) for (const sz of [-1, 1]) box(0.5, 0.4, 0.05, flat('#1a1414'), g, -7 + i * 2, 1.5, sz * 2.21);
  // three masts with square sails
  for (const [mx, h] of [[5, 13], [-0.5, 15], [-6, 12]] as const) {
    mesh(new THREE.CylinderGeometry(0.16, 0.22, h, 8).translate(0, h / 2, 0), WOOD, g, mx, 2.2, 0);
    for (const [y, w] of [[h * 0.45, 5.6], [h * 0.75, 4.2]]) {
      const sl = mesh(new THREE.PlaneGeometry(w, h * 0.26, 6, 2), sail, g, mx + 0.25, 2.2 + y, 0);
      sl.rotation.y = Math.PI / 2;
      const p = sl.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, 0.35 * Math.cos((p.getX(i) / w) * Math.PI));
      sl.geometry.computeVertexNormals();
    }
  }
  // the ensign at the stern
  mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshStandardMaterial({ map: ukFlagTex(), roughness: 0.9, side: THREE.DoubleSide }), g, -9.6, 5.4, 0, false);
  box(0.08, 3.6, 0.08, WOOD, g, -8.8, 4.0, 0);
  g.position.set(0, -80, 0);
  return { group: g };
}

function ukFlagTex() {
  return canvasTexture(240, 150, (c) => {
    c.fillStyle = '#23367a';
    c.fillRect(0, 0, 240, 150);
    c.strokeStyle = '#f4f0e6';
    c.lineWidth = 28;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(240, 150);
    c.moveTo(240, 0);
    c.lineTo(0, 150);
    c.stroke();
    c.strokeStyle = '#b8282a';
    c.lineWidth = 10;
    c.stroke();
    c.fillStyle = '#f4f0e6';
    c.fillRect(0, 55, 240, 40);
    c.fillRect(100, 0, 40, 150);
    c.fillStyle = '#b8282a';
    c.fillRect(0, 63, 240, 24);
    c.fillRect(108, 0, 24, 150);
  });
}
function usFlagTex() {
  return canvasTexture(240, 150, (c) => {
    for (let i = 0; i < 13; i++) {
      c.fillStyle = i % 2 ? '#f4f0e6' : '#b8282a';
      c.fillRect(0, (i * 150) / 13, 240, 150 / 13 + 1);
    }
    c.fillStyle = '#23367a';
    c.fillRect(0, 0, 100, 81);
    c.fillStyle = '#f4f0e6';
    for (let r = 0; r < 5; r++) for (let k = 0; k < 6; k++) c.fillRect(8 + k * 15, 7 + r * 15, 5, 5);
  });
}
function signTex(lines: string[], bg = '#efe2c2', fg = '#2a2018', w = 512, h = 256) {
  return canvasTexture(w, h, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = fg;
    c.lineWidth = 10;
    c.strokeRect(12, 12, w - 24, h - 24);
    c.fillStyle = fg;
    c.textAlign = 'center';
    const fs = Math.floor((h * 0.62) / lines.length);
    c.font = `bold ${fs}px serif`;
    lines.forEach((l, i) => c.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * fs * 1.1 + fs * 0.35));
  });
}

export interface World extends RailWorld {
  pig: Pig;
  ships: Ship[];
  flags: THREE.Mesh[]; // [US, UK] (scale.x waves)
  yearBoard: THREE.Mesh; // its map swapped per year
  yearTex: THREE.Texture[];
  lanterns: THREE.Mesh[];
  partyLight: THREE.PointLight;
  rifle: THREE.Group;
  puff: THREE.Mesh;
  note10: THREE.Mesh;
  note100: THREE.Mesh;
  letter: THREE.Mesh;
  stamp: THREE.Group;
  deed: THREE.Mesh; // the award on the Kaiser's desk ('U.S.A.' stamped: its stampMark shows)
  stampMark: THREE.Mesh;
  cannons: THREE.InstancedMesh;
}

export function buildPig(scene: THREE.Scene): World {
  const base = buildWorld(scene);
  const root = new THREE.Group();
  scene.add(root);
  const r = rng(1859);
  const I = ISLE;
  // the sea: from just short of the fields' edge out past the island
  const sea = mesh(new THREE.PlaneGeometry(4000, 3200).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#3a6a86', roughness: 0.25, metalness: 0.1 }), root, 0, 0.05, 690 + 1600, false);
  sea.receiveShadow = true;
  // the island: a low grass disc on a sand ring
  mesh(new THREE.CylinderGeometry(ISLE_R + 8, ISLE_R + 14, 1, 48), paint('slabs', { base: '#d8c494', seed: 3 }), root, I.x, -0.45, I.z, false).receiveShadow = true;
  mesh(new THREE.CylinderGeometry(ISLE_R, ISLE_R + 6, 1, 48), paint('grass', { base: '#5e7a3e', seed: 5 }), root, I.x, -0.38, I.z, false).receiveShadow = true;
  mesh(new THREE.CylinderGeometry(ISLE_R, ISLE_R, 0.1, 48), paint('grass', { base: '#5e7a3e', seed: 5 }), root, I.x, 0.12, I.z, false).receiveShadow = true;
  // a few rocks and pines
  const M = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  const pines = new THREE.InstancedMesh(new THREE.ConeGeometry(1.6, 5, 7).translate(0, 4, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), 120);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.24, 1.6, 6).translate(0, 0.8, 0), flat('#5a4232'), 120);
  let np = 0;
  for (let i = 0; i < 160 && np < 120; i++) {
    const a = r() * Math.PI * 2;
    const d = 40 + r() * (ISLE_R - 46);
    const x = I.x + Math.cos(a) * d;
    const z = I.z + Math.sin(a) * d;
    if (Math.abs(z - I.z) < 70 && Math.abs(x - I.x) < 90) continue; // keep the middle open (farms, camps)
    const s = 0.8 + r() * 0.8;
    pines.setMatrixAt(np, M.compose(V(x, 0, z), q, V(s, s, s)));
    pines.setColorAt(np, col.set(['#2e4a2a', '#365a30', '#2a4026'][np % 3]));
    trunks.setMatrixAt(np++, M.compose(V(x, 0, z), q, V(s, s, s)));
  }
  pines.count = trunks.count = np;
  for (const m of [pines, trunks]) {
    m.castShadow = true;
    root.add(m);
  }

  // the American farm: a cottage and the potato patch with a rail fence
  cottage(root, FARM.x - 10, FARM.z - 8, 0.2);
  const soil = paint('cobbles', { base: '#6a4a32', seed: 8 });
  for (let k = 0; k < 6; k++) box(8, 0.22, 0.7, soil, root, FARM.x, 0.18, FARM.z - 3 + k * 1.2);
  const plants = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: '#4a7a34', roughness: 0.9, flatShading: true }), 90);
  let pl = 0;
  for (let k = 0; k < 6; k++) for (let j = 0; j < 13; j++) plants.setMatrixAt(pl++, M.compose(V(FARM.x - 3.6 + j * 0.6, 0.4, FARM.z - 3 + k * 1.2), q, V(1, 0.8 + 0.3 * r(), 1)));
  plants.count = pl;
  plants.castShadow = true;
  root.add(plants);
  // potatoes dug up by the pig
  for (let i = 0; i < 7; i++) mesh(new THREE.SphereGeometry(0.1, 8, 6).scale(1.3, 0.9, 1), flat('#b08a5a', 0.9), root, FARM.x + 2.6 + (r() - 0.5) * 1.0, 0.3, FARM.z + 4.9 + (r() - 0.5) * 0.5);
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    for (let d = 0; d <= L; d += 2.5) box(0.1, 1.0, 0.1, WOOD, root, x0 + ((x1 - x0) * d) / L, 0.5, z0 + ((z1 - z0) * d) / L);
    for (const y of [0.45, 0.85]) {
      const b = box(L, 0.06, 0.05, WOOD, root, (x0 + x1) / 2, y, (z0 + z1) / 2);
      b.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
    }
  };
  rail(FARM.x - 5, FARM.z - 4.5, FARM.x + 5, FARM.z - 4.5);
  rail(FARM.x - 5, FARM.z - 4.5, FARM.x - 5, FARM.z + 4.5);

  // the company's farm: a cottage and a sign
  cottage(root, HBC.x, HBC.z - 3, 0);
  box(0.1, 2.2, 0.1, WOOD, root, HBC.x + 4.4, 1.1, HBC.z + 1);
  mesh(new THREE.PlaneGeometry(2.0, 1.0), new THREE.MeshStandardMaterial({ map: signTex(['BRITISH', 'COMPANY FARM'], '#efe2c2', '#7a1a1a'), roughness: 0.8 }), root, HBC.x + 4.4, 2.1, HBC.z + 1.06, false);
  // their pens: a low fence
  rail(HBC.x - 6, HBC.z + 3, HBC.x + 3, HBC.z + 3);

  // the two flags on their poles
  const flags: THREE.Mesh[] = [];
  for (const [i, tex] of [[0, usFlagTex()], [1, ukFlagTex()]] as const) {
    const x = FLAG.x + i * 5;
    mesh(new THREE.CylinderGeometry(0.07, 0.09, 8, 8).translate(0, 4, 0), flat('#d8d0c0', 0.5), root, x, 0, FLAG.z);
    const f = mesh(new THREE.PlaneGeometry(2.4, 1.5, 8, 1).translate(1.2, 0, 0), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, side: THREE.DoubleSide }), root, x + 0.08, 7.1, FLAG.z, false);
    flags.push(f);
  }

  // the American camp: grey-blue tents and the fourteen cannons facing the sea
  const tent = (x: number, z: number, c: string, yaw: number) => {
    const t = mesh(new THREE.CylinderGeometry(0.01, 1.6, 2.2, 4, 1).rotateY(Math.PI / 4).translate(0, 1.1, 0), new THREE.MeshStandardMaterial({ map: woolTex(c, 71 + Math.floor(x)), roughness: 1 }), root, x, 0, z);
    t.rotation.y = yaw;
  };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) tent(US_CAMP.x - 8 + i * 4.5, US_CAMP.z + j * 4.5, '#8a9aaa', 0.1 * r());
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) tent(UK_CAMP.x - 6 + i * 4.5, UK_CAMP.z + j * 4.5, '#efe6d2', 0.1 * r());
  const cannons = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.24, 2.2, 10).rotateX(Math.PI / 2).translate(0, 0.75, -0.4), flat('#2a2a30', 0.4, 0.6), 14);
  const wheels = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 12).rotateZ(Math.PI / 2), WOOD, 28);
  for (let i = 0; i < 14; i++) {
    const x = US_CAMP.x - 26 + i * 4;
    const z = SHORE_N + 14;
    cannons.setMatrixAt(i, M.compose(V(x, 0, z), q.setFromEuler(new THREE.Euler(-0.12, 0, 0)), V(1, 1, 1)));
    for (const s of [-1, 1]) wheels.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), M.makeTranslation(x + s * 0.45, 0.5, z));
  }
  q.identity();
  for (const m of [cannons, wheels]) {
    m.castShadow = true;
    root.add(m);
  }

  // five warships off the north shore (placed per shot)
  const ships = Array.from({ length: 5 }, (_, i) => makeShip(root, 80 + i * 3));

  // the party: a long table between the camps, lanterns on a line
  box(14, 0.08, 1.4, WOOD, root, PARTY.x, 0.9, PARTY.z);
  for (const sx of [-6.6, 6.6]) for (const sz of [-0.55, 0.55]) box(0.1, 0.9, 0.1, WOOD, root, PARTY.x + sx, 0.45, PARTY.z + sz);
  for (let i = 0; i < 12; i++) mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.16, 10), flat('#a8a8b0', 0.4, 0.6), root, PARTY.x - 6 + i * 1.1, 1.02, PARTY.z + (i % 2 ? 0.3 : -0.3));
  for (const sx of [-8, 8]) box(0.12, 3.6, 0.12, WOOD, root, PARTY.x + sx, 1.8, PARTY.z);
  mesh(new THREE.CylinderGeometry(0.01, 0.01, 16, 4).rotateZ(Math.PI / 2), flat('#2a2018'), root, PARTY.x, 3.4, PARTY.z, false);
  const lanterns: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i++) {
    const x = PARTY.x - 7 + i * 1.75;
    const l = mesh(new THREE.SphereGeometry(0.2, 12, 10).scale(1, 1.2, 1), new THREE.MeshStandardMaterial({ color: ['#e8a040', '#d85a3a', '#e8d070'][i % 3], emissive: ['#e8a040', '#d85a3a', '#e8d070'][i % 3], emissiveIntensity: 0.2, roughness: 0.6 }), root, x, 3.2 - 0.25 * Math.sin((i / 8) * Math.PI), PARTY.z, false);
    lanterns.push(l);
  }
  const partyLight = new THREE.PointLight('#ffb060', 0, 18, 1.6);
  partyLight.position.set(PARTY.x, 3, PARTY.z + 1);
  root.add(partyLight);

  // the year board by the camps
  const yearTex = YEARS.map((y) => signTex([String(y)], '#efe2c2', '#2a2018', 256, 160));
  box(0.1, 2.4, 0.1, WOOD, root, PARTY.x - 11, 1.2, PARTY.z - 2);
  const yearBoard = mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshStandardMaterial({ map: yearTex[0], roughness: 0.8 }), root, PARTY.x - 11, 2.4, PARTY.z - 1.94, false);

  // the Kaiser's study: three walls, a floor, a desk, a window of light, a portrait frame
  {
    const S = STUDY;
    box(8, 0.1, 8, paint('wood', { base: '#5a3a2a', seed: 21 }), root, S.x, 0.05, S.z);
    box(8, 4, 0.2, PLASTER[1], root, S.x, 2, S.z - 4);
    for (const s of [-1, 1]) box(0.2, 4, 8, PLASTER[1], root, S.x + s * 4, 2, S.z);
    box(8, 0.2, 8, PLASTER[1], root, S.x, 4.1, S.z);
    box(2.2, 0.1, 1.1, paint('wood', { base: '#4a2a1a', seed: 22 }), root, S.x, 0.95, S.z - 1.4);
    for (const sx of [-1, 1]) box(0.12, 0.9, 1.0, paint('wood', { base: '#4a2a1a', seed: 22 }), root, S.x + sx, 0.45, S.z - 1.4);
    box(1.6, 1.2, 0.06, flat('#c8a040', 0.4, 0.5), root, S.x, 2.6, S.z - 3.88);
    box(1.4, 1.0, 0.04, flat('#4a5a6a', 0.8), root, S.x, 2.6, S.z - 3.84);
    box(1.4, 1.8, 0.05, new THREE.MeshStandardMaterial({ color: '#fff4d8', emissive: '#fff4d8', emissiveIntensity: 0.5 }), root, S.x + 3.88, 2.2, S.z - 1).rotation.y = Math.PI / 2;
    const lamp = new THREE.PointLight('#ffe0b0', 10, 10, 1.6);
    lamp.position.set(S.x + 2, 3.2, S.z);
    root.add(lamp);
  }
  const deed = mesh(new THREE.PlaneGeometry(0.6, 0.42).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: signTex(['SAN JUAN', 'ISLAND'], '#f4ecd8', '#2a2018', 400, 280), roughness: 0.9 }), root, STUDY.x, 1.006, STUDY.z - 1.3, false);
  const stampMark = mesh(new THREE.PlaneGeometry(0.34, 0.14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: signTex(['U.S.A.'], '#f4ecd8', '#23367a', 300, 120), roughness: 0.9, transparent: true }), root, STUDY.x + 0.06, 1.009, STUDY.z - 1.22, false);
  stampMark.rotation.y = 0.2;
  stampMark.visible = false;
  const stamp = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.06, 14), flat('#2a2018'), stamp, 0, 0, 0, false);
  mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.18, 10), WOOD, stamp, 0, 0.12, 0, false);
  mesh(new THREE.SphereGeometry(0.06, 10, 8), WOOD, stamp, 0, 0.24, 0, false);
  root.add(stamp);

  // the pig's grave: a mound and a little board
  mesh(new THREE.SphereGeometry(0.7, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.3, 0.35, 0.8), paint('cobbles', { base: '#6a4a32', seed: 9 }), root, GRAVE.x, 0.12, GRAVE.z);
  box(0.08, 0.9, 0.08, WOOD, root, GRAVE.x, 0.45, GRAVE.z - 0.65);
  mesh(new THREE.PlaneGeometry(0.7, 0.4), new THREE.MeshStandardMaterial({ map: signTex(['PIG', '1859'], '#d8c49a', '#2a2018', 300, 170), roughness: 0.9 }), root, GRAVE.x, 0.82, GRAVE.z - 0.6, false);
  for (let i = 0; i < 5; i++) mesh(new THREE.SphereGeometry(0.06, 8, 6), flat(['#e8d040', '#d85a8a', '#f4f0e6'][i % 3], 0.7), root, GRAVE.x - 0.5 + i * 0.25, 0.28, GRAVE.z + 0.35);

  const pig = makePig(root);

  // props
  const rifle = new THREE.Group();
  box(1.1, 0.05, 0.05, flat('#2a2a30', 0.4, 0.6), rifle, 0.25, 0, 0);
  box(0.45, 0.1, 0.06, WOOD, rifle, -0.4, -0.03, 0);
  root.add(rifle);
  const puff = mesh(new THREE.SphereGeometry(0.25, 12, 10), new THREE.MeshStandardMaterial({ map: woolTex('#d8d4cc', 91), roughness: 1 }), root, 0, -60, 0, false);
  const note = (t: string) => mesh(new THREE.PlaneGeometry(0.32, 0.16), new THREE.MeshStandardMaterial({ map: signTex([t], '#c8d8b0', '#2a4a2a', 256, 128), roughness: 0.9, side: THREE.DoubleSide }), root, 0, -60, 0, false);
  const note10 = note('$10');
  const note100 = note('$100');
  const letter = mesh(new THREE.PlaneGeometry(0.3, 0.4), new THREE.MeshStandardMaterial({ map: signTex(['ORDERS:', 'LAND', 'TROOPS'], '#f4ecd8', '#2a2018', 240, 320), roughness: 0.9, side: THREE.DoubleSide }), root, 0, -60, 0, false);

  return { ...base, pig, ships, flags, yearBoard, yearTex, lanterns, partyLight, rifle, puff, note10, note100, letter, stamp, deed, stampMark, cannons };
}
