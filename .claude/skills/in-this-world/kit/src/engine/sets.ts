// The sets: bright toy-block worlds. Each builder returns a group centred on the origin, with the action space
// around x in [-5, 5], z in [-3, 4]; the default camera looks from +z. Units are metres (an adult is 2.8 m).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTex, col, rng, shade, strHash, textPlane } from './util';

type R = () => number;

export interface SetInfo {
  group: THREE.Group;
  indoor: boolean;
  ground: string;
}

const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function M(c: string, rough = 0.6, metal = 0) {
  const k = `${c}|${rough}|${metal}`;
  let m = matCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: col(c), roughness: rough, metalness: metal });
    matCache.set(k, m);
  }
  return m;
}

export function block(w: number, h: number, d: number, c: string | THREE.Material, x = 0, y = 0, z = 0, r = 0.04) {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.2, h / 2.2, d / 2.2)) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(g, typeof c === 'string' ? M(c) : c);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A studded-plate look: a grid of faint squares, the toy-block baseplate feel. */
function plateTex(base: string, cell = 32, line = 0.9) {
  return canvasTex(`plate|${base}|${cell}|${line}`, 256, 256, (g, W, H) => {
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = shade(base, line);
    g.lineWidth = 2;
    for (let i = 0; i <= W; i += cell) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, H);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i);
      g.lineTo(W, i);
      g.stroke();
    }
    g.fillStyle = shade(base, 1.08);
    for (let x = cell / 2; x < W; x += cell)
      for (let y = cell / 2; y < H; y += cell) {
        g.beginPath();
        g.arc(x, y, cell * 0.22, 0, Math.PI * 2);
        g.fill();
      }
  });
}

function ground(base: string, size = 120, cellsPerM = 0.5) {
  const t = plateTex(base).clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(size * cellsPerM / 8, size * cellsPerM / 8);
  t.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

function floorTex(kind: 'wood' | 'tile' | 'carpet', c: string) {
  return canvasTex(`floor|${kind}|${c}`, 256, 256, (g, W, H) => {
    g.fillStyle = c;
    g.fillRect(0, 0, W, H);
    if (kind === 'wood') {
      for (let y = 0; y < H; y += 32) {
        g.fillStyle = shade(c, 0.92 + ((y / 32) % 3) * 0.05);
        g.fillRect(0, y, W, 30);
        g.fillStyle = shade(c, 0.75);
        g.fillRect(((y * 37) % W), y, 3, 32);
      }
    } else if (kind === 'tile') {
      g.strokeStyle = shade(c, 0.8);
      g.lineWidth = 4;
      for (let i = 0; i <= W; i += 64) {
        g.strokeRect(i, 0, 64, H);
        g.strokeRect(0, i, W, 64);
      }
    } else {
      for (let i = 0; i < 900; i++) {
        g.fillStyle = shade(c, 0.9 + ((i * 7919) % 20) / 100);
        g.fillRect((i * 37) % W, (i * 91) % H, 3, 3);
      }
    }
  });
}

function floor(kind: 'wood' | 'tile' | 'carpet', c: string, w = 16, d = 14) {
  const t = floorTex(kind, c).clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 3, d / 3);
  t.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

/** A room: floor, back wall and two side walls, open to the camera. */
function room(g: THREE.Group, wall: string, fl: THREE.Mesh, w = 16, d = 12, h = 6) {
  fl.position.z = 0;
  g.add(fl);
  const back = block(w, h, 0.3, wall, 0, 0, -d / 2 + 2, 0);
  const left = block(0.3, h, d, shade(wall, 0.92), -w / 2, 0, 2, 0);
  const right = block(0.3, h, d, shade(wall, 0.92), w / 2, 0, 2, 0);
  const skirt = block(w, 0.3, 0.34, shade(wall, 0.7), 0, 0, -d / 2 + 2, 0);
  g.add(back, left, right, skirt);
  return -d / 2 + 2.16; // the back wall's front face z
}

function windowOn(g: THREE.Group, x: number, y: number, z: number, w = 2.2, h = 1.8, night = false) {
  g.add(block(w + 0.3, h + 0.3, 0.12, '#ffffff', x, y - 0.15, z, 0.02));
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: night ? '#1a2a5a' : '#bfe6ff', toneMapped: false }));
  glass.position.set(x, y + h / 2, z + 0.08);
  g.add(glass);
  g.add(block(0.08, h, 0.04, '#ffffff', x, y, z + 0.1, 0));
  g.add(block(w, 0.08, 0.04, '#ffffff', x, y + h / 2, z + 0.1, 0));
}

export function tree(r: R, x: number, z: number, s = 1) {
  const t = new THREE.Group();
  t.add(block(0.5 * s, 1.6 * s, 0.5 * s, '#7a4a26', 0, 0, 0));
  const leaf = ['#3fa34d', '#4caf50', '#2e8b3e', '#66bb44'][Math.floor(r() * 4)];
  t.add(block(2.2 * s, 1.4 * s, 2.2 * s, leaf, 0, 1.5 * s, 0, 0.2));
  t.add(block(1.5 * s, 1.0 * s, 1.5 * s, shade(leaf, 1.1), 0, 2.8 * s, 0, 0.2));
  t.position.set(x, 0, z);
  t.rotation.y = r() * Math.PI;
  return t;
}

export function house(r: R, x: number, z: number, opts: { w?: number; color?: string; roof?: string; turn?: number; night?: boolean } = {}) {
  const h = new THREE.Group();
  const w = opts.w ?? 6;
  const c = opts.color ?? ['#f4e2c4', '#ffd3b5', '#cfe8ff', '#e8f5c8', '#ffe08a', '#f8c8dc'][Math.floor(r() * 6)];
  const rc = opts.roof ?? ['#c0392b', '#34495e', '#8e5a3b', '#2e7d32'][Math.floor(r() * 4)];
  h.add(block(w, 4, 5, c, 0, 0, 0, 0.05));
  // a stepped block roof
  h.add(block(w + 0.6, 0.5, 5.6, rc, 0, 4, 0, 0.05));
  h.add(block(w - 0.6, 0.5, 4.4, rc, 0, 4.5, 0, 0.05));
  h.add(block(w - 2.0, 0.5, 3.0, rc, 0, 5.0, 0, 0.05));
  h.add(block(1.2, 2.3, 0.15, '#7b4b2a', 0, 0, 2.52, 0.03));
  windowOn(h, -w / 2 + 1.3, 1.4, 2.5, 1.3, 1.2, opts.night);
  windowOn(h, w / 2 - 1.3, 1.4, 2.5, 1.3, 1.2, opts.night);
  h.position.set(x, 0, z);
  h.rotation.y = ((opts.turn ?? 0) * Math.PI) / 180;
  return h;
}

function lamp(x: number, z: number, on = false) {
  const g = new THREE.Group();
  g.add(block(0.2, 4.2, 0.2, '#37474f', 0, 0, 0, 0.02));
  g.add(block(0.9, 0.18, 0.4, '#37474f', 0.3, 4.2, 0, 0.02));
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.3), new THREE.MeshBasicMaterial({ color: on ? '#fff2b0' : '#e0e0e0', toneMapped: false }));
  bulb.position.set(0.45, 4.14, 0);
  g.add(bulb);
  if (on) {
    const l = new THREE.PointLight('#ffd98a', 8, 9, 1.6);
    l.position.set(0.45, 3.9, 0);
    g.add(l);
  }
  g.position.set(x, 0, z);
  return g;
}

function car(r: R, x: number, z: number, turn = 90, color?: string) {
  const g = new THREE.Group();
  const c = color ?? ['#e53935', '#1e88e5', '#fdd835', '#ffffff', '#43a047'][Math.floor(r() * 5)];
  g.add(block(3.6, 0.9, 1.7, c, 0, 0.35, 0, 0.12));
  g.add(block(2.0, 0.75, 1.55, '#cfeaff', -0.2, 1.25, 0, 0.12));
  for (const [wx, wz] of [[-1.15, 0.8], [1.15, 0.8], [-1.15, -0.8], [1.15, -0.8]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 16), M('#1b1b1b', 0.9));
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(wx, 0.38, wz);
    wheel.castShadow = true;
    g.add(wheel);
  }
  g.position.set(x, 0, z);
  g.rotation.y = (turn * Math.PI) / 180;
  return g;
}

function sky(g: THREE.Group, time: string) {
  // round 1: big puffy clouds made of spheres, close enough to read (the reference's skies are full of them)
  if (time === 'night' || time === 'storm') return;
  const r = rng(0.37);
  const m = new THREE.MeshStandardMaterial({ color: time === 'sunset' ? '#ffd7c2' : '#ffffff', roughness: 1, emissive: '#c8d8ff', emissiveIntensity: 0.25 });
  const geo = new THREE.SphereGeometry(1, 18, 12);
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Group();
    const n = 4 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) {
      const p = new THREE.Mesh(geo, m);
      const s = 1.6 + r() * 1.6;
      p.scale.set(s * 1.2, s, s);
      p.position.set((k - n / 2) * 2.0 + r(), r() * 1.4 + (k % 2) * 0.6, r() * 1.5);
      c.add(p);
    }
    c.position.set(-60 + r() * 120, 18 + r() * 18, -35 - r() * 45);
    c.scale.setScalar(1.2 + r() * 1.6);
    g.add(c);
  }
}

/** Gift-wrap textures: a base colour with dots, stripes, diamonds, zigzags, stars or checks, often a ribbon. */
export function giftTex(i: number) {
  const cols = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#f06292', '#3949ab', '#ffffff', '#c62828', '#2e7d32'];
  const base = cols[i % cols.length];
  const ink = ['#ffffff', '#fdd835', '#c62828', '#1e88e5', '#ffffff', '#2e7d32'][(i * 7) % 6];
  const pat = i % 6;
  return canvasTex(`gift|${i}`, 128, 128, (g, W, H) => {
    g.fillStyle = base;
    g.fillRect(0, 0, W, H);
    g.fillStyle = ink === base ? '#ffffff' : ink;
    g.strokeStyle = g.fillStyle;
    if (pat === 0) for (let y = 8; y < H; y += 20) for (let x = (y / 20) % 2 ? 18 : 8; x < W; x += 20) (g.beginPath(), g.arc(x, y, 4, 0, 7), g.fill());
    if (pat === 1) for (let x = -H; x < W; x += 22) (g.lineWidth = 7, g.beginPath(), g.moveTo(x, H), g.lineTo(x + H, 0), g.stroke());
    if (pat === 2) for (let y = 0; y < H; y += 32) for (let x = 0; x < W; x += 32) (g.beginPath(), g.moveTo(x + 16, y), g.lineTo(x + 32, y + 16), g.lineTo(x + 16, y + 32), g.lineTo(x, y + 16), g.fill());
    if (pat === 3) {
      g.lineWidth = 5;
      for (let y = 10; y < H; y += 24) {
        g.beginPath();
        for (let x = 0; x <= W; x += 16) g.lineTo(x, y + ((x / 16) % 2 ? 8 : -2));
        g.stroke();
      }
    }
    if (pat === 4) for (let y = 12; y < H; y += 32) for (let x = 12; x < W; x += 32) g.fillRect(x, y, 10, 10);
    if (pat === 5) for (let y = 0; y < H; y += 32) for (let x = (y / 32) % 2 ? 0 : 16; x < W; x += 32) g.fillRect(x, y, 16, 16);
    if (i % 3 === 0) {
      g.fillStyle = '#ffe36e';
      g.fillRect(W / 2 - 8, 0, 16, H);
      g.fillRect(0, H / 2 - 8, W, 16);
    }
  });
}

const giftMats: THREE.MeshStandardMaterial[] = [];
export function giftMat(i: number) {
  const k = i % 24;
  if (!giftMats[k]) giftMats[k] = new THREE.MeshStandardMaterial({ map: giftTex(k), roughness: 0.55 });
  return giftMats[k];
}

/** A wall of stacked wrapped boxes (instanced): width w, height h, centred at x, facing +z at z. */
export function giftWall(r: R, w: number, h: number, x: number, z: number, turn = 0) {
  const g = new THREE.Group();
  const per: THREE.Matrix4[][] = Array.from({ length: 24 }, () => []);
  for (let y = 0; y < h; ) {
    const rh = 0.7 + r() * 0.6;
    for (let xx = -w / 2; xx < w / 2; ) {
      const bw = 0.7 + r() * 0.8;
      const m4 = new THREE.Matrix4().compose(
        new THREE.Vector3(xx + bw / 2, y + rh / 2, (r() - 0.5) * 0.25),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (r() - 0.5) * 0.1, (r() - 0.5) * 0.04)),
        new THREE.Vector3(bw * 0.97, rh * 0.97, 0.9),
      );
      per[Math.floor(r() * 24)].push(m4);
      xx += bw;
    }
    y += rh;
  }
  const geo = new THREE.BoxGeometry(1, 1, 1);
  per.forEach((list, i) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, giftMat(i), list.length);
    list.forEach((m, k) => im.setMatrixAt(k, m));
    im.castShadow = true;
    im.receiveShadow = true;
    g.add(im);
  });
  g.position.set(x, 0, z);
  g.rotation.y = (turn * Math.PI) / 180;
  return g;
}

function pine(r: R, x: number, z: number, s = 1, snow = true) {
  const t = new THREE.Group();
  t.add(block(0.4 * s, 1.0 * s, 0.4 * s, '#6d4326', 0, 0, 0));
  const green = ['#1f8a4c', '#23974f', '#1b7a43'][Math.floor(r() * 3)];
  for (let k = 0; k < 3; k++) {
    const rad = (1.8 - k * 0.45) * s;
    const hgt = 1.8 * s;
    const c = new THREE.Mesh(new THREE.ConeGeometry(rad, hgt, 7), M(green, 0.8));
    c.position.y = 1.4 * s + k * 1.1 * s;
    c.castShadow = true;
    t.add(c);
    if (snow) {
      const cap = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.72, hgt * 0.42, 7), M('#f4f7ff', 0.9));
      cap.position.y = c.position.y + hgt * 0.3;
      t.add(cap);
    }
  }
  t.position.set(x, 0, z);
  return t;
}

function snowHouse(r: R, x: number, z: number, turn = 0, night = false) {
  const h = house(r, 0, 0, { night, color: ['#5aa9e6', '#f28b82', '#ffd166', '#a5d6a7', '#ce93d8'][Math.floor(r() * 5)], roof: '#c62828' });
  // snow on the roof
  h.add(block(6.8, 0.35, 5.9, '#f6f9ff', 0, 5.5, 0, 0.15));
  h.add(block(7.0, 0.3, 6.0, '#f6f9ff', 0, 4.35, 0, 0.12));
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.14, 8, 20), M('#2e7d32', 0.8));
  wreath.position.set(0, 3.3, 2.6);
  h.add(wreath);
  h.position.set(x, 0, z);
  h.rotation.y = (turn * Math.PI) / 180;
  return h;
}

/** A whole town in the distance for the aerial opening: hundreds of small houses as three instanced meshes
 * (walls, roof, snow cap), in blocks with streets between, around an empty middle where the action is. */
export function sprawl(r: R, opts: { snow?: boolean; walls?: string[]; roofs?: string[]; x?: number; z0?: number; z1?: number; night?: boolean } = {}) {
  const walls = opts.walls ?? ['#5aa9e6', '#f28b82', '#ffd166', '#a5d6a7', '#ce93d8', '#ffab76', '#90caf9', '#fff1c1'];
  const roofs = opts.roofs ?? ['#c62828', '#8d4b2a', '#2e5aa8', '#3c8d40'];
  const X = opts.x ?? 110;
  const z0 = opts.z0 ?? -14;
  const z1 = opts.z1 ?? -170;
  const spots: [number, number, number, number, number][] = []; // x, z, w, h, turn
  for (let z = z0; z > z1; z -= 7) {
    if (Math.abs(Math.round(z / 7)) % 4 === 0) continue; // a street every fourth row
    for (let x = -X; x < X; x += 7) {
      if (Math.abs(x) % 28 < 6) continue; // cross streets
      if (Math.abs(x) < 26 && z > -34) continue; // keep the middle for the set's own houses
      if (r() < 0.12) continue;
      spots.push([x + (r() - 0.5) * 2, z + (r() - 0.5) * 2, 3.6 + r() * 2.2, 2.6 + r() * 2.4, (r() - 0.5) * 0.3]);
    }
  }
  const n = spots.length;
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.7 }), n);
  const roofG = new THREE.ConeGeometry(0.75, 1, 4, 1);
  roofG.rotateY(Math.PI / 4);
  const roof = new THREE.InstancedMesh(roofG, new THREE.MeshStandardMaterial({ roughness: 0.7 }), n);
  const cap = new THREE.InstancedMesh(roofG, M('#f6f9ff', 0.9), opts.snow ? n : 0);
  const glow = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ffd27a', toneMapped: false }), opts.night ? n : 0);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  spots.forEach(([x, z, w, h, t], k) => {
    q.setFromAxisAngle(up, t);
    m.compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(w, h, w * 0.85));
    body.setMatrixAt(k, m);
    body.setColorAt(k, col(walls[Math.floor(r() * walls.length)]));
    const rh = w * 0.55;
    m.compose(new THREE.Vector3(x, h + rh / 2, z), q, new THREE.Vector3(w * 1.5, rh, w * 1.3));
    roof.setMatrixAt(k, m);
    roof.setColorAt(k, col(roofs[Math.floor(r() * roofs.length)]));
    if (opts.snow) {
      m.compose(new THREE.Vector3(x, h + rh * 0.62, z), q, new THREE.Vector3(w * 1.12, rh * 0.78, w * 0.98));
      cap.setMatrixAt(k, m);
    }
    if (opts.night) {
      m.compose(new THREE.Vector3(x, h * 0.5, z + (w * 0.85) / 2 + 0.02), q, new THREE.Vector3(w * 0.3, h * 0.28, 1));
      glow.setMatrixAt(k, m);
    }
  });
  for (const im of [body, roof, cap]) im.receiveShadow = true;
  const g = new THREE.Group();
  g.add(body, roof, cap, glow);
  return g;
}

function fence(x0: number, x1: number, z: number) {
  const g = new THREE.Group();
  for (let x = x0; x <= x1; x += 0.5) g.add(block(0.14, 1.1, 0.1, '#ffffff', x, 0, z, 0.03));
  g.add(block(x1 - x0, 0.12, 0.08, '#ffffff', (x0 + x1) / 2, 0.75, z - 0.05, 0.02));
  g.add(block(x1 - x0, 0.12, 0.08, '#ffffff', (x0 + x1) / 2, 0.3, z - 0.05, 0.02));
  return g;
}

function snowman(x: number, z: number) {
  const g = new THREE.Group();
  const w = M('#ffffff', 0.9);
  const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.7, 20, 14), w);
  b1.position.y = 0.65;
  const b2 = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), w);
  b2.position.y = 1.6;
  const b3 = new THREE.Mesh(new THREE.SphereGeometry(0.36, 20, 14), w);
  b3.position.y = 2.3;
  g.add(b1, b2, b3, block(0.5, 0.5, 0.5, '#151515', 0, 2.55, 0, 0.02), block(0.8, 0.06, 0.8, '#151515', 0, 2.55, 0, 0.02));
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.35, 8), M('#ff7a1a'));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 2.3, 0.45);
  g.add(nose, block(0.9, 0.16, 0.6, '#1e3fd0', 0, 1.95, 0, 0.05));
  g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  g.position.set(x, 0, z);
  return g;
}

/** Shelves packed with small colourful things (instanced): the reference's crowded rooms. */
function packedShelf(r: R, w: number, h: number, x: number, z: number, turn = 0) {
  // round 2: packed edge to edge with chunky things in many shapes (the reference's shelves read as a wall of
  // colour); a light back so gaps don't read as brown
  const g = new THREE.Group();
  g.add(block(w, h, 0.5, '#e9d9bd', 0, 0, -0.15, 0.02));
  const n = Math.floor(h / 0.7);
  const cols = ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00', '#00acc1', '#f06292', '#ffffff', '#3949ab'];
  const geos = [new THREE.BoxGeometry(1, 1, 1), new THREE.CylinderGeometry(0.5, 0.5, 1, 12), new THREE.SphereGeometry(0.5, 12, 8)];
  const per: THREE.Matrix4[][][] = geos.map(() => Array.from({ length: 10 }, () => []));
  for (let lv = 0; lv < n; lv++) {
    g.add(block(w, 0.08, 0.6, '#b07a4c', 0, lv * 0.7 + 0.02, 0, 0));
    for (let xx = -w / 2 + 0.1; xx < w / 2 - 0.12; ) {
      const ww = 0.18 + r() * 0.22;
      const hh = 0.3 + r() * 0.28;
      const kind = Math.floor(r() * 3);
      per[kind][Math.floor(r() * 10)].push(
        new THREE.Matrix4().compose(new THREE.Vector3(xx + ww / 2, lv * 0.7 + 0.1 + hh / 2, 0.05 + (r() - 0.5) * 0.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r(), (r() - 0.5) * 0.25)), new THREE.Vector3(ww, kind === 2 ? ww : hh, ww)),
      );
      xx += ww + 0.02;
    }
  }
  per.forEach((byCol, gi) =>
    byCol.forEach((list, ci) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geos[gi], M(cols[ci], 0.45), list.length);
      list.forEach((m, k) => im.setMatrixAt(k, m));
      im.castShadow = true;
      g.add(im);
    }),
  );
  g.position.set(x, 0, z);
  g.rotation.y = (turn * Math.PI) / 180;
  return g;
}

function plankTex(c: string) {
  return canvasTex(`plank|${c}`, 256, 256, (g, W, H) => {
    for (let x = 0; x < W; x += 32) {
      g.fillStyle = shade(c, 0.94 + ((x / 32) % 3) * 0.05);
      g.fillRect(x, 0, 32, H);
      g.fillStyle = shade(c, 0.55);
      g.fillRect(x, 0, 3, H);
    }
  });
}

function plankFloor(c: string, w: number, d: number, rot = false) {
  const t = plankTex(c).clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 4, d / 4);
  if (rot) t.rotation = Math.PI / 2;
  t.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

function snowGround(size = 200) {
  const t = canvasTex('snowgr', 256, 256, (g, W, H) => {
    g.fillStyle = '#eef1f8';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(${200 + (i % 40)},${210 + (i % 30)},240,0.35)`;
      g.beginPath();
      g.arc((i * 73) % W, (i * 151) % H, 2 + (i % 5), 0, 7);
      g.fill();
    }
  }).clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(size / 10, size / 10);
  t.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

// ---------- the sets ----------

type Builder = (g: THREE.Group, r: R, night: boolean, time: string) => { indoor: boolean; ground: string };

const SETS: Record<string, Builder> = {
  /** A clean coloured studio with a horizon: for the rule card, intros, abstract beats. */
  void(g) {
    const fl = ground('#e9eef7', 200, 0.6);
    g.add(fl);
    return { indoor: false, ground: '#e9eef7' };
  },

  /** A grassy baseplate with a few trees and the spawn pad. */
  spawn(g, r) {
    g.add(ground('#5cbf4a'));
    const pad = block(4, 0.25, 4, '#90a4ae', 0, 0, 0, 0.05);
    g.add(pad, block(3, 0.06, 3, '#cfd8dc', 0, 0.25, 0, 0.02));
    for (let i = 0; i < 10; i++) {
      const a = r() * Math.PI * 2;
      const d = 9 + r() * 14;
      g.add(tree(r, Math.cos(a) * d, Math.sin(a) * d - 6, 0.9 + r() * 0.5));
    }
    return { indoor: false, ground: '#5cbf4a' };
  },

  /** A suburban street: road along x, pavements, houses behind, lamps, trees, parked cars. */
  street(g, r, night) {
    g.add(ground('#5cbf4a'));
    const road = block(160, 0.04, 6, '#3a3d42', 0, 0, 7, 0);
    g.add(road);
    for (let x = -60; x < 60; x += 4) g.add(block(2, 0.02, 0.25, '#f5f5f5', x, 0.04, 7, 0));
    g.add(block(160, 0.2, 3, '#c9ccd1', 0, 0, 2.5, 0));
    g.add(block(160, 0.2, 3, '#c9ccd1', 0, 0, 11.5, 0));
    for (let i = -3; i <= 3; i++) g.add(house(r, i * 9, -4.5, { night }));
    for (let i = -3; i <= 3; i++) g.add(lamp(i * 9 + 4.5, 1.6, night));
    for (let i = 0; i < 6; i++) g.add(tree(r, -26 + i * 10 + r() * 3, -10 - r() * 4));
    g.add(car(r, -7, 5.4), car(r, 11, 5.4, 270));
    return { indoor: false, ground: '#c9ccd1' };
  },

  /** A park: grass, trees, a bench, a pond, a path. */
  park(g, r) {
    g.add(ground('#62c454'));
    g.add(block(60, 0.03, 3, '#e5cf9b', 0, 0, 1.5, 0));
    const pond = new THREE.Mesh(new THREE.CircleGeometry(4, 32), new THREE.MeshStandardMaterial({ color: '#4fc3f7', roughness: 0.1, metalness: 0.2 }));
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(7, 0.03, -5);
    g.add(pond);
    const bench = new THREE.Group();
    bench.add(block(2.6, 0.15, 0.8, '#8d5a35', 0, 0.9, 0), block(2.6, 0.7, 0.12, '#8d5a35', 0, 1.05, -0.4));
    bench.add(block(0.15, 0.9, 0.7, '#424242', -1.1, 0, 0), block(0.15, 0.9, 0.7, '#424242', 1.1, 0, 0));
    bench.position.set(-5, 0, -2.5);
    g.add(bench);
    for (let i = 0; i < 14; i++) g.add(tree(r, -30 + r() * 60, -6 - r() * 18, 0.8 + r() * 0.7));
    for (let i = 0; i < 30; i++) {
      const f = block(0.18, 0.18, 0.18, ['#ff5c8a', '#ffeb3b', '#ffffff', '#b388ff'][i % 4], -14 + r() * 28, 0, -1 - r() * 5, 0.05);
      g.add(f);
    }
    return { indoor: false, ground: '#62c454' };
  },

  /** Downtown: tall blocks with lit windows, a wide road. */
  city(g, r, night) {
    g.add(ground('#9aa3ad'));
    g.add(block(160, 0.04, 8, '#30333a', 0, 0, 7, 0));
    for (let x = -60; x < 60; x += 5) g.add(block(2.4, 0.02, 0.3, '#ffeb3b', x, 0.04, 7, 0));
    for (let i = -6; i <= 6; i++) {
      const h = 10 + r() * 22;
      const w = 6 + r() * 3;
      const c = ['#90a4ae', '#b0bec5', '#78909c', '#cfd8dc', '#a1887f', '#7986cb'][Math.floor(r() * 6)];
      const b = block(w, h, 7, c, i * 9.5, 0, -6 - r() * 4, 0.05);
      g.add(b);
      const wt = canvasTex(`win|${night ? 1 : 0}|${i}`, 128, 256, (x, W, H) => {
        x.fillStyle = '#00000000';
        x.clearRect(0, 0, W, H);
        for (let yy = 8; yy < H; yy += 24)
          for (let xx = 8; xx < W; xx += 24) {
            x.fillStyle = night ? (Math.sin(xx * 9.1 + yy * 3.7 + i) > 0.1 ? '#ffe38a' : '#1b2338') : '#cde9ff';
            x.fillRect(xx, yy, 14, 16);
          }
      });
      const wm = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, h * 0.92), new THREE.MeshBasicMaterial({ map: wt, transparent: true, toneMapped: false }));
      wm.position.set(b.position.x, h / 2, b.position.z + 3.52);
      g.add(wm);
    }
    g.add(car(r, -8, 6), car(r, 6, 8.5, 270), car(r, 18, 6));
    for (let i = -4; i <= 4; i++) g.add(lamp(i * 10 + 5, 2.2, night));
    g.add(block(160, 0.22, 4, '#c3c7cc', 0, 0, 1.0, 0));
    return { indoor: false, ground: '#c3c7cc' };
  },

  /** A living room: sofa, TV, rug, window, door, lamp. */
  house(g, r, night) {
    const wz = room(g, '#f3e3c3', floor('wood', '#c98b52'));
    windowOn(g, -3.5, 1.6, wz, 2.6, 2, night);
    g.add(block(1.6, 3.2, 0.2, '#8b5a33', 4.5, 0, wz + 0.05, 0.03));
    const sofa = new THREE.Group();
    sofa.add(block(4, 0.9, 1.6, '#5c6bc0', 0, 0, 0), block(4, 1.3, 0.4, '#5c6bc0', 0, 0.6, -0.65), block(0.4, 1.3, 1.6, '#3f51b5', -2, 0, 0), block(0.4, 1.3, 1.6, '#3f51b5', 2, 0, 0));
    sofa.position.set(-1.5, 0, wz + 1.3);
    g.add(sofa);
    const rug = block(5, 0.03, 3.4, '#e57373', 0.5, 0, 0.8, 0);
    g.add(rug);
    const tv = new THREE.Group();
    tv.add(block(2.4, 0.8, 0.8, '#5d4037', 0, 0, 0), block(2.4, 1.4, 0.12, '#111', 0, 0.9, 0, 0.02));
    tv.position.set(5.5, 0, 2);
    tv.rotation.y = -Math.PI / 2.5;
    g.add(tv);
    g.add(block(0.2, 2.6, 0.2, '#424242', -6.5, 0, wz + 0.6, 0), block(0.8, 0.6, 0.8, '#fff3c4', -6.5, 2.6, wz + 0.6, 0.1));
    return { indoor: true, ground: '#c98b52' };
  },

  /** A bedroom: bed, desk with a computer, posters, window. */
  bedroom(g, r, night) {
    const wz = room(g, '#cfe3ff', floor('carpet', '#8fa8c8'));
    windowOn(g, 3.6, 1.8, wz, 2.2, 1.8, night);
    const bed = new THREE.Group();
    bed.add(block(2.4, 0.7, 4.2, '#8d6e63', 0, 0, 0), block(2.3, 0.35, 4.0, '#ffffff', 0, 0.7, 0), block(2.3, 0.3, 2.6, '#42a5f5', 0, 0.9, 0.7), block(1.4, 0.3, 0.8, '#ffffff', 0, 1.0, -1.5, 0.12), block(2.4, 1.6, 0.25, '#6d4c41', 0, 0, -2.1));
    bed.position.set(-4.2, 0, wz + 2.3);
    g.add(bed);
    const desk = new THREE.Group();
    desk.add(block(2.6, 0.15, 1.2, '#a1887f', 0, 1.3, 0), block(0.15, 1.3, 1.1, '#795548', -1.15, 0, 0), block(0.15, 1.3, 1.1, '#795548', 1.15, 0, 0));
    desk.add(block(1.2, 0.8, 0.1, '#111', 0, 1.65, -0.3, 0.02), block(0.2, 0.25, 0.2, '#333', 0, 1.45, -0.3));
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), new THREE.MeshBasicMaterial({ color: '#6ec6ff', toneMapped: false }));
    glow.position.set(0, 2.05, -0.24);
    desk.add(glow);
    desk.position.set(3.6, 0, wz + 0.9);
    g.add(desk);
    const p1 = textPlane('GAME\nON', { w: 1.2, h: 1.6, bg: '#ff7043', fg: '#fff' });
    p1.position.set(-0.6, 3.6, wz + 0.02);
    g.add(p1);
    return { indoor: true, ground: '#8fa8c8' };
  },

  /** A classroom: rows of desks, a board, a teacher's desk. */
  classroom(g, r, night, time) {
    const wz = room(g, '#fff4d6', floor('tile', '#d7ccc8'), 18, 14);
    const board = block(8, 3, 0.15, '#2e5d3a', 0, 1.6, wz, 0.02);
    g.add(board, block(8.4, 3.4, 0.1, '#8d6e63', 0, 1.4, wz - 0.05, 0.02));
    const desk = new THREE.Group();
    desk.add(block(3, 1.2, 1.2, '#8d6e63', 0, 0, 0));
    desk.position.set(-4.5, 0, wz + 2);
    g.add(desk);
    for (let row = 0; row < 2; row++)
      for (let c = -2; c <= 2; c++) {
        const d = new THREE.Group();
        d.add(block(1.4, 0.12, 1.0, '#ffcc80', 0, 1.1, 0), block(0.12, 1.1, 0.12, '#555', -0.6, 0, 0.4), block(0.12, 1.1, 0.12, '#555', 0.6, 0, 0.4), block(0.12, 1.1, 0.12, '#555', -0.6, 0, -0.4), block(0.12, 1.1, 0.12, '#555', 0.6, 0, -0.4));
        // round 2: desks stand behind the action (actors use z >= 0) so no shot looks through one
        d.position.set(c * 2.8, 0, -0.9 - row * 2.0);
        g.add(d);
      }
    windowOn(g, 7.4, 1.6, wz + 1, 0.1, 0.1);
    return { indoor: true, ground: '#d7ccc8' };
  },

  /** A shop: counter with a till, shelves of colourful goods. */
  shop(g, r) {
    const wz = room(g, '#e0f2f1', floor('tile', '#eceff1'));
    for (let s = 0; s < 3; s++) {
      const sh = new THREE.Group();
      sh.add(block(3.2, 3.2, 0.9, '#b0bec5', 0, 0, 0));
      for (let lv = 0; lv < 3; lv++) for (let i = 0; i < 6; i++) sh.add(block(0.4, 0.55, 0.4, ['#ef5350', '#ffca28', '#66bb6a', '#42a5f5', '#ab47bc'][(i + lv + s) % 5], -1.3 + i * 0.52, 0.3 + lv * 1.0, 0.45, 0.05));
      sh.position.set(-5 + s * 3.6, 0, wz + 0.6);
      g.add(sh);
    }
    const counter = new THREE.Group();
    counter.add(block(4, 1.3, 1.2, '#8d6e63', 0, 0, 0), block(0.9, 0.5, 0.7, '#37474f', 1, 1.3, 0), block(0.7, 0.3, 0.05, '#80ff9e', 1, 1.65, 0.3, 0));
    counter.position.set(4.8, 0, 1.2);
    counter.rotation.y = -0.3;
    g.add(counter);
    const sign = textPlane('SHOP', { w: 3, h: 0.9, bg: '#ff7043', fg: '#fff' });
    sign.position.set(0, 4.8, wz + 0.02);
    g.add(sign);
    return { indoor: true, ground: '#eceff1' };
  },

  /** An office: desks, monitors, a plant, a water cooler. */
  office(g, r) {
    const wz = room(g, '#eceff1', floor('carpet', '#78909c'));
    for (let i = 0; i < 3; i++) {
      const d = new THREE.Group();
      d.add(block(2.6, 0.12, 1.3, '#ffffff', 0, 1.2, 0), block(0.1, 1.2, 1.2, '#9e9e9e', -1.2, 0, 0), block(0.1, 1.2, 1.2, '#9e9e9e', 1.2, 0, 0), block(1.2, 0.75, 0.08, '#111', 0, 1.45, -0.35, 0.02));
      d.position.set(-5 + i * 5, 0, wz + 1.2);
      g.add(d);
    }
    g.add(tree(r, 7, wz + 1, 0.5));
    windowOn(g, 0, 2, wz, 5, 2);
    return { indoor: true, ground: '#78909c' };
  },

  /** A kitchen: counters, fridge, stove, table. */
  kitchen(g) {
    const wz = room(g, '#fff8e1', floor('tile', '#ffffff'));
    g.add(block(9, 1.3, 1.2, '#90caf9', -1.5, 0, wz + 0.6), block(9, 0.12, 1.3, '#eeeeee', -1.5, 1.3, wz + 0.6));
    g.add(block(1.6, 3.4, 1.3, '#f5f5f5', 4.6, 0, wz + 0.7, 0.1));
    g.add(block(1.5, 0.05, 1.0, '#222', -4, 1.42, wz + 0.6, 0));
    const t = new THREE.Group();
    t.add(block(3, 0.15, 2, '#a1887f', 0, 1.2, 0), block(0.15, 1.2, 0.15, '#6d4c41', -1.3, 0, 0.8), block(0.15, 1.2, 0.15, '#6d4c41', 1.3, 0, 0.8), block(0.15, 1.2, 0.15, '#6d4c41', -1.3, 0, -0.8), block(0.15, 1.2, 0.15, '#6d4c41', 1.3, 0, -0.8));
    t.position.set(-4, 0, 3);
    g.add(t);
    return { indoor: true, ground: '#ffffff' };
  },

  /** A school yard / sports field with goals and a building. */
  field(g, r) {
    g.add(ground('#55b84a'));
    for (let i = -3; i <= 3; i++) g.add(block(0.15, 0.02, 30, '#ffffff', i * 6, 0.02, -5, 0));
    const goal = new THREE.Group();
    goal.add(block(0.2, 2.4, 0.2, '#fff', -2.5, 0, 0), block(0.2, 2.4, 0.2, '#fff', 2.5, 0, 0), block(5.2, 0.2, 0.2, '#fff', 0, 2.4, 0));
    goal.position.set(0, 0, -12);
    g.add(goal);
    g.add(block(30, 7, 6, '#ef9a76', 0, 0, -26));
    for (let i = 0; i < 8; i++) g.add(tree(r, -28 + i * 8, -18, 1));
    return { indoor: false, ground: '#55b84a' };
  },

  /** A hospital room. */
  hospital(g, r) {
    const wz = room(g, '#e8f5e9', floor('tile', '#f1f8e9'));
    const bed = new THREE.Group();
    bed.add(block(2.4, 1.0, 4.2, '#b0bec5', 0, 0, 0), block(2.3, 0.3, 4.0, '#ffffff', 0, 1.0, 0), block(2.3, 0.25, 2.4, '#80cbc4', 0, 1.2, 0.8), block(2.4, 2.0, 0.2, '#90a4ae', 0, 0, -2.1));
    bed.position.set(-3, 0, wz + 2.3);
    g.add(bed);
    g.add(block(0.8, 2.4, 0.6, '#607d8b', 0.2, 0, wz + 0.6), block(0.7, 0.5, 0.08, '#00e676', 0.2, 2.0, wz + 0.92, 0));
    const cross = textPlane('+', { w: 0.9, h: 0.9, bg: '#ffffff', fg: '#e53935' });
    cross.position.set(4, 3.8, wz + 0.02);
    g.add(cross);
    return { indoor: true, ground: '#f1f8e9' };
  },

  /** A wide open plain to the horizon: for crowds, mass events, "everyone in the world". */
  plain(g, r) {
    g.add(ground('#6fc95a', 400));
    for (let i = 0; i < 40; i++) g.add(tree(r, -100 + r() * 200, -30 - r() * 80, 1 + r()));
    for (let i = 0; i < 6; i++) g.add(house(r, -60 + i * 24 + r() * 6, -45 - r() * 20));
    return { indoor: false, ground: '#6fc95a' };
  },

  /** A snowy village: snow, pines with snow, houses with snowy roofs, fences, stepping stones, a snowman, a big
   * mountain behind. Light snow falls on its own. */
  snowtown(g, r, night) {
    g.add(snowGround());
    g.add(snowHouse(r, 0, -7, 0, night), snowHouse(r, -11, -9, 15, night), snowHouse(r, 11, -9, -15, night), snowHouse(r, -20, -16, 10, night), snowHouse(r, 21, -15, -10, night));
    for (let i = 0; i < 26; i++) {
      const x = -34 + r() * 68;
      const z = -12 - r() * 30;
      if (Math.abs(x) < 4 && z > -12) continue;
      g.add(pine(r, x, z, 0.9 + r() * 0.8));
    }
    g.add(pine(r, -6, -2, 1.1), pine(r, 6.5, -3, 1.2));
    g.add(fence(-9, -3, 0.5), fence(3, 9, 0.5));
    for (let i = 0; i < 7; i++) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.45 + r() * 0.2, 0.5, 0.12, 14), M('#d8c7a8', 0.9));
      st.position.set(Math.sin(i * 0.6) * 0.6, 0.06, 4 - i * 1.4);
      st.receiveShadow = true;
      g.add(st);
    }
    g.add(snowman(-4.5, 2.5));
    g.add(sprawl(r, { snow: true, night }));
    const mtn = new THREE.Mesh(new THREE.ConeGeometry(80, 95, 9), M('#e9eef8', 0.95));
    mtn.position.set(20, 46, -215);
    const mtn2 = new THREE.Mesh(new THREE.ConeGeometry(65, 75, 8), M('#dfe6f3', 0.95));
    mtn2.position.set(-90, 36, -200);
    g.add(mtn, mtn2);
    return { indoor: false, ground: '#eef1f8' };
  },

  /** A wooden cabin room: plank floor, blue walls, sloped beams, shelves packed with colourful things, a round
   * blue rug with a yellow rim, a warm ceiling lamp. */
  cabin(g, r) {
    g.add(plankFloor('#c07a3e', 16, 14));
    const wz = -4;
    g.add(block(16, 6.5, 0.3, '#7ec3ef', 0, 0, wz - 0.15, 0));
    g.add(block(0.3, 6.5, 14, '#74b8e6', -8, 0, 2, 0), block(0.3, 6.5, 14, '#74b8e6', 8, 0, 2, 0));
    g.add(block(16, 0.5, 0.36, '#ffffff', 0, 0, wz, 0.02));
    for (let i = -2; i <= 2; i++) {
      const beam = block(0.5, 0.5, 14, '#7a4a28', i * 3.6, 6.2, 2, 0.03);
      g.add(beam);
    }
    g.add(block(16, 0.3, 14, '#f3ead8', 0, 6.7, 2, 0));
    g.add(packedShelf(r, 7, 4.8, -3.6, wz + 0.4), packedShelf(r, 7, 4.8, 3.8, wz + 0.4), packedShelf(r, 10, 4.8, -7.6, 1, 90));
    const rug = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), M('#1f5fd6', 0.9));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.02, 1.2);
    rug.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.45, 48), M('#f5c518', 0.6));
    rim.rotation.x = -Math.PI / 2;
    rim.position.set(0, 0.025, 1.2);
    g.add(rug, rim);
    const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.4, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe08a', side: THREE.DoubleSide, toneMapped: false }));
    lampShade.position.set(0, 5.6, 1);
    const pl = new THREE.PointLight('#ffd9a0', 14, 14, 1.4);
    pl.position.set(0, 5.2, 1);
    g.add(lampShade, pl);
    return { indoor: true, ground: '#c07a3e' };
  },

  /** A tunnel dug through a mountain of wrapped boxes: wooden frames, lanterns, a long view down the middle. */
  tunnel(g, r) {
    g.add(plankFloor('#9a6436', 8, 80, true));
    for (let z = 10; z > -60; z -= 4) {
      g.add(block(0.4, 4.2, 0.4, '#6b3f22', -3.4, 0, z, 0.03), block(0.4, 4.2, 0.4, '#6b3f22', 3.4, 0, z, 0.03), block(7.4, 0.45, 0.45, '#6b3f22', 0, 4.2, z, 0.03));
      if (Math.abs(z % 8) < 1) {
        const lan = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.3), new THREE.MeshBasicMaterial({ color: '#ffd36b', toneMapped: false }));
        lan.position.set(0, 3.8, z);
        const pl = new THREE.PointLight('#ffc070', 7, 10, 1.6);
        pl.position.set(0, 3.5, z);
        g.add(lan, pl);
      }
    }
    g.add(giftWall(r, 8, 5, 0, -60, 0)); // the far end
    const left = giftWall(r, 72, 5, 0, 0, 90);
    left.position.set(-3.7, 0, -25);
    const right = giftWall(r, 72, 5, 0, 0, -90);
    right.position.set(3.7, 0, -25);
    const roof = block(8, 0.6, 80, '#8a5a36', 0, 4.6, -20, 0);
    // round 2: the reference's tunnels are bright: a soft fill along the whole length
    const fill = new THREE.PointLight('#fff0d8', 18, 30, 1.2);
    fill.position.set(0, 3.8, 4);
    g.add(fill);
    g.add(left, right, roof);
    return { indoor: true, ground: '#9a6436' };
  },

  /** A beach: sand, sea, palms. */
  beach(g, r) {
    g.add(ground('#f3dc9b'));
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(400, 200), new THREE.MeshStandardMaterial({ color: '#29b6f6', roughness: 0.15, metalness: 0.3 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, 0.05, -110);
    g.add(sea);
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Group();
      p.add(block(0.4, 4.5, 0.4, '#8d6e63', 0, 0, 0));
      for (let k = 0; k < 4; k++) {
        const l = block(2.6, 0.15, 0.8, '#43a047', 1.1, 4.4, 0, 0.05);
        const pivot = new THREE.Group();
        pivot.add(l);
        pivot.rotation.y = (k * Math.PI) / 2;
        pivot.rotation.z = -0.2;
        p.add(pivot);
      }
      p.position.set(-14 + i * 6 + r() * 2, 0, -4 - r() * 3);
      g.add(p);
    }
    return { indoor: false, ground: '#f3dc9b' };
  },
};

export const SET_NAMES = Object.keys(SETS);

export function buildSet(name: string, time: string, seed: string): SetInfo {
  const b = SETS[name] ?? SETS.void;
  const g = new THREE.Group();
  const r = rng(strHash(seed + name));
  const night = time === 'night' || time === 'storm';
  const info = b(g, r, night, time);
  if (!info.indoor) sky(g, time);
  return { group: g, indoor: info.indoor, ground: info.ground };
}

/** Sky colours, light colours and fog per time of day. */
export function lighting(time: string, indoor: boolean) {
  const T: Record<string, { top: string; bottom: string; sun: string; sunI: number; amb: string; ambI: number; fog: string }> = {
    // round 1: the reference's deep saturated blue sky (#212095 at the top), bright snow-white light
    day: { top: '#1d23a3', bottom: '#8ec0ff', sun: '#fff4e2', sunI: 2.8, amb: '#dbe8ff', ambI: 1.35, fog: '#a9cdfa' },
    sunset: { top: '#4a3d8f', bottom: '#ffb36b', sun: '#ffb070', sunI: 2.2, amb: '#ffd2b0', ambI: 1.0, fog: '#f5b58a' },
    dawn: { top: '#7aa7e0', bottom: '#ffd8c0', sun: '#ffe0c0', sunI: 2.0, amb: '#ffe8d8', ambI: 1.1, fog: '#f8dccc' },
    night: { top: '#050a24', bottom: '#1b2a5a', sun: '#9fb4ff', sunI: 0.7, amb: '#5a6fb0', ambI: 0.75, fog: '#121c40' },
    storm: { top: '#2b3038', bottom: '#59616d', sun: '#c0c8d8', sunI: 0.9, amb: '#8090a8', ambI: 0.9, fog: '#4a525e' },
  };
  const L = T[time] ?? T.day;
  if (indoor) return { ...L, sunI: L.sunI * 0.8, ambI: Math.max(1.4, L.ambI + 0.35) };
  return L;
}

export function skyTexture(top: string, bottom: string) {
  return canvasTex(`sky|${top}|${bottom}`, 4, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, top);
    gr.addColorStop(0.45, '#' + col(top).lerp(col(bottom), 0.55).getHexString());
    gr.addColorStop(0.8, bottom);
    gr.addColorStop(1, bottom);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  });
}
