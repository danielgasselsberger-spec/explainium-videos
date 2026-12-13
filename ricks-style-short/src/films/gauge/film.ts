// The weekend the South moved its railways (31 May to 1 June 1886): an original story-explainer in the reference's
// format, told by yarn people on the Rail film's machinery. Facts: FACTS.md.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Sky } from '../../engine/sky';
import { YarnPerson, YarnPose } from '../../engine/yarn';
import { YarnCrowd } from '../../engine/yarncrowd';
import { easeInOutCubic, easeInOutSine, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { MOON_SKY, Train } from '../rail/world';
import { BORDER, buildGauge, HUT, NARROW, RAIL_TOP, S_X0, S_X1, SOUTH, SouthState, WIDE, World, WORKSHOP } from './world';
import { DAY, DUSK, EnvKind, LAB_L, Look, skyLight, TRIM } from '../rail/looks';
import words from './words.json';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D = 9 / 30; // a dissolve's length: 9 frames (mill round 94: the reference's are 5 to 9)
/** fov is vertical, in degrees. A 9x16 frame is 0.56 as wide as it is tall: line things up in depth, not side by side. */
export interface Cam { pos: THREE.Vector3; tgt: THREE.Vector3; fov?: number; roll?: number }

// ---------------------------------------------------------------- shots
export interface Shot {
  id: string; // a name you'll recognise in the logs
  a: number; // start and end, seconds: always from W
  b: number;
  dissolve?: boolean; // comes in on a dissolve of D (else a cut): keep them for changes of place
  look: Look;
  cam: (t: number) => Cam;
  act?: (t: number, f: Film) => void; // place the cast (f.put) and move anything that moves
  blur?: number; // motion-blur subframes at quality 1 (default 2, raised on fast moves)
  shutter?: number; // in frames; unset = adaptive (blur only on fast moves)
  shutterMax?: number; // a ceiling on the adaptive shutter: a face stays readable through a fast move
  grade?: (t: number) => Partial<Grade>; // on top of the look's grade
  aperture?: number; // depth of field (0, the default, is off); the focus is where the camera aims
  hand?: number; // the handheld wobble's strength (1 = default, 0 = locked off)
  orbit?: number; // degrees the camera arcs around its target over the shot (default 10, 0 = none)
  focus?: (t: number) => number; // a focus distance override, metres
  part?: (t: number) => Shot; // set by join(): the part on screen at t, for its look, action, lens and handheld
  mix?: (t: number) => { A: Shot; B: Shot; k: number } | null; // set by join(): inside the move, both parts and how far along
}

// ---------------------------------------------------------------- joins: two shots as one camera move
// The reference's cut rate is usually far under one cut per line (the worked example's reference 5.5 to 21 a minute;
// a starter film that cuts on every line measured 36). A join turns a cut into a camera move: shot A until `at`, then
// a move of `blend` seconds into shot B, the cast switching to B's places at `at`, inside the move's motion blur.
// What reverse-video's cut detector still counts as a cut (all found by measuring, none visible on stills):
// - a move under about 0.7 s (a 0.3 s whip measured as a hard cut): keep `blend` at 0.7 to 1.4 s;
// - the light switching in one frame inside a smooth move: here the whole look blends inside the move (every light,
//   the cast's tint, the fog, bloom, depth of field and the grade), so give each shot its own look freely;
// - someone vanishing in front of the lens when the cast switch: put the same people in both shots, or keep the
//   path clear of them (`lift` cranes the camera over heads on the way);
// - a camera that turns 100 degrees or more: a slid aim point passes under the lens and the move looks at the floor;
//   `turn` turns the camera on the short arc instead. Only where the aims are far apart: turning every join made
//   more hard cuts, not fewer.
// Check a join on the measured render (scripts/cutspots.py on its work folder, or the detector's cut list), never on
// stills: three rounds of a test film "passed" on stills a few frames apart and the detector still counted the cut.
/** Two shots as one camera move into B, centred on `at` (seconds, from W). */
function join(A: Shot, B: Shot, at: number, blend = 0.9, lift = 0, turn = false): Shot {
  const cam = (t: number): Cam => {
    if (t <= at - blend / 2) return A.cam(t);
    if (t >= at + blend / 2) return B.cam(t);
    const k = easeInOutCubic(remap(t, at - blend / 2, at + blend / 2));
    const ca = A.cam(t);
    const cb = B.cam(t);
    const pos = ca.pos.clone().lerp(cb.pos, k);
    pos.y += lift * Math.sin(Math.PI * k); // a crane over heads on the way
    const da = ca.tgt.clone().sub(ca.pos);
    const db = cb.tgt.clone().sub(cb.pos);
    let tgt = ca.tgt.clone().lerp(cb.tgt, k);
    if (turn && da.angleTo(db) > 1.75) {
      // yaw on the short arc, pitch and aim distance, from the moving camera
      const la = da.length();
      const lb = db.length();
      const ya = Math.atan2(da.x, da.z);
      let dy = Math.atan2(db.x, db.z) - ya;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      const yaw = ya + dy * k;
      const pitch = lerp(Math.asin(da.y / la), Math.asin(db.y / lb), k);
      tgt = pos.clone().add(V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(lerp(la, lb, k)));
    }
    return { pos, tgt, fov: lerp(ca.fov ?? 50, cb.fov ?? 50, k), roll: lerp(ca.roll ?? 0, cb.roll ?? 0, k) };
  };
  const mix = (t: number): { A: Shot; B: Shot; k: number } | null => {
    if (Math.abs(t - at) < blend / 2) return { A, B, k: easeInOutCubic(remap(t, at - blend / 2, at + blend / 2)) };
    const x = t < at ? A : B;
    return x.mix ? x.mix(t) : null;
  };
  // a joined shot can join again: part and mix look inside
  const part = (t: number): Shot => {
    const x = t < at ? A : B;
    return x.part ? x.part(t) : x;
  };
  return { ...A, id: `${A.id} + ${B.id}`, b: B.b, dissolve: A.dissolve, cam, part, mix, blur: Math.max(A.blur ?? 2, B.blur ?? 2, 3) };
}
/** Join the shot whose id starts with `id` to the one after it, in place. */
function joinAt(L: Shot[], id: string, at: number, blend = 0.9, lift = 0, turn = false) {
  const i = L.findIndex((x) => x.id.startsWith(id));
  if (i < 0 || i + 1 >= L.length) throw new Error(`starter: no shot "${id}" with a shot after it to join`);
  L.splice(i, 2, join(L[i], L[i + 1], at, blend, lift, turn));
}

// ---------------------------------------------------------------- camera helpers. mill also has bez (a curved move),
// keyPath (one camera through many keyframes) and shake (impacts): copy them from films/mill/film.ts as you need them
/** A straight move from p0 to p1 between times a and b. Camera round (the user: "not smooth, it doesn't move all
 *  the time"; measured: our moves eased to a near stop at both ends): by default a glide that keeps 65% of its speed
 *  at the cut and travels 40% further than p0 to p1 (the framing mid-shot is unchanged). */
function move(t: number, a: number, b: number, p0: THREE.Vector3, p1: THREE.Vector3, ease?: (u: number) => number) {
  if (ease) return p0.clone().lerp(p1, ease(remap(t, a, b)));
  return p0.clone().lerp(p1, -0.2 + 1.4 * glide((t - a) / Math.max(b - a, 1e-3)));
}
/** Mostly linear with a little ease: speed 0.65 at the ends, 1.35 mid-way; unclamped, so it keeps going past 0 and 1. */
function glide(u: number) {
  return 0.65 * u + 0.35 * (0.5 - 0.5 * Math.cos(Math.PI * u));
}
/** A snap zoom (ref 2: 24 of them, 14% of its time): the lens jumps from fov a to b in `d` seconds from t0, on a steady
 *  frame, for a reaction. The shot's shutterMax keeps the face readable mid-snap. */
// round 4: 0.2 s read as a cut to the detector (v2: all four counted as jump cuts; theirs count as zooms inside a
// shot), so 0.35 s, and a slightly smaller jump at each call
function snap(t: number, t0: number, a: number, b: number, d = 0.35) {
  return lerp(a, b, easeSnap(remap(t, t0, t0 + d)));
}
/** A slow gimbal drift: a little life in a camera that would otherwise sit still. */
function drift(p: THREE.Vector3, t: number, k = 1) {
  return p.clone().add(V(noise1(t * 0.6, 11) * 0.03 * k, noise1(t * 0.5, 12) * 0.02 * k, noise1(t * 0.55, 13) * 0.03 * k));
}
/** Handheld: a small aim and roll wobble at 2 to 6 Hz, the same angle near or far. renderShot applies it to every
 *  shot at the shot's `hand` (mill: the reference's frame-to-frame jitter is 0.5 to 2.5% of the frame's width). */
function handheld(c: Cam, t: number, k = 1) {
  // camera round: a slow float (0.2 to 0.7 Hz) in place of the 2 to 6 Hz wobble: ours measured 3x their frame-to-frame
  // jitter (0.086 against 0.029 to 0.035 px/frame) and read as shaky. Bigger but slow: it drifts, never shakes.
  const d = c.pos.distanceTo(c.tgt);
  const a = 0.011 * k;
  const yaw = (noise1(t * 0.35, 21) + 0.5 * noise1(t * 0.7, 22)) * a;
  const pitch = (noise1(t * 0.3, 23) + 0.5 * noise1(t * 0.6, 24)) * a * 0.7;
  const fw = c.tgt.clone().sub(c.pos).normalize();
  const r = fw.clone().cross(V(0, 1, 0)).normalize();
  const u = r.clone().cross(fw).normalize();
  c.tgt = c.tgt.clone().addScaledVector(r, yaw * d).addScaledVector(u, pitch * d);
  c.roll = (c.roll ?? 0) + noise1(t * 0.25, 25) * 0.008 * k;
  return c;
}

/** The camera always flies (their sets are seen from a camera that never stops): every shot also arcs around what it
 *  looks at, `orbit` degrees over the shot (default 14, the side picked per shot so the film doesn't drift one way). */
function life(shot: Shot, c: Cam, t: number) {
  const deg = shot.orbit ?? 14;
  if (!deg) return c;
  let h = 0;
  for (const ch of shot.id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const side = h & 1 ? 1 : -1;
  const u = (t - shot.a) / Math.max(shot.b - shot.a, 1e-3);
  const ang = side * THREE.MathUtils.degToRad(deg) * (u - 0.5);
  const off = c.pos.clone().sub(c.tgt).applyAxisAngle(V(0, 1, 0), ang);
  return { ...c, pos: c.tgt.clone().add(off) };
}

// ---------------------------------------------------------------- the word times we cut on (by the word's place in
// the script, so a new take of the same script moves every shot with it)
const WORDS = words as Word[];
const wi = (i: number) => WORDS[i].s;
const END = WORDS[WORDS.length - 1].e + 0.45;
export const DURATION = END;

const HEAD = (p: THREE.Vector3, h = 1.0) => p.clone().add(V(0, h, 0));
const hash = (i: number, s = 0) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const SZ = SOUTH.z;
const BZ = BORDER.z;
const NEAR = SZ + WIDE / 2; // the near rail before the move
const ALL = (v: number) => () => v;
const ss = (o: Partial<SouthState>): SouthState => ({ shift: ALL(0), lift: ALL(0), spikes: S_X0 - 5, ...o });
/** the near rail moved in behind a front at x = front (1 m ramp) */
const behind = (front: number) => (x: number) => Math.max(0, Math.min(1, (front - x) / 1.2 + 0.5));
const TRAIN_LEN = 6.2 + 0.5 + 7.4 + 0.5 + 7.4;
const DONE = ss({ shift: ALL(1), spikes: S_X1 });
const READY = ss({ spikes: S_X1 });

/** men along the near side of the southern line, crowbars ready (push 0..1 leans them into it) */
function lineOfMen(f: Film, t: number, xa: number, xb: number, push: (x: number) => number, step = 1.4) {
  let i = 0;
  for (let x = xa; x < xb; x += step) {
    const p = push(x);
    const ph = t * 2 + hash(i, 4) * 6;
    (i % 3 ? f.workers : f.blue).put({ x: x + hash(i, 5) * 0.5, z: SZ + 1.75 + hash(i, 6) * 0.35, yaw: Math.PI, lean: 0.12 + 0.45 * p + 0.03 * Math.sin(ph), pike: true, y: 0 });
    i++;
  }
}

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // the hook: along the southern line, hundreds of men with crowbars, ready
      id: 'hook: men along the line',
      a: 0, b: wi(10), look: DAY, hand: 0.6,
      cam: (t) => ({ pos: move(t, 0, wi(10), V(-6, 1.5, SZ + 5.2), V(0, 1.6, SZ + 5)), tgt: V(14, 0.7, SZ + 0.4), fov: 48 }),
      act: (t, f) => {
        f.southSet(READY);
        lineOfMen(f, t, -20, 80, ALL(0.1));
        f.put('boss', V(4, 0, SZ + 3.4), { face: 'smug', arms: 'hips' });
      },
    },
    {
      // "thirteen thousand miles of railway.": the camera cranes up, the line and its men to the horizon
      id: 'thirteen thousand miles',
      a: wi(10), b: wi(15), look: DAY, hand: 0.4, orbit: 4,
      cam: (t) => ({ pos: move(t, wi(10), wi(15), V(4, 4, SZ + 7), V(-6, 24, SZ + 6.5)), tgt: V(70, 0, SZ), fov: 48 }),
      act: (t, f) => {
        f.southSet(READY);
        lineOfMen(f, t, -40, 200, ALL(0.1), 1.6);
      },
    },
    {
      // "Three inches sideways.": the rail slides in, close; a snap
      id: 'three inches sideways',
      a: wi(15), b: wi(18), look: DAY, aperture: 3, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(15), wi(18), V(20.7, 0.85, SZ + 1.9), V(20.6, 0.8, SZ + 1.7)), tgt: V(20, 0.38, SZ + 0.72), fov: snap(t, wi(17) - 0.1, 38, 30) }),
      act: (t, f) => f.southSet(ss({ spikes: S_X1, shift: ALL(smoothstep(wi(15) + 0.25, wi(16) + 0.2, t)) })),
    },
    {
      // "In two days.": the foreman, two fingers up; a snap
      id: 'in two days',
      a: wi(18), b: wi(21), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(18), wi(21), V(24.5, 1.5, SZ + 6.4), V(24.45, 1.48, SZ + 6.0)), tgt: HEAD(V(24, 0, SZ + 3.4), 1.12), fov: snap(t, wi(19) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.southSet(DONE);
        f.put('boss', V(24, 0, SZ + 3.4), { face: 'smug', arms: 'up', armsFrom: 'hips', armsK: smoothstep(wi(18), wi(19), t) });
      },
    },
    {
      // "The problem was the width. Southern tracks were five feet apart.": the rod across the wide track
      id: 'five feet apart',
      a: wi(21), b: wi(32), look: DAY, dissolve: true, aperture: 1.6, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(21), wi(32), V(7.4, 1.5, BZ + 3.4), V(6.6, 1.25, BZ + 2.6)), tgt: V(5, 0.6, BZ), fov: 46 }),
      act: (t, f) => {
        f.cargoPiles();
        f.put('boss', V(5.6, 0, BZ - 2.2), { face: 'neutral', arms: 'point', turn: 0.6 });
      },
    },
    {
      // "Northern tracks, a few inches narrower.": the rod across the narrow track
      id: 'a few inches narrower',
      a: wi(32), b: wi(38), look: DAY, aperture: 1.6, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(32), wi(38), V(-3.2, 1.35, BZ + 2.9), V(-3.6, 1.25, BZ + 2.5)), tgt: V(-5, 0.6, BZ), fov: 46 }),
      act: (t, f) => {
        f.cargoPiles();
        f.put('eng', V(-5.8, 0, BZ - 2.2), { face: 'neutral', arms: 'point', turn: -0.6 });
      },
    },
    {
      // "A northern train simply couldn't roll south.": the train runs up to the buffer and stops
      id: 'could not roll south',
      a: wi(38), b: wi(45), look: DAY, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(38), wi(45), V(7, 3.4, BZ + 10), V(6, 3.0, BZ + 8.6)), tgt: V(-3, 1.1, BZ), fov: 50 }),
      act: (t, f) => {
        f.cargoPiles();
        const k = remap(t, wi(38), wi(43));
        f.trainAt(lerp(-34, -1.25, 1 - (1 - k) * (1 - k)), t, BZ);
        f.train2At(1.25 + TRAIN_LEN, t, BZ);
      },
    },
    {
      // "So at every border, everything stopped.": the break of gauge, two trains nose to tail, cargo piling up
      id: 'everything stopped',
      a: wi(45), b: wi(51), look: DAY, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(45), wi(51), V(1.5, 5, BZ + 18), V(1, 4.4, BZ + 15)), tgt: V(0, 1.2, BZ), fov: 50 }),
      act: (t, f) => {
        f.cargoPiles();
        f.trainAt(-1.25, t, BZ);
        f.train2At(1.25 + TRAIN_LEN, t, BZ);
        f.put('boss', V(-0.4, 0, BZ + 2.8), { face: 'worried', arms: 'cross' });
      },
    },
    {
      // "Every crate, every sack, every barrel": a porter with a crate, close
      id: 'every crate',
      a: wi(51), b: wi(57), look: DAY, aperture: 1.6, hand: 0.7,
      cam: (t) => {
        const x = -4 + 0.9 * (t - wi(51));
        return { pos: V(x + 1.9, 1.3, BZ + 5.4), tgt: HEAD(V(x, 0, BZ + 2.6), 0.8), fov: 46 };
      },
      act: (t, f) => {
        f.cargoPiles();
        f.trainAt(-1.25, t, BZ);
        f.train2At(1.25 + TRAIN_LEN, t, BZ);
        const x = -4 + 0.9 * (t - wi(51));
        f.put('eng', V(x, 0, BZ + 2.6), { face: 'worried', arms: 'carry', walk: t * 1.4, turn: 0.8, lean: 0.12 });
        f.carry('eng', 0);
      },
    },
    {
      // "was carried by hand from one train to the next.": a chain of porters across the break
      id: 'carried by hand',
      a: wi(57), b: wi(67), look: DAY, hand: 0.6, orbit: 6,
      cam: (t) => ({ pos: move(t, wi(57), wi(67), V(1, 2.6, BZ + 11), V(0.5, 2.3, BZ + 9.4)), tgt: V(0, 1.0, BZ + 1.5), fov: 50 }),
      act: (t, f) => {
        f.cargoPiles();
        f.trainAt(-1.25, t, BZ);
        f.train2At(1.25 + TRAIN_LEN, t, BZ);
        f.porters(t);
      },
    },
    {
      // "Fixing it should have taken years.": the foreman, from behind, looking down the endless line
      id: 'should have taken years',
      a: wi(67), b: wi(73), look: DAY, dissolve: true, hand: 0.5, orbit: 0,
      cam: (t) => ({ pos: move(t, wi(67), wi(73), V(-12, 1.7, SZ + 3.6), V(-10.5, 1.6, SZ + 3.3)), tgt: V(60, 0.2, SZ + 1), fov: 46 }),
      act: (t, f) => {
        f.southSet(ss({}));
        f.put('boss', V(-8.6, 0, SZ + 2.4), { face: 'worried', arms: 'down', turn: 0.9 });
      },
    },
    {
      // "Rip up every line, and lay it again.": a stretch of rail lifted out and dropped back
      id: 'rip it up, lay it again',
      a: wi(73), b: wi(81), look: DAY, hand: 0.7,
      cam: (t) => ({ pos: move(t, wi(73), wi(81), V(30, 3.6, SZ + 10), V(27, 3.0, SZ + 8)), tgt: V(22, 0.6, SZ), fov: 48 }),
      act: (t, f) => {
        const k = smoothstep(wi(73), wi(76), t) - smoothstep(wi(78), wi(80) + 0.5, t);
        f.southSet(ss({ lift: (x) => (x > 8 && x < 36 ? k * (0.7 + 0.3 * Math.sin(x * 0.9)) : 0) }));
        lineOfMen(f, t, 6, 38, ALL(k), 1.5);
      },
    },
    {
      // "The railways had a better idea.": the foreman, a finger up; a snap
      id: 'a better idea',
      a: wi(81), b: wi(87), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(81), wi(87), V(24.5, 1.5, SZ + 6.4), V(24.45, 1.48, SZ + 6.0)), tgt: HEAD(V(24, 0, SZ + 3.4), 1.12), fov: snap(t, wi(85) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.southSet(ss({}));
        f.put('boss', V(24, 0, SZ + 3.4), { face: t > wi(85) ? 'smug' : 'neutral', arms: t > wi(85) ? 'point' : 'cross', tilt: 0.1 });
      },
    },
    {
      // "For weeks, crews walked every line and hammered in new spikes,": the gang moves along, spikes appear
      id: 'crews hammer new spikes',
      a: wi(87), b: wi(98), look: DAY, hand: 0.6, orbit: 6,
      cam: (t) => {
        const x = 30 + 2.0 * (t - wi(87));
        return { pos: V(x + 6, 2.3, SZ + 6.2), tgt: V(x - 1, 0.4, SZ + 0.5), fov: 46 };
      },
      act: (t, f) => {
        const x = 30 + 2.0 * (t - wi(87));
        f.southSet(ss({ spikes: x }));
        for (let i = 0; i < 7; i++) {
          const ph = t * 3.6 + hash(i, 2) * 6;
          f.workers.put({ x: x - 0.6 * i + hash(i, 3) * 0.3, z: SZ + 1.45 + hash(i, 4) * 0.4, yaw: Math.PI, lean: 0.5 + 0.25 * Math.abs(Math.sin(ph)), y: 0.02 * Math.abs(Math.sin(ph)), pike: false });
        }
        f.put('boss', V(x + 1.6, 0, SZ + 2.8), { face: 'happy', arms: 'hips', walk: t * 1.5 });
      },
    },
    {
      // "three inches inside one rail.": the hammer drives a new spike in, close
      id: 'three inches inside',
      a: wi(98), b: wi(103), look: DAY, aperture: 3, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(98), wi(103), V(41.4, 1.1, SZ + 2.5), V(41.2, 1.05, SZ + 2.3)), tgt: V(39.9, 0.5, SZ + 1.0), fov: 50 }),
      act: (t, f) => {
        f.southSet(ss({ spikes: 40.4 }));
        f.put('eng', V(39.3, 0, SZ + 1.35), { face: 'angry', arms: 'carry', lean: 0.3, turn: 0.6 });
        f.hammerIn('eng', -0.3 + 1.4 * Math.abs(Math.sin(t * 5)));
      },
    },
    {
      // "Then they waited.": the men stand about; the foreman taps his foot
      id: 'then they waited',
      a: wi(103), b: wi(106), look: DAY, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(103), wi(106), V(32, 1.6, SZ + 7.5), V(31.6, 1.55, SZ + 7.2)), tgt: V(28, 0.9, SZ + 1.4), fov: 46 }),
      act: (t, f) => {
        f.southSet(READY);
        lineOfMen(f, t, 18, 40, ALL(0), 2.2);
        f.put('boss', V(29.5, 0, SZ + 3.3), { face: 'neutral', arms: 'cross', bob: 0.03 * Math.max(0, Math.sin(t * 8)) });
      },
    },
    {
      // "On the morning of May thirty-first,": dawn, the calendar on the linesman's hut
      id: 'May thirty-first',
      a: wi(106), b: wi(112), look: DUSK, dissolve: true, aperture: 1.6, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(106), wi(112), V(HUT.x + 1.4, 1.9, HUT.z + 3.0), V(HUT.x + 1.0, 1.8, HUT.z + 2.2)), tgt: V(HUT.x + 0.6, 1.72, HUT.z), fov: 40 }),
      act: (t, f) => f.southSet(READY),
    },
    {
      // "every train in the South stopped.": a train slows to a halt in the dawn
      id: 'every train stopped',
      a: wi(112), b: wi(118), look: DUSK, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(112), wi(118), V(76, 1.7, SZ + 6.5), V(75, 1.6, SZ + 6)), tgt: V(64, 1.4, SZ), fov: 46 }),
      act: (t, f) => {
        f.southSet(READY);
        const k = remap(t, wi(112), wi(117));
        f.train2At(lerp(40, 68, 1 - (1 - k) * (1 - k)), t, SZ);
      },
    },
    {
      // "And thousands of men, with crowbars and hammers,": along the line, men to the horizon
      id: 'thousands of men',
      a: wi(118), b: wi(126), look: DAY, dissolve: true, hand: 0.5, orbit: 6,
      cam: (t) => ({ pos: move(t, wi(118), wi(126), V(-4, 6, SZ + 7), V(4, 4.5, SZ + 6.2)), tgt: V(40, 0.5, SZ), fov: 48 }),
      act: (t, f) => {
        f.southSet(READY);
        lineOfMen(f, t, -30, 180, ALL(0.15), 1.5);
      },
    },
    {
      // "pushed one rail sideways.": they heave; the rail slides in
      id: 'pushed one rail sideways',
      a: wi(126), b: wi(130), look: DAY, hand: 1.2, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(126), wi(130), V(23, 1.25, SZ + 4.6), V(22.6, 1.2, SZ + 4.2)), tgt: V(19, 0.5, SZ + 0.8), fov: 44 }),
      act: (t, f) => {
        const k = smoothstep(wi(126) + 0.2, wi(129), t);
        f.southSet(ss({ spikes: S_X1, shift: ALL(k) }));
        lineOfMen(f, t, 8, 30, ALL(0.3 + 0.7 * Math.min(1, k * 1.5)), 1.3);
      },
    },
    {
      // "Onto the new spikes.": the rail lands beside the new spike; a snap
      id: 'onto the new spikes',
      a: wi(130), b: wi(134), look: DAY, aperture: 3, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(130), wi(134), V(20.7, 0.85, SZ + 1.9), V(20.6, 0.8, SZ + 1.7)), tgt: V(20, 0.38, SZ + 0.68), fov: snap(t, wi(132) - 0.1, 38, 30) }),
      act: (t, f) => f.southSet(ss({ spikes: S_X1, shift: ALL(lerp(0.75, 1, smoothstep(wi(130), wi(131), t))) })),
    },
    {
      // "Mile after mile.": racing along the line, the moved rail running ahead with the men
      id: 'mile after mile',
      a: wi(134), b: wi(137), look: DAY, orbit: 0, hand: 0.5, shutterMax: 0.5,
      cam: (t) => {
        const fr = 40 + 14 * (t - wi(134));
        return { pos: V(fr - 9, 2.4, SZ + 5), tgt: V(fr + 2, 0.5, SZ + 0.6), fov: 48 };
      },
      act: (t, f) => {
        const fr = 40 + 14 * (t - wi(134));
        f.southSet(ss({ spikes: S_X1, shift: behind(fr) }));
        lineOfMen(f, t, fr - 20, fr + 25, (x) => Math.max(0.1, 1 - Math.abs(x - fr) / 3), 1.4);
      },
    },
    {
      // "Meanwhile, in the workshops, wheels were pushed in on their axles.": the press squeezes the wheels in
      id: 'wheels pushed in',
      a: wi(137), b: wi(148), look: LAB_L, dissolve: true, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(137), wi(148), WORKSHOP.clone().add(V(2.6, 1.8, 1.9)), WORKSHOP.clone().add(V(1.9, 1.55, 1.1))), tgt: WORKSHOP.clone().add(V(-0.25, 1.0, -1.1)), fov: 48 }),
      act: (t, f) => {
        const k = smoothstep(wi(141), wi(147), t);
        f.world.wheelset.wheels.forEach((w, i) => (w.position.z = (i ? 1 : -1) * lerp(WIDE, NARROW, k) / 2));
        f.put('smith', WORKSHOP.clone().add(V(-0.9, 0, -0.1)), { face: k > 0.9 ? 'happy' : 'angry', arms: 'carry', lean: 0.2, bob: 0.02 * Math.sin(t * 6) });
      },
    },
    {
      // "Thirty-six hours later, the trains started rolling again.": a train pulls away down the moved line
      id: 'rolling again',
      a: wi(148), b: wi(156), look: DAY, dissolve: true, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(148), wi(156), V(50, 1.8, SZ + 7), V(49, 1.7, SZ + 6.4)), tgt: V(54, 1.4, SZ), fov: 46 }),
      act: (t, f) => {
        f.southSet(DONE);
        const k = Math.max(0, t - wi(149));
        f.trainAt(56 + 1.2 * k * k, t, SZ - 0.02);
        lineOfMen(f, t, 40, 70, ALL(0), 2.4);
      },
    },
    {
      // "On the same rails, just a little closer together.": the wheels rolling on the moved rail, low and close
      id: 'a little closer together',
      a: wi(156), b: wi(165), look: DAY, aperture: 2.4, shutterMax: 0.4,
      cam: (t) => ({ pos: move(t, wi(156), wi(165), V(84, 0.7, SZ + 1.9), V(83.6, 0.65, SZ + 1.7)), tgt: V(81, 0.45, SZ + 0.7), fov: 40 }),
      act: (t, f) => {
        f.southSet(DONE);
        f.trainAt(70 + 2.4 * (t - wi(156)), t, SZ - 0.02);
      },
    },
    {
      // "For the first time, a freight car could roll from the North into the South,": through the border
      id: 'from the North into the South',
      a: wi(165), b: wi(180), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(165), wi(180), V(7, 3.6, BZ + 11), V(4, 3.0, BZ + 9)), tgt: V(0, 1.2, BZ), fov: 50 }),
      act: (t, f) => {
        f.cargoPiles();
        f.borderOpen();
        f.trainAt(-16 + 8 * (t - wi(165)), t, BZ);
      },
    },
    {
      // "and nobody had to unload it.": the porter, leaning on the crates, laughs; a snap
      id: 'nobody had to unload it',
      a: wi(180), b: wi(186), look: DAY, aperture: 2.2, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(180), wi(186), V(3.1, 1.3, BZ + 6.2), V(3.0, 1.28, BZ + 5.8)), tgt: HEAD(V(2.4, 0, BZ + 3.4), 0.95), fov: snap(t, wi(184) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.cargoPiles();
        f.borderOpen();
        f.trainAt(12 + 8 * (t - wi(180)), t, BZ);
        f.put('eng', V(2.4, 0, BZ + 3.4), { face: t > wi(184) ? 'laugh' : 'happy', arms: 'hips', lean: -0.1 });
      },
    },
    {
      // "The South didn't build a new railway.": evening over the southern line
      id: "didn't build a new railway",
      a: wi(186), b: wi(193), look: DUSK, dissolve: true, hand: 0.5, orbit: 6,
      cam: (t) => ({ pos: move(t, wi(186), wi(193), V(10, 14, SZ + 7), V(16, 10, SZ + 6.5)), tgt: V(70, 0, SZ), fov: 48 }),
      act: (t, f) => f.southSet(DONE),
    },
    {
      // "It just nudged the old one.": the foreman gives the rail a little nudge with his foot, pleased
      id: 'nudged the old one',
      a: wi(193), b: END, look: DUSK, aperture: 2, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(193), END, V(26.4, 1.25, SZ + 4.4), V(26.2, 1.2, SZ + 4.0)), tgt: V(24.6, 0.75, SZ + 1.6), fov: 44 }),
      act: (t, f) => {
        const kick = smoothstep(wi(195), wi(195) + 0.2, t) - smoothstep(wi(195) + 0.3, wi(195) + 0.6, t);
        f.southSet(ss({ spikes: S_X1, shift: (x) => 1 + (Math.abs(x - 24.5) < 3 ? 0.08 * kick : 0) }));
        f.put('boss', V(24.6, 0, SZ + 1.75), { face: t > wi(196) ? 'smug' : 'neutral', arms: 'hips', lean: -0.15 * kick, tilt: 0.1 });
      },
    },
  ];
  joinAt(S, 'hook', wi(10), 1.2);
  joinAt(S, 'five feet', wi(32), 1.0);
  return S;
}


/** Blend two looks (or grades) k of the way from a to b: numbers, number arrays, '#rrggbb' colours and Vector3s blend,
 *  plain objects (the sky) blend field by field, everything else (envKind, the shadow box) switches at halfway. */
function blendObj(a: object, b: object, k: number): object {
  const A = a as Record<string, unknown>;
  const B = b as Record<string, unknown>;
  const o: Record<string, unknown> = { ...(k < 0.5 ? A : B) };
  for (const key of Object.keys(B)) {
    const x = A[key];
    const y = B[key];
    if (typeof x === 'number' && typeof y === 'number') o[key] = lerp(x, y, k);
    else if (Array.isArray(x) && Array.isArray(y) && key !== 'shadow') o[key] = y.map((v: number, i: number) => lerp(x[i] as number, v, k));
    else if (typeof x === 'string' && typeof y === 'string' && /^#[0-9a-f]{6}$/i.test(x) && /^#[0-9a-f]{6}$/i.test(y)) o[key] = '#' + new THREE.Color(x).lerp(new THREE.Color(y), k).getHexString();
    else if (x instanceof THREE.Vector3 && y instanceof THREE.Vector3) o[key] = x.clone().lerp(y, k).normalize();
    else if (x && y && typeof x === 'object' && typeof y === 'object' && !Array.isArray(x) && !(x instanceof THREE.Vector3)) o[key] = blendObj(x, y, k);
  }
  return o;
}


// ---------------------------------------------------------------- the film
type Who = 'boss' | 'eng' | 'smith';

export class Film {
  core: Core;
  scene = new THREE.Scene();
  world: World;
  sky = new Sky();
  cast: Record<Who, YarnPerson>;
  workers: YarnCrowd;
  blue: YarnCrowd;
  hemi = new THREE.HemisphereLight();
  key = new THREE.DirectionalLight('#ffffff', 1);
  fog = new THREE.FogExp2('#000000', 0.01);
  env: Record<EnvKind, THREE.Texture>;
  readonly shots: Shot[];
  private trim: Partial<Grade>;
  private placed = new Set<Who>();
  private curT = 0;
  private probeCams = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];

  static create(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    return new Film(canvas, o);
  }

  private constructor(canvas: HTMLCanvasElement, o: { width: number; height: number; scale: number }) {
    this.core = new Core(canvas, o);
    this.shots = shots();
    this.trim = TRIM;
    this.env = skyLight(this.core.renderer);
    const s = this.scene;
    s.fog = this.fog;
    s.add(this.hemi, this.key, this.key.target, this.sky.mesh);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(4096, 4096);
    this.key.shadow.bias = -0.0003;
    this.key.shadow.normalBias = 0.025;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 260;
    this.sky.mat.uniforms.uMoonDir.value.copy(MOON_SKY);
    this.world = buildGauge(s);
    this.cast = {
      // the foreman: green wool, big, a brown cap
      boss: new YarnPerson({ wool: '#4a7a4a', wool2: '#e8d8b0', button: '#efe2c2', hat: 'beanie', hatColor: '#5a3a2a', height: 1.3, seed: 82 }),
      // the porter and spike man: blue wool, a dark knitted cap
      eng: new YarnPerson({ wool: '#3a6ab0', wool2: '#efe2c2', button: '#2a1e1a', hat: 'beanie', hatColor: '#2a3a5a', height: 1.15, seed: 81 }),
      // the smith in the workshop: grey wool, a cap
      smith: new YarnPerson({ wool: '#8a8a96', wool2: '#f4f0e6', button: '#2a1e1a', hat: 'cap', hatColor: '#3a2a22', height: 1.2, seed: 86 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.group);
      a.hide();
    }
    this.workers = new YarnCrowd({ wool: '#9a6a44', plume: '#9a6a44', helmet: '#4a3a30', n: 200, seed: 91 });
    this.blue = new YarnCrowd({ wool: '#3a6ab0', plume: '#efe2c2', helmet: '#2a3a5a', n: 100, seed: 92 });
    s.add(this.workers.group, this.blue.group);
    this.core.collect(s); // last: every mesh built so far gets its normal material for the ink pass
  }

  /** A hero with its feet at p, facing the camera (or `yaw`, 0 = +z) in a YarnPose. */
  put(who: Who, p: THREE.Vector3, pose: YarnPose, yaw?: number) {
    const a = this.cast[who];
    a.place(p, this.core.camera, this.alive(who, pose));
    if (yaw !== undefined) a.group.rotation.y = yaw + (pose.turn ?? 0) * 0.8;
    this.placed.add(who);
  }

  /** the southern line's near rail and new spikes */
  southSet(st: SouthState) {
    this.world.south.set(st);
  }

  /** a train with its front at xHead running +x on the track at z; it bounces a little on its joints */
  private placeTrain(tr: Train, xHead: number, t: number, z: number) {
    tr.group.visible = true;
    let x = xHead - (tr.lengths[0] / 2 - 0.1);
    tr.cars.forEach((c, i) => {
      if (i > 0) x -= tr.lengths[i - 1] / 2 + 0.5 + tr.lengths[i] / 2;
      let bump = 0;
      for (const ax of tr.axles[i]) {
        const ux = x + ax;
        const d = ux - Math.round(ux / 9) * 9;
        bump += Math.exp(-((d / 0.12) ** 2));
      }
      c.position.set(x, RAIL_TOP - Math.min(1, bump) * 0.03, z);
      c.rotation.set(0, 0, 0);
      tr.wheels[i].forEach((w, j) => (w.rotation.z = -x / (i === 0 ? 0.55 : 0.42) + j));
    });
    const loco = tr.cars[0];
    tr.smoke.forEach((p, i) => {
      const age = (t * 1.4 + i / tr.smoke.length) % 1;
      p.position.set(loco.position.x + 2.7 - age * 4, loco.position.y + 2.5 + age * 2.2, loco.position.z + Math.sin(i * 2.1) * 0.3 * age);
      p.scale.setScalar(0.5 + age * 1.6);
    });
  }
  /** the northern train (narrow) */
  trainAt(xHead: number, t: number, z: number) {
    this.placeTrain(this.world.train, xHead, t, z);
  }
  /** the southern train (wide) */
  train2At(xHead: number, t: number, z: number) {
    this.placeTrain(this.world.train2, xHead, t, z);
  }

  private cargoN = [0, 0, 0];
  private cargoPut(kind: number, p: THREE.Vector3, yaw = 0) {
    const m = this.world.cargo[kind];
    if (this.cargoN[kind] >= 120) return;
    m.setMatrixAt(this.cargoN[kind]++, new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(1, 1, 1)));
  }
  /** stacks of crates, sacks and barrels on both sides of the break */
  cargoPiles() {
    const Bz = BORDER.z;
    for (let i = 0; i < 36; i++) {
      const side = i < 18 ? -1 : 1;
      const j = i % 18;
      const kind = j % 3;
      const x = side * (3.2 + (j % 6) * 0.62);
      const y = [0.2, 0.15, 0.25][kind] + Math.floor(j / 6) * 0.42;
      this.cargoPut(kind, V(x, y, Bz + 3.6 + (j % 2) * 0.5), hash(i, 2) * 0.4);
    }
  }
  /** the chain of porters: walking from the north train to the south one with a load, back empty */
  porters(t: number) {
    const Bz = BORDER.z;
    for (let i = 0; i < 14; i++) {
      const u = (t * 0.22 + i / 14) % 1;
      const loaded = u < 0.5;
      const x = loaded ? lerp(-7, 7, u * 2) : lerp(7, -7, (u - 0.5) * 2);
      const z = Bz + (loaded ? 2.1 : 2.9);
      const crowd = i % 2 ? this.workers : this.blue;
      crowd.put({ x, z, yaw: loaded ? Math.PI / 2 : -Math.PI / 2, march: t * 1.6 + i * 0.3, pike: false, lean: loaded ? 0.15 : 0 });
      if (loaded) this.cargoPut(i % 3, V(x + 0.05, 1.05, z), 0);
    }
  }
  /** the border after the change: the buffers gone, the south side's near rail moved in */
  borderOpen() {
    this.world.bufN.visible = false;
    this.world.borderRails.position.z = BORDER.z + NARROW / 2;
  }
  /** a hero carrying a load (0 crate, 1 sack, 2 barrel) in both hands */
  carry(who: Who, kind: number) {
    this.cast[who].group.updateMatrixWorld(true);
    this.cargoPut(kind, this.cast[who].handPos(-1).add(V(0, 0.12, 0)), this.cast[who].group.rotation.y);
  }
  /** the sledgehammer in a hero's right hand, swung by `swing` radians */
  hammerIn(who: Who, swing: number) {
    const h = this.world.hammer;
    h.position.copy(this.cast[who].handPos(1)).add(V(0, -0.1, 0));
    h.rotation.set(0, this.cast[who].group.rotation.y, swing);
  }

  /** Nobody is ever still: a slow sway, breathing and a blink every 3.2 s, each on its own phase. */
  private alive(who: Who, pose: YarnPose): YarnPose {
    const T = this.curT;
    const ph = 1.7 * (Object.keys(this.cast).indexOf(who) + 1);
    const closed = pose.face === 'laugh';
    return {
      ...pose,
      tilt: (pose.tilt ?? 0) + 0.05 * Math.sin(T * 1.6 + ph) + 0.02 * Math.sin(T * 3.3 + 2 * ph),
      lean: (pose.lean ?? 0) + 0.02 * Math.sin(T * 1.05 + 3 * ph),
      bob: (pose.bob ?? 0) + 0.012 * Math.sin(T * 2.3 + ph),
      blink: pose.blink || (!closed && (T + ph * 0.61) % 3.2 < 0.09),
    };
  }

  /** The shots on screen at t and their weights (two during a dissolve). */
  private shotsAt(t: number): [Shot, number][] {
    const out: [Shot, number][] = [];
    const S = this.shots;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      const inD = s.dissolve ? D / 2 : 0;
      const outD = S[i + 1]?.dissolve ? D / 2 : 0;
      if (t < s.a - inD || t >= s.b + outD) continue;
      let w = 1;
      if (inD > 0 && t < s.a + inD) w = remap(t, s.a - inD, s.a + inD);
      if (outD > 0 && t > s.b - outD) w = Math.min(w, 1 - remap(t, s.b - outD, s.b + outD));
      if (w > 0.001) out.push([s, w]);
    }
    if (!out.length) out.push([S[S.length - 1], 1]);
    return out;
  }

  private setLook(look: Look, cam: Cam) {
    const s = this.scene;
    this.hemi.color.set(look.hemiSky);
    this.hemi.groundColor.set(look.hemiGround);
    this.hemi.intensity = look.hemi;
    s.environment = this.env[look.envKind];
    s.environmentIntensity = look.env;
    this.key.color.set(look.keyColor);
    this.key.intensity = look.key;
    // the shadow box follows the camera's aim when the look's box is far (a box per place would not fit every shot)
    const [cx, cz, half] = look.shadow;
    const near = Math.hypot(cam.tgt.x - cx, cam.tgt.z - cz) < half * 0.8;
    const bx = near ? cx : cam.tgt.x;
    const bz = near ? cz : cam.tgt.z;
    this.key.target.position.set(bx, 0, bz);
    this.key.position.set(bx, 0, bz).addScaledVector(look.keyDir, 120);
    const sc = this.key.shadow.camera;
    if (sc.right !== half) {
      sc.left = sc.bottom = -half;
      sc.right = sc.top = half;
      sc.updateProjectionMatrix();
    }
    this.fog.color.set(look.fog);
    this.fog.density = look.fogDensity;
    const u = this.sky.mat.uniforms;
    const k = look.sky;
    u.uTop.value.set(k.top);
    u.uHorizon.value.set(k.horizon);
    u.uBottom.value.set(k.bottom);
    u.uCloudCol.value.set(k.cloudCol);
    [u.uClouds.value, u.uStars.value, u.uMoon.value, u.uBands.value, u.uRanges.value] = [k.clouds, k.stars, k.moon, k.bands, 0];
    u.uSun.value = k.sun;
    u.uSunDir.value.copy(look.keyDir);
    u.uSunCol.value.set(look.keyColor);
    this.sky.mesh.position.copy(cam.pos);
  }

  private aim(q: THREE.PerspectiveCamera, c: Cam) {
    q.fov = c.fov ?? 50;
    q.updateProjectionMatrix();
    q.position.copy(c.pos);
    q.up.set(0, 1, 0);
    q.lookAt(c.tgt);
    if (c.roll) q.rotateZ(c.roll);
    q.updateMatrixWorld();
  }

  private shutterPx(shot: Shot, t0: number, t1: number) {
    const { W: w, H } = this.core;
    const [a, b] = this.probeCams;
    for (const [q, tt] of [[a, t0], [b, t1]] as [THREE.PerspectiveCamera, number][]) {
      q.aspect = w / H;
      this.aim(q, handheld(life(shot, shot.cam(tt), tt), tt, shot.hand ?? 1));
    }
    let px = 0;
    for (const nx of [-0.8, 0, 0.8])
      for (const ny of [-0.8, 0, 0.8])
        for (const d of [2.5, 5, 15]) {
          const v = V(nx, ny, 0.5).unproject(a).sub(a.position).normalize().multiplyScalar(d).add(a.position);
          const p0 = v.clone().project(a);
          const p1 = v.clone().project(b);
          if (Math.abs(p1.z) <= 1) px = Math.max(px, Math.hypot(((p1.x - p0.x) * w) / 2, ((p1.y - p0.y) * H) / 2));
        }
    return px;
  }

  private renderShot(shot: Shot, t: number, weight: number) {
    const tc = (globalThis as { __thumbCam?: { pos: number[]; tgt: number[]; fov: number } | null }).__thumbCam;
    const bl = this.blendAt(shot, t);
    const p: Shot = { ...(shot.part ? shot.part(t) : shot), look: bl.look, aperture: bl.aperture };
    const cam = tc ? { pos: V(tc.pos[0], tc.pos[1], tc.pos[2]), tgt: V(tc.tgt[0], tc.tgt[1], tc.tgt[2]), fov: tc.fov } : handheld(life(shot, shot.cam(t), t), t, p.hand ?? 1);
    this.aim(this.core.camera, cam);
    this.placed.clear();
    this.curT = t;
    // the props back in their places; a shot's act moves what it needs
    const w = this.world;
    w.train.group.visible = false;
    w.train2.group.visible = false;
    for (const p2 of [...w.train.smoke, ...w.train2.smoke]) p2.position.y = -50;
    w.hammer.position.set(0, -60, 0);
    w.bufN.visible = true;
    w.borderRails.position.z = BORDER.z + WIDE / 2;
    w.wheelset.wheels.forEach((wh, i) => (wh.position.z = ((i ? 1 : -1) * WIDE) / 2));
    this.cargoN = [0, 0, 0];
    this.workers.begin();
    this.blue.begin();
    p.act?.(t, this);
    this.workers.end();
    this.blue.end();
    w.cargo.forEach((m, i) => {
      m.count = this.cargoN[i];
      m.instanceMatrix.needsUpdate = true;
    });
    for (const k of Object.keys(this.cast) as Who[]) if (!this.placed.has(k)) this.cast[k].hide();
    this.sky.mat.uniforms.uTime.value = t;
    this.setLook(p.look, cam);
    this.scene.updateMatrixWorld();
    this.core.view(this.scene, weight, {
      clear: new THREE.Color(p.look.clear),
      ink: p.look.ink,
      inkFar: 60,
      bloom: p.look.bloom,
      bloomThreshold: p.look.bloomThreshold,
      focus: p.focus ? p.focus(t) : cam.pos.distanceTo(cam.tgt),
      aperture: p.aperture ?? 0,
    });
  }

  private blendAt(s0: Shot, t: number): { look: Look; aperture: number } {
    const m = s0.mix ? s0.mix(t) : null;
    if (!m) {
      const x = s0.part ? s0.part(t) : s0;
      return { look: x.look, aperture: x.aperture ?? 1.2 };
    }
    const a = this.blendAt(m.A, t);
    const b = this.blendAt(m.B, t);
    return { look: blendObj(a.look, b.look, m.k) as Look, aperture: lerp(a.aperture, b.aperture, m.k) };
  }

  /** Draw the frame at t seconds. quality 0: one subframe (stills, previews); 1: each shot's motion blur. */
  frame(t: number, fps: number, quality: number) {
    const shots = this.shotsAt(t);
    const two = shots.length === 2;
    this.core.begin();
    shots.forEach(([shot, w], li) => {
      this.core.setLayer(two ? li : 0);
      let n = quality > 0 ? shot.blur ?? 2 : 1;
      const fast = shot.shutter === undefined && quality > 0 ? smoothstep(25, 70, this.shutterPx(shot, t - 0.5 / fps, t + 0.5 / fps)) : 0;
      const shutter = Math.min(shot.shutterMax ?? 1, shot.shutter ?? lerp(0.15, 0.3, fast)) / fps;
      if (n > 1) n = Math.max(n, Math.min(24, Math.ceil(this.shutterPx(shot, t - shutter / 2, t + shutter / 2) / 5)));
      for (let s = 0; s < n; s++) this.renderShot(shot, n > 1 ? t + ((s + 0.5) / n - 0.5) * shutter : t, (two ? 1 : w) / n);
    });
    this.core.setLayer(0);
    const gradeOf = (s0: Shot): Grade => {
      const m = s0.mix ? s0.mix(t) : null;
      if (m) return blendObj(gradeOf(m.A), gradeOf(m.B), m.k) as Grade;
      const s = s0.part ? s0.part(t) : s0;
      const g: Grade = { ...DEFAULT_GRADE, ...s.look.grade, ...(s.grade ? s.grade(t) : {}) };
      for (const k of ['exposure', 'gamma', 'lift', 'contrast', 'sat'] as const) g[k] = (g[k] ?? 1) * (this.trim[k] ?? 1);
      return g;
    };
    if (two) {
      const [[s0, w0], [s1, w1]] = shots;
      this.core.finish(gradeOf(s0), gradeOf(s1), w1 / Math.max(1e-6, w0 + w1));
    } else this.core.finish(gradeOf(shots[0][0]));
  }

  dispose() {
    this.core.dispose();
  }
}


