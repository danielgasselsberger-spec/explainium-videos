// The director: turns a timeline into a frame. Builds each scene's set, cast and props once (cached), then for any
// time t poses the actors, moves the props, runs the effects, picks the shot and places the camera.
import * as THREE from 'three';
import type { Action, ActorSpec, Face, PropSpec, TimedScene, Timeline } from '../types';
import { Blocky, faceTex, makeBlocky, pose, setLabel } from './blocky';
import { ACTOR_FX, Fx, makeFx } from './fx';
import { makeProp } from './props';
import { buildSet, lighting, skyTexture } from './sets';
import { backOut, clamp, col, easeIn, easeInOut, easeOut, lerp, noise1, smooth } from './util';

export interface FxCall {
  name: string;
  target?: string;
  at: number; // fraction of the scene
}

export function parseFx(s: string): FxCall {
  const [main, at] = s.split('@');
  const [name, target] = main.split(':');
  return { name: name.trim(), target: target?.trim() || undefined, at: at !== undefined ? Number(at) : 0 };
}

export interface Shot {
  cam: string;
  target?: string;
  t0: number;
  t1: number;
}

/** Split each scene into shots: the cam list if given, else one shot, cut in two when it runs long (a shot about
 * every 2 s keeps these Shorts moving). Cuts land on word starts. */
export function shotsFor(sc: TimedScene): Shot[] {
  const d = sc.t1 - sc.t0;
  const main = sc.speaker ?? sc.actors?.find((a) => !a.hidden)?.who;
  let cams: string[];
  if (Array.isArray(sc.cam)) cams = sc.cam;
  else {
    const c = sc.cam ?? 'wide';
    cams = [c];
    if (d > 3.4 && main) {
      const base = c.split(':')[0];
      const tight = ['close', 'face', 'low', 'hero', 'over'].includes(base);
      cams.push(tight ? 'wide' : `face:${c.split(':')[1] ?? main}`);
    }
  }
  const out: Shot[] = [];
  const starts = sc.words.map((w) => w.s);
  for (let i = 0; i < cams.length; i++) {
    let t0 = sc.t0 + (d * i) / cams.length;
    if (i > 0 && starts.length) {
      // snap to the nearest word start
      let best = t0;
      let bd = 1e9;
      for (const s of starts) if (Math.abs(s - t0) < bd && s > sc.t0 + 0.4 && s < sc.t1 - 0.4) (bd = Math.abs(s - t0)), (best = s);
      t0 = best - 0.05;
    }
    const [cam, target] = cams[i].split(':');
    out.push({ cam, target: target ?? main, t0, t1: sc.t1 });
    if (i > 0) out[i - 1].t1 = t0;
  }
  return out;
}

interface BuiltActor {
  spec: ActorSpec;
  b: Blocky;
  base: { scale: number; scaleTo: number };
  baseColors: THREE.Color[];
  fx: FxCall[];
}

interface BuiltProp {
  spec: PropSpec;
  g: THREE.Group;
}

interface Built {
  scene: THREE.Scene;
  actors: Map<string, BuiltActor>;
  props: BuiltProp[];
  fx: { call: FxCall; fx: Fx }[];
  shots: Shot[];
  indoor: boolean;
  sun: THREE.DirectionalLight;
}

const HEAD = 2.42; // head centre height of an adult at scale 1

export class Director {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  cache = new Map<number, Built>();
  constructor(
    public canvas: HTMLCanvasElement,
    public tl: Timeline,
    public width: number,
    public height: number,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 600);
  }

  sceneIndexAt(t: number) {
    const s = this.tl.scenes;
    for (let i = 0; i < s.length; i++) if (t < s[i].t1) return i;
    return s.length - 1;
  }

  build(i: number): Built {
    const hit = this.cache.get(i);
    if (hit) return hit;
    // keep memory flat: drop scenes more than one away
    for (const [k, v] of this.cache)
      if (Math.abs(k - i) > 1) {
        v.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
        this.cache.delete(k);
      }
    const sc = this.tl.scenes[i];
    const time = sc.time ?? 'day';
    const scene = new THREE.Scene();
    const set = buildSet(sc.set, time, this.tl.id);
    scene.add(set.group);
    const L = lighting(time, set.indoor);
    scene.background = set.indoor ? col('#f3e9d8') : skyTexture(L.top, L.bottom);
    if (!set.indoor) scene.fog = new THREE.Fog(col(L.fog), 45, 160);
    const hemi = new THREE.HemisphereLight(col(L.amb), col(set.ground), L.ambI);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(col(L.sun), L.sunI);
    sun.position.set(8, 16, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc2 = sun.shadow.camera as THREE.OrthographicCamera;
    sc2.left = -16;
    sc2.right = 16;
    sc2.top = 16;
    sc2.bottom = -16;
    sc2.near = 1;
    sc2.far = 60;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);

    const fxCalls = (sc.fx ?? []).map(parseFx);
    const actors = new Map<string, BuiltActor>();
    for (const a of sc.actors ?? []) {
      const look = this.tl.cast[a.who] ?? {};
      const b = makeBlocky(look, a.who);
      const own = fxCalls.filter((f) => f.target === a.who && ACTOR_FX.has(f.name));
      const scale = a.scale ?? 1;
      let scaleTo = a.scaleTo ?? scale;
      if (a.scaleTo === undefined) {
        if (own.some((f) => f.name === 'shrink')) scaleTo = scale * 0.45;
        if (own.some((f) => f.name === 'grow')) scaleTo = scale * 2.2;
      }
      actors.set(a.who, { spec: a, b, base: { scale, scaleTo }, baseColors: b.mats.map((m) => m.color.clone()), fx: own });
      scene.add(b.root);
      if (a.ghost) b.mats.forEach((m) => ((m.transparent = true), (m.opacity = 0.45)));
    }
    const props: BuiltProp[] = (sc.props ?? []).map((p, k) => {
      const g = makeProp(p, `${this.tl.id}|${i}|${k}`);
      g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      scene.add(g);
      return { spec: p, g };
    });
    const fx: Built['fx'] = [];
    fxCalls.forEach((call, k) => {
      const f = makeFx(call.name, `${this.tl.id}|${i}|fx${k}`);
      if (f) {
        scene.add(f.obj);
        fx.push({ call, fx: f });
      }
    });
    // a storm always rains
    if (time === 'storm' && !fxCalls.some((f) => f.name === 'rain')) {
      const f = makeFx('rain', `${i}|storm`)!;
      scene.add(f.obj);
      fx.push({ call: { name: 'rain', at: 0 }, fx: f });
    }
    const b: Built = { scene, actors, props, fx, shots: shotsFor(sc), indoor: set.indoor, sun };
    this.cache.set(i, b);
    return b;
  }

  /** Where an actor stands at fraction f of the scene. */
  actorPos(a: ActorSpec, f: number, out = new THREE.Vector3()) {
    const x0 = a.x ?? 0;
    const z0 = a.z ?? 0;
    if (!a.to) return out.set(x0, a.y ?? 0, z0);
    const k = easeInOut(clamp((f - 0.04) / 0.8));
    return out.set(lerp(x0, a.to[0], k), a.y ?? 0, lerp(z0, a.to[1], k));
  }

  frame(t: number) {
    const i = this.sceneIndexAt(t);
    const sc = this.tl.scenes[i];
    const B = this.build(i);
    const d = Math.max(0.01, sc.t1 - sc.t0);
    const u = clamp(t - sc.t0, 0, d);
    const f = u / d;

    // ---- actors ----
    const pos = new Map<string, THREE.Vector3>();
    for (const [who, A] of B.actors) pos.set(who, this.actorPos(A.spec, f));
    for (const [who, A] of B.actors) {
      const a = A.spec;
      const b = A.b;
      const p = pos.get(who)!;
      b.root.visible = !a.hidden;
      // movement speed for the walk cycle
      let speed = 0;
      if (a.to) {
        const p2 = this.actorPos(a, Math.min(1, f + 0.02));
        speed = p2.distanceTo(p) / (0.02 * d);
      }
      // scale over the scene (shrink / grow happen in the middle so the line can land first)
      const sk = easeInOut(clamp((f - 0.2) / 0.6));
      let s = lerp(A.base.scale, A.base.scaleTo, sk);
      let yLift = 0;
      let spinY = 0;
      for (const fxc of A.fx) {
        const lu = (f - fxc.at) * d; // seconds since this effect started
        if (fxc.name === 'vanish') s *= lu > 0 ? 1 - smooth(lu / 0.35) : 1;
        if (fxc.name === 'appear') s *= lu < 0 ? 0 : backOut(lu / 0.45);
        if (fxc.name === 'launch' && lu > 0) yLift += 0.5 * 18 * lu * lu;
        if (fxc.name === 'spin' && lu > 0) spinY += lu * 14;
        if (fxc.name === 'squash' && lu > 0) b.root.scale.y = 1;
      }
      b.root.position.set(p.x, p.y + yLift, p.z);
      b.root.scale.setScalar(Math.max(0.0001, s * b.height));
      const squash = A.fx.find((x) => x.name === 'squash');
      if (squash && (f - squash.at) * d > 0) b.root.scale.y *= lerp(1, 0.25, easeOut(((f - squash.at) * d) / 0.25));

      // facing
      let yaw = ((a.turn ?? 0) * Math.PI) / 180;
      if (speed > 0.05 && a.to) yaw = Math.atan2(a.to[0] - (a.x ?? 0), a.to[1] - (a.z ?? 0));
      else if (a.look && a.look !== 'cam' && pos.has(a.look)) {
        const q = pos.get(a.look)!;
        yaw = Math.atan2(q.x - p.x, q.z - p.z);
        yaw = lerp(0, yaw, 0.8); // cheat a little towards the camera
      }
      b.root.rotation.y = yaw + spinY;

      // action and face over the scene
      let act: Action = a.do ?? 'idle';
      for (const [at, x] of a.doAt ?? []) if (f >= at) act = x;
      const frozen = A.fx.some((x) => x.name === 'freeze' && f >= x.at);
      pose(b, act, frozen ? 0 : u, frozen ? 0 : speed);
      let face: Face = a.face ?? 'neutral';
      for (const [at, x] of a.faceAt ?? []) if (f >= at) face = x;
      // mouth: the speaker talks on the words; an actor doing 'talk' chatters
      let open = 0;
      if (sc.speaker === who) {
        const w = sc.words.find((w) => t >= w.s && t <= w.e + 0.03);
        if (w) {
          const syl = Math.max(1, Math.round(w.w.replace(/[^a-z]/gi, '').length / 3));
          open = Math.abs(Math.sin(((t - w.s) / Math.max(0.08, w.e - w.s)) * Math.PI * syl));
        }
      } else if (act === 'talk') open = Math.max(0, Math.sin(u * 17 + b.seed * 9)) * 0.8;
      if (act === 'cheer' || act === 'panic') open = Math.max(open, 0.7);
      const bt = (u + b.seed * 3.1) % 3.4;
      const blink = !frozen && face !== 'dead' && bt > 3.25;
      const fm = b.face.material as THREE.MeshBasicMaterial;
      const tex = faceTex(face, open, blink);
      if (fm.map !== tex) {
        fm.map = tex;
        fm.needsUpdate = true;
      }
      // tint: gold / frozen / a custom colour
      const tint = A.fx.find((x) => x.name === 'gold' && f >= x.at) ? '#ffcc33' : frozen ? '#9fdcff' : a.tint;
      b.mats.forEach((m, k) => {
        const base = A.baseColors[k];
        if (tint) {
          const k2 = A.fx.find((x) => (x.name === 'gold' || x.name === 'freeze') && f >= x.at);
          const amt = k2 ? easeOut(((f - k2.at) * d) / 0.5) : 1;
          m.color.copy(base).lerp(col(tint), 0.75 * amt);
          m.metalness = tint === '#ffcc33' ? 0.7 * amt : 0.02;
        } else {
          m.color.copy(base);
          m.metalness = 0.02;
        }
      });
      setLabel(b, a.label, a.labelColor);
    }

    // ---- props ----
    for (const P of B.props) {
      const p = P.spec;
      const g = P.g;
      let x = p.x ?? 0;
      let y = p.y ?? 0;
      let z = p.z ?? 0;
      if (p.to) {
        const k = easeInOut(clamp((f - 0.05) / 0.8));
        x = lerp(x, p.to[0], k);
        y = lerp(y, p.to[1], k);
        z = lerp(z, p.to[2], k);
      }
      let s = p.scale ?? 1;
      if (p.appearAt !== undefined) s *= f < p.appearAt ? 0 : backOut(((f - p.appearAt) * d) / 0.4);
      if (p.fallFrom !== undefined) {
        const st = (p.appearAt ?? 0) * d;
        const k = clamp((u - st) / 0.55);
        const drop = (1 - easeIn(k)) * p.fallFrom;
        const bounce = k >= 1 ? Math.abs(Math.sin((u - st - 0.55) * 9)) * Math.exp(-(u - st - 0.55) * 6) * 0.4 : 0;
        y += drop + bounce;
      }
      g.position.set(x, y, z);
      g.scale.setScalar(Math.max(0.0001, s));
      g.rotation.y = ((p.turn ?? 0) * Math.PI) / 180 + (p.spin ? u * 2.2 : 0);
      if (p.hold && B.actors.has(p.hold)) {
        const A = B.actors.get(p.hold)!;
        A.b.root.updateMatrixWorld(true);
        A.b.handR.getWorldPosition(g.position);
        g.position.y -= 0.2 * (A.b.root.scale.y);
        g.rotation.y = A.b.root.rotation.y;
        g.scale.setScalar(s * 0.6 * A.b.root.scale.x);
      }
    }

    // ---- effects ----
    const centre = this.centre(B, f);
    for (const { call, fx } of B.fx) {
      const at = call.target && pos.has(call.target) ? pos.get(call.target)!.clone() : centre.clone();
      at.y = 0;
      const lu = (f - call.at) * d;
      fx.obj.visible = lu >= 0;
      if (lu >= 0) {
        const tgtScale = call.target && B.actors.has(call.target) ? B.actors.get(call.target)!.b.root.scale.x : 1;
        fx.obj.scale.setScalar(['rain', 'snow', 'coins', 'money', 'confetti'].includes(call.name) ? 1 : tgtScale);
        fx.update(lu, at.divideScalar(fx.obj.scale.x || 1));
      }
    }

    // ---- camera ----
    const shot = B.shots.find((s) => t < s.t1) ?? B.shots[B.shots.length - 1];
    this.placeCamera(B, sc, shot, t, pos);

    // shake / zoom punches from overlay fx
    for (const fc of (sc.fx ?? []).map(parseFx)) {
      const lu = (f - fc.at) * d;
      if (lu < 0) continue;
      if (fc.name === 'shake' || fc.name === 'explode' || fc.name === 'lightning') {
        const amp = 0.18 * Math.exp(-lu * 2.5);
        this.camera.position.x += noise1(t * 30, 1) * amp;
        this.camera.position.y += noise1(t * 30, 2) * amp;
        this.camera.rotation.z += noise1(t * 25, 3) * amp * 0.3;
      }
      if (fc.name === 'zoom') {
        const k = lu < 0.12 ? easeOut(lu / 0.12) : 1;
        this.camera.fov /= 1 + 0.35 * k;
        this.camera.updateProjectionMatrix();
      }
    }

    // things that face the camera, now that it is placed
    for (const [, A] of B.actors) if (A.b.label) A.b.label.quaternion.copy(A.b.root.quaternion).invert().multiply(this.camera.quaternion);
    for (const P of B.props) if (P.spec.kind === 'bigtext' || P.spec.kind === 'number') P.g.quaternion.copy(this.camera.quaternion);

    B.sun.target.position.copy(centre);
    B.sun.position.copy(centre).add(new THREE.Vector3(8, 16, 10));
    this.renderer.render(B.scene, this.camera);
  }

  centre(B: Built, f: number) {
    const c = new THREE.Vector3();
    let n = 0;
    for (const [, A] of B.actors) {
      if (A.spec.hidden) continue;
      c.add(this.actorPos(A.spec, f));
      n++;
    }
    return n ? c.divideScalar(n) : c.set(0, 0, 0);
  }

  placeCamera(B: Built, sc: TimedScene, shot: Shot, t: number, pos: Map<string, THREE.Vector3>) {
    const sd = Math.max(0.01, shot.t1 - shot.t0);
    const u = clamp((t - shot.t0) / sd);
    const e = easeInOut(u);
    const cam = this.camera;
    cam.fov = 50;
    cam.up.set(0, 1, 0);

    // what is in the frame
    const vis = [...B.actors.values()].filter((a) => !a.spec.hidden);
    let minX = Infinity;
    let maxX = -Infinity;
    let maxH = 0;
    let cz = 0;
    for (const a of vis) {
      for (const p of [this.actorPos(a.spec, 0), this.actorPos(a.spec, 1)]) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
      }
      cz += a.spec.z ?? 0;
      maxH = Math.max(maxH, 2.8 * Math.max(a.base.scale, a.base.scaleTo) * a.b.height);
    }
    if (!vis.length) (minX = -2), (maxX = 2), (maxH = 2.8);
    cz = vis.length ? cz / vis.length : 0;
    const spread = maxX - minX;
    const F = new THREE.Vector3((minX + maxX) / 2, 0, cz);
    const tanH = Math.tan(THREE.MathUtils.degToRad(25)) * (this.width / this.height);
    // round 2: frame the group tight (edges may crop a little), never closer than the tallest one needs
    const Dw = Math.max(maxH * 2.1, ((spread / 2 + 0.35 * maxH + 0.4) / tanH) * 0.85);
    const camH = clamp(maxH * 1.05, 1.1, 3.2);

    const T = shot.target && pos.has(shot.target) ? shot.target : vis[0]?.spec.who;
    const TA = T ? B.actors.get(T) : undefined;
    const tp = T ? pos.get(T)!.clone() : F.clone();
    const ts = TA ? TA.b.root.scale.x : 1;
    // the head's own size (children have bigger heads): close shots are framed on it
    const hk = TA ? TA.b.root.scale.x * TA.b.head.scale.x : 1;
    const head = tp.clone().setY(tp.y + HEAD * ts);
    const yaw = TA ? TA.b.root.rotation.y : 0;

    const P = new THREE.Vector3();
    const Lk = new THREE.Vector3();
    let roll = 0;
    const lookY = clamp(maxH * 0.5, 0.5, 1.7);
    const around = (ctr: THREE.Vector3, ang: number, dist: number, h: number) => P.set(ctr.x + Math.sin(ang) * dist, h, ctr.z + Math.cos(ang) * dist);

    switch (shot.cam) {
      case 'push':
        around(F, lerp(-0.08, 0.04, e), lerp(Dw * 1.05, Dw * 0.6, e), lerp(camH, camH * 0.8, e));
        Lk.set(F.x, lookY, F.z);
        break;
      case 'pull':
        around(F, lerp(0.05, -0.05, e), lerp(Dw * 0.55, Dw * 1.1, e), lerp(camH * 0.75, camH * 1.1, e));
        Lk.set(F.x, lookY, F.z);
        break;
      case 'orbit':
        around(F, lerp(-0.55, 0.55, e), Dw * 0.85, camH);
        Lk.set(F.x, lookY, F.z);
        break;
      case 'top':
        P.set(F.x + lerp(-0.6, 0.6, e), Math.max(12, Dw * 1.2), F.z + 3);
        Lk.set(F.x, 0, F.z);
        break;
      case 'low':
      case 'hero': {
        const ang = shot.cam === 'hero' ? yaw + lerp(-0.35, 0.35, e) : yaw + 0.25;
        around(tp, ang, 6.0 * hk, 0.45 * ts);
        Lk.copy(head).setY(head.y + 0.2 * ts);
        break;
      }
      // round 2: the head sits in the upper third so the captions (at 60 %) never cover the face
      case 'close':
        around(tp, yaw + 0.18, lerp(5.8, 5.0, e) * hk, head.y - 0.1 * hk);
        Lk.copy(head).setY(head.y - 0.95 * hk);
        break;
      case 'face':
        around(tp, yaw + 0.12, lerp(3.9, 3.4, e) * hk, head.y + 0.05 * hk);
        Lk.copy(head).setY(head.y - 0.55 * hk);
        break;
      case 'over': {
        // over the other actor's shoulder, looking at the target
        const others = vis.filter((a) => a.spec.who !== T);
        if (others.length) {
          const o = pos.get(others[0].spec.who)!;
          const dir = o.clone().sub(tp).setY(0).normalize();
          const perp = new THREE.Vector3(-dir.z, 0, dir.x);
          P.copy(o).addScaledVector(dir, 2.4).addScaledVector(perp, 0.9).setY(HEAD * ts + 0.3);
        } else around(tp, yaw + 0.5, 4.5, head.y);
        Lk.copy(head).setY(head.y - 0.3 * ts);
        break;
      }
      case 'follow':
        P.set(tp.x + 2.2, 3.0 * ts, tp.z + 8 * ts);
        Lk.set(tp.x, 1.6 * ts, tp.z);
        break;
      case 'side':
        P.set(F.x + Dw * 0.8, camH, F.z + 1.2);
        Lk.set(F.x, lookY, F.z);
        break;
      case 'dutch':
        around(F, -0.2, Dw * 0.8, camH * 0.7);
        Lk.set(F.x, lookY, F.z);
        roll = 0.2;
        break;
      case 'pan':
        P.set(F.x, camH, F.z + Dw * 0.75);
        Lk.set(lerp(minX, maxX, e), lookY, F.z);
        break;
      case 'crane':
        around(F, 0, Dw * 0.9, lerp(1.2, 9, e));
        Lk.set(F.x, lookY, F.z);
        break;
      case 'wide':
      default:
        around(F, lerp(-0.07, 0.07, e), Dw, camH);
        Lk.set(F.x, lookY, F.z);
    }
    if (B.indoor) {
      P.x = clamp(P.x, -6.8, 6.8);
      P.z = Math.max(P.z, -2.5);
    }
    // handheld: a little life in every shot
    P.x += noise1(t * 0.7, 11) * 0.06;
    P.y += noise1(t * 0.8, 12) * 0.05;
    Lk.x += noise1(t * 0.9, 13) * 0.04;
    cam.position.copy(P);
    cam.lookAt(Lk);
    cam.rotation.z += roll + noise1(t * 0.5, 14) * 0.006;
    cam.updateProjectionMatrix();
  }

  dispose() {
    this.renderer.dispose();
  }
}
