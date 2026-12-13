// The Noon film's sets, built on the Rail film's line (track, knitted train, fields, telegraph poles): two market
// towns with clock towers along the line (east is +x), a station with one clock per railway and a long wall of
// clocks, a domed government building, a city with a tall tower, William Allen's office with the four-zone map, a
// telegraph key, a newspaper, and a second train for the near miss.
import * as THREE from 'three';
import { canvasTexture, paint } from '../../engine/paint';
import { rng } from '../../engine/util';
import { box, BRICK, buildWorld, cottage, DARK, flat, makeTrain, mesh, PLASTER, roof, ROOF, Train, WOOD, World as RailWorld } from '../rail/world';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const R = rng(1883);

export const TOWN_A = V(14, 0, -24); // the first town's square (its tower on the square's north side)
export const TOWN_B = V(150, 0, -24); // a few miles east
export const TOWER_H = 13; // a town tower's clock centre height
export const STATION = V(200, 0, -3.2); // the platform's front edge, centre
export const GOV = V(262, 0, -30); // the government building's front steps
export const CITY = V(320, 0, -26); // the city tower's foot
export const CITY_H = 24;
export const OFFICE = V(0, 0, -320); // William Allen's office, the floor's centre
export const MAP = OFFICE.clone().add(V(0, 2.2, -2.78)); // the map board's centre on the back wall
export const MAP_W = 3.6;
export const MAP_H = 2.2;

// ---------------------------------------------------------------- a clock
export interface Clock {
  group: THREE.Group;
  set: (h: number, m: number) => void; // hours (any), minutes (any): the hands turn smoothly
}
let faceTexCache: THREE.Texture | null = null;
function faceTex() {
  if (faceTexCache) return faceTexCache;
  faceTexCache = canvasTexture(512, 512, (c) => {
    c.fillStyle = '#f4ecd8';
    c.beginPath();
    c.arc(256, 256, 250, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#1a1418';
    c.lineWidth = 16;
    c.beginPath();
    c.arc(256, 256, 236, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#1a1418';
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const big = i % 5 === 0;
      c.save();
      c.translate(256, 256);
      c.rotate(a);
      c.fillRect(-(big ? 7 : 3), -222, big ? 14 : 6, big ? 34 : 16);
      c.restore();
    }
    c.font = 'bold 62px serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.fillText(String(i), 256 + Math.sin(a) * 160, 256 - Math.cos(a) * 160);
    }
  });
  return faceTexCache;
}
export function makeClock(parent: THREE.Object3D, r: number, rim = '#2a1e1a'): Clock {
  const group = new THREE.Group();
  parent.add(group);
  mesh(new THREE.CylinderGeometry(r * 1.08, r * 1.08, r * 0.12, 32).rotateX(Math.PI / 2), flat(rim, 0.5, 0.3), group, 0, 0, -r * 0.05, false);
  mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshStandardMaterial({ map: faceTex(), roughness: 0.7 }), group, 0, 0, r * 0.02, false);
  const ink = flat('#1a1418', 0.6);
  const hour = new THREE.Group();
  const minute = new THREE.Group();
  hour.position.z = minute.position.z = r * 0.04;
  minute.position.z += r * 0.02;
  group.add(hour, minute);
  mesh(new THREE.BoxGeometry(r * 0.09, r * 0.55, r * 0.02).translate(0, r * 0.22, 0), ink, hour, 0, 0, 0, false);
  mesh(new THREE.BoxGeometry(r * 0.06, r * 0.82, r * 0.02).translate(0, r * 0.36, 0), ink, minute, 0, 0, 0, false);
  mesh(new THREE.CylinderGeometry(r * 0.07, r * 0.07, r * 0.03, 12).rotateX(Math.PI / 2), ink, group, 0, 0, r * 0.08, false);
  const set = (h: number, m: number) => {
    const tm = h * 60 + m;
    minute.rotation.z = -((tm % 60) / 60) * Math.PI * 2;
    hour.rotation.z = -((tm % 720) / 720) * Math.PI * 2;
  };
  set(12, 0);
  return { group, set };
}

/** a brick clock tower: clocks on its +z and +x faces */
function clockTower(parent: THREE.Object3D, p: THREE.Vector3, h: number, w: number, mat: THREE.Material): Clock[] {
  const g = new THREE.Group();
  g.position.copy(p);
  parent.add(g);
  box(w, h + 2.2, w, mat, g, 0, (h + 2.2) / 2, 0);
  box(w + 0.4, 0.4, w + 0.4, flat('#d8ccb0'), g, 0, h - 1.9, 0);
  box(w + 0.4, 0.4, w + 0.4, flat('#d8ccb0'), g, 0, h + 2.0, 0);
  const sp = new THREE.ConeGeometry(w * 0.78, w * 1.4, 4).rotateY(Math.PI / 4);
  mesh(sp, ROOF, g, 0, h + 2.2 + w * 0.7, 0);
  box(1.3, 2.4, 0.1, DARK, g, 0, 1.2, w / 2 + 0.02);
  const cs: Clock[] = [];
  const a = makeClock(g, w * 0.36);
  a.group.position.set(0, h, w / 2 + 0.06);
  const b = makeClock(g, w * 0.36);
  b.group.position.set(w / 2 + 0.06, h, 0);
  b.group.rotation.y = Math.PI / 2;
  cs.push(a, b);
  return cs;
}

/** a market square: cobbles, houses round three sides, the tower on the north side */
function town(parent: THREE.Object3D, c: THREE.Vector3, seed: number): Clock[] {
  const r = rng(seed);
  mesh(new THREE.PlaneGeometry(34, 22).rotateX(-Math.PI / 2), paint('cobbles', { base: '#9a9080', seed }), parent, c.x, 0.03, c.z, false);
  for (let i = 0; i < 6; i++) cottage(parent, c.x - 15 + i * 6.2, c.z - 15 - r() * 2, Math.PI * 0 + (r() - 0.5) * 0.1);
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) cottage(parent, c.x + s * 20, c.z - 6 + i * 8, (s * Math.PI) / 2);
  return clockTower(parent, c.clone().add(V(0, 0, -9)), TOWER_H, 3.2, BRICK);
}

function paperTex() {
  return canvasTexture(512, 720, (c) => {
    c.fillStyle = '#ece2c8';
    c.fillRect(0, 0, 512, 720);
    c.fillStyle = '#1a1418';
    c.textAlign = 'center';
    c.font = 'bold 44px serif';
    c.fillText('THE INDIANAPOLIS', 256, 66);
    c.font = 'bold 64px serif';
    c.fillText('SENTINEL', 256, 132);
    c.fillRect(24, 150, 464, 5);
    c.font = '22px serif';
    c.fillText('SATURDAY, NOVEMBER 17, 1883', 256, 182);
    c.fillRect(24, 196, 464, 3);
    c.font = 'bold 50px serif';
    c.fillText('RAILROAD', 256, 260);
    c.fillText('TIME!', 256, 318);
    c.font = 'italic 27px serif';
    c.fillText('We must eat, sleep, work', 256, 370);
    c.fillText('... and marry by it.', 256, 404);
    const r = rng(5);
    for (let col = 0; col < 3; col++)
      for (let y = 440; y < 700; y += 14) {
        const w = 120 + r() * 26;
        c.fillStyle = 'rgba(26,20,24,0.55)';
        c.fillRect(30 + col * 158, y, y % 98 < 14 ? w * 0.6 : w, 6);
      }
  });
}

function mapTex() {
  return canvasTexture(1024, 640, (c) => {
    c.fillStyle = '#e8dcbc';
    c.fillRect(0, 0, 1024, 640);
    c.strokeStyle = '#6a5a44';
    c.lineWidth = 10;
    c.strokeRect(14, 14, 996, 612);
    // a rough continent from the Pacific to the Atlantic (west on the left)
    const pts = [
      [90, 150], [180, 120], [330, 128], [470, 140], [600, 150], [660, 120], [740, 128], [800, 100], [880, 110], [930, 150],
      [900, 210], [880, 280], [850, 330], [800, 380], [770, 440], [790, 520], [760, 530], [720, 470], [640, 440], [560, 450],
      [500, 500], [440, 470], [380, 420], [300, 410], [230, 380], [150, 340], [110, 290], [80, 220],
    ];
    c.fillStyle = '#c8d0a0';
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fill();
    c.strokeStyle = '#4a3a2a';
    c.lineWidth = 5;
    c.stroke();
    c.font = 'bold 40px serif';
    c.fillStyle = '#4a3a2a';
    c.textAlign = 'center';
    c.fillText('STANDARD  RAILWAY  TIME', 512, 72);
    // railway lines in red across the land
    c.strokeStyle = '#a8342a';
    c.lineWidth = 4;
    for (const [a, b, d, e] of [[130, 250, 880, 200], [200, 330, 820, 300], [300, 180, 760, 430], [420, 400, 900, 160]]) {
      c.beginPath();
      c.moveTo(a, b);
      c.lineTo(d, e);
      c.stroke();
    }
  });
}
export const ZONE_COLS = ['#d8a24a', '#8aa84a', '#4a8ab0', '#b0584a']; // Pacific, Mountain, Central, Eastern (west to east)
export const ZONE_NAMES = ['PACIFIC', 'MOUNTAIN', 'CENTRAL', 'EASTERN'];
function zoneTex(name: string) {
  return canvasTexture(256, 512, (c) => {
    c.clearRect(0, 0, 256, 512);
    c.fillStyle = 'rgba(255,255,255,0.0)';
    c.fillRect(0, 0, 256, 512);
    c.font = 'bold 34px serif';
    c.textAlign = 'center';
    c.fillStyle = '#2a2018';
    c.fillText(name, 128, 480);
  });
}

export interface World extends RailWorld {
  train2: Train;
  towerA: Clock[];
  towerB: Clock[];
  cityClock: Clock[];
  railClocks: Clock[]; // the three over the station door
  wallClocks: Clock[]; // the long wall of fifty
  zones: THREE.Mesh[]; // the map's four zone overlays (scale.x 0..1 reveals one)
  zoneClocks: Clock[];
  paper: THREE.Group; // the newspaper (move it to a hand)
  banner: THREE.Mesh; // the 1918 banner on the government building (scale.y unrolls it)
  pulses: THREE.Mesh[]; // the telegraph's spark running along the wires
  key: THREE.Group; // the telegraph key's lever
  sundialShadow: THREE.Mesh;
}

export function buildNoon(scene: THREE.Scene): World {
  const base = buildWorld(scene);
  const root = new THREE.Group();
  scene.add(root);
  const train2 = makeTrain(root);
  train2.group.visible = false;

  const towerA = town(root, TOWN_A, 11);
  const towerB = town(root, TOWN_B, 12);
  // a sundial on the first square: a post and its shadow (drawn, so it reads at noon whatever the light)
  box(0.18, 1.4, 0.18, flat('#d8ccb0'), root, TOWN_A.x + 5, 0.7, TOWN_A.z + 4);
  mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.08, 32), flat('#c8bca0'), root, TOWN_A.x + 5, 0.06, TOWN_A.z + 4);
  const sundialShadow = mesh(new THREE.PlaneGeometry(0.16, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3a3430', transparent: true, opacity: 0.55 }), root, TOWN_A.x + 5, 0.11, TOWN_A.z + 4, false);

  // ------------------------------------------------ the station: a platform, a building, three clocks, a wall of fifty
  const S = STATION;
  box(34, 0.9, 4.2, paint('stone', { base: '#b8ae9a' }), root, S.x, 0.45, S.z - 2.1);
  const bw = 16;
  box(bw, 5.5, 5, PLASTER[1], root, S.x, 0.9 + 2.75, S.z - 7.5);
  roof(bw, 5, 2.0, ROOF, root, S.x, 6.4, S.z - 7.5);
  box(1.6, 2.3, 0.1, DARK, root, S.x, 0.9 + 1.15, S.z - 4.98);
  const railClocks: Clock[] = [];
  const names = ['LAKE LINE', 'VALLEY R.R.', 'NORTHERN'];
  [-2.6, 0, 2.6].forEach((dx, i) => {
    const k = makeClock(root, 0.8);
    k.group.position.set(S.x + dx, 4.6, S.z - 4.9);
    railClocks.push(k);
    const sign = canvasTexture(320, 80, (c) => {
      c.fillStyle = '#2a3a2a';
      c.fillRect(0, 0, 320, 80);
      c.fillStyle = '#f0e2b0';
      c.font = 'bold 40px serif';
      c.textAlign = 'center';
      c.fillText(names[i], 160, 55);
    });
    mesh(new THREE.PlaneGeometry(1.9, 0.48), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.8 }), root, S.x + dx, 3.62, S.z - 4.9, false);
  });
  // the wall of clocks: a long board along the platform's back, two rows
  const wx0 = S.x + 9;
  box(16, 3.4, 0.25, WOOD, root, wx0 + 6, 0.9 + 1.7, S.z - 4.4);
  const wallClocks: Clock[] = [];
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < 13; i++) {
      const k = makeClock(root, 0.48, ['#2a1e1a', '#6a4a2a', '#3a4a5a', '#5a2a2a'][(i + row) % 4]);
      k.group.position.set(wx0 - 0.5 + i * 1.08 + row * 0.5, 0.9 + 0.9 + row * 1.4, S.z - 4.22);
      k.set(R() * 12, R() * 60);
      wallClocks.push(k);
    }
  // the telegraph desk on the platform
  const D = S.clone().add(V(-11, 0.9, -2.2));
  box(1.4, 0.08, 0.8, WOOD, root, D.x, 0.8, D.z);
  for (const [sx, sz] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.3], [0.6, 0.3]]) box(0.06, 0.8, 0.06, WOOD, root, D.x + sx, 0.4, D.z + sz);
  box(0.3, 0.05, 0.18, flat('#3a3034'), root, D.x, 0.865, D.z + 0.1);
  const key = new THREE.Group();
  key.position.set(D.x, 0.92, D.z + 0.1);
  root.add(key);
  box(0.24, 0.025, 0.04, flat('#c8a04a', 0.3, 0.7), key, 0.02, 0, 0);
  mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 12), flat('#1a1418'), key, 0.13, 0.02, 0);
  // the spark that runs along the wires
  const pulseM = new THREE.MeshStandardMaterial({ color: '#fff4c0', emissive: '#ffd060', emissiveIntensity: 5, roughness: 1 });
  const pulses = [0, 1].map(() => mesh(new THREE.SphereGeometry(0.12, 12, 8), pulseM, root, 0, -50, 0, false));

  // ------------------------------------------------ the government building: steps, columns, a dome, the 1918 banner
  {
    const G = GOV;
    const white = paint('stone', { base: '#e8e2d4' });
    box(24, 1.2, 5, white, root, G.x, 0.6, G.z + 1.5);
    box(22, 9, 10, white, root, G.x, 5.5, G.z - 6);
    for (let i = 0; i < 8; i++) mesh(new THREE.CylinderGeometry(0.42, 0.48, 7.6, 14), white, root, G.x - 9.1 + i * 2.6, 1.2 + 3.8, G.z + 0.2);
    box(22.4, 1.0, 2.6, white, root, G.x, 9.3, G.z - 0.4);
    const ped = new THREE.Shape([new THREE.Vector2(-11.2, 0), new THREE.Vector2(11.2, 0), new THREE.Vector2(0, 2.6)]);
    mesh(new THREE.ExtrudeGeometry(ped, { depth: 0.6, bevelEnabled: false }), white, root, G.x, 9.8, G.z + 0.6);
    mesh(new THREE.CylinderGeometry(4.6, 4.6, 3, 28), white, root, G.x, 11.5, G.z - 6);
    mesh(new THREE.SphereGeometry(4.6, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), flat('#c8d0d4', 0.5, 0.2), root, G.x, 13, G.z - 6);
    mesh(new THREE.CylinderGeometry(0.3, 0.3, 2.2, 8), white, root, G.x, 18.6, G.z - 6);
  }
  const bannerTex = canvasTexture(512, 900, (c) => {
    c.fillStyle = '#7a2a2a';
    c.fillRect(0, 0, 512, 900);
    c.strokeStyle = '#e8c86a';
    c.lineWidth = 12;
    c.strokeRect(20, 20, 472, 860);
    c.fillStyle = '#f4e8c8';
    c.textAlign = 'center';
    c.font = 'bold 66px serif';
    c.fillText('STANDARD', 256, 200);
    c.fillText('TIME', 256, 280);
    c.fillText('ACT', 256, 360);
    c.font = 'bold 150px serif';
    c.fillStyle = '#e8c86a';
    c.fillText('1918', 256, 620);
  });
  const banner = mesh(new THREE.PlaneGeometry(3.2, 5.6).translate(0, -2.8, 0), new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.9, side: THREE.DoubleSide }), root, GOV.x, 9.0, GOV.z + 1.0, false);

  // ------------------------------------------------ the city: a tall tower among tall blocks
  const cityClock = clockTower(root, CITY, CITY_H, 4.2, paint('stone', { base: '#b8a88a' }));
  {
    const r = rng(9);
    for (let i = 0; i < 16; i++) {
      const x = CITY.x - 34 + r() * 72;
      const z = CITY.z - 10 - r() * 30;
      const h = 10 + r() * 16;
      box(6 + r() * 5, h, 6 + r() * 5, r() < 0.5 ? BRICK : PLASTER[0], root, x, h / 2, z);
    }
  }

  // ------------------------------------------------ William Allen's office: the map board, a desk, a lamp
  const zones: THREE.Mesh[] = [];
  const zoneClocks: Clock[] = [];
  {
    const c = OFFICE;
    const w = 8;
    const d = 6;
    const h = 4.2;
    box(w, 0.2, d, paint('wood', { base: '#5a4232', seed: 6 }), root, c.x, -0.08, c.z);
    const wall = paint('plaster', { base: '#b8c0a8', seed: 9 });
    box(w, h, 0.3, wall, root, c.x, h / 2, c.z - d / 2);
    for (const s of [-1, 1]) box(0.3, h, d, wall, root, c.x + (s * w) / 2, h / 2, c.z);
    box(w, 0.3, d, flat('#4a3a30'), root, c.x, h + 0.15, c.z);
    box(MAP_W + 0.2, MAP_H + 0.2, 0.06, WOOD, root, MAP.x, MAP.y, MAP.z - 0.02);
    mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), new THREE.MeshStandardMaterial({ map: mapTex(), roughness: 0.9 }), root, MAP.x, MAP.y, MAP.z + 0.02, false);
    for (let i = 0; i < 4; i++) {
      const zw = (MAP_W * 0.86) / 4;
      const g = new THREE.PlaneGeometry(zw, MAP_H * 0.78).translate(zw / 2, 0, 0);
      const z = mesh(g, new THREE.MeshBasicMaterial({ color: ZONE_COLS[i], transparent: true, opacity: 0.42 }), root, MAP.x - MAP_W * 0.43 + i * zw, MAP.y - 0.08, MAP.z + 0.03 + i * 0.002, false);
      z.scale.x = 0.001;
      zones.push(z);
      const lab = mesh(new THREE.PlaneGeometry(zw * 0.9, MAP_H * 0.78).translate(zw / 2, 0, 0), new THREE.MeshBasicMaterial({ map: zoneTex(ZONE_NAMES[i]), transparent: true }), z, zw * 0.05, 0, 0.002, false);
      lab.scale.x = 1;
      const k = makeClock(root, 0.17);
      k.group.position.set(MAP.x - MAP_W * 0.43 + (i + 0.5) * zw, MAP.y + 0.5, MAP.z + 0.06);
      k.set(9 + i, 0);
      k.group.scale.setScalar(0.001);
      zoneClocks.push(k);
    }
    // a desk in front of the map, papers and a lamp
    const Dk = c.clone().add(V(0.6, 0, -1.2));
    box(2.4, 0.08, 1.0, WOOD, root, Dk.x, 0.86, Dk.z);
    box(2.3, 0.8, 0.9, paint('wood', { base: '#4a3424', seed: 7 }), root, Dk.x, 0.42, Dk.z);
    for (let i = 0; i < 4; i++) box(0.5, 0.01, 0.36, flat('#f0e8d4'), root, Dk.x - 0.7 + i * 0.32, 0.91 + i * 0.004, Dk.z + 0.1).rotation.y = (R() - 0.5) * 0.5;
    mesh(new THREE.CylinderGeometry(0.03, 0.12, 0.5, 10), flat('#2a4a2a', 0.4, 0.4), root, Dk.x + 0.9, 1.15, Dk.z - 0.2);
    const lamp = new THREE.PointLight('#ffe0b0', 7, 10, 1.4);
    lamp.position.set(c.x - 0.6, 3.4, c.z + 0.4);
    root.add(lamp);
  }

  // ------------------------------------------------ the newspaper
  const paper = new THREE.Group();
  mesh(new THREE.PlaneGeometry(0.5, 0.7), new THREE.MeshStandardMaterial({ map: paperTex(), roughness: 0.9, side: THREE.DoubleSide }), paper, 0, 0, 0, false);
  paper.position.set(0, -60, 0);
  root.add(paper);

  return { ...base, train2, towerA, towerB, cityClock, railClocks, wallClocks, zones, zoneClocks, paper, banner, pulses, key, sundialShadow };
}
