// Emus: flat cartoon birds drawn on a canvas in the cast's style (thick ink, a big round eye, stick legs), stood in the
// world as billboards like Actor. A flock shares a handful of pre-drawn frames (a run cycle, standing, pecking, a
// surprised look), so dozens of birds cost a few textures, not one canvas each.
import * as THREE from 'three';
import { rng } from './util';

const INK = '#141016';
const CW = 512;
const CH = 640;
const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export type EmuPose = 'run' | 'stand' | 'peck' | 'alarm' | 'smug';
const RUN_FRAMES = 8;

/** The bird's frames, drawn once: run 0..7, then stand, peck, alarm, smug. All face right; a billboard flips for left. */
function drawFrames(body: string, neck: string): THREE.CanvasTexture[] {
  const out: THREE.CanvasTexture[] = [];
  const R = rng(5);
  // feather texture, shared by every frame: short dark strokes over the body colour
  const strokes = Array.from({ length: 70 }, () => [R(), R(), R() * 0.6 - 0.3]);
  const frame = (pose: EmuPose, phase: number) => {
    const cv = document.createElement('canvas');
    cv.width = CW;
    cv.height = CH;
    const c = cv.getContext('2d')!;
    c.lineJoin = c.lineCap = 'round';
    const run = pose === 'run';
    const bob = run ? Math.sin(phase * Math.PI * 4) * 10 : 0;
    const lean = run ? 0.28 : pose === 'peck' ? 0.1 : 0;
    // body centre, a fat egg leaning forward
    const bx = 230;
    const by = 330 + bob;
    // ---- legs (behind the body): long and thin, knees bending back like a real bird's
    const leg = (a: number, dark: boolean) => {
      const hipX = bx + 10;
      const hipY = by + 70;
      const swing = run ? Math.sin(a) : 0;
      const lift = run ? Math.max(0, Math.cos(a)) : 0;
      const footX = hipX + swing * 95 + (run ? 10 : 0);
      const footY = 600 - lift * 60;
      const kneeX = (hipX + footX) / 2 - 30 - lift * 15;
      const kneeY = (hipY + footY) / 2 - 10;
      c.strokeStyle = INK;
      c.lineWidth = 30;
      c.beginPath();
      c.moveTo(hipX, hipY);
      c.lineTo(kneeX, kneeY);
      c.lineTo(footX, footY);
      c.stroke();
      c.strokeStyle = dark ? '#6a5a4a' : '#8a7660';
      c.lineWidth = 15;
      c.stroke();
      // three toes
      c.strokeStyle = INK;
      c.lineWidth = 12;
      for (const d of [-24, 0, 26]) {
        c.beginPath();
        c.moveTo(footX, footY);
        c.lineTo(footX + d + 18, footY + 8);
        c.stroke();
      }
    };
    const a = phase * Math.PI * 2;
    leg(a + Math.PI, true);
    leg(a, false);
    // ---- the body
    c.save();
    c.translate(bx, by);
    c.rotate(-lean * 0.4);
    c.beginPath();
    c.ellipse(0, 0, 150, 105, -0.15, 0, Math.PI * 2);
    c.fillStyle = body;
    c.fill();
    c.save();
    c.clip();
    c.strokeStyle = 'rgba(40,28,20,0.35)';
    c.lineWidth = 7;
    for (const [u, v, r] of strokes) {
      const x = -150 + u * 300;
      const y = -100 + v * 200;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x - 26, y + 22 + r * 20);
      c.stroke();
    }
    // a shaggy tail fringe
    c.restore();
    c.strokeStyle = INK;
    c.lineWidth = 14;
    c.beginPath();
    c.ellipse(0, 0, 150, 105, -0.15, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = body;
    c.beginPath();
    for (let i = 0; i < 5; i++) {
      const x = -150 + i * 8;
      const y = -30 + i * 22;
      c.moveTo(x, y);
      c.lineTo(x - 40, y + 10);
      c.lineTo(x - 4, y + 18);
    }
    c.fill();
    c.stroke();
    c.restore();
    // ---- the neck and head: a long blue-grey S, the head small and round
    let hx = bx + 120;
    let hy = by - 230;
    if (pose === 'run') {
      hx = bx + 175;
      hy = by - 175 + bob * 0.5;
    }
    if (pose === 'peck') {
      hx = bx + 200;
      hy = 520;
    }
    if (pose === 'alarm') {
      hx = bx + 95;
      hy = by - 270;
    }
    const nx0 = bx + 95;
    const ny0 = by - 40;
    const cx1 = pose === 'peck' ? nx0 + 110 : nx0 - 10;
    const cy1 = pose === 'peck' ? ny0 + 20 : (ny0 + hy) / 2;
    c.strokeStyle = INK;
    c.lineWidth = 64;
    c.beginPath();
    c.moveTo(nx0, ny0);
    c.quadraticCurveTo(cx1, cy1, hx, hy);
    c.stroke();
    c.strokeStyle = neck;
    c.lineWidth = 40;
    c.stroke();
    // head
    c.beginPath();
    c.arc(hx, hy, 46, 0, Math.PI * 2);
    c.fillStyle = neck;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 12;
    c.stroke();
    // beak: a short dark wedge, pointing ahead (down when pecking)
    const bd = pose === 'peck' ? Math.PI / 2.4 : pose === 'smug' ? -0.2 : 0.1;
    c.save();
    c.translate(hx, hy);
    c.rotate(bd);
    c.beginPath();
    c.moveTo(36, -14);
    c.lineTo(92, 2);
    c.lineTo(36, 16);
    c.closePath();
    c.fillStyle = '#3a3036';
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 9;
    c.stroke();
    c.restore();
    // the eye: big and white with a pupil, the cast's way; half-lidded when smug
    const ex = hx + 10;
    const ey = hy - 8;
    const er = pose === 'alarm' ? 24 : 19;
    c.beginPath();
    c.arc(ex, ey, er, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.lineWidth = 7;
    c.strokeStyle = INK;
    c.stroke();
    c.fillStyle = INK;
    c.beginPath();
    c.arc(ex + 5, ey + (pose === 'peck' ? 6 : 0), pose === 'alarm' ? 7 : 9, 0, Math.PI * 2);
    c.fill();
    if (pose === 'smug') {
      c.fillStyle = neck;
      c.fillRect(ex - er - 2, ey - er - 2, er * 2 + 4, er + 4);
      c.beginPath();
      c.moveTo(ex - er, ey + 1);
      c.lineTo(ex + er, ey - 3);
      c.lineWidth = 7;
      c.stroke();
    }
    if (pose === 'alarm') {
      // the cartoon stress lines
      c.lineWidth = 9;
      for (const [dx, dy] of [[-60, -60], [0, -80], [60, -60]]) {
        c.beginPath();
        c.moveTo(hx + dx * 0.9, hy + dy * 0.9);
        c.lineTo(hx + dx * 1.35, hy + dy * 1.35);
        c.stroke();
      }
    }
    // a little head fluff
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(hx - 20, hy - 42);
    c.lineTo(hx - 30, hy - 66);
    c.moveTo(hx - 2, hy - 45);
    c.lineTo(hx - 4, hy - 72);
    c.stroke();
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };
  for (let i = 0; i < RUN_FRAMES; i++) out.push(frame('run', i / RUN_FRAMES));
  for (const p of ['stand', 'peck', 'alarm', 'smug'] as EmuPose[]) out.push(frame(p, 0));
  return out;
}

function frameIndex(pose: EmuPose, phase: number) {
  if (pose === 'run') return (((Math.floor(phase * RUN_FRAMES) % RUN_FRAMES) + RUN_FRAMES) % RUN_FRAMES);
  return RUN_FRAMES + ['stand', 'peck', 'alarm', 'smug'].indexOf(pose);
}

export interface EmuState { x: number; z: number; y?: number; pose: EmuPose; phase?: number; left?: boolean; scale?: number }

/** A flock of up to `n` emus sharing one set of frames. Each frame, call begin(), put() each bird, end(). */
export class EmuFlock {
  readonly group = new THREE.Group();
  private meshes: THREE.Mesh[] = [];
  private mats: THREE.ShaderMaterial[] = [];
  private used = 0;
  private frames: THREE.CanvasTexture[];
  readonly height: number;
  readonly tints: THREE.Color[] = [];

  constructor(n: number, height = 1.8) {
    this.frames = drawFrames('#7a6248', '#8a9ab0');
    this.height = height;
    const w = height * (CW / CH);
    const geo = new THREE.PlaneGeometry(w, height);
    geo.translate(0, height / 2 - height * (40 / CH), 0); // the feet sit 40 px above the canvas's bottom
    const normalMatFor = (m: THREE.ShaderMaterial) =>
      new THREE.ShaderMaterial({
        uniforms: { map: m.uniforms.map },
        vertexShader: vert,
        fragmentShader: /* glsl */ `uniform sampler2D map; varying vec2 vUv; void main(){ if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0); }`,
        side: THREE.DoubleSide,
      });
    for (let i = 0; i < n; i++) {
      const tint = new THREE.Color(1, 1, 1);
      this.tints.push(tint);
      const m = new THREE.ShaderMaterial({
        uniforms: { map: { value: this.frames[0] }, uTint: { value: tint }, uFlip: { value: 0 } },
        vertexShader: /* glsl */ `uniform float uFlip; varying vec2 vUv; void main(){ vUv = vec2(uFlip > 0.5 ? 1.0 - uv.x : uv.x, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `uniform sampler2D map; uniform vec3 uTint; varying vec2 vUv;
          void main(){ vec4 c = texture2D(map, vUv); if (c.a < 0.5) discard; gl_FragColor = vec4(c.rgb * uTint, 1.0); }`,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, m);
      mesh.userData.normalMaterial = normalMatFor(m);
      mesh.castShadow = true;
      mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.5 });
      mesh.visible = false;
      this.mats.push(m);
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
  }

  begin() {
    this.used = 0;
  }

  put(s: EmuState, camera: THREE.Camera, tint: [number, number, number]) {
    if (this.used >= this.meshes.length) return;
    const i = this.used++;
    const m = this.meshes[i];
    const mat = this.mats[i];
    const tex = this.frames[frameIndex(s.pose, s.phase ?? 0)];
    mat.uniforms.map.value = tex;
    (m.customDepthMaterial as THREE.MeshDepthMaterial).map = tex;
    mat.uniforms.uFlip.value = s.left ? 1 : 0;
    (mat.uniforms.uTint.value as THREE.Color).setRGB(...tint);
    m.position.set(s.x, s.y ?? 0, s.z);
    const c = camera.position;
    m.rotation.set(0, Math.atan2(c.x - s.x, c.z - s.z), 0);
    m.scale.setScalar(s.scale ?? 1);
    m.visible = true;
  }

  end() {
    for (let i = this.used; i < this.meshes.length; i++) {
      this.meshes[i].visible = false;
      this.meshes[i].position.set(0, -500, 0);
    }
  }
}
