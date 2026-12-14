// The Loose Thread's sets: a town where everything is knitted. Houses, roofs, trees, the town hall with its clock
// tower (stacked knitted rings that can come undone from the top), a river with a knitted bridge (which can vanish),
// and the red thread: a tube along one path from the tower's top, down across the square, over the river and out of
// town, revealed by a draw range and crawling by its texture's offset. On its own ground north of the Rail film's.
import * as THREE from 'three';
import { canvasTexture } from '../../engine/paint';
import { woolTex } from '../../engine/yarn';
import { rng } from '../../engine/util';
import { box, buildWorld, flat, mesh, World as RailWorld } from '../rail/world';
import { Clock, makeClock } from '../noon/world';
import { DUSK, Look } from '../rail/looks';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const SQ = V(0, 0, 1200); // the square's centre
export const HALL = V(0, 0, 1188); // the town hall's front (faces +z)
export const TOWER_RINGS = 9; // the clock tower: rings 1 m tall from y 7
export const RING_Y0 = 7;
export const RIVER_Z = 1232; // the river runs along x
export const BRIDGE = V(0, 0, RIVER_Z);
export const HOME = V(-14, 0, 1214); // the narrator's house (door faces +x)

/** night: a dark blue sky, a moon, stars, cool light */
export const NIGHT: Look = {
  ...DUSK,
  hemiSky: '#4a5a8a', hemiGround: '#1a1a2a', hemi: 0.75, key: 0.9, keyColor: '#aac0ff', keyDir: V(0.4, 0.8, -0.45).normalize(),
  fog: '#1a2240', fogDensity: 0.006, clear: '#1a2240', tint: [0.9, 0.95, 1.08],
  bloom: 0.5, bloomThreshold: 0.8,
  grade: { exposure: 1.0, lift: 0.05, gain: 1.0, sat: 0.95, contrast: 1.05, warm: -0.04, liftTint: [0.9, 0.9, 1.15] },
  sky: { top: '#0a1030', horizon: '#2a3a6a', bottom: '#1a2240', clouds: 0.2, cloudCol: '#4a5a8a', stars: 1, moon: 1, bands: 0, sun: 0 },
};

const woolMat = (c: string, seed: number, rep: [number, number] = [1, 1]) => {
  const t = woolTex(c, seed);
  if (rep[0] !== 1 || rep[1] !== 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep[0], rep[1]);
  }
  return new THREE.MeshStandardMaterial({ map: t, roughness: 1 });
};

/** a knitted house: a wool box, a wool roof, a door and two windows (door to +z before yaw) */
function house(parent: THREE.Object3D, x: number, z: number, yaw: number, wall: string, roofC: string, seed: number, s = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  g.scale.setScalar(s);
  parent.add(g);
  box(5, 3.6, 4.4, woolMat(wall, seed, [2, 1]), g, 0, 1.8, 0);
  const roof = mesh(new THREE.ConeGeometry(3.9, 2.4, 4).rotateY(Math.PI / 4), woolMat(roofC, seed + 1), g, 0, 4.8, 0);
  roof.scale.set(1, 1, 0.86);
  box(0.9, 1.7, 0.08, woolMat('#4a3022', seed + 2), g, -1.2, 0.85, 2.22);
  for (const sx of [0.4, 1.6]) box(0.7, 0.7, 0.08, flat('#f0d890', 0.6), g, sx, 2.0, 2.22);
  return g;
}

function stripeTex() {
  return canvasTexture(256, 32, (c) => {
    c.fillStyle = '#c8282a';
    c.fillRect(0, 0, 256, 32);
    c.strokeStyle = '#8a1418';
    c.lineWidth = 6;
    for (let x = -32; x < 288; x += 16) {
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + 16, 32);
      c.stroke();
    }
  }, [1, 1]);
}

export interface World extends RailWorld {
  rings: THREE.Mesh[]; // the tower's rings, bottom to top
  cap: THREE.Group; // the tower's roof and clock (rides on the top ring left)
  clock: Clock;
  thread: THREE.Mesh; // the long red thread (geometry draw range reveals it)
  threadCount: number; // its full index count
  threadTex: THREE.Texture; // offset.x crawls it
  stub: THREE.Mesh; // the little loose thread on the tower
  dangle: THREE.Mesh; // a thread from the mayor's hand up to the tower (placed per shot)
  sock: THREE.Mesh; // the unravelled top: a loose heap of red wool on the square
  bridge: THREE.Group;
  bridgeThread: THREE.Mesh; // the red thread across the river where the bridge was
  knot: THREE.Mesh;
  windows: THREE.MeshStandardMaterial; // lit at night
  moonLight: THREE.PointLight;
}

export function buildThread(scene: THREE.Scene): World {
  const base = buildWorld(scene);
  const root = new THREE.Group();
  scene.add(root);
  const r = rng(77);
  const S = SQ;
  // knitted ground: green fields, a sand-coloured square
  mesh(new THREE.PlaneGeometry(900, 700).rotateX(-Math.PI / 2), woolMat('#6a8a44', 81, [120, 90]), root, 0, 0, 1250, false).receiveShadow = true;
  mesh(new THREE.PlaneGeometry(40, 34).rotateX(-Math.PI / 2), woolMat('#c8b08a', 82, [6, 5]), root, S.x, 0.03, S.z, false).receiveShadow = true;
  // the road out of town: east along x, over the river's line? no: south over the bridge, then east
  mesh(new THREE.PlaneGeometry(5, 80).rotateX(-Math.PI / 2), woolMat('#c8b08a', 83, [1, 16]), root, S.x, 0.025, S.z + 40, false).receiveShadow = true;
  mesh(new THREE.PlaneGeometry(300, 5).rotateX(-Math.PI / 2), woolMat('#c8b08a', 84, [60, 1]), root, S.x + 150, 0.025, RIVER_Z + 22, false).receiveShadow = true;
  // the river: a knitted blue band
  mesh(new THREE.PlaneGeometry(900, 7).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: woolTex('#3a6aa8', 85), roughness: 0.6 }), root, 0, 0.05, RIVER_Z, false);

  // the town hall: a cream wool block, steps, the tower of rings, its cap and clock
  const H = HALL;
  box(12, 7, 7, woolMat('#e8dcc0', 86, [3, 2]), root, H.x, 3.5, H.z - 3.5);
  box(13, 0.6, 7.6, woolMat('#8a2a2a', 87, [3, 1]), root, H.x, 7.3, H.z - 3.5);
  box(2, 3, 0.1, woolMat('#4a3022', 88), root, H.x, 1.5, H.z + 0.02);
  for (const sx of [-4, -2.5, 2.5, 4]) for (const y of [2, 5]) box(1, 1.3, 0.1, flat('#f0d890', 0.6), root, H.x + sx, y, H.z + 0.02);
  const rings: THREE.Mesh[] = [];
  const ringCols = ['#d8c8a0', '#c8b890', '#d8c8a0', '#c8b890'];
  for (let i = 0; i < TOWER_RINGS; i++) {
    const m = box(3.6, 1.02, 3.6, woolMat(ringCols[i % 4], 90 + i), root, H.x, RING_Y0 + 0.5 + i, H.z - 3.5);
    rings.push(m);
  }
  const cap = new THREE.Group();
  root.add(cap);
  mesh(new THREE.ConeGeometry(2.9, 3.4, 4).rotateY(Math.PI / 4), woolMat('#8a2a2a', 99), cap, 0, 1.7, 0);
  const clock = makeClock(cap, 1.1);
  clock.group.position.set(0, -1.3, 1.85);
  cap.position.set(H.x, RING_Y0 + TOWER_RINGS, H.z - 3.5);

  // houses round the square and along the road, trees like pompoms
  const walls = ['#d86a4a', '#e8c25a', '#6aa8c8', '#9ac86a', '#e89ab0', '#b08ad8', '#f0e0c0'];
  const roofs = ['#6a3a8a', '#3a6a4a', '#8a2a2a', '#2a4a7a', '#b0582a'];
  let k = 0;
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) house(root, S.x + s * 17, S.z - 8 + i * 7.5, -s * Math.PI / 2, walls[k % 7], roofs[k++ % 5], 100 + k);
  for (let i = 0; i < 4; i++) house(root, S.x - 12 + i * 8, S.z + 20, Math.PI, walls[k % 7], roofs[k++ % 5], 100 + k);
  for (let i = 0; i < 6; i++) house(root, S.x - 30 + i * 12 - (i > 2 ? -12 : 0), S.z - 22 - r() * 4, 0, walls[k % 7], roofs[k++ % 5], 100 + k, 1.1);
  const trees = new THREE.InstancedMesh(new THREE.SphereGeometry(1.4, 16, 12), new THREE.MeshStandardMaterial({ map: woolTex('#ffffff', 120), roughness: 1 }), 120);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.22, 2.2, 8).translate(0, 1.1, 0), woolMat('#6a4a32', 121), 120);
  const M = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  let nt = 0;
  for (let i = 0; i < 160 && nt < 120; i++) {
    const x = S.x + (r() - 0.5) * 220;
    const z = S.z + (r() - 0.5) * 160;
    if (Math.abs(x - S.x) < 26 && Math.abs(z - S.z) < 30) continue;
    if (Math.abs(z - RIVER_Z) < 6 || Math.abs(x - S.x) < 5 || Math.abs(z - RIVER_Z - 22) < 4) continue;
    const s = 0.8 + r() * 0.7;
    trunks.setMatrixAt(nt, M.compose(V(x, 0, z), q, V(s, s, s)));
    trees.setMatrixAt(nt, M.compose(V(x, 2.6 * s + 0.6, z), q, V(s, s, s)));
    trees.setColorAt(nt++, col.set(['#4a8a3a', '#6aa84a', '#3a7a4a', '#8ab84a'][nt % 4]));
  }
  trees.count = trunks.count = nt;
  for (const m of [trees, trunks]) {
    m.castShadow = true;
    root.add(m);
  }
  const windows = flat('#f0d890', 0.6);

  // the bridge: knitted planks and rails across the river at the road
  const bridge = new THREE.Group();
  root.add(bridge);
  box(5, 0.35, 9, woolMat('#8a5a3a', 130, [1, 3]), bridge, 0, 0.55, 0);
  for (const s of [-1, 1]) {
    box(0.2, 1, 9, woolMat('#6a4028', 131, [1, 3]), bridge, s * 2.4, 1.2, 0);
    for (let i = 0; i < 5; i++) box(0.25, 1.1, 0.25, woolMat('#6a4028', 132), bridge, s * 2.4, 1.05, -4 + i * 2);
  }
  bridge.position.set(BRIDGE.x, 0, BRIDGE.z);

  // the red thread: one path from the tower's top, down the hall's front, across the square, south over the river
  // and away east along the road
  const tex = stripeTex();
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const pts = [
    V(H.x + 1.8, RING_Y0 + TOWER_RINGS - 0.2, H.z - 1.7),
    V(H.x + 2.4, 5, H.z + 0.3),
    V(H.x + 2.2, 0.08, H.z + 2),
    V(S.x + 1.5, 0.08, S.z + 6),
    V(S.x + 0.8, 0.08, S.z + 18),
    V(S.x + 0.3, 0.08, RIVER_Z - 4),
    V(S.x + 0.3, 0.4, RIVER_Z),
    V(S.x + 0.3, 0.08, RIVER_Z + 4),
    V(S.x + 0.6, 0.08, RIVER_Z + 18),
    V(S.x + 6, 0.08, RIVER_Z + 22),
    V(S.x + 60, 0.08, RIVER_Z + 22.5),
    V(S.x + 200, 0.08, RIVER_Z + 22),
  ];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2);
  const len = curve.getLength();
  tex.repeat.set(len / 1.2, 1);
  const tg = new THREE.TubeGeometry(curve, 900, 0.09, 6, false);
  const thread = mesh(tg, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), root, 0, 0, 0, false);
  thread.castShadow = true;
  const threadCount = tg.index!.count;
  tg.setDrawRange(0, 0);
  const stub = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.25, -0.6, 0.12), V(0.1, -1.3, 0.25)]), 20, 0.05, 6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), root, H.x + 1.8, RING_Y0 + 3.2, H.z - 1.68, false);
  const dangle = mesh(new THREE.CylinderGeometry(0.04, 0.04, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), root, 0, -60, 0, false);
  const sock = mesh(new THREE.TorusKnotGeometry(0.7, 0.18, 120, 10, 3, 5), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), root, 0, -60, 0);
  const bridgeThread = mesh(new THREE.CylinderGeometry(0.06, 0.06, 9, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), root, BRIDGE.x + 0.3, 0.4, BRIDGE.z, false);
  bridgeThread.visible = false;
  const knot = mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), root, 0, -60, 0, false);
  const moonLight = new THREE.PointLight('#aac0ff', 0, 60, 1.2);
  moonLight.position.set(S.x, 18, S.z + 6);
  root.add(moonLight);

  return { ...base, rings, cap, clock, thread, threadCount, threadTex: tex, stub, dangle, sock, bridge, bridgeThread, knot, windows, moonLight };
}
