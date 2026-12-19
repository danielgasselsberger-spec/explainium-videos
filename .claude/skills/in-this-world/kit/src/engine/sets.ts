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
  // a few chunky clouds high up
  if (time === 'night' || time === 'storm') return;
  const r = rng(0.37);
  for (let i = 0; i < 7; i++) {
    const c = new THREE.Group();
    const m = M(time === 'sunset' ? '#ffd7c2' : '#ffffff', 1);
    c.add(block(4, 1.2, 2.4, m, 0, 0, 0, 0.3));
    c.add(block(2.6, 1.0, 2.0, m, 1.4, 0.7, 0, 0.3));
    c.add(block(2.2, 0.9, 1.8, m, -1.3, 0.5, 0.2, 0.3));
    c.position.set(-40 + r() * 80, 16 + r() * 8, -30 - r() * 25);
    c.scale.setScalar(1 + r());
    c.traverse((o) => ((o as THREE.Mesh).castShadow = false));
    g.add(c);
  }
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
    day: { top: '#3a9cff', bottom: '#bfe6ff', sun: '#fff6e0', sunI: 2.6, amb: '#cfe6ff', ambI: 1.25, fog: '#cfeaff' },
    sunset: { top: '#4a3d8f', bottom: '#ffb36b', sun: '#ffb070', sunI: 2.2, amb: '#ffd2b0', ambI: 1.0, fog: '#f5b58a' },
    dawn: { top: '#7aa7e0', bottom: '#ffd8c0', sun: '#ffe0c0', sunI: 2.0, amb: '#ffe8d8', ambI: 1.1, fog: '#f8dccc' },
    night: { top: '#050a24', bottom: '#1b2a5a', sun: '#9fb4ff', sunI: 0.7, amb: '#5a6fb0', ambI: 0.75, fog: '#121c40' },
    storm: { top: '#2b3038', bottom: '#59616d', sun: '#c0c8d8', sunI: 0.9, amb: '#8090a8', ambI: 0.9, fog: '#4a525e' },
  };
  const L = T[time] ?? T.day;
  if (indoor) return { ...L, sunI: L.sunI * 0.8, ambI: Math.max(1.1, L.ambI + 0.2) };
  return L;
}

export function skyTexture(top: string, bottom: string) {
  return canvasTex(`sky|${top}|${bottom}`, 4, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, top);
    gr.addColorStop(0.75, bottom);
    gr.addColorStop(1, bottom);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  });
}
