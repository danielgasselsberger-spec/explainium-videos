// The 1904 Olympic marathon (St. Louis, 30 August 1904): an original story-explainer in the reference's format, told
// by yarn people on a dusty country road. Facts: FACTS.md.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Sky } from '../../engine/sky';
import { YarnPerson, YarnPose } from '../../engine/yarn';
import { YarnCrowd } from '../../engine/yarncrowd';
import { easeInOutCubic, easeInOutSine, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { MOON_SKY, TRACK_DEFAULT, TrackState } from '../rail/world';
import { buildMarathon, FINISH, ORCHARD, ROAD, START, WATER, World } from './world';
import { DAY, DUSK, EnvKind, HOT, Look, skyLight, TRIM } from '../rail/looks';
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
const RZ = ROAD.z;
const F = FINISH;
const LORZ_Q = V(20, 0, RZ + 0.6); // where Lorz gives up (the car stops for him at x 23)
const BREAK = V(110, 0, RZ + 0.8); // where the car breaks down
const HICKS = (x: number) => V(x, 0, RZ - 0.4);
const CARV = ORCHARD.clone().add(V(3.6, 0, 7.4)); // under the first apple tree
const MEDAL_AT = V(F.x + 6, 0, RZ + 1.6);
/** a running pose */
const running = (t: number, face: YarnPose['face'] = 'neutral', ph = 0): YarnPose => ({ face, arms: 'carry', walk: t * 2.6 + ph, lean: 0.22, bob: 0.04 * Math.abs(Math.sin((t * 2.6 + ph) * Math.PI * 2)) });

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // the hook: Lorz in the back of a motor car, waving, overtaking the runners
      id: 'hook: Lorz rides in a car',
      a: 0, b: wi(15), look: HOT, hand: 0.6, orbit: 6,
      cam: (t) => {
        const x = 160 + 5 * t;
        return { pos: V(x + 3.2, 1.9, RZ + 6.5), tgt: V(x - 1, 1.3, RZ), fov: 48 };
      },
      act: (t, f) => {
        const x = 160 + 5 * t;
        f.carAt(1, x, RZ + 0.8, t);
        f.ride('lorz', 1, { face: 'smug', arms: 'wave', phase: t });
        f.ride('off', 1, { face: 'neutral', arms: 'carry' }, true);
        f.runners(t, 6, x - 12, x + 10, 4, 1.8);
      },
    },
    {
      // "Almost.": Lorz's grin; a snap
      id: 'almost',
      a: wi(15), b: wi(16), look: HOT, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => {
        const x = 160 + 5 * t;
        return { pos: V(x - 0.2, 1.95, RZ + 2.6), tgt: V(x - 0.85, 1.75, RZ + 1.1), fov: snap(t, wi(15) + 0.05, 40, 30) };
      },
      act: (t, f) => {
        const x = 160 + 5 * t;
        f.carAt(1, x, RZ + 0.8, t);
        f.ride('lorz', 1, { face: 'laugh', arms: 'hips' });
      },
    },
    {
      // "St. Louis, in August.": the stadium, packed, under a hot sun
      id: 'St. Louis in August',
      a: wi(16), b: wi(20), look: HOT, dissolve: true, hand: 0.5, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(16), wi(20), V(F.x - 22, 3.4, RZ + 2), V(F.x - 16, 3.0, RZ + 1.4)), tgt: V(F.x, 2.4, RZ), fov: 52 }),
      act: (t, f) => f.stands(t, 0.2),
    },
    {
      // "Over thirty degrees, on dirt roads,": runners in the heat, low on the road
      id: 'thirty degrees, dirt roads',
      a: wi(20), b: wi(26), look: HOT, hand: 0.8,
      cam: (t) => {
        const x = -60 + 2.6 * (t - wi(20));
        return { pos: V(x + 7, 0.6, RZ + 1.6), tgt: V(x, 0.9, RZ - 0.2), fov: 46 };
      },
      grade: () => ({ warm: 0.08 }),
      act: (t, f) => f.runners(t, 16, -66 + 2.6 * (t - wi(20)), -50 + 2.6 * (t - wi(20)), 3, 2.6),
    },
    {
      // "behind officials' cars kicking up dust.": the officials' car in front, the runners coughing in its dust
      id: 'cars kicking up dust',
      a: wi(26), b: wi(32), look: HOT, hand: 0.9,
      cam: (t) => {
        const x = -30 + 3 * (t - wi(26));
        return { pos: V(x - 6, 1.6, RZ + 5), tgt: V(x + 4, 1.0, RZ), fov: 48 };
      },
      act: (t, f) => {
        const x = -30 + 3 * (t - wi(26));
        f.carAt(0, x + 7, RZ - 0.6, t);
        f.dustBehind(x + 7 - 1.8, RZ - 0.6, t, 1);
        f.ride('off', 0, { face: 'smug', arms: 'carry' }, true);
        f.runners(t, 12, x - 4, x + 3, 7, 2.6, 'worried');
      },
    },
    {
      // "And only one water stop.": the water table, one bucket, three cups
      id: 'one water stop',
      a: wi(32), b: wi(37), look: HOT, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(32), wi(37), WATER.clone().add(V(1.9, 1.5, 3.2)), WATER.clone().add(V(1.5, 1.4, 2.6))), tgt: WATER.clone().add(V(-0.1, 0.95, 0)), fov: 44 }),
      act: (t, f) => f.runners(t, 6, WATER.x - 14 + 2.4 * (t - wi(32)), WATER.x - 4 + 2.4 * (t - wi(32)), 21, 2.4, 'worried'),
    },
    {
      // "The organizer wanted to see what happens without water.": the official, pleased, a notebook
      id: 'what happens without water',
      a: wi(37), b: wi(46), look: HOT, aperture: 2, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(37), wi(46), WATER.clone().add(V(-1.2, 1.5, 3.4)), WATER.clone().add(V(-1.0, 1.45, 2.8))), tgt: HEAD(WATER.clone().add(V(-1.4, 0, 0.6)), 0.95), fov: 44 }),
      act: (t, f) => f.put('off', WATER.clone().add(V(-1.4, 0, 0.6)), { face: t > wi(43) ? 'smug' : 'neutral', arms: 'carry', tilt: 0.12 * Math.sin(t * 2) }),
    },
    {
      // "Thirty-two runners started.": the start, thirty-two runners setting off
      id: 'thirty-two started',
      a: wi(46), b: wi(49), look: HOT, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(46), wi(49), V(START.x + 8, 1.9, RZ + 3.6), V(START.x + 7, 1.8, RZ + 3.2)), tgt: V(START.x - 1, 0.9, RZ), fov: 50 }),
      act: (t, f) => {
        const go = Math.max(0, t - wi(47));
        f.runners(t, 32, START.x - 6 + 2 * go, START.x + 0.5 + 2 * go, 31, go > 0 ? 2.6 : 0);
      },
    },
    {
      // "Fourteen finished.": along the road, runners sitting and lying in the dust
      id: 'fourteen finished',
      a: wi(49), b: wi(51), look: HOT, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(49), wi(51), V(71, 2.2, RZ + 3.0), V(70.5, 2.1, RZ + 2.8)), tgt: V(63, 0.3, RZ), fov: 50 }),
      act: (t, f) => f.fallen(t),
    },
    {
      // "Fred Lorz gave up after about nine miles.": he stops, hands on knees
      id: 'Lorz gives up',
      a: wi(51), b: wi(59), look: HOT, aperture: 1.8, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(51), wi(59), LORZ_Q.clone().add(V(2.4, 1.2, 3.4)), LORZ_Q.clone().add(V(1.9, 1.15, 2.8))), tgt: HEAD(LORZ_Q, 0.7), fov: 44 }),
      act: (t, f) => {
        const stop = smoothstep(wi(52), wi(54), t);
        f.put('lorz', LORZ_Q.clone().add(V(-1.5 * (1 - stop), 0, 0)), stop < 0.9 ? running(t, 'worried') : { face: 'sad', arms: 'down', lean: 0.55, bob: -0.05 });
      },
    },
    {
      // "He climbed into a car, and rode along.": the car pulls up, he's in, waving at the runners
      id: 'climbed into a car',
      a: wi(59), b: wi(67), look: HOT, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(59), wi(67), V(LORZ_Q.x + 6, 1.8, RZ + 6), V(LORZ_Q.x + 9, 2.0, RZ + 6.2)), tgt: V(LORZ_Q.x + 3.5, 1.1, RZ), fov: 50 }),
      act: (t, f) => {
        const go = Math.max(0, t - wi(63));
        const x = 23 + 2.2 * go * go;
        f.carAt(1, x, RZ + 0.8, t);
        f.ride('off', 1, { face: 'neutral', arms: 'carry' }, true);
        f.ride('lorz', 1, { face: go > 0 ? 'happy' : 'smug', arms: go > 0 ? 'wave' : 'hips', phase: t });
        f.runners(t, 5, 12 + 2.6 * (t - wi(59)), 20 + 2.6 * (t - wi(59)), 41, 2.6, 'worried');
      },
    },
    {
      // "Then the car broke down.": a puff of smoke, the car dead in the road
      id: 'the car broke down',
      a: wi(67), b: wi(72), look: HOT, aperture: 1.6, hand: 0.7, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(67), wi(72), BREAK.clone().add(V(4.4, 1.8, 4.6)), BREAK.clone().add(V(3.8, 1.7, 4.0))), tgt: BREAK.clone().add(V(0.6, 1.2, 0)), fov: 46 }),
      act: (t, f) => {
        const k = smoothstep(wi(67), wi(70), t);
        f.carAt(1, BREAK.x - 6 * (1 - k) * (1 - k), BREAK.z, t, smoothstep(wi(69), wi(70), t));
        f.ride('off', 1, { face: k > 0.8 ? 'angry' : 'neutral', arms: k > 0.8 ? 'up' : 'carry' }, true);
        f.ride('lorz', 1, { face: 'worried', arms: 'down' });
      },
    },
    {
      // "So he got out, and ran again.": off he goes, fresh as anything
      id: 'ran again',
      a: wi(72), b: wi(79), look: HOT, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(72), wi(79), BREAK.clone().add(V(6, 1.5, 4)), BREAK.clone().add(V(9, 1.5, 3.6))), tgt: BREAK.clone().add(V(4, 1.0, 0)), fov: 46 }),
      act: (t, f) => {
        f.carAt(1, BREAK.x, BREAK.z, t, 0.6);
        f.ride('off', 1, { face: 'angry', arms: 'cross' }, true);
        const u = Math.max(0, t - wi(74));
        f.put('lorz', V(BREAK.x + 1 + 3.2 * u, 0, RZ - 0.6), u > 0 ? running(t, 'happy') : { face: 'happy', arms: 'hips' });
      },
    },
    {
      // "He crossed the finish line first.": he breaks the tape
      id: 'crossed the line first',
      a: wi(79), b: wi(85), look: HOT, dissolve: true, hand: 0.6, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(79), wi(85), V(F.x + 5, 1.6, RZ + 2.6), V(F.x + 4.4, 1.55, RZ + 2.2)), tgt: V(F.x - 1, 1.2, RZ), fov: 48 }),
      act: (t, f) => {
        f.stands(t, smoothstep(wi(82), wi(84), t));
        const x = F.x - 7 + 3.0 * (t - wi(79));
        f.world.tape.scale.z = x > F.x ? 0.001 : 1;
        f.put('lorz', V(x, 0, RZ), x > F.x ? { face: 'laugh', arms: 'up' } : running(t, 'happy'));
      },
    },
    {
      // "The crowd cheered.": the stands on their feet
      id: 'the crowd cheered',
      a: wi(85), b: wi(88), look: HOT, hand: 0.7, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(85), wi(88), V(F.x - 4, 1.8, RZ + 1), V(F.x - 3, 2.0, RZ + 0.6)), tgt: V(F.x, 2.4, RZ + 8), fov: 50 }),
      act: (t, f) => {
        f.world.tape.scale.z = 0.001;
        f.stands(t, 1);
      },
    },
    {
      // "He was about to get his medal.": the official holds out the medal; Lorz, smug
      id: 'about to get his medal',
      a: wi(88), b: wi(95), look: HOT, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(88), wi(95), MEDAL_AT.clone().add(V(0.6, 1.5, 3.6)), MEDAL_AT.clone().add(V(0.5, 1.45, 3.0))), tgt: MEDAL_AT.clone().add(V(0.4, 1.0, 0)), fov: 44 }),
      act: (t, f) => {
        f.world.tape.scale.z = 0.001;
        f.stands(t, 0.5);
        f.put('off', MEDAL_AT.clone().add(V(1.1, 0, 0)), { face: 'happy', arms: 'carry', turn: -0.6 });
        f.propIn('medal', 'off', 0.05);
        f.put('lorz', MEDAL_AT.clone().add(V(-0.3, 0, 0.1)), { face: 'smug', arms: 'hips', turn: 0.4 });
      },
    },
    {
      // "Then someone mentioned the car.": his face; a snap
      id: 'someone mentioned the car',
      a: wi(95), b: wi(100), look: HOT, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(95), wi(100), MEDAL_AT.clone().add(V(-0.1, 1.25, 2.4)), MEDAL_AT.clone().add(V(-0.12, 1.22, 2.1))), tgt: HEAD(MEDAL_AT.clone().add(V(-0.3, 0, 0.1)), 0.92), fov: snap(t, wi(98) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.world.tape.scale.z = 0.001;
        f.put('lorz', MEDAL_AT.clone().add(V(-0.3, 0, 0.1)), { face: t > wi(98) ? 'shock' : 'smug', arms: 'hips', turn: 0.4 });
      },
    },
    {
      // "Lorz said it was a joke. He was banned.": he laughs it off; the official points him out
      id: 'a joke: banned',
      a: wi(100), b: wi(109), look: HOT, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(100), wi(109), MEDAL_AT.clone().add(V(0.6, 1.5, 3.8)), MEDAL_AT.clone().add(V(0.5, 1.45, 3.2))), tgt: MEDAL_AT.clone().add(V(0.4, 1.0, 0)), fov: 44 }),
      act: (t, f) => {
        f.world.tape.scale.z = 0.001;
        const ban = t > wi(106);
        f.put('off', MEDAL_AT.clone().add(V(1.1, 0, 0)), { face: ban ? 'angry' : 'worried', arms: ban ? 'point' : 'cross', turn: -0.6 });
        f.put('lorz', MEDAL_AT.clone().add(V(-0.3 - (ban ? 1.2 * smoothstep(wi(107), wi(108) + 0.4, t) : 0), 0, 0.1)), ban ? { face: 'sad', arms: 'down', walk: t, turn: 0.9 } : { face: 'laugh', arms: 'up', armsFrom: 'hips', armsK: 1 });
      },
    },
    {
      // "The real winner was Thomas Hicks.": Hicks, on the road, barely running
      id: 'Thomas Hicks',
      a: wi(109), b: wi(115), look: HOT, dissolve: true, aperture: 1.6, hand: 0.8,
      cam: (t) => {
        const x = 240 + 1.2 * (t - wi(109));
        return { pos: V(x + 2.6, 1.3, RZ + 2.6), tgt: HEAD(HICKS(x), 0.75), fov: 44 };
      },
      act: (t, f) => {
        const x = 240 + 1.2 * (t - wi(109));
        f.put('hicks', HICKS(x), { ...running(t * 0.6, 'sad'), lean: 0.4, unravel: 0.25 });
      },
    },
    {
      // "His trainers kept him going with raw eggs, brandy, and strychnine.": a trainer beside him with an egg, then the bottle
      id: 'eggs, brandy, strychnine',
      a: wi(115), b: wi(126), look: HOT, aperture: 1.6, hand: 0.7,
      cam: (t) => {
        const x = 246 + 1.2 * (t - wi(115));
        return { pos: V(x + 2.8, 1.4, RZ + 3.0), tgt: V(x - 0.2, 1.0, RZ), fov: 44 };
      },
      act: (t, f) => {
        const x = 246 + 1.2 * (t - wi(115));
        f.put('hicks', HICKS(x), { ...running(t * 0.6, 'sad'), lean: 0.4, unravel: 0.25 });
        f.put('trainer', V(x + 0.2, 0, RZ + 0.75), { ...running(t * 0.6, 'happy', 0.5), arms: 'carry', lean: 0.15 });
        f.propIn(t < wi(122) ? 'egg' : t < wi(125) ? 'bottle' : 'poison', 'trainer', 0.08);
      },
    },
    {
      // "Rat poison, in small doses.": the little green bottle, close; a snap
      id: 'rat poison',
      a: wi(126), b: wi(131), look: HOT, aperture: 3, shutterMax: 0.25,
      cam: (t) => {
        const x = 259 + 1.2 * (t - wi(126));
        return { pos: V(x + 1.4, 1.1, RZ + 3.0), tgt: V(x + 0.3, 0.75, RZ + 0.9), fov: snap(t, wi(127) - 0.1, 40, 30) };
      },
      act: (t, f) => {
        const x = 259 + 1.2 * (t - wi(126));
        f.put('trainer', V(x - 0.4, 0, RZ + 0.2), { face: 'smug', arms: 'carry', walk: t * 1.6 });
        f.world.poison.position.set(x + 0.3, 0.8, RZ + 0.95);
        f.world.poison.rotation.set(0, 0.3, 0);
      },
    },
    {
      // "Back then, a stimulant.": Hicks's eyes go wide; he bounces on
      id: 'a stimulant',
      a: wi(131), b: wi(135), look: HOT, aperture: 2.2, shutterMax: 0.3,
      cam: (t) => {
        const x = 265 + 2.6 * (t - wi(131));
        return { pos: V(x + 2.2, 1.25, RZ + 2.2), tgt: HEAD(HICKS(x), 0.9), fov: snap(t, wi(133) - 0.1, 44, 34) };
      },
      act: (t, f) => {
        const x = 265 + 2.6 * (t - wi(131));
        f.put('hicks', HICKS(x), { ...running(t * 1.2, 'shock'), bob: 0.1 * Math.abs(Math.sin(t * 9)), unravel: 0.25 });
      },
    },
    {
      // "He was half carried over the line, in the slowest winning time in Olympic history.": two trainers carry him over, the clock at 3:28
      id: 'half carried over the line',
      a: wi(135), b: wi(150), look: HOT, dissolve: true, hand: 0.6, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(135), wi(150), V(F.x - 9, 1.7, RZ + 2.4), V(F.x - 8.5, 1.9, RZ + 2.2)), tgt: V(F.x - 1, 1.8, RZ - 0.3), fov: 52 }),
      act: (t, f) => {
        const x = F.x - 4 + 1.1 * (t - wi(135));
        f.stands(t, 0.6);
        f.world.tape.scale.z = x > F.x ? 0.001 : 1;
        f.world.clock.set(3, 28);
        f.put('hicks', HICKS(x).add(V(0, 0, 0.4)), { face: 'sad', arms: 'up', bob: 0.12, lean: 0.3, walk: t * 0.8, unravel: 0.3 });
        f.put('trainer', HICKS(x).add(V(0, 0, 1.15)), { face: 'worried', arms: 'up', walk: t * 0.8 });
        f.put('trainer2', HICKS(x).add(V(0, 0, -0.35)), { face: 'worried', arms: 'up', walk: t * 0.8 + 0.5 });
      },
    },
    {
      // "Fourth place went to a Cuban who stopped to eat apples from an orchard.": Carvajal at an apple tree
      id: 'a Cuban in the orchard',
      a: wi(150), b: wi(164), look: HOT, dissolve: true, aperture: 1.6, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(150), wi(164), CARV.clone().add(V(2.8, 1.6, 3.6)), CARV.clone().add(V(2.0, 1.45, 2.8))), tgt: HEAD(CARV, 0.7), fov: 46 }),
      act: (t, f) => {
        const k = smoothstep(wi(150), wi(157), t);
        f.put('carv', CARV.clone().add(V(4 * (1 - k), 0, 3 * (1 - k))), k < 0.95 ? running(t, 'happy') : { face: 'happy', arms: 'carry', tilt: 0.2 });
        if (k > 0.95) f.propIn('apple', 'carv', 0.08);
      },
    },
    {
      // "They were rotten.": his face, going green; a snap
      id: 'they were rotten',
      a: wi(164), b: wi(167), look: HOT, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(164), wi(167), CARV.clone().add(V(0.6, 1.25, 2.4)), CARV.clone().add(V(0.55, 1.22, 2.1))), tgt: HEAD(CARV, 0.92), fov: snap(t, wi(165) - 0.1, 42, 32) }),
      grade: () => ({ warm: -0.12 }),
      act: (t, f) => {
        f.put('carv', CARV, { face: 'sad', arms: 'carry', tilt: -0.2 });
        f.propIn('apple', 'carv', 0.08);
      },
    },
    {
      // "So he lay down for a nap.": flat out under the tree, eyes shut
      id: 'a nap',
      a: wi(167), b: wi(174), look: HOT, aperture: 1.6, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(167), wi(174), CARV.clone().add(V(1.6, 2.0, 2.0)), CARV.clone().add(V(1.3, 1.8, 1.7))), tgt: CARV.clone().add(V(0, 0.2, -0.5)), fov: 46 }),
      act: (t, f) => f.put('carv', CARV, { face: 'happy', arms: 'down', lean: -1.45, blink: true, tilt: 0.05 * Math.sin(t * 1.5) }),
    },
    {
      // "And still came fourth.": he trots over the line, pleased; the board says 4
      id: 'still came fourth',
      a: wi(174), b: wi(178), look: DAY, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(174), wi(178), V(F.x + 4, 1.5, RZ + 2.6), V(F.x + 3.6, 1.45, RZ + 2.3)), tgt: HEAD(V(F.x + 0.4, 0, RZ), 0.6), fov: 46 }),
      act: (t, f) => {
        f.world.tape.scale.z = 0.001;
        f.stands(t, 0.3);
        f.put('carv', V(F.x - 2 + 1.6 * (t - wi(174)), 0, RZ), { ...running(t * 0.7, 'smug'), arms: 'wave', phase: t });
      },
    },
    {
      // "And the car? It never finished.": evening; the broken car alone by the road, a last wisp of smoke
      id: 'the car never finished',
      a: wi(178), b: END, look: DUSK, dissolve: true, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(178), END, BREAK.clone().add(V(5, 1.5, 5.5)), BREAK.clone().add(V(4, 1.4, 4.6))), tgt: BREAK.clone().add(V(0.4, 1.0, 0)), fov: 46 }),
      act: (t, f) => f.carAt(1, BREAK.x, BREAK.z, t, 0),
    },
  ];
  joinAt(S, 'Lorz gives up', wi(59), 1.0);
  joinAt(S, 'about to get his medal', wi(95), 0.8);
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
type Who = 'lorz' | 'hicks' | 'carv' | 'off' | 'trainer' | 'trainer2';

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
    this.world = buildMarathon(s);
    this.cast = {
      // Fred Lorz: cream wool, no hat
      lorz: new YarnPerson({ wool: '#b4a284', wool2: '#7a5a3a', button: '#2a1e1a', hat: 'none', height: 1.15, seed: 91 }),
      // Thomas Hicks: blue wool, a white cap
      hicks: new YarnPerson({ wool: '#3a6ab0', wool2: '#efe2c2', button: '#2a1e1a', hat: 'cap', hatColor: '#a8a090', height: 1.15, seed: 92 }),
      // Andarin Carvajal: brown wool, a dark beret
      carv: new YarnPerson({ wool: '#9a6a3a', wool2: '#f0e0c0', button: '#2a1e1a', hat: 'beanie', hatColor: '#2a2428', height: 1.1, seed: 93 }),
      // the official: black wool, a black cap
      off: new YarnPerson({ wool: '#2e2a36', wool2: '#c8c0d8', button: '#efe2c2', hat: 'cap', hatColor: '#1a1418', height: 1.25, seed: 94 }),
      // Hicks's trainers: green and grey
      trainer: new YarnPerson({ wool: '#4a7a4a', wool2: '#e8d8b0', button: '#efe2c2', hat: 'beanie', hatColor: '#5a3a2a', height: 1.2, seed: 95 }),
      trainer2: new YarnPerson({ wool: '#8a8a96', wool2: '#f4f0e6', button: '#2a1e1a', hat: 'beanie', hatColor: '#3a2a22', height: 1.2, seed: 96 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.group);
      a.hide();
    }
    this.workers = new YarnCrowd({ wool: '#e8e2d4', plume: '#e8e2d4', helmet: '#8a2a2a', n: 140, seed: 91 });
    this.blue = new YarnCrowd({ wool: '#c8a84a', plume: '#efe2c2', helmet: '#3a4a7a', n: 140, seed: 92 });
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

  trackSet(st: TrackState) {
    this.world.track.set(st);
    this.gap = st.gap;
  }
  private gap = TRACK_DEFAULT.gap;

  /** car i with its middle at x (facing +x), wheels turned for x; smoke 0..1 from the bonnet */
  carAt(i: number, x: number, z: number, t: number, smoke = 0) {
    const c = this.world.cars[i];
    c.group.position.set(x, 0.02 * Math.sin(t * 20) * (smoke > 0 ? 0 : 1), z);
    c.group.rotation.set(0, 0, 0);
    c.wheels.forEach((w) => (w.rotation.z = -x / 0.42));
    c.puff.visible = smoke > 0.01;
    c.puff.scale.setScalar(0.3 + 0.5 * smoke + 0.05 * Math.sin(t * 6));
    c.puff.position.set(1.3, 1.5 + 0.6 * smoke, 0);
  }
  /** a hero riding in car i: the back seat, or the driver's seat */
  ride(who: Who, i: number, pose: YarnPose, driver = false) {
    const g = this.world.cars[i].group;
    this.put(who, g.position.clone().add(V(driver ? 0.45 : -0.85, 0.62, driver ? 0.3 : -0.2)), pose);
  }
  /** a dust cloud trailing behind x (k: thickness) */
  dustBehind(x: number, z: number, t: number, k: number) {
    const d = this.world.dust;
    const M = new THREE.Matrix4();
    const n = Math.floor(40 * k);
    for (let i = 0; i < n; i++) {
      const age = (t * 0.6 + i / n) % 1;
      const s = 0.15 + age * 0.8;
      M.compose(V(x - age * 9 + hash(i, 1) * 0.6, 0.3 + age * 1.4, z + (hash(i, 2) - 0.5) * 2.4 * (0.4 + age)), new THREE.Quaternion(), V(s, s * 0.7, s));
      d.setMatrixAt(i, M);
    }
    d.count = n;
    d.instanceMatrix.needsUpdate = true;
  }
  /** n runners spread from x0 to x1 along the road, running at speed (0: standing at the start) */
  runners(t: number, n: number, x0: number, x1: number, seed: number, speed: number, _face?: string) {
    for (let i = 0; i < n; i++) {
      const x = lerp(x0, x1, hash(i, seed)) + (speed > 0 ? 0.3 * Math.sin(t * 0.7 + i) : 0);
      const z = RZ + (hash(i, seed + 1) - 0.5) * 4.6;
      const cp = this.core.camera.position;
      if (Math.hypot(x - cp.x, z - cp.z) < 3.2) continue;
      (i % 2 ? this.workers : this.blue).put({ x, z, yaw: Math.PI / 2, run: speed > 0 ? t * 1.8 + hash(i, seed + 2) * 3 : undefined, lean: speed > 0 ? 0.2 : 0, pike: false });
    }
  }
  /** runners who gave up: sitting and lying by the road */
  fallen(t: number) {
    for (let i = 0; i < 12; i++) {
      const x = 52 + i * 1.3 + hash(i, 3) * 0.8;
      const z = RZ + (i % 2 ? 2.0 : -2.0) + (hash(i, 4) - 0.5) * 0.6;
      const cp = this.core.camera.position;
      if (Math.hypot(x - cp.x, z - cp.z) < 3.5) continue;
      (i % 2 ? this.workers : this.blue).put({ x, z, yaw: hash(i, 5) * 6.28, lean: i % 3 ? 1.3 : 0.5, y: i % 3 ? -0.1 : 0, pike: false });
    }
  }
  /** the stadium's crowd on the stands; cheer 0..1 jumps them */
  stands(t: number, cheer: number) {
    let i = 0;
    for (const s of [-1, 1])
      for (let k = 0; k < 5; k++)
        for (let j = 0; j < 22; j++) {
          const x = FINISH.x - 19 + j * 1.75 + hash(i, 1) * 0.6;
          const z = FINISH.z + s * (6 + k * 1.2);
          const jump = cheer * 0.18 * Math.max(0, Math.sin(t * 8 + i * 1.7));
          (i % 2 ? this.workers : this.blue).put({ x, z, yaw: s > 0 ? Math.PI : 0, y: 0.5 + k * 0.5 + jump, pike: false, scale: 0.9 });
          i++;
        }
  }
  /** a prop held in front of a hero's hands */
  propIn(kind: 'medal' | 'egg' | 'bottle' | 'poison' | 'apple', who: Who, dy: number) {
    const o = this.world[kind] as THREE.Object3D;
    this.cast[who].group.updateMatrixWorld(true);
    o.position.copy(this.cast[who].handPos(-1)).add(V(0, dy, 0));
    o.lookAt(this.core.camera.position.x, o.position.y, this.core.camera.position.z);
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
    for (const p2 of w.train.smoke) p2.position.y = -50;
    for (const c of w.cars) c.group.position.y = -60;
    w.dust.count = 0;
    w.tape.scale.z = 1;
    w.clock.set(2, 15);
    for (const o of [w.medal, w.egg, w.bottle, w.poison, w.apple]) o.position.set(0, -60, 0);
    this.trackSet(TRACK_DEFAULT);
    this.workers.begin();
    this.blue.begin();
    p.act?.(t, this);
    this.workers.end();
    this.blue.end();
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


