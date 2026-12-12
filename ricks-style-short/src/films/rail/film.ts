// Why old railways had gaps: an original story-explainer in the reference's format (the user asked for Ricks Clips'
// railway topic; our own script, cast and sets), told by yarn people (engine/yarn.ts) on the Bucket film's machinery.
// Facts: FACTS.md.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Sky } from '../../engine/sky';
import { YarnPerson, YarnPose } from '../../engine/yarn';
import { YarnCrowd } from '../../engine/yarncrowd';
import { easeInOutCubic, easeInOutSine, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { BENCH, buildWorld, GANG_X, GAUGE, JOINT, KINK_X, kinkZ, MOON_SKY, POUR_X, RAIL_TOP, THERMO, TRACK_DEFAULT, TrackState, World } from './world';
import { DAY, DUSK, EnvKind, HOT, LAB_L, Look, skyLight, TRIM } from './looks';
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
const RZ = GAUGE / 2; // the near rail's z
const T = { ...TRACK_DEFAULT };
const tr = (o: Partial<TrackState>): TrackState => ({ ...T, ...o });
/** the thermometer's column height for a temperature (the scale: -10 °C at the bottom, 50 at the top of 2.3 m board) */
export function level(deg: number) {
  const v = (960 - ((deg + 10) / 60) * 880) / 1024;
  return 3.3 - v * 2.3 - 1.2;
}
const ENG_K = V(KINK_X - 4.2, 0, 2.4);

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // the hook: low at a joint, the knitted train thunders through, bouncing on every gap
      id: 'hook: the train over the gaps',
      a: 0, b: wi(13), look: DAY, shutterMax: 0.5,
      cam: (t) => ({ pos: move(t, 0, wi(13), V(3.2, 0.75, 4.4), V(2.6, 0.72, 4.0)), tgt: V(-5, 1.0, 0.2), fov: 46 }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.trainAt(-34 + 21 * t, t);
      },
    },
    {
      // "On purpose.": the engineer beside the joint, pleased with it; a snap
      id: 'on purpose: the engineer',
      a: wi(13), b: wi(15), look: DAY, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(13), wi(15), V(1.4, 1.05, 4.6), V(1.3, 1.02, 4.2)), tgt: HEAD(V(0.6, 0, 2.1)), fov: snap(t, wi(14) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.put('eng', V(0.6, 0, 2.1), { face: 'smug', arms: 'hips' });
      },
    },
    {
      // "Every few metres, the rail just stopped.": along the rail at its own height, joint after joint
      id: 'along the rail: gap after gap',
      a: wi(15), b: wi(22), look: DAY, hand: 0.6, orbit: 0,
      cam: (t) => {
        const x = lerp(-10, 3, remap(t, wi(15), wi(22)));
        return { pos: V(x, RAIL_TOP + 0.38, RZ + 0.42), tgt: V(x + 6, RAIL_TOP - 0.05, RZ - 0.05), fov: 44 };
      },
      act: (t, f) => f.trackSet(tr({})),
    },
    {
      // "A tiny gap.": the gap, close
      id: 'a tiny gap',
      a: wi(22), b: wi(25), look: DAY, aperture: 3,
      cam: (t) => ({ pos: move(t, wi(22), wi(25), V(6.35, RAIL_TOP + 0.24, RZ + 0.46), V(6.25, RAIL_TOP + 0.2, RZ + 0.38)), tgt: V(6, RAIL_TOP - 0.02, RZ), fov: 34 }),
      act: (t, f) => f.trackSet(tr({})),
    },
    {
      // "That's the clickety-clack.": the wheels drop into a gap and out again
      id: 'clickety-clack: the wheels',
      a: wi(25), b: wi(28), look: DAY, hand: 1.2, shutterMax: 0.4,
      cam: (t) => ({ pos: move(t, wi(25), wi(28), V(13.4, 0.75, 4.0), V(13.0, 0.72, 3.6)), tgt: V(11.8, 0.65, 0.8), fov: 42 }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.trainAt(2 + 13 * (t - wi(25)), t);
      },
    },
    {
      // "The reason: steel grows in the heat.": a hot day, the thermometer climbs and the gap by it closes
      id: 'steel grows in the heat',
      a: wi(28), b: wi(35), look: HOT, aperture: 1.6,
      cam: (t) => ({ pos: move(t, wi(28), wi(35), V(58.6, 1.25, 6.6), V(58.2, 1.2, 5.6)), tgt: V(57.4, 1.15, 1.2), fov: 46 }),
      act: (t, f) => {
        const k = smoothstep(wi(29), wi(34) + 0.2, t);
        f.trackSet(tr({ gap: lerp(0.06, 0.006, k) }));
        f.thermo(lerp(14, 41, k));
        f.put('eng', V(55.6, 0, 2.7), { face: k > 0.5 ? 'worried' : 'neutral', arms: 'down', turn: 0.3 });
      },
    },
    {
      // "A long rail on a summer day gets longer, and with nowhere to go, it bends.": one long rail bends sideways
      id: 'nowhere to go: it bends',
      a: wi(35), b: wi(51), look: HOT, hand: 0.7,
      cam: (t) => ({ pos: move(t, wi(35), wi(51), V(KINK_X - 24, 4.6, 6.5), V(KINK_X - 11, 3.0, 4.4)), tgt: V(KINK_X, 0.3, 0), fov: 46 }),
      act: (t, f) => {
        const k = smoothstep(wi(46), wi(50) + 0.2, t);
        f.trackSet(tr({ gap: 0, kink: 0.55 * k }));
        f.put('eng', ENG_K, { face: k > 0.3 ? 'shock' : 'neutral', arms: k > 0.3 ? 'flail' : 'down', phase: t, unravel: smoothstep(wi(50), wi(51), t) * 0.5 });
      },
    },
    {
      // "So engineers gave it room.": the foreman shows the gap, the engineer approves
      id: 'they gave it room',
      a: wi(51), b: wi(56), look: DAY, aperture: 2,
      cam: (t) => ({ pos: move(t, wi(51), wi(56), V(18.9, 1.25, 4.3), V(18.7, 1.2, 3.8)), tgt: V(18.1, 0.75, 1.0), fov: 44 }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.put('boss', V(17.3, 0, 1.9), { face: 'happy', arms: 'point', turn: -0.4 });
        f.put('eng', V(19.2, 0, 2.0), { face: 'happy', arms: 'hips' });
      },
    },
    {
      // "But every gap was a pothole.": at the gap, a wheel rolling up to it
      id: 'a pothole',
      a: wi(56), b: wi(62), look: DAY, aperture: 2.5,
      cam: (t) => ({ pos: move(t, wi(56), wi(62), V(24.5, RAIL_TOP + 0.16, RZ + 0.55), V(24.4, RAIL_TOP + 0.13, RZ + 0.5)), tgt: V(23.6, RAIL_TOP + 0.02, RZ), fov: 38 }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.trainAt(16 + 2.8 * (t - wi(56)), t);
      },
    },
    {
      // "Every wheel slammed into it.": side on, the whole train hammering over the joints
      id: 'every wheel slammed into it',
      a: wi(62), b: wi(67), look: DAY, hand: 1.8, shutterMax: 0.4,
      cam: (t) => ({ pos: move(t, wi(62), wi(67), V(36, 1.1, 6.4), V(36.5, 1.05, 5.8)), tgt: V(36, 1.0, 0), fov: 46, roll: 0.012 * Math.sin(t * 40) }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.trainAt(20 + 11 * (t - wi(62)), t, 2.2);
      },
    },
    {
      // "Rails cracked, wheels wore out,": a cracked rail end
      id: 'rails cracked',
      a: wi(67), b: wi(72), look: DAY, aperture: 3,
      cam: (t) => ({ pos: move(t, wi(67), wi(72), V(76.45, RAIL_TOP + 0.3, RZ + 0.75), V(76.3, RAIL_TOP + 0.25, RZ + 0.6)), tgt: V(75.85, RAIL_TOP - 0.06, RZ), fov: 34 }),
      act: (t, f) => f.trackSet(tr({ cracks: true })),
    },
    {
      // "and whole gangs did nothing but fix joints.": the gang along the line, hammering; the foreman in front
      id: 'gangs fixing joints',
      a: wi(72), b: wi(80), look: DAY, hand: 0.8,
      cam: (t) => ({ pos: move(t, wi(72), wi(80), V(GANG_X + 9, 2.8, 5.8), V(GANG_X + 4, 2.2, 4.6)), tgt: V(GANG_X - 6, 0.4, 0), fov: 46 }),
      act: (t, f) => {
        f.trackSet(tr({ cracks: true }));
        gang(f, t, GANG_X - 30, GANG_X + 18);
        f.put('boss', V(GANG_X + 0.6, 0, 1.6), { face: 'angry', arms: 'up', lean: 0.1 });
        f.hammerIn('boss', -0.6 + 1.2 * Math.abs(Math.sin(t * 4)));
      },
    },
    {
      // "Then, in 1895, a German chemist named Hans Goldschmidt mixed aluminium with rust.": his laboratory
      id: 'Goldschmidt in his laboratory',
      a: wi(80), b: wi(93), look: LAB_L, dissolve: true, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(80), wi(93), BENCH.clone().add(V(0.7, 1.6, 3.9)), BENCH.clone().add(V(0.35, 1.4, 2.4))), tgt: BENCH.clone().add(V(-0.1, 1.05, -0.3)), fov: 44 }),
      act: (t, f) => f.put('chem', BENCH.clone().add(V(-0.2, 0.32, -0.75)), { face: 'happy', arms: 'carry', phase: t, tilt: 0.08 * Math.sin(t * 2.2) }),
    },
    {
      // "Light it, and it makes liquid iron.": the crucible flares; he unravels a little
      id: 'light it: liquid iron',
      a: wi(93), b: wi(100), look: LAB_L, aperture: 2, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(93), wi(100), BENCH.clone().add(V(1.0, 1.35, 1.7)), BENCH.clone().add(V(0.85, 1.3, 1.45))), tgt: BENCH.clone().add(V(0.1, 1.15, -0.25)), fov: snap(t, wi(98) - 0.1, 44, 34) }),
      act: (t, f) => {
        const lit = smoothstep(wi(93) + 0.15, wi(93) + 0.4, t);
        f.labFire(lit, t);
        f.put('chem', BENCH.clone().add(V(-0.2, 0.32, -0.75)), { face: lit > 0.5 ? 'shock' : 'happy', arms: lit > 0.5 ? 'up' : 'carry', armsFrom: 'carry', armsK: lit, unravel: 0.35 * lit });
      },
    },
    {
      // "Pour it between two rails, and they become one.": out on the line, the iron poured into a joint
      id: 'pour it: they become one',
      a: wi(100), b: wi(109), look: DAY, dissolve: true, aperture: 2, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(100), wi(109), V(POUR_X + 1.7, 1.05, 2.8), V(POUR_X + 1.3, 0.95, 2.3)), tgt: V(POUR_X, 0.55, RZ), fov: snap(t, wi(107) - 0.1, 44, 35) }),
      act: (t, f) => {
        const pour = remap(t, wi(101), wi(106));
        const cool = remap(t, wi(106), wi(109) + 0.5);
        f.trackSet(tr({ weld: pour, glow: pour > 0 ? 1 - 0.7 * cool : 0 }));
        f.pour(pour > 0 && pour < 1 ? 1 : 0, t, 1 - cool * 0.5);
        f.put('chem', V(POUR_X - 1.4, 0, 2.0), { face: t > wi(107) ? 'laugh' : 'happy', arms: t > wi(107) ? 'up' : 'hips', armsFrom: 'hips', armsK: smoothstep(wi(107), wi(107) + 0.3, t) });
      },
    },
    {
      // "But one rail, kilometres long, would buckle on the first hot day.": the welded line to the horizon
      id: 'one rail, kilometres long',
      a: wi(109), b: wi(121), look: DAY, hand: 0.5, orbit: 6,
      cam: (t) => ({ pos: move(t, wi(109), wi(121), V(-36, 14, 11), V(-12, 9.5, 7)), tgt: V(110, 0, 0), fov: 46 }),
      act: (t, f) => f.trackSet(tr({ gap: 0 })),
    },
    {
      // "Everyone knew that.": a crowd of engineers, nodding; the foreman, arms crossed
      id: 'everyone knew that',
      a: wi(121), b: wi(124), look: DAY, hand: 0.7,
      cam: (t) => ({ pos: move(t, wi(121), wi(124), V(41.2, 1.35, 0.6), V(41.0, 1.3, 1.0)), tgt: V(40.4, 1.0, 5.2), fov: 46 }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        f.put('boss', V(40.4, 0, 4.0), { face: 'smug', arms: 'cross' });
        for (let i = 0; i < 34; i++) f.blue.put({ x: 36 + hash(i, 1) * 9, z: 5 + hash(i, 2) * 6, yaw: Math.PI + (hash(i, 3) - 0.5) * 0.6, lean: 0.12 + 0.12 * Math.sin(t * 7 + i), pike: false });
      },
    },
    {
      // "So the railways did something strange. They didn't give the rail room.": the engineer baffled, the foreman points
      id: 'something strange',
      a: wi(124), b: wi(136), look: DAY, aperture: 1.8,
      cam: (t) => ({ pos: move(t, wi(124), wi(136), V(47.8, 1.25, 3.6), V(47.3, 1.2, 3.1)), tgt: V(46.2, 0.9, 0.6), fov: 44 }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        f.put('eng', V(45.4, 0, 1.4), { face: t > wi(130) ? 'shock' : 'worried', arms: 'cross', tilt: 0.15 });
        f.put('boss', V(47.0, 0, 1.0), { face: 'smug', arms: 'point', turn: -0.5 });
      },
    },
    {
      // "They took it away.": the foreman, smug; a snap
      id: 'they took it away',
      a: wi(136), b: wi(140), look: DAY, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(136), wi(140), V(47.6, 1.12, 3.0), V(47.5, 1.1, 2.7)), tgt: HEAD(V(47.0, 0, 1.0), 1.08), fov: snap(t, wi(138) - 0.1, 42, 31) }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        f.put('eng', V(45.4, 0, 1.4), { face: 'shock', arms: 'cross' });
        f.put('boss', V(47.0, 0, 1.0), { face: 'smug', arms: 'hips' });
      },
    },
    {
      // "They welded it, stretched it, and clamped it down so hard it simply can't grow.": the gang clamping the rail
      id: 'welded, stretched, clamped',
      a: wi(140), b: wi(155), look: DAY, hand: 0.9,
      cam: (t) => ({ pos: move(t, wi(140), wi(155), V(52, 0.85, 2.0), V(45.5, 0.9, 1.9)), tgt: V(39, 0.45, 0.3), fov: 46 }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        gang(f, t, 26, 44);
        f.put('boss', V(43.2, 0, 1.55), { face: 'angry', arms: 'up', lean: 0.1 });
        f.hammerIn('boss', -0.6 + 1.2 * Math.abs(Math.sin(t * 4.4)));
      },
    },
    {
      // "The heat turns into force, locked inside the steel.": the rail, close, a glow of force running in it
      id: 'force locked inside the steel',
      a: wi(155), b: wi(164), look: HOT, aperture: 2.5, hand: 0.6,
      cam: (t) => {
        const x = lerp(62, 66, remap(t, wi(155), wi(164)));
        return { pos: V(x, RAIL_TOP + 0.32, RZ + 0.5), tgt: V(x + 2.6, RAIL_TOP - 0.02, RZ), fov: 40 };
      },
      act: (t, f) => f.trackSet(tr({ gap: 0, force: smoothstep(wi(157), wi(160), t) * (0.75 + 0.25 * Math.sin(t * 9)) })),
    },
    {
      // "In Britain, rails are set for twenty-seven degrees.": the thermometer, its column on the red mark
      id: 'set for twenty-seven degrees',
      a: wi(164), b: wi(172), look: DAY, aperture: 2,
      cam: (t) => ({ pos: move(t, wi(164), wi(172), V(58.9, 2.15, 5.4), V(58.1, 2.05, 4.1)), tgt: V(57.1, 2.0, 2.65), fov: 42 }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        f.thermo(lerp(20, 27, smoothstep(wi(166), wi(170) + 0.4, t)));
        f.put('eng', V(56.0, 0, 2.9), { face: 'happy', arms: 'point', turn: 0.5 });
      },
    },
    {
      // "Hotter, the steel pushes. Colder, it pulls. It never moves.": the engineer pushes, pulls, and gives up
      id: 'pushes, pulls, never moves',
      a: wi(172), b: wi(182), look: DAY, hand: 0.8,
      cam: (t) => ({ pos: move(t, wi(172), wi(182), V(59.7, 1.15, 4.1), V(59.3, 1.1, 3.6)), tgt: V(57.7, 0.85, 1.5), fov: 42 }),
      grade: (t) => ({ warm: t < wi(176) ? 0.1 : t < wi(179) ? -0.07 : 0.025 }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        const hot = t < wi(176);
        const cold = !hot && t < wi(179);
        f.thermo(hot ? 40 : cold ? 2 : 27);
        f.put('eng', V(57.9, 0, 1.5), { face: hot || cold ? 'angry' : 'smug', arms: hot ? 'carry' : cold ? 'carry' : 'cross', lean: hot ? 0.35 : cold ? -0.3 : 0, turn: hot || cold ? -1.2 : 0, bob: hot || cold ? 0.02 * Math.sin(t * 20) : 0 });
      },
    },
    {
      // "No gaps. No clack.": the train glides past on the welded line
      id: 'no gaps, no clack',
      a: wi(182), b: wi(186), look: DAY, hand: 0.5,
      cam: (t) => {
        const xh = 60 + 10 * (t - wi(182));
        return { pos: V(xh - 1, 2.8, 6.4), tgt: V(xh - 4.5, 1.2, 0), fov: 44 };
      },
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        f.trainAt(60 + 10 * (t - wi(182)), t);
      },
    },
    {
      // "Most of the time.": the engineer, suddenly worried; a snap
      id: 'most of the time',
      a: wi(186), b: wi(190), look: DAY, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(186), wi(190), V(105.6, 1.08, 5.3), V(105.5, 1.06, 4.9)), tgt: HEAD(V(105, 0, 3)), fov: snap(t, wi(188) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        f.put('eng', V(105, 0, 3), { face: t > wi(187) ? 'worried' : 'happy', arms: 'down' });
      },
    },
    {
      // "On the hottest days, the force can still win, and the track bends sideways.": down the line, it kinks
      id: 'the track bends sideways',
      a: wi(190), b: wi(204), look: HOT, hand: 0.7,
      cam: (t) => ({ pos: move(t, wi(190), wi(204), V(KINK_X - 28, 3.4, 1.4), V(KINK_X - 20, 2.8, 1.0)), tgt: V(KINK_X + 6, 0.2, 0), fov: 44 }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0, kink: 0.6 * smoothstep(wi(198), wi(203), t), force: 0.5 * smoothstep(wi(194), wi(198), t) }));
        f.put('eng', ENG_K, { face: t > wi(200) ? 'shock' : 'worried', arms: t > wi(200) ? 'flail' : 'down', phase: t, unravel: smoothstep(wi(201), wi(204), t) * 0.4 });
      },
    },
    {
      // "A sun kink.": the engineer, unravelled, the kink behind him
      id: 'a sun kink',
      a: wi(204), b: wi(207), look: HOT, aperture: 2.2, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(204), wi(207), ENG_K.clone().add(V(-1.6, 1.1, 2.5)), ENG_K.clone().add(V(-1.4, 1.08, 2.1))), tgt: HEAD(ENG_K).add(V(0.4, -0.1, 0)), fov: snap(t, wi(206) - 0.1, 44, 34) }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0, kink: 0.6 }));
        f.put('eng', ENG_K, { face: 'shock', arms: 'up', unravel: 0.6 });
      },
    },
    {
      // "So in a heatwave, trains slow down.": the train crawls past the thermometer
      id: 'trains slow down',
      a: wi(207), b: wi(214), look: HOT, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(207), wi(214), V(49.5, 1.8, 7.2), V(50.5, 1.7, 6.6)), tgt: V(56, 1.2, 0), fov: 46 }),
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        f.thermo(38);
        f.trainAt(53 + 1.6 * (t - wi(207)), t);
        f.put('eng', V(58.6, 0, 3.4), { face: 'worried', arms: 'wave', phase: t * 0.5 });
      },
    },
    {
      // "The rail only relaxes at exactly twenty-seven degrees. The rest of the year, it's holding its breath.":
      // evening, the thermometer on 27, a long pull back down the line
      id: 'holding its breath',
      a: wi(214), b: END, look: DUSK, dissolve: true, hand: 0.5, orbit: 6,
      cam: (t) => {
        const k = easeInOutSine(remap(t, wi(214), END));
        return { pos: V(lerp(59.4, 66, k), lerp(1.9, 5.5, k), lerp(4.4, 6.3, k)), tgt: V(lerp(57.1, 40, k), lerp(1.9, 1, k), lerp(2.6, 0, k)), fov: 44 };
      },
      act: (t, f) => {
        f.trackSet(tr({ gap: 0 }));
        f.thermo(27);
        const held = t > wi(228);
        f.put('eng', V(55.9, 0, 2.9), { face: held ? 'smug' : 'happy', arms: 'hips', bob: held ? 0.03 : 0, turn: 0.4 });
      },
    },
  ];
  joinAt(S, 'something strange', wi(136), 0.9);
  joinAt(S, 'a pothole', wi(62), 1.0);
  return S;
}

/** the gang along the line: workers bent over the joints, hammering on their own clocks */
function gang(f: Film, t: number, x0: number, x1: number) {
  let i = 0;
  for (let x = x0; x < x1; x += 1.5) {
    for (const s of [-1, 1]) {
      const ph = t * 3.2 + hash(i, 7) * 6;
      f.workers.put({ x: x + hash(i, 5) * 0.8, z: s * (1.9 + hash(i, 6) * 0.5), yaw: s > 0 ? Math.PI : 0, lean: 0.35 + 0.25 * Math.abs(Math.sin(ph)), y: 0.02 * Math.abs(Math.sin(ph)), pike: false });
      i++;
    }
  }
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
type Who = 'eng' | 'boss' | 'chem';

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
    this.world = buildWorld(s);
    this.cast = {
      // the engineer: blue wool, a dark knitted cap
      eng: new YarnPerson({ wool: '#3a6ab0', wool2: '#efe2c2', button: '#2a1e1a', hat: 'beanie', hatColor: '#2a3a5a', height: 1.15, seed: 81 }),
      // the foreman: green wool, bigger, a brown cap
      boss: new YarnPerson({ wool: '#4a7a4a', wool2: '#e8d8b0', button: '#efe2c2', hat: 'beanie', hatColor: '#5a3a2a', height: 1.3, seed: 82 }),
      // Hans Goldschmidt, chemist: grey wool, white strands, no hat
      chem: new YarnPerson({ wool: '#9a9aa8', wool2: '#f4f0e6', button: '#2a1e1a', hat: 'none', height: 1.15, seed: 83 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.group);
      a.hide();
    }
    this.workers = new YarnCrowd({ wool: '#9a6a44', plume: '#9a6a44', helmet: '#4a3a30', n: 80, seed: 91 });
    this.blue = new YarnCrowd({ wool: '#3a6ab0', plume: '#efe2c2', helmet: '#2a3a5a', n: 40, seed: 92 });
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
    this.kink = st.kink;
  }
  private gap = TRACK_DEFAULT.gap;
  private kink = 0;

  /** the train with its front at x; it bounces where an axle crosses a gap (k: how hard) */
  trainAt(xHead: number, t: number, k = 1) {
    const tr = this.world.train;
    tr.group.visible = true;
    let x = xHead - tr.lengths[0] / 2 + 0.1;
    tr.cars.forEach((c, i) => {
      if (i > 0) x -= tr.lengths[i - 1] / 2 + 0.5 + tr.lengths[i] / 2;
      let bump = 0;
      if (this.gap > 0.001)
        for (const ax of tr.axles[i]) {
          const ux = x + ax;
          const d = ux - Math.round(ux / JOINT) * JOINT;
          bump += Math.exp(-((d / 0.12) ** 2));
        }
      const z = kinkZ(x, this.kink);
      c.position.set(x, RAIL_TOP - Math.min(1, bump) * 0.05 * k, z);
      c.rotation.set(Math.min(1, bump) * 0.012 * k * Math.sin(x * 3), -Math.atan((kinkZ(x + 1, this.kink) - kinkZ(x - 1, this.kink)) / 2), 0);
      tr.wheels[i].forEach((w, j) => (w.rotation.z = -x / (i === 0 ? 0.55 : 0.42) + j));
    });
    // puffs of wool smoke from the chimney, drifting back
    const loco = tr.cars[0];
    tr.smoke.forEach((p, i) => {
      const age = (t * 1.4 + i / tr.smoke.length) % 1;
      p.position.set(loco.position.x + 2.7 - age * 4, loco.position.y + 2.5 + age * 2.2, loco.position.z + Math.sin(i * 2.1) * 0.3 * age);
      p.scale.setScalar(0.5 + age * 1.6);
    });
  }

  /** the thermometer's reading */
  thermo(deg: number) {
    this.world.mercury.scale.y = Math.max(0.01, level(deg));
  }
  /** the crucible over the pour joint: k pouring (0..1), sparks on its clock, the light's strength */
  pour(k: number, t: number, light: number) {
    const w = this.world;
    w.crucible.position.set(POUR_X, 0, GAUGE / 2);
    w.stream.visible = k > 0.01;
    w.stream.scale.y = 1.33 - (RAIL_TOP - 0.02);
    w.fireLight.position.set(POUR_X, 0.9, GAUGE / 2 + 0.4);
    w.fireLight.intensity = 9 * light * (k > 0 ? 1 : 0.4);
    this.sparks(k, t, V(POUR_X, RAIL_TOP + 0.05, GAUGE / 2));
  }
  /** the crucible on Goldschmidt's bench, lit */
  labFire(k: number, t: number) {
    const w = this.world;
    w.labGlow.visible = k > 0.05;
    w.labGlow.scale.setScalar(0.3 + 0.35 * k + 0.05 * Math.sin(t * 30));
    w.labLight.intensity = 10 * k;
    this.sparks(k, t, BENCH.clone().add(V(0.3, 1.25, 0.05)));
  }
  private sparks(k: number, t: number, at: THREE.Vector3) {
    const sp = this.world.sparks;
    if (k < 0.01) return;
    const M = new THREE.Matrix4();
    const n = 120;
    for (let i = 0; i < n; i++) {
      const life = (t * 1.6 + hash(i, 3)) % 1;
      const a = hash(i, 1) * Math.PI * 2;
      const v = 1.2 + hash(i, 2) * 1.6;
      M.makeTranslation(at.x + Math.cos(a) * v * life * 0.6, at.y + v * life - 2.2 * life * life, at.z + Math.sin(a) * v * life * 0.6);
      sp.setMatrixAt(i, M);
    }
    sp.count = n;
    sp.instanceMatrix.needsUpdate = true;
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
    for (const p2 of w.train.smoke) p2.position.y = -50;
    w.crucible.position.set(0, -60, 0);
    w.fireLight.intensity = 0;
    w.labGlow.visible = false;
    w.labLight.intensity = 0;
    w.sparks.count = 0;
    w.hammer.position.set(0, -60, 0);
    this.trackSet(TRACK_DEFAULT);
    this.thermo(22);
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
