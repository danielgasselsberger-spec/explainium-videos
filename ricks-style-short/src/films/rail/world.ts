// The Rail film's sets: an English line through green fields in summer (hedgerows, telegraph poles, a cottage or
// two), one long track whose rails are 1 m instanced pieces, so a shot can open or close the gaps, crack the joints,
// pour a thermite weld into one joint and bend a stretch sideways in a sun kink without rebuilding anything; a knitted
// train (wool-textured, like the yarn people); a big thermometer by the line; Goldschmidt's laboratory (1895).
// Units are metres, y is up; the track runs along x at z = 0.
import * as THREE from 'three';
import { boxUVs, canvasTexture, paint, planeUVs } from '../../engine/paint';
import { woolTex } from '../../engine/yarn';
import { rng } from '../../engine/util';

const R = rng(1895);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- the places
export const X0 = -160; // the track's start
export const X1 = 360; // its end
export const JOINT = 6; // a joint every 6 m (shortened from the real 18 to 20 m, so a frame shows several)
export const GAUGE = 1.435;
export const RAIL_H = 0.16; // the rail's top above the sleepers' top
export const TRACK_Y = 0.32; // the sleepers' top (on the ballast)
export const RAIL_TOP = TRACK_Y + RAIL_H;
export const POUR_X = 30; // the joint the thermite is poured into
export const KINK_X = 123; // where the sun kink bends the track
export const THERMO = V(57, 0, 2.6); // the thermometer by the line
export const GANG_X = 88; // where the gang fixes joints
export const LAB = V(0, 0, -220); // Goldschmidt's laboratory: the room's floor centre
export const BENCH = LAB.clone().add(V(0, 0, -1.6));
export const SUN_DIR = V(-0.35, 0.7, 0.62).normalize();
export const HOT_DIR = V(-0.2, 0.9, 0.38).normalize();
export const DUSK_DIR = V(-0.85, 0.16, -0.5).normalize();
export const MOON_SKY = V(0.3, 0.4, 0.86).normalize();

export function mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  o.receiveShadow = true;
  parent.add(o);
  return o;
}
export function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], parent: THREE.Object3D, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  boxUVs(g, w, h, d, R);
  return mesh(g, m, parent, x, y, z);
}
export const flat = (color: string, rough = 0.85, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
export const wool = (c: string, seed: number) => new THREE.MeshStandardMaterial({ map: woolTex(c, seed), roughness: 1 });
export const WOOD = paint('wood', { base: '#6a4a32' });
export const ROOF = paint('tiles', { base: '#6a5a5a', rotate: true });
export const BRICK = paint('brick', { base: '#9a5442', grime: 0.3 });
export const PLASTER = [paint('plaster', { base: '#efe6d2' }), paint('plaster', { base: '#e8d8b4', seed: 2 })];
export const DARK = flat('#2a1e1a', 1);

export function roof(w: number, d: number, rise: number, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, yaw = 0) {
  const s = new THREE.Shape([new THREE.Vector2(-d / 2 - 0.3, 0), new THREE.Vector2(d / 2 + 0.3, 0), new THREE.Vector2(0, rise)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: w + 0.5, bevelEnabled: false });
  g.translate(0, 0, -(w + 0.5) / 2);
  g.rotateY(Math.PI / 2);
  const o = mesh(g, m, parent, x, y, z);
  o.rotation.y = yaw;
  return o;
}
export function cottage(parent: THREE.Object3D, x: number, z: number, yaw: number) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  parent.add(g);
  box(7, 4.5, 5, R() < 0.5 ? BRICK : PLASTER[0], g, 0, 2.25, 0);
  roof(7, 5, 2.2, ROOF, g, 0, 4.5, 0);
  box(0.9, 1.9, 0.08, DARK, g, -1.6, 0.95, 2.52);
  for (const sx of [0.4, 2.2]) box(0.8, 0.9, 0.08, flat('#3a3a4a', 0.3), g, sx, 1.4, 2.52);
  for (const sx of [-1.6, 0.4, 2.2]) box(0.8, 0.8, 0.08, flat('#3a3a4a', 0.3), g, sx, 3.4, 2.52);
  box(0.7, 1.4, 0.7, BRICK, g, 2.6, 5.6, 0);
}

/** the thermometer's scale: -10 to 50 °C, a red mark at 27 */
function scaleTex() {
  return canvasTexture(256, 1024, (c) => {
    c.fillStyle = '#f4efe2';
    c.fillRect(0, 0, 256, 1024);
    c.fillStyle = '#1a1418';
    c.textAlign = 'right';
    c.font = 'bold 44px sans-serif';
    for (let d = -10; d <= 50; d += 2) {
      const y = 960 - ((d + 10) / 60) * 880;
      const big = d % 10 === 0;
      c.fillRect(big ? 150 : 175, y - 2, big ? 90 : 60, 4);
      if (big) c.fillText(String(d), 140, y + 15);
    }
    const y27 = 960 - (37 / 60) * 880;
    c.fillStyle = '#c8423a';
    c.fillRect(100, y27 - 4, 150, 8);
    c.font = 'bold 50px sans-serif';
    c.fillText('27', 92, y27 + 18);
    c.font = 'bold 56px sans-serif';
    c.textAlign = 'center';
    c.fillStyle = '#1a1418';
    c.fillText('°C', 128, 1010);
  });
}
/** ballast: grey and brown chippings, one tile a metre */
function gravelTex() {
  const r = rng(31);
  const t = canvasTexture(512, 512, (c) => {
    c.fillStyle = '#7a746c';
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5000; i++) {
      const v = 90 + Math.floor(r() * 90);
      const b = r() < 0.25 ? 20 : 0;
      c.fillStyle = `rgb(${v + b},${v + b * 0.6},${v - 4})`;
      const x = r() * 512;
      const y = r() * 512;
      const w = 4 + r() * 9;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + w, y + r() * 4);
      c.lineTo(x + w * 0.7, y + w * 0.8);
      c.lineTo(x - r() * 3, y + w * 0.6);
      c.fill();
    }
  }, [1, 1]);
  return t;
}
/** jar labels in the lab */
export function labelTex(text: string, bg: string) {
  return canvasTexture(256, 160, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, 256, 160);
    c.strokeStyle = '#2a2018';
    c.lineWidth = 6;
    c.strokeRect(8, 8, 240, 144);
    c.fillStyle = '#2a2018';
    c.font = 'bold 56px serif';
    c.textAlign = 'center';
    c.fillText(text, 128, 100);
  });
}

// ---------------------------------------------------------------- the track
/** The track's state in a frame: what each shot asks of it. */
export interface TrackState {
  gap: number; // the gap at each joint, metres (0 = welded everywhere)
  kink: number; // the sun kink's sideways bend at KINK_X, metres
  weld: number; // the pour joint: 0 open, 0..1 filling with liquid iron, 1 welded (glow cools off with `glow`)
  glow: number; // the poured iron's glow, 0..1
  cracks: boolean; // cracked rail ends near the gang
  force: number; // a hot glow running inside the rails (the locked-in force), 0..1
}
export const TRACK_DEFAULT: TrackState = { gap: 0.06, kink: 0, weld: 0, glow: 0, cracks: false, force: 0 };

/** the sideways offset of the track's centre line at x (the sun kink) */
export function kinkZ(x: number, a: number) {
  if (!a) return 0;
  const g = (u: number, w: number) => Math.exp(-(u * u) / (w * w));
  const u = x - KINK_X;
  return a * (g(u, 3.2) - 0.42 * g(u - 6, 2.6) - 0.42 * g(u + 6, 2.6));
}

export class Track {
  rails: THREE.InstancedMesh;
  sleepers: THREE.InstancedMesh;
  plates: THREE.InstancedMesh;
  railMat: THREE.MeshStandardMaterial;
  pool: THREE.Mesh;
  poolMat: THREE.MeshStandardMaterial;
  cracks: THREE.Mesh[] = [];
  private n: number;
  private ns: number;
  private M = new THREE.Matrix4();
  private Q = new THREE.Quaternion();
  private E = new THREE.Euler();
  private S = new THREE.Vector3();
  private P = new THREE.Vector3();

  constructor(root: THREE.Object3D) {
    this.n = X1 - X0;
    this.railMat = new THREE.MeshStandardMaterial({ color: '#9a948e', roughness: 0.32, metalness: 0.6, emissive: '#ff5a1a', emissiveIntensity: 0 });
    // a rail piece: head, web and foot in one profile, 1 m long, along x
    const sh = new THREE.Shape();
    const p = [[-0.07, 0], [0.07, 0], [0.07, 0.015], [0.012, 0.03], [0.012, 0.12], [0.034, 0.128], [0.034, 0.16], [-0.034, 0.16], [-0.034, 0.128], [-0.012, 0.12], [-0.012, 0.03], [-0.07, 0.015]];
    sh.moveTo(p[0][0], p[0][1]);
    for (const q of p.slice(1)) sh.lineTo(q[0], q[1]);
    const rg = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false });
    rg.translate(0, 0, -0.5);
    rg.rotateY(Math.PI / 2); // length along x
    this.rails = new THREE.InstancedMesh(rg, this.railMat, this.n * 2);
    this.rails.castShadow = this.rails.receiveShadow = true;
    this.rails.frustumCulled = false;
    root.add(this.rails);
    const slG = new THREE.BoxGeometry(0.24, 0.16, 2.5);
    boxUVs(slG, 0.24, 0.16, 2.5, R);
    this.ns = Math.floor((X1 - X0) / 0.65);
    this.sleepers = new THREE.InstancedMesh(slG, paint('wood', { base: '#5a4434', seed: 4 }), this.ns);
    this.sleepers.castShadow = this.sleepers.receiveShadow = true;
    this.sleepers.frustumCulled = false;
    root.add(this.sleepers);
    // fishplates: the bolted bars that hold two rail ends together at a joint
    this.plates = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.08, 0.025), flat('#4a4440', 0.5, 0.6), Math.ceil(this.n / JOINT) * 4);
    this.plates.castShadow = true;
    this.plates.frustumCulled = false;
    root.add(this.plates);
    // the poured weld at POUR_X: a lump round the joint on both rails
    this.poolMat = new THREE.MeshStandardMaterial({ color: '#6a6058', roughness: 0.6, metalness: 0.5, emissive: '#ff7a2a', emissiveIntensity: 0 });
    this.pool = new THREE.Group() as unknown as THREE.Mesh;
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.16, 0.2, 0.11), this.poolMat, this.pool as unknown as THREE.Object3D, 0, TRACK_Y + 0.08, (s * GAUGE) / 2);
    (this.pool as unknown as THREE.Object3D).position.x = POUR_X;
    root.add(this.pool as unknown as THREE.Object3D);
    // cracks at the rail ends near the gang: dark jagged slivers on the rail's side
    const crackM = flat('#1a1418', 1);
    for (let j = 0; j < 6; j++) {
      const x = GANG_X - 12 + j * JOINT;
      for (const s of [-1, 1]) {
        const c = mesh(new THREE.PlaneGeometry(0.26, 0.09), crackM, root, x - 0.16, TRACK_Y + 0.08, (s * GAUGE) / 2 + s * 0.036, false);
        c.rotation.y = s > 0 ? 0 : Math.PI;
        c.rotation.z = 0.5 * (j % 2 ? 1 : -1);
        c.scale.y = 0.4;
        c.visible = false;
        this.cracks.push(c);
      }
    }
    this.set(TRACK_DEFAULT);
  }

  /** lay the track for this frame */
  set(st: TrackState) {
    let k = 0;
    let kp = 0;
    for (let i = 0; i < this.n; i++) {
      const x0 = X0 + i;
      const endJoint = (x0 + 1) % JOINT === 0;
      const isPour = x0 + 1 === POUR_X;
      const gap = endJoint ? (isPour ? st.gap * (1 - Math.min(1, st.weld)) : st.gap) : 0;
      const len = 1 - gap;
      const xm = x0 + len / 2;
      const z0 = kinkZ(x0, st.kink);
      const z1 = kinkZ(x0 + len, st.kink);
      const yaw = -Math.atan2(z1 - z0, len);
      for (const s of [-1, 1]) {
        this.Q.setFromEuler(this.E.set(0, yaw, 0));
        this.M.compose(this.P.set(xm, TRACK_Y, (z0 + z1) / 2 + (s * GAUGE) / 2), this.Q, this.S.set(len, 1, 1));
        this.rails.setMatrixAt(k++, this.M);
      }
      if (endJoint && x0 + 1 < X1) {
        const shown = st.gap > 0.001 && !(isPour && st.weld > 0.5);
        for (const s of [-1, 1])
          for (const side of [-1, 1]) {
            this.M.compose(this.P.set(x0 + 1, TRACK_Y + 0.07, z1 + (s * GAUGE) / 2 + side * 0.026), this.Q.identity(), this.S.setScalar(shown ? 1 : 0));
            this.plates.setMatrixAt(kp++, this.M);
          }
      }
    }
    this.rails.count = k;
    this.plates.count = kp;
    this.rails.instanceMatrix.needsUpdate = true;
    this.plates.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.ns; i++) {
      const x = X0 + 0.3 + i * 0.65;
      const z = kinkZ(x, st.kink);
      this.Q.setFromEuler(this.E.set(0, -Math.atan(kinkSlope(x, st.kink)), 0));
      this.M.compose(this.P.set(x, TRACK_Y - 0.08, z), this.Q, this.S.set(1, 1, 1));
      this.sleepers.setMatrixAt(i, this.M);
    }
    this.sleepers.instanceMatrix.needsUpdate = true;
    const pool = this.pool as unknown as THREE.Object3D;
    pool.visible = st.weld > 0.01;
    pool.scale.set(1, Math.min(1, st.weld * 1.4), 1);
    this.poolMat.emissiveIntensity = 3 * st.glow;
    this.railMat.emissiveIntensity = 0.14 * st.force;
    for (const c of this.cracks) c.visible = st.cracks;
  }
}
function kinkSlope(x: number, a: number) {
  return (kinkZ(x + 0.05, a) - kinkZ(x - 0.05, a)) / 0.1;
}

// ---------------------------------------------------------------- the knitted train
export interface Train {
  group: THREE.Group;
  cars: THREE.Group[]; // loco first
  wheels: THREE.Object3D[][]; // per car
  axles: number[][]; // per car: axle x offsets
  lengths: number[];
  smoke: THREE.Mesh[];
}
export function makeTrain(root: THREE.Object3D): Train {
  const group = new THREE.Group();
  root.add(group);
  const red = wool('#c8423a', 71);
  const green = wool('#3f7a5a', 72);
  const cream = wool('#efe2c2', 73);
  const black = wool('#3a3438', 74);
  const brass = flat('#d8b04a', 0.3, 0.6);
  const cars: THREE.Group[] = [];
  const wheels: THREE.Object3D[][] = [];
  const axles: number[][] = [];
  const lengths: number[] = [];
  const wheelG = new THREE.CylinderGeometry(1, 1, 0.1, 20).rotateX(Math.PI / 2);
  const addWheels = (car: THREE.Group, xs: number[], r: number) => {
    const ws: THREE.Object3D[] = [];
    for (const x of xs)
      for (const s of [-1, 1]) {
        const w = mesh(wheelG, black, car, x, r, (s * GAUGE) / 2 + s * 0.04);
        w.scale.set(r, r, 1);
        const hub = mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.3, 0.12, 10).rotateX(Math.PI / 2), brass, w, 0, 0, s * 0.02);
        hub.scale.set(1 / r, 1 / r, 1);
        const spoke = box(r * 1.6, 0.06, 0.04, brass, w, 0, 0, s * 0.06);
        spoke.scale.set(1 / r, 1 / r, 1);
        ws.push(w);
      }
    wheels.push(ws);
    axles.push(xs);
  };
  // the locomotive: a red wool boiler, a black smokebox and chimney, a brass dome, a cream cab
  {
    const c = new THREE.Group();
    group.add(c);
    cars.push(c);
    lengths.push(6.2);
    const boiler = mesh(new THREE.CylinderGeometry(0.62, 0.62, 3.6, 24).rotateZ(Math.PI / 2), red, c, 0.9, 1.45, 0);
    boiler.castShadow = true;
    mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.5, 24).rotateZ(Math.PI / 2), black, c, 2.85, 1.45, 0);
    mesh(new THREE.CircleGeometry(0.6, 24).rotateY(Math.PI / 2), black, c, 3.11, 1.45, 0);
    mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.8, 14), black, c, 2.7, 2.3, 0);
    mesh(new THREE.CylinderGeometry(0.27, 0.2, 0.14, 14), black, c, 2.7, 2.72, 0);
    mesh(new THREE.SphereGeometry(0.3, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), brass, c, 1.1, 2.0, 0);
    box(1.7, 1.9, 2.3, cream, c, -1.7, 1.95, 0);
    box(1.9, 0.12, 2.5, black, c, -1.7, 2.95, 0);
    for (const s of [-1, 1]) box(0.7, 0.6, 0.05, flat('#2a2430', 0.3), c, -1.6, 2.3, s * 1.16);
    box(5.6, 0.35, 2.2, black, c, 0.4, 0.82, 0); // the frame
    box(0.2, 0.4, 2.4, red, c, 3.25, 0.85, 0); // buffer beam
    for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 10).rotateZ(Math.PI / 2), black, c, 3.45, 0.9, s * 0.8);
    mesh(new THREE.CircleGeometry(0.16, 16).rotateY(Math.PI / 2), flat('#fff4d0', 0.3), c, 3.12, 2.05, 0.35);
    addWheels(c, [-1.1, 0.4, 1.9], 0.55);
    // coupling rods
    for (const s of [-1, 1]) box(3.1, 0.06, 0.04, brass, c, 0.4, 0.55, s * (GAUGE / 2 + 0.12));
  }
  // two coaches: green wool, cream windows band, a black roof
  for (let i = 0; i < 2; i++) {
    const c = new THREE.Group();
    group.add(c);
    cars.push(c);
    lengths.push(7.4);
    box(7.0, 1.8, 2.5, green, c, 0, 1.85, 0);
    box(7.02, 0.5, 2.52, cream, c, 0, 2.2, 0);
    for (let k = 0; k < 5; k++) for (const s of [-1, 1]) box(0.8, 0.42, 0.04, flat('#2a2430', 0.3), c, -2.6 + k * 1.3, 2.2, s * 1.27);
    const rf = mesh(new THREE.CylinderGeometry(1.4, 1.4, 7.1, 20, 1, false, -0.7, 1.4).rotateZ(Math.PI / 2), black, c, 0, 1.75, 0);
    rf.rotation.x = 0;
    box(7.0, 0.3, 2.2, black, c, 0, 0.82, 0);
    addWheels(c, [-2.6, -1.8, 1.8, 2.6], 0.42);
  }
  // puffs of smoke: wool balls above the chimney
  const smoke: THREE.Mesh[] = [];
  const sm = wool('#e8e4ea', 75);
  for (let i = 0; i < 6; i++) {
    const s = mesh(new THREE.SphereGeometry(0.35, 12, 10), sm, root, 0, -50, 0, false);
    smoke.push(s);
  }
  return { group, cars, wheels, axles, lengths, smoke };
}

// ---------------------------------------------------------------- the world
export interface World {
  track: Track;
  train: Train;
  mercury: THREE.Mesh; // the thermometer's red column (scale.y = level)
  crucible: THREE.Group; // the pour's crucible on its tripod (moved to the joint)
  stream: THREE.Mesh;
  sparks: THREE.InstancedMesh;
  fireLight: THREE.PointLight;
  labGlow: THREE.Mesh;
  labLight: THREE.PointLight;
  hammer: THREE.Group;
}

export function buildWorld(scene: THREE.Scene): World {
  const root = new THREE.Group();
  scene.add(root);
  const gg = new THREE.PlaneGeometry(1400, 1400);
  gg.rotateX(-Math.PI / 2);
  mesh(gg, paint('grass', { base: '#5e7a3e' }), root, 0, 0, 0, false);
  // the ballast: a long trapezoid of grey stones under the sleepers
  {
    const s = new THREE.Shape([new THREE.Vector2(-2.3, 0), new THREE.Vector2(2.3, 0), new THREE.Vector2(1.6, TRACK_Y - 0.12), new THREE.Vector2(-1.6, TRACK_Y - 0.12)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: X1 - X0, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(X0, 0, 0);
    // UVs in metres on the stones
    const uv = g.attributes.uv;
    const pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i) + pos.getY(i));
    mesh(g, new THREE.MeshStandardMaterial({ map: gravelTex(), roughness: 1 }), root, 0, 0, 0, false);
  }
  const track = new Track(root);
  const train = makeTrain(root);

  const R2 = rng(77);
  const Mx = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  // telegraph poles along the line, wires between them
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.11, 7, 7).translate(0, 3.5, 0), flat('#5a4434'), 60);
  const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 1.2), flat('#5a4434'), 60);
  let np = 0;
  for (let x = X0 + 10; x < X1 && np < 60; x += 40) {
    poles.setMatrixAt(np, Mx.makeTranslation(x, 0, -4.2));
    arms.setMatrixAt(np++, Mx.makeTranslation(x, 6.6, -4.2));
  }
  poles.count = arms.count = np;
  for (const m of [poles, arms]) {
    m.castShadow = true;
    root.add(m);
  }
  for (const dz of [-0.45, 0.45]) mesh(new THREE.CylinderGeometry(0.008, 0.008, X1 - X0, 4).rotateZ(Math.PI / 2), flat('#2a2a2a'), root, (X0 + X1) / 2, 6.5, -4.2 + dz, false);
  // hedgerows: long dark green rows dividing the fields, and round trees in them
  const hedges = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), 2200);
  let nh = 0;
  const greens = ['#3e5a2e', '#4a6a34', '#365028', '#557a3a'];
  const row = (x0: number, z0: number, x1: number, z1: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0);
    for (let d = 0; d < L && nh < 2200; d += 1.6) {
      const u = d / L;
      const s = 0.9 + R2() * 0.6;
      hedges.setMatrixAt(nh, Mx.compose(V(x0 + (x1 - x0) * u, 0.6, z0 + (z1 - z0) * u), q, V(s, s * 0.9, s)));
      hedges.setColorAt(nh++, col.set(greens[Math.floor(R2() * 4)]));
    }
  };
  for (let x = X0; x < X1; x += 55 + R2() * 25) {
    row(x, 8, x + (R2() - 0.5) * 20, 160);
    row(x + 10, -9, x + (R2() - 0.5) * 20, -170);
  }
  row(X0, 8, X1, 9);
  row(X0, -9, X1, -10);
  row(X0, 70, X1, 75);
  row(X0, -80, X1, -70);
  hedges.count = nh;
  hedges.castShadow = hedges.receiveShadow = true;
  root.add(hedges);
  const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), 600);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 1, 6).translate(0, 0.5, 0), flat('#5a4232'), 120);
  let nt = 0;
  let nk = 0;
  for (let i = 0; i < 120; i++) {
    const x = X0 + R2() * (X1 - X0);
    const z = (R2() < 0.5 ? -1 : 1) * (12 + R2() * 120);
    if (Math.abs(x - THERMO.x) < 8 && Math.abs(z) < 14) continue;
    const h = 3 + R2() * 3;
    trunks.setMatrixAt(nk++, Mx.compose(V(x, 0, z), q, V(1, h, 1)));
    for (let k = 0; k < 5; k++) {
      const s = 1.4 + R2() * 1.4;
      trees.setMatrixAt(nt, Mx.compose(V(x + (R2() - 0.5) * 3, h + 0.8 + R2() * 2, z + (R2() - 0.5) * 3), q.setFromEuler(new THREE.Euler(R2(), R2() * 6, R2())), V(s, s * 0.85, s)));
      trees.setColorAt(nt++, col.set(greens[Math.floor(R2() * 4)]).multiplyScalar(0.9 + R2() * 0.25));
    }
    q.identity();
  }
  trees.count = nt;
  trunks.count = nk;
  for (const m of [trees, trunks]) {
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  // fields: patches of wheat and pasture between the hedges, far hills
  const patches = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.05, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), 120);
  let nf = 0;
  const pc = ['#c8a84a', '#6e8a44', '#a89a4a', '#7a9a4a'];
  for (let i = 0; i < 120; i++) {
    const x = X0 + R2() * (X1 - X0);
    const dz = 20 + R2() * 30;
    const z = (R2() < 0.5 ? -1 : 1) * (12 + dz / 2 + R2() * 130);
    patches.setMatrixAt(nf, Mx.compose(V(x, 0.025, z), q, V(30 + R2() * 30, 1, dz)));
    patches.setColorAt(nf++, col.set(pc[Math.floor(R2() * 4)]));
  }
  patches.count = nf;
  patches.receiveShadow = true;
  root.add(patches);
  const hillM = paint('grass', { base: '#6a8a48', seed: 5 });
  for (let i = 0; i < 24; i++) {
    const x = X0 + R2() * (X1 - X0 + 200) - 100;
    const z = (R2() < 0.6 ? -1 : 1) * (180 + R2() * 160);
    const r = 60 + R2() * 70;
    mesh(new THREE.SphereGeometry(1, 28, 14), hillM, root, x, 0, z, false).scale.set(r, r * (0.12 + R2() * 0.12), r * 0.8);
  }
  cottage(root, 20, 22, 0.2);
  cottage(root, 105, -24, Math.PI - 0.15);
  cottage(root, 160, 30, -0.3);
  // tufts of grass along the line
  const tuftG = new THREE.ConeGeometry(0.012, 0.11, 3).translate(0, 0.055, 0);
  const tufts = new THREE.InstancedMesh(tuftG, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), 30000);
  let nu = 0;
  for (let i = 0; i < 30000; i++) {
    const x = -30 + R2() * 190;
    const z = (R2() < 0.5 ? -1 : 1) * (2.5 + R2() * 6);
    const s = 0.6 + R2() * 0.9;
    tufts.setMatrixAt(nu, Mx.compose(V(x, 0, z), q.setFromEuler(new THREE.Euler((R2() - 0.5) * 0.5, R2() * 6, 0)), V(s, s, s)));
    tufts.setColorAt(nu++, col.set(greens[Math.floor(R2() * 4)]).lerp(new THREE.Color('#a8a04a'), R2() * 0.4));
  }
  q.identity();
  tufts.count = nu;
  root.add(tufts);

  // the thermometer by the line: a wooden board, a glass tube, a red column
  const T = THERMO;
  box(0.12, 1.0, 0.12, WOOD, root, T.x, 0.5, T.z - 0.08);
  const board = mesh(new THREE.BoxGeometry(0.62, 2.3, 0.08), [WOOD, WOOD, WOOD, WOOD, new THREE.MeshStandardMaterial({ map: scaleTex(), roughness: 0.8 }), WOOD], root, T.x, 2.15, T.z);
  board.castShadow = true;
  mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 12), new THREE.MeshStandardMaterial({ color: '#e8f0f4', roughness: 0.1, transparent: true, opacity: 0.35 }), root, T.x + 0.12, 2.2, T.z + 0.08, false);
  mesh(new THREE.SphereGeometry(0.11, 14, 10), flat('#c8302a', 0.3), root, T.x + 0.12, 1.15, T.z + 0.08);
  const mercury = mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 10).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#d8302a', roughness: 0.3, emissive: '#c8302a', emissiveIntensity: 0.2 }), root, T.x + 0.12, 1.2, T.z + 0.08, false);

  // the thermite pour: a crucible on a tripod over the joint, a stream of liquid iron, sparks, an orange light
  const crucible = new THREE.Group();
  root.add(crucible);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = box(0.05, 1.5, 0.05, flat('#3a3634', 0.5, 0.5), crucible, Math.cos(a) * 0.45, 0.72, Math.sin(a) * 0.45);
    leg.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
  }
  mesh(new THREE.CylinderGeometry(0.26, 0.16, 0.42, 16), flat('#5a4a44', 0.8), crucible, 0, 1.55, 0);
  const fireM = new THREE.MeshStandardMaterial({ color: '#ffd080', emissive: '#ff8a2a', emissiveIntensity: 4, roughness: 1 });
  const stream = mesh(new THREE.CylinderGeometry(0.03, 0.04, 1, 8).translate(0, -0.5, 0), fireM, crucible, 0, 1.33, 0, false);
  const sparks = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 5, 4), fireM, 160);
  sparks.count = 0;
  sparks.frustumCulled = false;
  root.add(sparks);
  const fireLight = new THREE.PointLight('#ff9a4a', 0, 14, 1.4);
  root.add(fireLight);
  crucible.position.set(0, -60, 0);

  // a sledgehammer for the gang's foreman
  const hammer = new THREE.Group();
  box(0.05, 0.9, 0.05, WOOD, hammer, 0, 0.45, 0);
  box(0.24, 0.12, 0.12, flat('#4a4440', 0.5, 0.6), hammer, 0, 0.92, 0);
  hammer.position.set(0, -60, 0);
  root.add(hammer);

  // ------------------------------------------------ Goldschmidt's laboratory, 1895
  {
    const c = LAB;
    const w = 9;
    const d = 7;
    const h = 4.2;
    box(w, 0.2, d, paint('wood', { base: '#5a4232', seed: 6 }), root, c.x, -0.08, c.z);
    const wall = paint('plaster', { base: '#c8b89a', seed: 9 });
    box(w, h, 0.3, wall, root, c.x, h / 2, c.z - d / 2);
    for (const s of [-1, 1]) box(0.3, h, d, wall, root, c.x + (s * w) / 2, h / 2, c.z);
    box(w, 0.3, d, flat('#4a3a30'), root, c.x, h + 0.15, c.z);
    // a tall window behind the bench
    box(1.6, 2.0, 0.1, new THREE.MeshStandardMaterial({ color: '#dfeef4', emissive: '#dfeef4', emissiveIntensity: 1.0 }), root, c.x + 2.4, 2.4, c.z - d / 2 + 0.17);
    const B = BENCH;
    box(3.2, 0.1, 1.0, WOOD, root, B.x, 0.9, B.z);
    box(3.2, 0.85, 0.9, paint('wood', { base: '#4a3424', seed: 7 }), root, B.x, 0.43, B.z);
    // jars of aluminium powder and rust
    for (const [x, text, colr] of [[-1.0, 'Al', '#c8ccd0'], [-0.45, 'RUST', '#a8482a']] as [number, string, string][]) {
      mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.34, 16), new THREE.MeshStandardMaterial({ color: colr, roughness: 0.6 }), root, B.x + x, 1.12, B.z + 0.1);
      const lab = mesh(new THREE.PlaneGeometry(0.22, 0.14), new THREE.MeshStandardMaterial({ map: labelTex(text, '#f0e6d0'), roughness: 0.8 }), root, B.x + x, 1.12, B.z + 0.256, false);
      lab.rotation.y = 0;
    }
    // glassware
    const glass = new THREE.MeshStandardMaterial({ color: '#bfe0e8', roughness: 0.1, transparent: true, opacity: 0.55 });
    for (const [x, r, hh] of [[1.0, 0.09, 0.4], [1.25, 0.12, 0.3], [1.45, 0.06, 0.5]]) mesh(new THREE.CylinderGeometry(r, r * 1.2, hh, 14), glass, root, B.x + x, 0.95 + hh / 2, B.z - 0.2);
    // the crucible on the bench, and its glow when lit
    mesh(new THREE.CylinderGeometry(0.17, 0.11, 0.26, 14), flat('#5a4a44', 0.8), root, B.x + 0.3, 1.08, B.z + 0.05);
  }
  const labGlow = mesh(new THREE.SphereGeometry(0.16, 14, 10), fireM, root, BENCH.x + 0.3, 1.24, BENCH.z + 0.05, false);
  labGlow.visible = false;
  const labLight = new THREE.PointLight('#ff9a4a', 0, 9, 1.3);
  labLight.position.set(BENCH.x + 0.3, 1.6, BENCH.z + 0.4);
  root.add(labLight);
  const lampL = new THREE.PointLight('#ffe0b0', 6, 10, 1.4);
  lampL.position.set(LAB.x - 1, 3.4, LAB.z);
  root.add(lampL);

  return { track, train, mercury, crucible, stream, sparks, fireLight, labGlow, labLight, hammer };
}
