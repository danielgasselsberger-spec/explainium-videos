// The Gauge film's sets, on the Rail film's world (its fields, hedges and English line stay far off): a long southern
// line through pine woods on red earth, whose near rail is 1 m instanced pieces that can lift (rip it up) or slide
// three inches in onto a row of new spikes, wave after wave; the border, where a narrow northern track ends at a
// buffer and the wide southern track begins (two trains end to end, crates carried between them); a calendar; the
// workshop with a wheelset on a press. Units are metres; the southern line runs along x at z = SOUTH.z.
import * as THREE from 'three';
import { canvasTexture, paint } from '../../engine/paint';
import { rng } from '../../engine/util';
import { box, buildWorld, flat, makeTrain, mesh, PLASTER, roof, ROOF, Train, WOOD, World as RailWorld } from '../rail/world';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const SOUTH = V(0, 0, -600); // the southern line's centre at x = 0
export const S_X0 = -80;
export const S_X1 = 220;
export const BORDER = V(0, 0, -480); // the break of gauge: north (x < 0) narrow, south (x > 0) wide
export const WORKSHOP = V(0, 0, -760);
export const HUT = V(30, 0, -605.5); // a linesman's hut by the southern line (the calendar on its wall)
export const WIDE = 1.524 + 0.07; // rail centres, 5 ft gauge (gauge is between the heads' inner faces)
export const NARROW = 1.448 + 0.07; // 4 ft 9 in
export const SHIFT = WIDE - NARROW; // three inches
export const SLEEPER_Y = 0.32;
export const RAIL_TOP = SLEEPER_Y + 0.16;

function railGeom(len: number) {
  const sh = new THREE.Shape();
  const p = [[-0.07, 0], [0.07, 0], [0.07, 0.015], [0.012, 0.03], [0.012, 0.12], [0.034, 0.128], [0.034, 0.16], [-0.034, 0.16], [-0.034, 0.128], [-0.012, 0.12], [-0.012, 0.03], [-0.07, 0.015]];
  sh.moveTo(p[0][0], p[0][1]);
  for (const q of p.slice(1)) sh.lineTo(q[0], q[1]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2);
  g.rotateY(Math.PI / 2);
  return g;
}
const RAIL_M = new THREE.MeshStandardMaterial({ color: '#8a847e', roughness: 0.4, metalness: 0.55 });
const SPIKE_M = flat('#3a3430', 0.5, 0.5);
const NEW_SPIKE_M = flat('#8a6a4a', 0.45, 0.6);

/** a straight bit of track with fixed rails: ballast, sleepers, rails at ±w/2, spikes */
function fixedTrack(root: THREE.Object3D, x0: number, x1: number, z: number, w: number, earth: THREE.Material) {
  const L = x1 - x0;
  box(L, SLEEPER_Y - 0.12, 4.2, earth, root, (x0 + x1) / 2, (SLEEPER_Y - 0.12) / 2, z);
  const n = Math.floor(L / 0.65);
  const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.16, 2.7), paint('wood', { base: '#5a4434', seed: 4 }), n);
  const M = new THREE.Matrix4();
  for (let i = 0; i < n; i++) sl.setMatrixAt(i, M.makeTranslation(x0 + 0.3 + i * 0.65, SLEEPER_Y - 0.08, z));
  sl.castShadow = sl.receiveShadow = true;
  root.add(sl);
  const rg = railGeom(L);
  for (const s of [-1, 1]) mesh(rg, RAIL_M, root, (x0 + x1) / 2, SLEEPER_Y, z + (s * w) / 2);
}

export interface SouthState {
  shift: (x: number) => number; // 0..1, how far the near rail has moved in at x
  lift: (x: number) => number; // metres the near rail is lifted at x (ripped up)
  spikes: number; // new spikes are in up to this x
}

/** the southern line: far rail fixed; the near rail in 1 m pieces that slide in by SHIFT or lift */
export class SouthLine {
  near: THREE.InstancedMesh;
  newSpikes: THREE.InstancedMesh;
  oldSpikes: THREE.InstancedMesh;
  private n = S_X1 - S_X0;
  private ns: number;
  private M = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private E = new THREE.Euler();
  private S = new THREE.Vector3(1, 1, 1);
  private P = new THREE.Vector3();
  constructor(root: THREE.Object3D, earth: THREE.Material) {
    const z = SOUTH.z;
    box(this.n, SLEEPER_Y - 0.12, 4.4, earth, root, (S_X0 + S_X1) / 2, (SLEEPER_Y - 0.12) / 2, z);
    this.ns = Math.floor(this.n / 0.65);
    const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.16, 2.8), paint('wood', { base: '#5a4434', seed: 4 }), this.ns);
    const M = this.M;
    for (let i = 0; i < this.ns; i++) sl.setMatrixAt(i, M.makeTranslation(S_X0 + 0.3 + i * 0.65, SLEEPER_Y - 0.08, z));
    sl.castShadow = sl.receiveShadow = true;
    root.add(sl);
    mesh(railGeom(this.n), RAIL_M, root, (S_X0 + S_X1) / 2, SLEEPER_Y, z - WIDE / 2);
    this.near = new THREE.InstancedMesh(railGeom(1.002), RAIL_M, this.n);
    this.near.castShadow = this.near.receiveShadow = true;
    this.near.frustumCulled = false;
    root.add(this.near);
    // spikes: a pair per sleeper on the far rail; on the near rail an old one outside; the new ones inside, 3 in in
    const spG = new THREE.BoxGeometry(0.03, 0.1, 0.03).translate(0, 0.04, 0);
    const far = new THREE.InstancedMesh(spG, SPIKE_M, this.ns * 2);
    for (let i = 0; i < this.ns; i++)
      for (const s of [-1, 1]) far.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), M.makeTranslation(S_X0 + 0.3 + i * 0.65, SLEEPER_Y, z - WIDE / 2 + s * 0.09));
    root.add(far);
    this.oldSpikes = new THREE.InstancedMesh(spG, SPIKE_M, this.ns);
    for (let i = 0; i < this.ns; i++) this.oldSpikes.setMatrixAt(i, M.makeTranslation(S_X0 + 0.3 + i * 0.65, SLEEPER_Y, z + WIDE / 2 + 0.09));
    root.add(this.oldSpikes);
    this.newSpikes = new THREE.InstancedMesh(spG, NEW_SPIKE_M, this.ns);
    this.newSpikes.frustumCulled = false;
    for (let i = 0; i < this.ns; i++) this.newSpikes.setMatrixAt(i, M.makeTranslation(S_X0 + 0.3 + i * 0.65, SLEEPER_Y, z + NARROW / 2 - 0.09));
    root.add(this.newSpikes);
  }
  set(st: SouthState) {
    const z0 = SOUTH.z;
    for (let i = 0; i < this.n; i++) {
      const x = S_X0 + i + 0.5;
      const lift = st.lift(x);
      this.E.set(lift > 0 ? 0.25 * Math.sin(x * 1.3) * Math.min(1, lift) : 0, 0, lift > 0 ? 0.04 * Math.sin(x * 0.7) : 0);
      this.Q.setFromEuler(this.E);
      this.P.set(x, SLEEPER_Y + lift, z0 + WIDE / 2 - SHIFT * st.shift(x));
      this.near.setMatrixAt(i, this.M.compose(this.P, this.Q, this.S));
    }
    this.near.instanceMatrix.needsUpdate = true;
    // new spikes: in up to st.spikes
    const k = Math.max(0, Math.min(this.ns, Math.floor((st.spikes - S_X0 - 0.3) / 0.65) + 1));
    this.newSpikes.count = k;
  }
}

function crateTex() {
  return canvasTexture(256, 256, (c) => {
    c.fillStyle = '#a8804a';
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = '#6a4a2a';
    c.lineWidth = 14;
    c.strokeRect(8, 8, 240, 240);
    c.beginPath();
    c.moveTo(8, 8);
    c.lineTo(248, 248);
    c.stroke();
    c.fillStyle = '#4a3020';
    for (let y = 60; y < 256; y += 64) c.fillRect(8, y, 240, 4);
  });
}
function plaque(text: string, w = 512, bg = '#f0e2b0', fg = '#2a1e1a') {
  return canvasTexture(w, 160, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, 160);
    c.strokeStyle = fg;
    c.lineWidth = 10;
    c.strokeRect(8, 8, w - 16, 144);
    c.fillStyle = fg;
    c.font = 'bold 78px serif';
    c.textAlign = 'center';
    c.fillText(text, w / 2, 108);
  });
}

export interface World extends RailWorld {
  south: SouthLine;
  train2: Train; // the southern train (a touch wider)
  cargo: THREE.InstancedMesh[]; // crates, sacks, barrels (instances placed per frame)
  borderRails: THREE.Mesh; // the south side's near rail at the border (moves in at the end)
  bufN: THREE.Group; // the buffer stops at the break (taken away at the end)
  rods: THREE.Group[]; // the measuring rods: [south 5 ft, north 4 ft 9 in]
  wheelset: { group: THREE.Group; wheels: THREE.Object3D[] };
  pines: THREE.InstancedMesh;
}

export function buildGauge(scene: THREE.Scene): World {
  const base = buildWorld(scene);
  const root = new THREE.Group();
  scene.add(root);
  const earth = paint('slabs', { base: '#9a4a2a', seed: 3 });
  const redGround = new THREE.MeshStandardMaterial({ color: '#8a5a3a', roughness: 1 });
  // red earth under the southern places
  mesh(new THREE.PlaneGeometry(600, 360).rotateX(-Math.PI / 2), paint('grass', { base: '#7a6a3a', seed: 9 }), root, 60, 0.02, -600, false);
  mesh(new THREE.PlaneGeometry(S_X1 - S_X0, 9).rotateX(-Math.PI / 2), redGround, root, (S_X0 + S_X1) / 2, 0.03, SOUTH.z, false);

  const south = new SouthLine(root, earth);
  // pines along the southern line and round the border
  const r = rng(1886);
  const pines = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), 900);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.22, 1, 6).translate(0, 0.5, 0), flat('#5a3a2a'), 900);
  const M = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  let np = 0;
  for (let i = 0; i < 900; i++) {
    const x = -140 + r() * 400;
    const zc = r() < 0.75 ? SOUTH.z : BORDER.z;
    const side = r() < 0.5 ? -1 : 1;
    const z = zc + side * (9 + r() * 60);
    if (Math.abs(z - BORDER.z) < 9 || Math.abs(z - SOUTH.z) < 9) continue;
    if (Math.abs(x - HUT.x) < 6 && Math.abs(z - HUT.z) < 6) continue;
    const h = 7 + r() * 7;
    trunks.setMatrixAt(np, M.compose(V(x, 0, z), q, V(1, h * 0.45, 1)));
    pines.setMatrixAt(np, M.compose(V(x, h * 0.35, z), q, V(1.4 + r() * 0.8, h * 0.7, 1.4 + r() * 0.8)));
    pines.setColorAt(np++, col.set(['#2e4a2a', '#3a5a32', '#2a4026', '#46663a'][Math.floor(r() * 4)]));
  }
  pines.count = trunks.count = np;
  for (const m of [pines, trunks]) {
    m.castShadow = true;
    root.add(m);
  }

  // the linesman's hut with the calendar
  {
    const H = HUT;
    box(4, 3, 3, PLASTER[1], root, H.x, 1.5, H.z - 1.5);
    roof(4, 3, 1.3, ROOF, root, H.x, 3, H.z - 1.5);
    const cal = canvasTexture(400, 520, (c) => {
      c.fillStyle = '#f4ecd8';
      c.fillRect(0, 0, 400, 520);
      c.fillStyle = '#a8342a';
      c.fillRect(0, 0, 400, 120);
      c.fillStyle = '#f4ecd8';
      c.textAlign = 'center';
      c.font = 'bold 84px serif';
      c.fillText('MAY', 200, 96);
      c.fillStyle = '#1a1418';
      c.font = 'bold 250px serif';
      c.fillText('31', 200, 380);
      c.font = 'bold 60px serif';
      c.fillText('1886', 200, 480);
    });
    mesh(new THREE.PlaneGeometry(0.8, 1.04), new THREE.MeshStandardMaterial({ map: cal, roughness: 0.9 }), root, H.x + 0.6, 1.75, H.z + 0.02, false);
    box(0.8, 1.9, 0.06, flat('#3a2a20'), root, H.x - 1.0, 0.95, H.z + 0.01);
  }

  // ------------------------------------------------ the border: narrow track to a buffer, then the wide track
  const B = BORDER;
  fixedTrack(root, B.x - 120, B.x - 0.2, B.z, NARROW, earth);
  // the south side: far rail fixed, near rail separate (it moves in at the end)
  {
    const L = 120;
    box(L, SLEEPER_Y - 0.12, 4.4, earth, root, B.x + L / 2 + 0.2, (SLEEPER_Y - 0.12) / 2, B.z);
    const n = Math.floor(L / 0.65);
    const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 0.16, 2.8), paint('wood', { base: '#5a4434', seed: 4 }), n);
    for (let i = 0; i < n; i++) sl.setMatrixAt(i, M.makeTranslation(B.x + 0.5 + i * 0.65, SLEEPER_Y - 0.08, B.z));
    sl.castShadow = sl.receiveShadow = true;
    root.add(sl);
    mesh(railGeom(L), RAIL_M, root, B.x + L / 2 + 0.2, SLEEPER_Y, B.z - WIDE / 2);
  }
  const borderRails = mesh(railGeom(120), RAIL_M, root, B.x + 60.2, SLEEPER_Y, B.z + WIDE / 2);
  mesh(new THREE.PlaneGeometry(240, 12).rotateX(-Math.PI / 2), redGround, root, B.x, 0.03, B.z, false);
  // buffer stops facing each other across the break
  const bufN = new THREE.Group();
  root.add(bufN);
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    g.position.set(B.x + s * 0.9, 0, B.z);
    g.rotation.y = s > 0 ? Math.PI : 0;
    bufN.add(g);
    box(0.3, 1.2, 2.6, paint('wood', { base: '#7a2a22', seed: 5 }), g, 0, 0.9, 0);
    for (const t of [-1, 1]) mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 10).rotateZ(Math.PI / 2), flat('#1a1418'), g, 0.3, 1.0, t * 0.8);
    for (const t of [-1, 1]) {
      const leg = box(0.14, 1.6, 0.14, WOOD, g, -0.6, 0.6, t * 0.8);
      leg.rotation.z = -0.6;
    }
  }
  // signs: END OF LINE on the north side, and the two gauges
  const sign = (text: string, x: number, w: number) => {
    box(0.12, 2.6, 0.12, WOOD, root, x, 1.3, B.z - 3.4);
    mesh(new THREE.PlaneGeometry(w, w * 0.3125), new THREE.MeshStandardMaterial({ map: plaque(text), roughness: 0.8, side: THREE.DoubleSide }), root, x, 2.7, B.z - 3.34, false);
  };
  sign('CHANGE TRAINS', B.x - 0.6, 2.4);
  // measuring rods across each track, with their labels
  const rods: THREE.Group[] = [];
  for (const [x, w, text] of [[B.x + 5, WIDE - 0.07, '5 FT'], [B.x - 5, NARROW - 0.07, '4 FT 9 IN']] as [number, number, string][]) {
    const g = new THREE.Group();
    g.position.set(x, RAIL_TOP + 0.03, B.z);
    root.add(g);
    const tex = canvasTexture(1024, 64, (c) => {
      c.fillStyle = '#e8c84a';
      c.fillRect(0, 0, 1024, 64);
      c.fillStyle = '#1a1418';
      for (let i = 0; i <= 60; i++) c.fillRect((i / 60) * 1018, 0, 4, i % 12 === 0 ? 40 : i % 6 === 0 ? 28 : 16);
    });
    box(0.05, 0.04, w, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), g, 0, 0, 0);
    const lab = mesh(new THREE.PlaneGeometry(0.9, 0.28), new THREE.MeshStandardMaterial({ map: plaque(text), roughness: 0.8 }), g, 0, 0.5, 0, false);
    lab.rotation.y = Math.PI / 2;
    box(0.04, 0.5, 0.04, WOOD, g, 0, 0.22, 0);
    rods.push(g);
  }
  const train2 = makeTrain(root);
  train2.group.scale.z = WIDE / NARROW;
  // cargo: crates, sacks, barrels (instanced; the film places them)
  const cargo = [
    new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.4, 0.4), new THREE.MeshStandardMaterial({ map: crateTex(), roughness: 0.9 }), 120),
    new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 10, 8).scale(1, 0.75, 0.7), paint('burlap', { base: '#c8b48a' }), 120),
    new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.2, 0.5, 12), paint('wood', { base: '#8a5a32', seed: 8 }), 120),
  ];
  for (const c of cargo) {
    c.count = 0;
    c.castShadow = true;
    c.frustumCulled = false;
    root.add(c);
  }

  // ------------------------------------------------ the workshop: a wheelset on a press
  let wheelset: { group: THREE.Group; wheels: THREE.Object3D[] };
  {
    const c = WORKSHOP;
    const w = 10;
    const d = 8;
    const h = 5;
    box(w, 0.2, d, paint('slabs', { base: '#6a6460', seed: 2 }), root, c.x, -0.08, c.z);
    const wall = paint('brick', { base: '#7a4a3a', grime: 0.5 });
    box(w, h, 0.3, wall, root, c.x, h / 2, c.z - d / 2);
    for (const s of [-1, 1]) box(0.3, h, d, wall, root, c.x + (s * w) / 2, h / 2, c.z);
    box(w, 0.3, d, flat('#3a3030'), root, c.x, h + 0.15, c.z);
    box(2.2, 2.4, 0.1, new THREE.MeshStandardMaterial({ color: '#c8d4d8', emissive: '#c8d4d8', emissiveIntensity: 0.45 }), root, c.x - 2.6, 2.8, c.z - d / 2 + 0.17);
    // the press: a heavy iron frame round the axle, screws at each end
    const P = c.clone().add(V(0, 0, -1.4));
    const iron = flat('#3a3a40', 0.45, 0.6);
    box(0.5, 0.6, 3.2, iron, root, P.x, 0.3, P.z);
    for (const s of [-1, 1]) {
      box(0.4, 1.8, 0.4, iron, root, P.x, 0.9, P.z + s * 1.4);
      mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 10).rotateX(Math.PI / 2), flat('#8a8a90', 0.3, 0.8), root, P.x, 1.05, P.z + s * 1.1);
      mesh(new THREE.TorusGeometry(0.28, 0.04, 6, 16), flat('#8a3a2a', 0.4, 0.4), root, P.x, 1.05, P.z + s * 1.55).rotation.x = 0;
    }
    const g = new THREE.Group();
    g.position.set(P.x, 1.05, P.z);
    root.add(g);
    mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 12).rotateX(Math.PI / 2), flat('#9a9aa0', 0.3, 0.8), g, 0, 0, 0);
    const wheels: THREE.Object3D[] = [];
    for (const s of [-1, 1]) {
      const wh = new THREE.Group();
      g.add(wh);
      wh.position.z = (s * WIDE) / 2;
      mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 28).rotateX(Math.PI / 2), flat('#2a2428', 0.5, 0.4), wh, 0, 0, 0);
      mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.04, 28).rotateX(Math.PI / 2), flat('#5a5458', 0.4, 0.6), wh, 0, 0, -s * 0.06);
      box(0.8, 0.06, 0.13, flat('#d8b04a', 0.3, 0.6), wh, 0, 0, 0);
      wheels.push(wh);
    }
    wheelset = { group: g, wheels };
    const lamp = new THREE.PointLight('#ffe0b0', 16, 12, 1.4);
    lamp.position.set(c.x + 1.2, 3.4, c.z + 0.6);
    root.add(lamp);
  }

  return { ...base, south, train2, cargo, borderRails, bufN, rods, wheelset, pines };
}
