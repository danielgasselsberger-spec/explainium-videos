// The dancing plague of Strasbourg (July to September 1518): an original story-explainer in the reference's format,
// told by yarn people in the Noon film's market town. Facts: FACTS.md.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Sky } from '../../engine/sky';
import { YarnPerson, YarnPose } from '../../engine/yarn';
import { YarnCrowd } from '../../engine/yarncrowd';
import { easeInOutCubic, easeInOutSine, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { MOON_SKY, TRACK_DEFAULT, TrackState } from '../rail/world';
import { buildDance, NOTICE, SHRINE, SHRINE_Y, SQ, STAGE, STAGE_Y, World } from './world';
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
const S0 = SQ;
const FRAU = S0.clone().add(V(-3, 0, 2.5)); // where she dances
const DOC = S0.clone().add(V(1.5, 0, -3.5));
const COUN = S0.clone().add(V(3.0, 0, -3.2));
const DRUM = STAGE.clone().add(V(-0.8, STAGE_Y, -1.6));
const STRONG = S0.clone().add(V(-6.5, 0, 3.0));
/** a dancing pose on the hero's own beat */
function dancing(t: number, ph = 0, face: YarnPose['face'] = 'laugh'): YarnPose {
  const b = t * 4.2 + ph;
  return { face, arms: Math.sin(b * 0.5) > 0 ? 'up' : 'flail', phase: t * 1.3 + ph, walk: t * 1.6 + ph, bob: 0.08 * Math.abs(Math.sin(b)), tilt: 0.2 * Math.sin(b * 0.5), turn: 0.6 * Math.sin(b * 0.25), lean: 0.08 * Math.sin(b) };
}

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // the hook: summer 1518, a woman steps into the street and begins to dance
      id: 'hook: she starts to dance',
      a: 0, b: wi(15), look: HOT, hand: 0.6,
      cam: (t) => ({ pos: move(t, 0, wi(15), V(FRAU.x + 2.4, 1.5, FRAU.z + 6.5), V(FRAU.x + 1.8, 1.35, FRAU.z + 5.0)), tgt: HEAD(FRAU, 0.7), fov: 48 }),
      act: (t, f) => {
        f.clock(10, 0);
        const go = t > wi(13);
        f.put('frau', FRAU.clone().add(V(go ? 0 : lerp(-2, 0, smoothstep(0, wi(12), t)), 0, 0)), go ? dancing(t) : { face: 'happy', arms: 'down', walk: t * 1.4, turn: 0.8 });
        f.dancers(t, 0, 0, S0, 6, 0); // onlookers, standing
      },
    },
    {
      // "And didn't stop.": her face; she can't; a snap
      id: "and didn't stop",
      a: wi(15), b: wi(18), look: HOT, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(15), wi(18), V(FRAU.x + 0.6, 1.25, FRAU.z + 2.9), V(FRAU.x + 0.55, 1.22, FRAU.z + 2.6)), tgt: HEAD(FRAU, 0.92), fov: snap(t, wi(16) - 0.1, 42, 32) }),
      act: (t, f) => f.put('frau', FRAU, dancing(t, 0, t > wi(16) ? 'shock' : 'laugh')),
    },
    {
      // "Not for an hour. For days.": the tower clock spins round while she dances on, the light going over
      id: 'for days: the clock spins',
      a: wi(18), b: wi(24), look: DUSK, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(18), wi(24), V(S0.x + 2, 1.8, S0.z + 9), V(S0.x + 1.5, 2.4, S0.z + 7.5)), tgt: V(S0.x - 1, 3.6, S0.z - 6), fov: 56 }),
      act: (t, f) => {
        f.clock(10 + (t - wi(18)) * 14, 0);
        f.put('frau', FRAU, dancing(t, 0, 'worried'));
      },
    },
    {
      // "Within a week, dozens of people had joined her.": dancers round her, the camera rising
      id: 'dozens joined her',
      a: wi(24), b: wi(33), look: HOT, dissolve: true, hand: 0.6, orbit: 16,
      cam: (t) => ({ pos: move(t, wi(24), wi(33), V(FRAU.x + 5, 2.0, FRAU.z + 7), V(FRAU.x + 4, 4.5, FRAU.z + 8)), tgt: V(FRAU.x, 0.8, FRAU.z - 1), fov: 50 }),
      act: (t, f) => {
        f.clock(3, 20);
        f.put('frau', FRAU, dancing(t));
        f.dancers(t, 36, 1, FRAU, 6, 1);
      },
    },
    {
      // "By August, the chronicles speak of hundreds.": from above, the whole square dancing
      id: 'hundreds',
      a: wi(33), b: wi(40), look: HOT, hand: 0.4, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(33), wi(40), V(S0.x + 4, 9, S0.z + 12), V(S0.x + 3, 15, S0.z + 9)), tgt: V(S0.x, 0, S0.z - 2), fov: 52 }),
      act: (t, f) => {
        f.clock(4, 0);
        f.dancers(t, 260, 1, S0, 12, 2);
      },
    },
    {
      // "Nobody knew why.": a councillor, baffled; a snap
      id: 'nobody knew why',
      a: wi(40), b: wi(43), look: HOT, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(40), wi(43), V(COUN.x + 0.7, 1.5, COUN.z + 3.2), V(COUN.x + 0.65, 1.48, COUN.z + 2.9)), tgt: HEAD(COUN, 1.12), fov: snap(t, wi(41) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.dancers(t, 60, 1, S0, 9, 3);
        f.put('coun', COUN, { face: 'worried', arms: 'cross', tilt: 0.25 });
      },
    },
    {
      // "They danced until they collapsed, got up, and danced again.": a dancer drops, gets up, dances again
      id: 'collapsed, got up',
      a: wi(43), b: wi(53), look: HOT, aperture: 1.8, hand: 0.7,
      cam: (t) => ({ pos: move(t, wi(43), wi(53), V(S0.x + 2.6, 1.1, S0.z + 5.2), V(S0.x + 2.3, 1.0, S0.z + 4.6)), tgt: V(S0.x + 1.2, 0.7, S0.z + 1.8), fov: 46 }),
      act: (t, f) => {
        f.dancers(t, 60, 1, S0, 9, 4);
        const down = smoothstep(wi(46), wi(47) + 0.2, t) - smoothstep(wi(48), wi(49) + 0.3, t);
        const p = dancing(t, 1.3, down > 0.5 ? 'sad' : 'laugh');
        f.put('dancer', S0.clone().add(V(1.2, 0, 1.8)), down > 0.05 ? { ...p, arms: 'down', lean: 1.35 * down, bob: -0.32 * down, walk: undefined, turn: 0.4 } : p);
      },
    },
    {
      // "So the city asked its doctors.": the councillor brings the doctor, a fat book under his arm
      id: 'asked its doctors',
      a: wi(53), b: wi(59), look: DAY, dissolve: true, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(53), wi(59), V(DOC.x + 1.4, 1.5, DOC.z + 5.6), V(DOC.x + 1.2, 1.45, DOC.z + 4.8)), tgt: V(DOC.x + 0.7, 1.0, DOC.z), fov: 46 }),
      act: (t, f) => {
        f.dancers(t, 40, 1, S0.clone().add(V(0, 0, 4)), 8, 5);
        f.put('doc', DOC, { face: 'neutral', arms: 'carry', turn: 0.5 });
        f.put('coun', COUN, { face: 'worried', arms: 'point', turn: -0.6 });
      },
    },
    {
      // "And the doctors had an answer.": the doctor, a finger up
      id: 'the doctors had an answer',
      a: wi(59), b: wi(65), look: DAY, aperture: 2.2, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(59), wi(65), V(DOC.x + 0.8, 1.55, DOC.z + 3.6), V(DOC.x + 0.7, 1.5, DOC.z + 3.1)), tgt: HEAD(DOC, 1.05), fov: 42 }),
      act: (t, f) => f.put('doc', DOC, { face: 'smug', arms: 'point', tilt: 0.15 }),
    },
    {
      // "Hot blood.": the snap, the frame going red
      id: 'hot blood',
      a: wi(65), b: wi(67), look: DAY, aperture: 2.6, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(65), wi(67), V(DOC.x + 0.45, 1.3, DOC.z + 1.9), V(DOC.x + 0.42, 1.28, DOC.z + 1.75)), tgt: HEAD(DOC, 1.08), fov: snap(t, wi(65) + 0.05, 40, 30) }),
      grade: () => ({ warm: 0.22 }),
      act: (t, f) => f.put('doc', DOC, { face: 'angry', arms: 'up', tilt: -0.1 }),
    },
    {
      // "The cure? More dancing.": the doctor throws his arms up; the crowd dances behind him
      id: 'the cure: more dancing',
      a: wi(67), b: wi(71), look: HOT, hand: 0.7,
      cam: (t) => ({ pos: move(t, wi(67), wi(71), V(DOC.x + 1.2, 1.4, DOC.z + 4.4), V(DOC.x + 1.0, 1.4, DOC.z + 3.8)), tgt: HEAD(DOC, 0.7), fov: snap(t, wi(69) - 0.1, 46, 38) }),
      act: (t, f) => {
        f.dancers(t, 50, 1, DOC.clone().add(V(0, 0, -5)), 7, 6);
        f.put('doc', DOC, t > wi(69) ? dancing(t, 2, 'laugh') : { face: 'smug', arms: 'hips' });
      },
    },
    {
      // "Let them dance it out.": the councillor, persuaded, shrugs
      id: 'dance it out',
      a: wi(71), b: wi(76), look: HOT, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(71), wi(76), V(COUN.x + 1.3, 1.5, COUN.z + 4.2), V(COUN.x + 1.1, 1.45, COUN.z + 3.6)), tgt: HEAD(COUN, 0.9), fov: 44 }),
      act: (t, f) => {
        f.dancers(t, 50, 1, S0.clone().add(V(0, 0, -6)), 8, 7);
        f.put('coun', COUN, { face: 'happy', arms: 'hips', tilt: 0.1 * Math.sin(t * 3) });
      },
    },
    {
      // "So the council cleared the grain market.": the square swept clear, the councillor pointing
      id: 'cleared the grain market',
      a: wi(76), b: wi(83), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(76), wi(83), V(S0.x - 4, 3.2, S0.z + 9), V(S0.x - 3, 3.8, S0.z + 7)), tgt: V(S0.x + 3, 0.6, S0.z - 3), fov: 50 }),
      act: (t, f) => {
        f.put('coun', S0.clone().add(V(-1, 0, 2)), { face: 'smug', arms: 'point', turn: -0.4 });
        f.dancers(t, 18, 1, S0.clone().add(V(-6, 0, -4)), 3, 8);
      },
    },
    {
      // "They built a wooden stage.": the stage goes up in the square
      id: 'a wooden stage',
      a: wi(83), b: wi(88), look: DAY, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(83), wi(88), STAGE.clone().add(V(3.5, 2.2, 7)), STAGE.clone().add(V(2.8, 2.0, 6))), tgt: STAGE.clone().add(V(0, 0.9, -2)), fov: 48 }),
      act: (t, f) => {
        f.stageUp(smoothstep(wi(83), wi(87), t));
        f.put('strong', STAGE.clone().add(V(2.6, 0, 1.2)), { face: 'happy', arms: 'carry', lean: 0.2 });
        f.hammerIn('strong', -0.4 + 1.3 * Math.abs(Math.sin(t * 5)));
      },
    },
    {
      // "They hired musicians,": the drummer on the stage, drumming; a snap
      id: 'hired musicians',
      a: wi(88), b: wi(91), look: DAY, aperture: 2, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(88), wi(91), DRUM.clone().add(V(1.0, 0.95, 3.3)), DRUM.clone().add(V(0.9, 0.92, 3.0))), tgt: HEAD(DRUM, 0.75), fov: snap(t, wi(89) - 0.1, 44, 34) }),
      act: (t, f) => {
        f.stageUp(1);
        f.drummer(t, 'happy');
      },
    },
    {
      // "and even paid strong men to hold the dancers up.": a big man holds up a limp dancer, who still dances
      id: 'strong men hold them up',
      a: wi(91), b: wi(101), look: HOT, aperture: 1.8, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(91), wi(101), V(STRONG.x + 1.8, 1.5, STRONG.z + 4.4), V(STRONG.x + 1.5, 1.45, STRONG.z + 3.8)), tgt: HEAD(STRONG, 0.75), fov: 46 }),
      act: (t, f) => {
        f.stageUp(1);
        f.dancers(t, 50, 1, S0.clone().add(V(0, 0, -1)), 7, 9);
        f.put('strong', STRONG, { face: 'worried', arms: 'carry', lean: -0.1 });
        const p = dancing(t, 0.7, 'sad');
        f.put('dancer', STRONG.clone().add(V(0.7, 0, 0.45)), { ...p, bob: 0.22 + 0.04 * Math.sin(t * 8), arms: 'up', lean: 0.2, walk: t * 2.4 });
      },
    },
    {
      // "It did not work.": the councillor, close
      id: 'it did not work',
      a: wi(101), b: wi(105), look: HOT, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(101), wi(105), V(COUN.x + 0.7, 1.5, COUN.z + 3.2), V(COUN.x + 0.65, 1.48, COUN.z + 2.9)), tgt: HEAD(COUN, 1.12), fov: snap(t, wi(103) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.stageUp(1);
        f.dancers(t, 60, 1, S0, 9, 3);
        f.put('coun', COUN, { face: 'worried', arms: 'down', tilt: -0.2 });
      },
    },
    {
      // "The music only pulled more people in.": from above, people streaming in from the streets to dance
      id: 'pulled more people in',
      a: wi(105), b: wi(112), look: HOT, hand: 0.4, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(105), wi(112), V(S0.x + 10, 11, S0.z + 10), V(S0.x + 8, 13, S0.z + 8)), tgt: V(S0.x, 0, S0.z - 1), fov: 52 }),
      act: (t, f) => {
        f.stageUp(1);
        f.drummer(t, 'laugh');
        f.dancers(t, 150, 1, S0, 11, 10);
        f.joiners(t - wi(105));
      },
    },
    {
      // "So the city changed its mind.": the councillor rounds on the stage, angry
      id: 'changed its mind',
      a: wi(112), b: wi(118), look: DAY, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(112), wi(118), V(COUN.x - 1.2, 1.4, COUN.z + 3.8), V(COUN.x - 1.0, 1.38, COUN.z + 3.3)), tgt: HEAD(COUN, 0.95), fov: 44 }),
      act: (t, f) => {
        f.stageUp(1);
        f.drummer(t, 'happy');
        f.put('coun', COUN, { face: t > wi(115) ? 'angry' : 'worried', arms: t > wi(115) ? 'point' : 'cross', turn: 0.7 });
      },
    },
    {
      // "Music was banned.": the drum is taken away; the drummer's face; a snap
      id: 'music was banned',
      a: wi(118), b: wi(121), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(118), wi(121), DRUM.clone().add(V(0.7, 0.95, 2.6)), DRUM.clone().add(V(0.65, 0.93, 2.3))), tgt: HEAD(DRUM, 0.95), fov: snap(t, wi(119) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.stageUp(1);
        f.put('drum', DRUM, { face: 'sad', arms: 'down' });
      },
    },
    {
      // "Dancing in public was banned.": the council's notice goes up
      id: 'dancing banned: the notice',
      a: wi(121), b: wi(126), look: DAY, aperture: 1.6, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(121), wi(126), NOTICE.clone().add(V(0.4, 1.9, 2.3)), NOTICE.clone().add(V(0.3, 1.85, 1.9))), tgt: NOTICE.clone().add(V(0, 1.75, 0)), fov: 42 }),
      act: (t, f) => {
        f.world.notice.scale.y = Math.max(0.001, easeInOutSine(remap(t, wi(121), wi(122) + 0.3)));
      },
    },
    {
      // "And the dancers were loaded onto wagons and taken to a shrine of Saint Vitus,": wagons rolling out
      id: 'loaded onto wagons',
      a: wi(126), b: wi(141), look: DAY, hand: 0.6, orbit: 6,
      cam: (t) => ({ pos: move(t, wi(126), wi(141), V(S0.x + 6, 2.2, S0.z + 11.5), V(S0.x + 1, 2.6, S0.z + 11.5)), tgt: V(S0.x - 4, 1.2, S0.z + 5), fov: 50 }),
      act: (t, f) => {
        f.world.notice.scale.y = 1;
        const x0 = S0.x + 14 - 2.2 * (t - wi(126));
        for (let i = 0; i < 3; i++) f.wagon(i, x0 - i * 8.5, S0.z + 5.5, t, 6);
      },
    },
    {
      // "in the hills at Saverne.": the chapel on its hill, the wagons coming up
      id: 'the hills at Saverne',
      a: wi(141), b: wi(146), look: DAY, dissolve: true, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(141), wi(146), SHRINE.clone().add(V(-4, 3.5, 34)), SHRINE.clone().add(V(-3, 4.2, 30))), tgt: SHRINE.clone().add(V(0, SHRINE_Y + 2.5, 0)), fov: 46 }),
      act: (t, f) => {
        for (let i = 0; i < 2; i++) f.wagon(i, SHRINE.x + 6 - 1.2 * (t - wi(141)) - i * 7, SHRINE.z + 24, t, 6, -0.4);
      },
    },
    {
      // "By September, it was over.": evening; the square empty, the stage bare
      id: 'by September it was over',
      a: wi(146), b: wi(151), look: DUSK, dissolve: true, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(146), wi(151), V(S0.x - 3, 2.6, S0.z + 10), V(S0.x - 2.4, 2.4, S0.z + 8.6)), tgt: V(S0.x + 2, 2.6, S0.z - 6), fov: 52 }),
      act: (t, f) => {
        f.stageUp(1);
        f.world.notice.scale.y = 1;
        f.clock(6, 40);
      },
    },
    {
      // "Nobody knows exactly why it started. Or why it stopped.": she stands still, puzzled; one foot taps
      id: 'nobody knows why',
      a: wi(151), b: wi(161), look: DUSK, aperture: 2, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(151), wi(161), V(FRAU.x + 1.4, 1.3, FRAU.z + 3.8), V(FRAU.x + 1.2, 1.25, FRAU.z + 3.2)), tgt: HEAD(FRAU, 0.8), fov: 44 }),
      act: (t, f) => {
        f.stageUp(1);
        const tap = t > wi(159) ? Math.max(0, Math.sin((t - wi(159)) * 14)) : 0;
        f.put('frau', FRAU, { face: t > wi(157) ? 'worried' : 'neutral', arms: 'hips', bob: 0.05 * tap, tilt: 0.2 });
      },
    },
    {
      // "But Strasbourg had learned one thing.": the councillor by his notice, pleased with himself
      id: 'learned one thing',
      a: wi(161), b: wi(167), look: DUSK, aperture: 1.8, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(161), wi(167), NOTICE.clone().add(V(1.8, 1.6, 3.6)), NOTICE.clone().add(V(1.5, 1.55, 3.1))), tgt: NOTICE.clone().add(V(0.5, 1.4, 0)), fov: 44 }),
      act: (t, f) => {
        f.world.notice.scale.y = 1;
        f.put('coun', NOTICE.clone().add(V(0.9, 0, 0.5)), { face: 'smug', arms: 'hips' });
      },
    },
    {
      // "Never hire the band.": the drummer, his drum, a sheepish grin; a snap
      id: 'never hire the band',
      a: wi(167), b: END, look: DUSK, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(167), END, DRUM.clone().add(V(0.7, 0.95, 2.6)), DRUM.clone().add(V(0.65, 0.93, 2.3))), tgt: HEAD(DRUM, 0.85), fov: snap(t, wi(169) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.stageUp(1);
        f.drummer(t * 0.3, 'worried');
      },
    },
  ];
  joinAt(S, 'dozens joined', wi(33), 1.2);
  joinAt(S, 'the doctors had an answer', wi(65), 0.8);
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
type Who = 'frau' | 'coun' | 'doc' | 'drum' | 'strong' | 'dancer';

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
    this.world = buildDance(s);
    this.cast = {
      // Frau Troffea: red wool, a cream headscarf
      frau: new YarnPerson({ wool: '#c8423a', wool2: '#f0d8b0', button: '#2a1e1a', hat: 'beanie', hatColor: '#c8a070', height: 1.1, seed: 87 }),
      // a councillor: green wool, big, a brown cap
      coun: new YarnPerson({ wool: '#4a7a4a', wool2: '#e8d8b0', button: '#efe2c2', hat: 'beanie', hatColor: '#5a3a2a', height: 1.3, seed: 82 }),
      // the doctor: black wool, a black cap
      doc: new YarnPerson({ wool: '#2e2a36', wool2: '#c8c0d8', button: '#efe2c2', hat: 'cap', hatColor: '#1a1418', height: 1.25, seed: 88 }),
      // the drummer: brown wool, a blue cap
      drum: new YarnPerson({ wool: '#9a6a3a', wool2: '#f0e0c0', button: '#2a1e1a', hat: 'beanie', hatColor: '#3a6ab0', height: 1.15, seed: 84 }),
      // a strong man: big, grey
      strong: new YarnPerson({ wool: '#7a7a84', wool2: '#e8e8f0', button: '#2a1e1a', hat: 'none', height: 1.5, seed: 89 }),
      // a dancer: blue wool
      dancer: new YarnPerson({ wool: '#3a6ab0', wool2: '#efe2c2', button: '#2a1e1a', hat: 'beanie', hatColor: '#2a3a5a', height: 1.15, seed: 81 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.group);
      a.hide();
    }
    this.workers = new YarnCrowd({ wool: '#b0785a', plume: '#b0785a', helmet: '#4a3a30', n: 220, seed: 91 });
    this.blue = new YarnCrowd({ wool: '#c8a84a', plume: '#efe2c2', helmet: '#5a3a5a', n: 200, seed: 92 });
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

  /** every tower face in the square */
  clock(h: number, m: number) {
    for (const c of this.world.towerA) c.set(h, m);
  }
  /** a ring of dancers (n) round c, out to radius r; k 0 stands them still (onlookers) */
  dancers(t: number, n: number, k: number, c: THREE.Vector3, r: number, seed: number) {
    for (let i = 0; i < n; i++) {
      const a = hash(i, seed) * Math.PI * 2;
      const d = 1.2 + Math.sqrt(hash(i, seed + 1)) * r;
      const ph = hash(i, seed + 2) * 6.28;
      const x = c.x + Math.cos(a) * d;
      const z = c.z + Math.sin(a) * d;
      if (z > SQ.z + 9 || z < SQ.z - 12 || Math.abs(x - SQ.x) > 16) continue;
      const cp = this.core.camera.position;
      if (Math.hypot(x - cp.x, z - cp.z) < 2.6) continue;
      const crowd = i % 2 ? this.workers : this.blue;
      if (k > 0) crowd.put({ x, z, yaw: t * 2.2 * (i % 3 ? 1 : -1) + ph, run: t * 1.8 + ph, y: 0.1 * Math.abs(Math.sin(t * 4.4 + ph)), lean: 0.15 * Math.sin(t * 2.6 + ph), pike: false });
      else crowd.put({ x: c.x - 6 + hash(i, 9) * 4, z: c.z + 2 + hash(i, 10) * 3, yaw: Math.PI * 0.8, pike: false });
    }
  }
  /** people walking in from the streets to the dance (u: seconds into the shot) */
  joiners(u: number) {
    for (let i = 0; i < 24; i++) {
      const side = i % 3;
      const from = [V(SQ.x - 17, 0, SQ.z - 2 + (i % 5)), V(SQ.x + 17, 0, SQ.z - 3 + (i % 5)), V(SQ.x - 2 + (i % 6), 0, SQ.z + 10)][side];
      const k = Math.min(1, Math.max(0, u * 0.35 - hash(i, 3) * 0.5));
      const p = from.clone().lerp(SQ, k * 0.7);
      const dir = SQ.clone().sub(from);
      this.workers.put({ x: p.x, z: p.z, yaw: Math.atan2(dir.x, dir.z), run: u * 1.8 + i, pike: false });
    }
  }
  /** the stage, k of the way built (0 hidden) */
  stageUp(k: number) {
    const s = this.world.stage;
    s.visible = k > 0.01;
    s.scale.y = Math.max(0.01, k);
  }
  /** the drummer on the stage, drumming on his own beat */
  drummer(t: number, face: YarnPose['face']) {
    const hit = Math.abs(Math.sin(t * 7));
    this.put('drum', DRUM, { face, arms: 'carry', bob: 0.03 * hit, tilt: 0.12 * Math.sin(t * 3.5) });
    const d = this.world.drum;
    d.position.copy(this.cast.drum.handPos(-1)).add(V(0, -0.12, 0));
    const st = this.world.stick;
    st.position.copy(this.cast.drum.handPos(1));
    st.rotation.set(0, 0, 0.6 + 0.8 * hit);
  }
  /** wagon i at x (rolling -x), loaded with n bobbing dancers; tilt for the hill */
  wagon(i: number, x: number, z: number, t: number, n: number, tilt = 0) {
    const w = this.world.wagons[i];
    w.group.position.set(x, 0, z);
    w.group.rotation.set(0, Math.PI, tilt);
    w.wheels.forEach((wh) => (wh.rotation.z = x / 0.5));
    w.legs.forEach((l, j) => (l.rotation.z = 0.35 * Math.sin(t * 6 + (j % 2 ? Math.PI : 0) + (j > 1 ? 1.2 : 0))));
    for (let k = 0; k < n; k++) {
      const ph = hash(k + i * 10, 4) * 6.28;
      (k % 2 ? this.workers : this.blue).put({ x: x - 1.0 + (k % 3) * 0.95, z: z + (k < 3 ? -0.4 : 0.4), yaw: t * 2 + ph, y: 1.0 + 0.08 * Math.abs(Math.sin(t * 4 + ph)), lean: 0.1 * Math.sin(t * 3 + ph), run: t * 1.6 + ph, pike: false, scale: 0.85 });
    }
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
    w.paper.position.set(0, -60, 0);
    for (const p2 of w.pulses) p2.position.y = -50;
    for (const z of w.zones) z.scale.x = 0.001;
    for (const c of w.zoneClocks) c.group.scale.setScalar(0.001);
    w.banner.scale.y = 0.001;
    w.sundialShadow.scale.set(1, 0.3, 1);
    w.key.rotation.z = 0;
    for (const wg of w.wagons) wg.group.position.y = -60;
    w.drum.position.set(0, -60, 0);
    w.stick.position.set(0, -60, 0);
    w.hammer.position.set(0, -60, 0);
    w.notice.scale.y = 0.001;
    w.stage.visible = false;
    this.clock(12, 0);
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


