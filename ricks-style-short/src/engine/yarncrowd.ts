// A crowd of yarn soldiers (the Bucket film's armies: Bologna's 32,000, Modena's 7,000). The heroes are YarnPerson
// (engine/yarn.ts), wound strand by strand; a crowd is thousands, so here each soldier is a few instanced parts (a
// wool body ball, a wool head ball, two button eyes, a helmet, a plume, two pom feet and a pike) sharing one wool
// texture, each soldier a little different in shade and size. Per frame only the instance matrices change: no
// geometry is rebuilt, so the ink pass (core.collect, run once) outlines them like the rest of the set.
import * as THREE from 'three';
import { woolTex } from './yarn';
import { rng } from './util';

export interface CrowdSpec {
  wool: string;
  plume: string;
  helmet?: string;
  n: number; // the most soldiers on screen at once
  height?: number;
  seed: number;
}

export interface Member {
  x: number;
  z: number;
  yaw: number; // 0 faces +z
  run?: number; // run cycle in cycles (undefined: standing, a little sway)
  march?: number; // a marching step in cycles (slower, upright)
  scale?: number;
  pike?: boolean; // default true
  y?: number;
  lean?: number;
}

const PARTS = ['body', 'head', 'helm', 'plume', 'eye', 'eye', 'foot', 'foot', 'pike'] as const;

export class YarnCrowd {
  readonly group = new THREE.Group();
  private meshes: Record<string, THREE.InstancedMesh> = {};
  private used = 0;
  private h: number;
  private n: number;
  private local: THREE.Matrix4[] = [];
  private shade: number[] = [];
  private M = new THREE.Matrix4();
  private T = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private E = new THREE.Euler();
  private S = new THREE.Vector3();
  private P = new THREE.Vector3();

  constructor(spec: CrowdSpec) {
    const h = (this.h = spec.height ?? 1.15);
    this.n = spec.n;
    const rb = h * 0.24;
    const rh = h * 0.19;
    const legLen = h * 0.22;
    const r = rng(spec.seed);
    const wool = new THREE.MeshStandardMaterial({ map: woolTex(spec.wool, spec.seed), roughness: 1 });
    const plume = new THREE.MeshStandardMaterial({ map: woolTex(spec.plume, spec.seed + 3), roughness: 1 });
    const metal = new THREE.MeshStandardMaterial({ color: spec.helmet ?? '#9aa4b0', roughness: 0.35, metalness: 0.3 });
    const ink = new THREE.MeshStandardMaterial({ color: '#1a1418', roughness: 0.4 });
    const wood = new THREE.MeshStandardMaterial({ color: '#6a4a30', roughness: 0.8 });
    const mk = (name: string, g: THREE.BufferGeometry, m: THREE.Material, count: number) => {
      const im = new THREE.InstancedMesh(g, m, count);
      im.castShadow = true;
      im.receiveShadow = true;
      im.count = 0;
      im.frustumCulled = false;
      this.meshes[name] = im;
      this.group.add(im);
      return im;
    };
    const n = spec.n;
    mk('body', new THREE.SphereGeometry(rb, 16, 12), wool, n);
    mk('head', new THREE.SphereGeometry(rh, 14, 10), wool, n);
    mk('helm', new THREE.SphereGeometry(rh * 0.97, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.42), metal, n);
    mk('plume', new THREE.SphereGeometry(rh * 0.24, 8, 6), plume, n);
    mk('eye', new THREE.CylinderGeometry(rh * 0.2, rh * 0.2, rh * 0.06, 10).rotateX(Math.PI / 2), ink, n * 2);
    mk('foot', new THREE.SphereGeometry(h * 0.05, 8, 6).scale(1.3, 0.8, 1.6), wool, n * 2);
    mk('pike', new THREE.CylinderGeometry(0.018, 0.018, h * 2.1, 5).translate(0, h * 1.05, 0), wood, n);
    // where each part sits on a standing soldier (its feet at the origin, facing +z)
    const L = (x: number, y: number, z: number, rx = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(1, 1, 1));
    const headY = legLen + rb * 1.84 + rh * 0.9;
    const eyeAt = (s: number) => {
      const d = new THREE.Vector3(s * 0.36, 0.18, 0.92).normalize().multiplyScalar(rh);
      return L(d.x, headY + d.y, d.z);
    };
    this.local = [L(0, legLen + rb * 0.92, 0), L(0, headY, 0), L(0, headY + rh * 0.42, 0), L(0, headY + rh * 1.4, 0), eyeAt(-1), eyeAt(1), L(-rb * 0.4, h * 0.035, h * 0.02), L(rb * 0.4, h * 0.035, h * 0.02), L(rb * 1.0, 0.02, 0.12)];
    for (let i = 0; i < n; i++) this.shade.push(0.86 + r() * 0.22);
  }

  begin() {
    this.used = 0;
  }

  put(m: Member) {
    if (this.used >= this.n) return;
    const i = this.used++;
    const h = this.h;
    const k = m.scale ?? 1;
    const run = m.run !== undefined;
    const marching = m.march !== undefined;
    const ph = ((m.run ?? m.march ?? 0) as number) * Math.PI * 2;
    const bob = run ? Math.abs(Math.sin(ph)) * h * 0.07 : marching ? Math.abs(Math.sin(ph)) * h * 0.035 : 0;
    const lean = m.lean ?? (run ? 0.28 : 0);
    this.E.set(lean, m.yaw, (run ? Math.sin(ph) * 0.08 : marching ? Math.sin(ph) * 0.05 : 0), 'YXZ');
    this.Q.setFromEuler(this.E);
    this.M.compose(this.P.set(m.x, (m.y ?? 0) + bob, m.z), this.Q, this.S.setScalar(k));
    const sh = this.shade[i];
    const col = new THREE.Color(sh, sh, sh);
    PARTS.forEach((name, j) => {
      const im = this.meshes[name];
      const idx = name === 'eye' || name === 'foot' ? i * 2 + (j === 5 || j === 7 ? 1 : 0) : i;
      this.T.copy(this.M).multiply(this.local[j]);
      if (name === 'foot' && (run || marching)) {
        // feet swing forward and back with the step, the body above them
        const s = j === 6 ? 1 : -1;
        this.T.multiply(new THREE.Matrix4().makeTranslation(0, Math.max(0, Math.sin(ph * 1 + (s > 0 ? 0 : Math.PI))) * h * 0.06, Math.sin(ph + (s > 0 ? 0 : Math.PI)) * h * (run ? 0.16 : 0.1)));
      }
      if (name === 'pike') {
        if (m.pike === false) this.T.multiply(new THREE.Matrix4().makeScale(0, 0, 0));
        else if (run) this.T.multiply(new THREE.Matrix4().makeRotationX(0.9)); // carried forward at a run
      }
      im.setMatrixAt(idx, this.T);
      if (name === 'body' || name === 'head' || name === 'foot') im.setColorAt(idx, col);
    });
  }

  end() {
    const u = this.used;
    for (const [name, im] of Object.entries(this.meshes)) {
      im.count = name === 'eye' || name === 'foot' ? u * 2 : u;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }
}
