// 3D particle effects. Every particle's position is a pure function of time since the effect started, so any
// frame can be rendered on its own (Remotion renders frames out of order in parallel tabs).
import * as THREE from 'three';
import { clamp, col, rng, strHash } from './util';

export interface Fx {
  obj: THREE.Object3D;
  /** u: seconds since the effect started; at: the target's world position (or the scene centre). */
  update(u: number, at: THREE.Vector3): void;
}

interface Burst {
  count: number;
  geo: THREE.BufferGeometry;
  colors: string[];
  life: number; // seconds a particle lives
  spawn: number; // seconds over which particles are emitted (0 = all at once)
  origin: (r: () => number) => THREE.Vector3; // relative to the target
  vel: (r: () => number) => THREE.Vector3;
  gravity: number;
  spin?: number;
  size?: [number, number];
  loop?: boolean; // re-emit forever (rain, snow)
  emissive?: boolean;
}

function burst(key: string, b: Burst): Fx {
  const r = rng(strHash(key));
  const mats = b.colors.map((c) =>
    b.emissive ? new THREE.MeshBasicMaterial({ color: col(c), toneMapped: false }) : new THREE.MeshStandardMaterial({ color: col(c), roughness: 0.4, metalness: 0.2 }),
  );
  const groups = mats.map((m) => {
    const im = new THREE.InstancedMesh(b.geo, m, Math.ceil(b.count / mats.length));
    im.frustumCulled = false;
    return im;
  });
  const parts = Array.from({ length: b.count }, (_, i) => ({
    o: b.origin(r),
    v: b.vel(r),
    t0: b.spawn * r(),
    rot: new THREE.Euler(r() * 6, r() * 6, r() * 6),
    spin: (r() - 0.5) * (b.spin ?? 0),
    s: (b.size ? b.size[0] + (b.size[1] - b.size[0]) * r() : 1),
    g: i % mats.length,
    slot: Math.floor(i / mats.length),
  }));
  const obj = new THREE.Group();
  groups.forEach((g) => obj.add(g));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  return {
    obj,
    update(u, at) {
      for (const pt of parts) {
        let a = u - pt.t0;
        if (b.loop) a = ((a % b.life) + b.life) % b.life;
        const alive = a >= 0 && a <= b.life;
        const k = alive ? 1 - clamp((a - b.life * 0.75) / (b.life * 0.25)) : 0;
        p.set(at.x + pt.o.x + pt.v.x * a, at.y + pt.o.y + pt.v.y * a - 0.5 * b.gravity * a * a, at.z + pt.o.z + pt.v.z * a);
        if (b.gravity > 0 && p.y < 0.03) p.y = 0.03;
        q.setFromEuler(new THREE.Euler(pt.rot.x + pt.spin * a, pt.rot.y + pt.spin * a * 0.7, pt.rot.z));
        sc.setScalar(alive ? pt.s * k : 0.00001);
        m4.compose(p, q, sc);
        groups[pt.g].setMatrixAt(pt.slot, m4);
      }
      groups.forEach((g) => (g.instanceMatrix.needsUpdate = true));
    },
  };
}

const heartGeo = (() => {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.9, 0.1, -0.5, 0.75, 0, 0.35);
  s.bezierCurveTo(0.5, 0.75, 0.9, 0.1, 0, -0.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false });
  g.center();
  g.scale(0.35, 0.35, 0.35);
  return g;
})();

/** Build a named 3D effect. Returns null for names that are 2D overlays or camera moves. */
export function makeFx(name: string, key: string): Fx | null {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  switch (name) {
    case 'confetti':
      return burst(key, {
        count: 180, geo: new THREE.PlaneGeometry(0.16, 0.24), colors: ['#ff4081', '#ffeb3b', '#40c4ff', '#69f0ae', '#e040fb', '#ff9100'],
        life: 3, spawn: 0.25, origin: (r) => V((r() - 0.5) * 2, 5 + r() * 2, (r() - 0.5) * 2), vel: (r) => V((r() - 0.5) * 7, 2 + r() * 4, (r() - 0.5) * 5),
        gravity: 3.2, spin: 10, emissive: true,
      });
    case 'coins':
      return burst(key, {
        count: 70, geo: new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16), colors: ['#ffc928', '#ffb300'], life: 2.6, spawn: 1.4,
        origin: (r) => V((r() - 0.5) * 6, 7 + r() * 3, (r() - 0.5) * 3), vel: (r) => V(0, -2 - r() * 2, 0), gravity: 6, spin: 9,
      });
    case 'money':
      return burst(key, {
        count: 60, geo: new THREE.BoxGeometry(0.5, 0.02, 0.25), colors: ['#5fbf5f', '#4caf50'], life: 3.4, spawn: 1.6,
        origin: (r) => V((r() - 0.5) * 6, 7 + r() * 3, (r() - 0.5) * 3), vel: (r) => V((r() - 0.5) * 1.5, -1, (r() - 0.5)), gravity: 1.2, spin: 4,
      });
    case 'hearts':
      return burst(key, {
        count: 26, geo: heartGeo, colors: ['#ff2d55', '#ff6b9a'], life: 2.4, spawn: 1.2, origin: (r) => V((r() - 0.5) * 1.8, 2.4 + r(), (r() - 0.5)),
        vel: (r) => V((r() - 0.5) * 0.8, 1.2 + r(), 0.3), gravity: 0, spin: 1.5, emissive: true,
      });
    case 'sparkle':
      return burst(key, {
        count: 60, geo: new THREE.OctahedronGeometry(0.09), colors: ['#fffde7', '#ffe082', '#b3e5fc'], life: 1.4, spawn: 2.5, loop: false,
        origin: (r) => V((r() - 0.5) * 2.4, r() * 3.2, (r() - 0.5) * 1.6), vel: (r) => V(0, 0.4 + r() * 0.6, 0), gravity: 0, spin: 6, emissive: true,
      });
    case 'smoke':
      return burst(key, {
        count: 30, geo: new THREE.BoxGeometry(0.6, 0.6, 0.6), colors: ['#eceff1', '#cfd8dc', '#b0bec5'], life: 1.3, spawn: 0.1,
        origin: (r) => V((r() - 0.5) * 1, 0.4 + r() * 2.4, (r() - 0.5) * 1), vel: (r) => V((r() - 0.5) * 4, r() * 2, (r() - 0.5) * 4), gravity: -0.6, spin: 2, size: [0.6, 1.4],
      });
    case 'explode':
      return burst(key, {
        count: 90, geo: new THREE.BoxGeometry(0.35, 0.35, 0.35), colors: ['#ff6d00', '#ffab00', '#ffd600', '#5d4037', '#424242'], life: 2.2, spawn: 0.05,
        origin: (r) => V((r() - 0.5) * 0.6, 1 + r(), (r() - 0.5) * 0.6), vel: (r) => V((r() - 0.5) * 14, 3 + r() * 9, (r() - 0.5) * 14), gravity: 9.8, spin: 8, size: [0.5, 1.6],
        emissive: true,
      });
    case 'rain':
      return burst(key, {
        count: 400, geo: new THREE.BoxGeometry(0.03, 0.5, 0.03), colors: ['#9ecbff'], life: 0.9, spawn: 0.9, loop: true,
        origin: (r) => V((r() - 0.5) * 30, 10, (r() - 0.5) * 24), vel: () => V(0, -12, 0), gravity: 0, emissive: true,
      });
    case 'snow':
      return burst(key, {
        count: 300, geo: new THREE.BoxGeometry(0.1, 0.1, 0.1), colors: ['#ffffff'], life: 5, spawn: 5, loop: true,
        origin: (r) => V((r() - 0.5) * 30, 10, (r() - 0.5) * 24), vel: (r) => V((r() - 0.5) * 0.6, -2, 0), gravity: 0, spin: 2, emissive: true,
      });
    case 'flakes':
      return burst(key, {
        count: 160, geo: new THREE.SphereGeometry(0.05, 6, 4), colors: ['#ffffff'], life: 7, spawn: 7, loop: true,
        origin: (r) => V((r() - 0.5) * 24, 9, (r() - 0.5) * 20 + 2), vel: (r) => V((r() - 0.5) * 0.4, -1.3, 0), gravity: 0, emissive: true,
      });
    case 'tears':
      return burst(key, {
        // round 2: few and small, or a close-up turns into a blue blob
        count: 12, geo: new THREE.SphereGeometry(0.035, 8, 6), colors: ['#4fc3f7'], life: 0.7, spawn: 0.7, loop: true,
        origin: (r) => V((r() < 0.5 ? -1 : 1) * 0.36, 2.35, 0.5), vel: (r) => V((r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.6), 0.8 + r() * 0.6, 0.3), gravity: 9, emissive: true,
      });
    case 'zzz':
      return burst(key, {
        count: 8, geo: new THREE.BoxGeometry(0.25, 0.25, 0.05), colors: ['#ffffff'], life: 2.4, spawn: 2.4, loop: true,
        origin: () => V(0.5, 2.6, 0), vel: () => V(0.4, 0.8, 0), gravity: 0, emissive: true,
      });
    case 'beam': {
      const g = new THREE.Group();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 30, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#fff7c2', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
      m.position.y = 15;
      g.add(m);
      return { obj: g, update: (u, at) => { g.position.set(at.x, 0, at.z); m.scale.set(clamp(u * 3), 1, clamp(u * 3)); } };
    }
    case 'glow':
    case 'ring': {
      const g = new THREE.Group();
      const m = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.6, 40), new THREE.MeshBasicMaterial({ color: '#ffd54f', transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false }));
      m.rotation.x = -Math.PI / 2;
      g.add(m);
      return { obj: g, update: (u, at) => { g.position.set(at.x, 0.05, at.z); const s = 1 + 0.12 * Math.sin(u * 6); g.scale.set(s, 1, s); } };
    }
    case 'rocks':
      // chunks thrown up from the ground over and over (digging, a wall breaking)
      return burst(key, {
        count: 48, geo: new THREE.DodecahedronGeometry(0.16), colors: ['#7a6a5a', '#5d5148', '#9a8a76', '#e9eef8'], life: 1.1, spawn: 1.1, loop: true,
        origin: (r) => V(0.9 + (r() - 0.5) * 0.6, 0.2, 0.6 + (r() - 0.5) * 0.6), vel: (r) => V((r() - 0.3) * 4, 3.5 + r() * 3, (r() - 0.5) * 3), gravity: 11, spin: 9, size: [0.6, 1.8],
      });
    case 'bats':
      return burst(key, {
        count: 22, geo: new THREE.BoxGeometry(0.7, 0.05, 0.28), colors: ['#1d1726', '#2c2338'], life: 2.6, spawn: 2.6, loop: true,
        origin: (r) => V(-12 + r() * 2, 3 + r() * 3, -4 + r() * 6), vel: (r) => V(8 + r() * 4, (r() - 0.5) * 1.5, (r() - 0.5) * 2), gravity: 0, spin: 14,
      });
    case 'dust':
      return burst(key, {
        count: 90, geo: new THREE.BoxGeometry(0.05, 0.05, 0.05), colors: ['#d9c7a8', '#bfae92'], life: 2.2, spawn: 2.2, loop: true,
        origin: (r) => V((r() - 0.5) * 10, 5.5 + r(), (r() - 0.5) * 8), vel: (r) => V((r() - 0.5) * 0.3, -2 - r(), 0), gravity: 0, spin: 3,
      });
    case 'gifts':
      return burst(key, {
        count: 40, geo: new THREE.BoxGeometry(0.55, 0.45, 0.55), colors: ['#e53935', '#1e88e5', '#43a047', '#fdd835', '#8e24aa', '#fb8c00'], life: 2.4, spawn: 1.6,
        origin: (r) => V((r() - 0.5) * 7, 8 + r() * 3, (r() - 0.5) * 4), vel: (r) => V((r() - 0.5) * 1.5, -1 - r() * 2, (r() - 0.5)), gravity: 7, spin: 6,
      });
    default:
      return null;
  }
}

/** Effects that are drawn in 2D over the picture or move the camera, handled elsewhere. */
export const OVERLAY_FX = new Set(['flash', 'redalert', 'glitch', 'freeze', 'lightning', 'shake', 'zoom', 'vignette', 'blackout', 'whiteout']);
/** Effects that change an actor instead of adding particles. */
export const ACTOR_FX = new Set(['shrink', 'grow', 'vanish', 'appear', 'gold', 'freeze', 'spin', 'launch', 'squash']);
