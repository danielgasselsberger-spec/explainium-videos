// The Marathon film's sets (St. Louis, 30 August 1904), on the Rail film's ground but far from its line (z = ROAD.z):
// a dusty country road with fences and trees, farmhouses, the one water stop, an orchard of apple trees, the stadium
// finish (stands, a banner, a big clock), two knitted motor cars, dust, and the props: a medal, an egg, a brandy
// bottle, the little strychnine bottle, an apple.
import * as THREE from 'three';
import { canvasTexture, paint } from '../../engine/paint';
import { woolTex } from '../../engine/yarn';
import { rng } from '../../engine/util';
import { box, buildWorld, cottage, flat, mesh, World as RailWorld, WOOD } from '../rail/world';
import { Clock, makeClock } from '../noon/world';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const ROAD = V(0, 0, 500); // the road runs along x at z = ROAD.z
export const R_X0 = -200;
export const R_X1 = 420;
export const WATER = V(60, 0, ROAD.z - 4.2); // the water stop's table
export const ORCHARD = V(150, 0, ROAD.z - 14); // the orchard's near corner
export const FINISH = V(330, 0, ROAD.z); // the finish line across the road
export const START = V(-150, 0, ROAD.z);

export interface Car {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  puff: THREE.Mesh; // the breakdown's smoke
}
function makeCar(root: THREE.Object3D, body: string, seed: number): Car {
  const g = new THREE.Group();
  root.add(g);
  const wm = new THREE.MeshStandardMaterial({ map: woolTex(body, seed), roughness: 1 });
  const black = new THREE.MeshStandardMaterial({ map: woolTex('#2a2428', seed + 1), roughness: 1 });
  const brass = flat('#d8b04a', 0.3, 0.6);
  box(3.4, 0.18, 1.5, black, g, 0, 0.62, 0); // chassis
  box(1.1, 0.6, 1.1, wm, g, 1.25, 1.0, 0); // bonnet
  box(0.08, 0.5, 0.9, brass, g, 1.82, 1.0, 0); // radiator
  box(2.2, 0.55, 1.4, wm, g, -0.5, 0.98, 0); // tub
  for (const x of [0.15, -1.2]) box(0.5, 0.5, 1.3, black, g, x, 1.35, 0); // seat backs
  const sw = mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 16), black, g, 0.55, 1.45, 0.3);
  sw.rotation.y = Math.PI / 2;
  sw.rotation.x = 0.5;
  const wheels: THREE.Object3D[] = [];
  for (const x of [1.25, -1.25])
    for (const s of [-1, 1]) {
      const w = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 18).rotateX(Math.PI / 2), black, g, x, 0.42, s * 0.82);
      for (let k = 0; k < 3; k++) box(0.7, 0.04, 0.05, brass, w, 0, 0, s * 0.05).rotation.z = (k * Math.PI) / 3;
      wheels.push(w);
    }
  for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 10).rotateZ(Math.PI / 2), brass, g, 1.88, 1.15, s * 0.45);
  const puff = mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshStandardMaterial({ map: woolTex('#8a8a8a', seed + 2), roughness: 1 }), g, 1.3, 1.6, 0, false);
  puff.visible = false;
  g.position.set(0, -60, 0);
  return { group: g, wheels, puff };
}

function bannerTex() {
  return canvasTexture(1024, 200, (c) => {
    c.fillStyle = '#efe2c2';
    c.fillRect(0, 0, 1024, 200);
    c.strokeStyle = '#7a2a22';
    c.lineWidth = 14;
    c.strokeRect(10, 10, 1004, 180);
    c.fillStyle = '#7a2a22';
    c.font = 'bold 120px serif';
    c.textAlign = 'center';
    c.fillText('FINISH', 512, 145);
  });
}
export function labelTex(text: string, bg: string, fg: string) {
  return canvasTexture(256, 128, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = fg;
    c.font = 'bold 34px serif';
    c.textAlign = 'center';
    c.fillText(text, 128, 78);
  });
}

export interface World extends RailWorld {
  cars: Car[];
  dust: THREE.InstancedMesh;
  clock: Clock;
  tape: THREE.Mesh; // the finish tape (scale.x 0 when broken)
  medal: THREE.Group;
  egg: THREE.Mesh;
  bottle: THREE.Group;
  poison: THREE.Group;
  apple: THREE.Mesh;
}

export function buildMarathon(scene: THREE.Scene): World {
  const base = buildWorld(scene);
  const root = new THREE.Group();
  scene.add(root);
  const r = rng(1904);
  const Rz = ROAD.z;
  mesh(new THREE.PlaneGeometry(R_X1 - R_X0, 6).rotateX(-Math.PI / 2), paint('grass', { base: '#b8986a', seed: 11 }), root, (R_X0 + R_X1) / 2, 0.03, Rz, false);
  // dry summer grass round the road
  mesh(new THREE.PlaneGeometry(700, 200).rotateX(-Math.PI / 2), paint('grass', { base: '#8a8a4a', seed: 12 }), root, 100, 0.015, Rz, false);
  // fences: posts and two rails each side
  const M = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.1, 0.12).translate(0, 0.55, 0), WOOD, 400);
  let n = 0;
  for (let x = R_X0; x < R_X1 && n < 400; x += 3)
    for (const s of [-1, 1]) {
      if (s < 0 && x > ORCHARD.x - 2 && x < ORCHARD.x + 30) continue;
      if (Math.abs(x - FINISH.x) < 30) continue;
      posts.setMatrixAt(n++, M.makeTranslation(x, 0, Rz + s * 4.4));
    }
  posts.count = n;
  posts.castShadow = true;
  root.add(posts);
  for (const s of [-1, 1])
    for (const y of [0.45, 0.9]) mesh(new THREE.BoxGeometry(R_X1 - R_X0, 0.06, 0.04), WOOD, root, (R_X0 + R_X1) / 2, y, Rz + s * 4.45, false);
  // trees
  const greens = ['#3e5a2e', '#4a6a34', '#365028', '#557a3a'];
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), 800);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.26, 1, 6).translate(0, 0.5, 0), flat('#5a4232'), 200);
  const apples = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), flat('#c8302a', 0.5), 900);
  const col = new THREE.Color();
  let nt = 0;
  let nk = 0;
  let na = 0;
  const tree = (x: number, z: number, h: number, s: number, fruit: boolean) => {
    trunks.setMatrixAt(nk++, M.compose(V(x, 0, z), q, V(1, h, 1)));
    for (let k = 0; k < 4; k++) {
      const p = V(x + (r() - 0.5) * 1.6 * s, h + 0.6 * s + r() * s, z + (r() - 0.5) * 1.6 * s);
      const sc = s * (0.9 + r() * 0.5);
      trees.setMatrixAt(nt, M.compose(p, q, V(sc, sc * 0.85, sc)));
      trees.setColorAt(nt++, col.set(greens[Math.floor(r() * 4)]));
      if (fruit) for (let a = 0; a < 18 && na < 900; a++) {
        const d = V(r() - 0.5, r() - 0.3, r() - 0.5).normalize().multiplyScalar(sc * 0.95);
        apples.setMatrixAt(na++, M.makeTranslation(p.x + d.x, p.y + d.y, p.z + d.z));
      }
    }
  };
  for (let i = 0; i < 90; i++) {
    const x = R_X0 + r() * (R_X1 - R_X0);
    const z = Rz + (r() < 0.5 ? -1 : 1) * (10 + r() * 70);
    if (Math.abs(x - FINISH.x) < 34 && Math.abs(z - Rz) < 30) continue;
    if (x > ORCHARD.x - 6 && x < ORCHARD.x + 34 && z < Rz) continue;
    tree(x, z, 2.5 + r() * 2.5, 1.5 + r() * 1.2, false);
  }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) tree(ORCHARD.x + 3 + i * 7, ORCHARD.z + 6 - j * 7, 1.4, 1.3, true);
  trees.count = nt;
  trunks.count = nk;
  apples.count = na;
  for (const m of [trees, trunks, apples]) {
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
  }
  // a few rotten apples on the ground under the first orchard tree
  for (let i = 0; i < 6; i++) mesh(new THREE.SphereGeometry(0.09, 8, 6), flat('#6a4a2a', 0.8), root, ORCHARD.x + 3 + (r() - 0.5) * 2, 0.08, ORCHARD.z + 6 + (r() - 0.5) * 2);
  cottage(root, -60, Rz - 20, 0.1);
  cottage(root, 40, Rz + 22, Math.PI + 0.2);
  cottage(root, 200, Rz - 24, -0.1);

  // the water stop: a table, a bucket, tin cups, a sign
  {
    const W = WATER;
    box(1.6, 0.06, 0.8, WOOD, root, W.x, 0.86, W.z);
    for (const [sx, sz] of [[-0.7, -0.3], [0.7, -0.3], [-0.7, 0.3], [0.7, 0.3]]) box(0.06, 0.86, 0.06, WOOD, root, W.x + sx, 0.43, W.z + sz);
    mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.34, 14), flat('#8a8a90', 0.4, 0.6), root, W.x - 0.3, 1.06, W.z);
    for (let i = 0; i < 3; i++) mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.1, 10), flat('#a8a8b0', 0.4, 0.6), root, W.x + 0.2 + i * 0.16, 0.94, W.z + 0.1);
    box(0.08, 1.8, 0.08, WOOD, root, W.x + 1.0, 0.9, W.z - 0.4);
    mesh(new THREE.PlaneGeometry(1.0, 0.5), new THREE.MeshStandardMaterial({ map: labelTex('WATER', '#efe2c2', '#2a3a6a'), roughness: 0.8 }), root, W.x + 1.0, 1.7, W.z - 0.34, false);
  }

  // the stadium finish: stands both sides, the banner, the tape, the big clock
  {
    const F = FINISH;
    const stand = paint('wood', { base: '#7a5a3a', seed: 15 });
    for (const s of [-1, 1])
      for (let k = 0; k < 5; k++) box(40, 0.5, 1.2, stand, root, F.x, 0.25 + k * 0.5, F.z + s * (6 + k * 1.2));
    for (const s of [-1, 1]) box(0.25, 5.5, 0.25, WOOD, root, F.x, 2.75, F.z + s * 3.6);
    mesh(new THREE.PlaneGeometry(7, 1.35), new THREE.MeshStandardMaterial({ map: bannerTex(), roughness: 0.9, side: THREE.DoubleSide }), root, F.x, 4.9, F.z, false).rotation.y = -Math.PI / 2;
    box(0.2, 7, 0.2, WOOD, root, F.x + 6, 3.5, F.z - 7.5);
  }
  const clock = makeClock(root, 1.2);
  clock.group.position.set(FINISH.x + 6, 7.8, FINISH.z - 7.4);
  clock.group.rotation.y = 0;
  const tape = mesh(new THREE.BoxGeometry(0.02, 0.05, 7.2), flat('#efe2c2', 0.8), root, FINISH.x, 1.15, FINISH.z, false);

  const cars = [makeCar(root, '#2a4a7a', 41), makeCar(root, '#8a2a2a', 43)];
  const dust = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ map: woolTex('#c8b08a', 47), roughness: 1, transparent: true, opacity: 0.8 }), 80);
  dust.count = 0;
  dust.frustumCulled = false;
  root.add(dust);

  // props
  const medal = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 20).rotateX(Math.PI / 2), flat('#e8c040', 0.25, 0.8), medal, 0, 0, 0, false);
  box(0.05, 0.3, 0.01, flat('#3a5a9a'), medal, 0, 0.18, 0);
  root.add(medal);
  const egg = mesh(new THREE.SphereGeometry(0.06, 12, 10).scale(1, 1.3, 1), flat('#f4ecd8', 0.4), root, 0, -60, 0, false);
  const bottle = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.22, 12), new THREE.MeshStandardMaterial({ color: '#6a3a1a', roughness: 0.15, transparent: true, opacity: 0.85 }), bottle, 0, 0, 0, false);
  mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.1, 10), new THREE.MeshStandardMaterial({ color: '#6a3a1a', roughness: 0.15 }), bottle, 0, 0.16, 0, false);
  root.add(bottle);
  const poison = new THREE.Group();
  mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 10), new THREE.MeshStandardMaterial({ color: '#2a5a3a', roughness: 0.15 }), poison, 0, 0, 0, false);
  mesh(new THREE.PlaneGeometry(0.07, 0.06), new THREE.MeshStandardMaterial({ map: labelTex('POISON', '#efe2c2', '#8a1a1a'), roughness: 0.8 }), poison, 0, 0, 0.036, false);
  root.add(poison);
  const apple = mesh(new THREE.SphereGeometry(0.07, 12, 10), flat('#c8302a', 0.4), root, 0, -60, 0, false);
  for (const o of [medal, bottle, poison]) o.position.set(0, -60, 0);
  return { ...base, cars, dust, clock, tape, medal, egg, bottle, poison, apple };
}
