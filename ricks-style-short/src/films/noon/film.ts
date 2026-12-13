// The Day of Two Noons (18 November 1883): an original story-explainer in the reference's format, told by yarn
// people on the Rail film's line and machinery. Facts: FACTS.md.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Sky } from '../../engine/sky';
import { YarnPerson, YarnPose } from '../../engine/yarn';
import { YarnCrowd } from '../../engine/yarncrowd';
import { easeInOutCubic, easeInOutSine, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { DUSK_DIR, JOINT, MOON_SKY, RAIL_TOP, Train, TRACK_DEFAULT, TrackState } from '../rail/world';
import { buildNoon, CITY, CITY_H, Clock, GOV, MAP, OFFICE, STATION, TOWER_H, TOWN_A, TOWN_B, World } from './world';
import { DAY, DUSK, EnvKind, HOT, LAB_L, Look, skyLight, TRIM } from '../rail/looks';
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
const T = { ...TRACK_DEFAULT };
const tr = (o: Partial<TrackState>): TrackState => ({ ...T, ...o });
const TA = TOWN_A;
const TB = TOWN_B;
const CLK_A = V(TA.x, TOWER_H, TA.z - 9 + 1.66); // tower A's front clock
const CLK_B = V(TB.x, TOWER_H, TB.z - 9 + 1.66);
const CLK_C = V(CITY.x, CITY_H, CITY.z + 2.16); // the city tower's front clock
const DESK = STATION.clone().add(V(-11, 0.9, -2.2)); // the telegraph desk (its top at y 0.8 above the platform)
const PLAT = 0.9; // the platform's top
const MID = 100; // where the two trains nearly meet
/** minutes after 12:00 as a clock reading */
const at12 = (m: number): [number, number] => [12, m];

/** a crowd of townsfolk in a square, looking at its tower (some turned to each other) */
function folk(f: Film, t: number, c: THREE.Vector3, n: number, look = 1, seed = 0) {
  for (let i = 0; i < n; i++) {
    const x = c.x - 9 + hash(i, 1 + seed) * 18;
    const z = c.z + 1 + hash(i, 2 + seed) * 9;
    const up = hash(i, 4 + seed) < look;
    const yaw = up ? Math.PI + (hash(i, 3 + seed) - 0.5) * 0.5 : hash(i, 5 + seed) * 6.28;
    (i % 2 ? f.blue : f.workers).put({ x, z, yaw, lean: up ? -0.18 : 0.05 * Math.sin(t * 3 + i), y: 0.02 * Math.abs(Math.sin(t * 5 + i)), pike: false });
  }
}

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // the hook: a market square at noon, everyone looking up at the tower as its clock reaches twelve
      id: 'hook: the square at noon',
      a: 0, b: wi(5), look: HOT, hand: 0.6,
      cam: (t) => ({ pos: move(t, 0, wi(5), V(TA.x + 3, 2.2, TA.z + 14), V(TA.x + 2.4, 2.8, TA.z + 11.5)), tgt: V(TA.x, 5.6, TA.z - 9), fov: 54 }),
      act: (t, f) => {
        f.towers(f.world.towerA, ...at12(lerp(-1.5, 0, smoothstep(0, wi(4), t))));
        folk(f, t, TA, 34, 0.8);
        f.put('mayor', V(TA.x + 2.4, 0, TA.z + 3.6), { face: 'happy', arms: 'point', turn: -0.6 });
      },
    },
    {
      // "America had noon twice.": the clock face, twelve exactly; a snap on "twice"
      id: 'noon twice: the clock',
      a: wi(5), b: wi(9), look: HOT, hand: 0.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(5), wi(9), CLK_A.clone().add(V(0.9, -0.6, 6.2)), CLK_A.clone().add(V(0.7, -0.5, 5.4))), tgt: CLK_A, fov: snap(t, wi(8) - 0.1, 34, 22) }),
      act: (t, f) => f.towers(f.world.towerA, 12, 0),
    },
    {
      // "Not a holiday.": the mayor, puzzled; a snap
      id: 'not a holiday',
      a: wi(9), b: wi(12), look: HOT, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(9), wi(12), V(TA.x + 3.2, 1.45, TA.z + 7.2), V(TA.x + 3.1, 1.42, TA.z + 6.8)), tgt: HEAD(V(TA.x + 2.4, 0, TA.z + 3.6), 1.15), fov: snap(t, wi(10) - 0.1, 42, 32) }),
      act: (t, f) => {
        folk(f, t, TA, 34, 0.8);
        f.put('mayor', V(TA.x + 2.4, 0, TA.z + 3.6), { face: 'worried', arms: 'cross', tilt: 0.15 });
      },
    },
    {
      // "A clock problem.": three clocks over a station door, three different times
      id: 'a clock problem',
      a: wi(12), b: wi(15), look: DAY, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(12), wi(15), V(STATION.x + 0.6, 2.4, STATION.z + 4.2), V(STATION.x + 0.4, 2.7, STATION.z + 3.0)), tgt: V(STATION.x, 3.9, STATION.z - 4.9), fov: 48 }),
      act: (t, f) => f.railClocks(t),
    },
    {
      // "Back then, every town set its own time by the sun.": the town from above, the line in front, the sun high
      id: 'every town, its own time',
      a: wi(15), b: wi(26), look: HOT, hand: 0.5, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(15), wi(26), V(TA.x + 20, 7, 5), V(TA.x + 15, 15, 1)), tgt: V(TA.x, 7, TA.z - 6), fov: 48 }),
      act: (t, f) => {
        f.towers(f.world.towerA, 12, 0);
        folk(f, t, TA, 34, 0.5);
      },
    },
    {
      // "When the sun was highest, it was noon.": the sundial's shadow shrinks to nothing
      id: 'sun highest: the sundial',
      a: wi(26), b: wi(34), look: HOT, aperture: 2,
      cam: (t) => ({ pos: move(t, wi(26), wi(34), V(TA.x + 6.6, 1.7, TA.z + 7), V(TA.x + 6.3, 1.5, TA.z + 6.3)), tgt: V(TA.x + 5, 0.6, TA.z + 4), fov: 44 }),
      act: (t, f) => {
        const k = smoothstep(wi(26), wi(31), t);
        f.world.sundialShadow.scale.set(1, lerp(1.6, 0.06, k), 1);
        f.world.sundialShadow.rotation.y = lerp(0.9, 0, k);
        f.put('mayor', V(TA.x + 3.8, 0, TA.z + 3.3), { face: k > 0.9 ? 'happy' : 'neutral', arms: 'point', turn: -0.5, tilt: -0.25 });
      },
    },
    {
      // "Travel a few miles east,": flying east along the line, from one town to the next
      id: 'a few miles east: the flight',
      a: wi(34), b: wi(39), look: HOT, shutterMax: 0.5, orbit: 0, hand: 0.4,
      cam: (t) => {
        const k = easeInOutSine(remap(t, wi(34), wi(39)));
        const x = lerp(TA.x + 10, TB.x - 18, k);
        return { pos: V(x, 12, 6), tgt: V(x + 20, 5, -16), fov: 48 };
      },
      act: (t, f) => {
        f.towers(f.world.towerA, 12, 0);
        f.towers(f.world.towerB, 12, 9);
      },
    },
    {
      // "and noon came a little earlier.": the next town's clock already says nine minutes past
      id: 'noon came earlier: town B',
      a: wi(39), b: wi(45), look: HOT, hand: 0.5, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(39), wi(45), CLK_B.clone().add(V(1.6, -3.2, 11)), CLK_B.clone().add(V(1.2, -2.4, 8))), tgt: CLK_B.clone().add(V(0, -0.8, 0)), fov: snap(t, wi(43) - 0.1, 40, 30) }),
      act: (t, f) => {
        f.towers(f.world.towerB, 12, 9);
        folk(f, t, TB, 20, 0.6, 3);
      },
    },
    {
      // "On foot, nobody noticed.": the engineer strolling by the line, whistling
      id: 'on foot, nobody noticed',
      a: wi(45), b: wi(49), look: DAY, aperture: 1.6, hand: 0.6,
      cam: (t) => {
        const x = 30 + 1.1 * (t - wi(45));
        return { pos: V(x + 2.6, 1.3, 6.4), tgt: HEAD(V(x, 0, 3.6), 0.9), fov: 44 };
      },
      act: (t, f) => f.put('eng', V(30 + 1.1 * (t - wi(45)), 0, 3.6), { face: 'happy', arms: 'down', walk: t * 1.6, turn: 0.7 }),
    },
    {
      // "On a train, it was chaos.": the train storms past the station, everything shaking
      id: 'on a train: chaos',
      a: wi(49), b: wi(55), look: DAY, hand: 1.8, shutterMax: 0.45,
      cam: (t) => ({ pos: move(t, wi(49), wi(55), V(STATION.x - 14, 1.7, 5.2), V(STATION.x - 13, 1.6, 4.6)), tgt: V(STATION.x - 24, 1.8, 0), fov: 46, roll: 0.01 * Math.sin(t * 37) }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.trainAt(STATION.x - 44 + 19 * (t - wi(49)), t, 2);
        f.railClocks(t);
      },
    },
    {
      // "The railways ran on more than fifty different times.": along the wall of clocks, every one different
      id: 'more than fifty different times',
      a: wi(55), b: wi(64), look: DAY, hand: 0.5, orbit: 0,
      cam: (t) => {
        const x = lerp(STATION.x + 8.2, STATION.x + 20, easeInOutSine(remap(t, wi(55), wi(64))));
        return { pos: V(x, 2.4, STATION.z - 0.6), tgt: V(x + 2.2, 2.2, STATION.z - 4.2), fov: 44 };
      },
      act: (t, f) => f.wallTick(t),
    },
    {
      // "Some stations hung one clock for every railway,": the station front, three clocks, the stationmaster below
      id: 'one clock for every railway',
      a: wi(64), b: wi(72), look: DAY, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(64), wi(72), V(STATION.x + 1.2, 2.2, STATION.z + 3.2), V(STATION.x + 0.8, 2.5, STATION.z + 1.6)), tgt: V(STATION.x, 3.2, STATION.z - 4.9), fov: 46 }),
      act: (t, f) => {
        f.railClocks(t);
        f.put('mayor', V(STATION.x + 0.4, PLAT, STATION.z - 3.2), { face: 'smug', arms: 'hips' });
      },
    },
    {
      // "all correct, all different.": the stationmaster looks from clock to clock
      id: 'all correct, all different',
      a: wi(72), b: wi(76), look: DAY, aperture: 1.6, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(72), wi(76), V(STATION.x + 1.0, 2.1, STATION.z + 1.4), V(STATION.x + 0.9, 2.15, STATION.z + 0.9)), tgt: V(STATION.x + 0.2, 3.2, STATION.z - 4.9), fov: 48 }),
      act: (t, f) => {
        f.railClocks(t);
        const side = t < wi(74) ? -1 : 1;
        f.put('mayor', V(STATION.x + 0.4, PLAT, STATION.z - 3.2), { face: t < wi(74) ? 'neutral' : 'worried', arms: t < wi(74) ? 'point' : 'cross', turn: side * 0.8, tilt: -0.35 });
      },
    },
    {
      // "Two trains on two clocks could meet on the same track.": from above, two trains run at each other
      id: 'two trains, one track',
      a: wi(76), b: wi(84), look: DAY, hand: 0.4, orbit: 0, shutterMax: 0.5,
      cam: (t) => ({ pos: move(t, wi(76), wi(84), V(MID, 40, 4), V(MID, 34, 3.4)), tgt: V(MID, 0, 0), fov: 58, roll: Math.PI / 2 }),
      act: (t, f) => {
        f.trackSet(tr({}));
        const k = easeInOutSine(remap(t, wi(76), wi(87)));
        const d = lerp(24, 1.0, k);
        f.trainAt(MID - d, t);
        f.train2At(MID + d, t);
      },
    },
    {
      // "...on the same track.": the two engines nose to nose, a snap
      id: 'nose to nose',
      a: wi(84), b: wi(87), look: DAY, aperture: 1.6, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(84), wi(87), V(MID + 0.4, 2.3, 11.5), V(MID + 0.3, 2.2, 10.5)), tgt: V(MID, 1.8, 0), fov: snap(t, wi(85) - 0.1, 52, 44) }),
      act: (t, f) => {
        f.trackSet(tr({}));
        const k = easeInOutSine(remap(t, wi(76), wi(87)));
        const d = lerp(24, 1.0, k);
        f.trainAt(MID - d, t);
        f.train2At(MID + d, t);
      },
    },
    {
      // "So someone finally decided.": the grand government building
      id: 'someone decided: the dome',
      a: wi(87), b: wi(91), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(87), wi(91), V(GOV.x + 3, 4.6, 7), V(GOV.x + 2, 5.0, 4.5)), tgt: V(GOV.x, 8, GOV.z - 4), fov: 50 }),
    },
    {
      // "Not the government.": the politician on the steps, shrugging; a snap
      id: 'not the government',
      a: wi(91), b: wi(94), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(91), wi(94), V(GOV.x + 0.8, 2.6, GOV.z + 6.2), V(GOV.x + 0.7, 2.5, GOV.z + 5.7)), tgt: HEAD(V(GOV.x, 1.2, GOV.z + 3.2), 1.1), fov: snap(t, wi(92) - 0.1, 42, 32) }),
      act: (t, f) => f.put('gov', V(GOV.x, 1.2, GOV.z + 3.2), { face: 'neutral', arms: 'up', armsFrom: 'down', armsK: smoothstep(wi(91), wi(92), t) * 0.5, tilt: 0.2 }),
    },
    {
      // "The railways.": the train blasts through in front of the dome
      id: 'the railways',
      a: wi(94), b: wi(96), look: DAY, hand: 1.2, shutterMax: 0.6,
      cam: (t) => ({ pos: V(GOV.x + 2, 5, 15), tgt: V(GOV.x, 5.5, GOV.z), fov: 50 }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.trainAt(GOV.x - 14 + 32 * (t - wi(94)), t);
      },
    },
    {
      // "A railway man named William Allen drew a map with just four zones.": his office, the zones going on
      id: 'Allen draws four zones',
      a: wi(96), b: wi(109), look: LAB_L, dissolve: true, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(96), wi(109), OFFICE.clone().add(V(1.2, 1.7, 2.6)), OFFICE.clone().add(V(0.5, 1.75, 1.5))), tgt: MAP.clone().add(V(-0.5, -0.9, 0)), fov: 56 }),
      act: (t, f) => {
        for (let i = 0; i < 4; i++) f.world.zones[i].scale.x = Math.max(0.001, smoothstep(wi(102) + i * 0.35, wi(102) + i * 0.35 + 0.45, t));
        f.put('allen', OFFICE.clone().add(V(-0.45, 0, -0.35)), { face: t > wi(104) ? 'smug' : 'happy', arms: 'point', turn: -0.9, phase: t });
      },
    },
    {
      // "Inside each zone, one time for everyone.": across the map, a clock appears on each zone
      id: 'one time for everyone',
      a: wi(109), b: wi(116), look: LAB_L, hand: 0.4, orbit: 0, aperture: 1.2,
      cam: (t) => {
        const x = lerp(MAP.x - 1.0, MAP.x + 1.0, easeInOutSine(remap(t, wi(109), wi(116))));
        return { pos: V(x, MAP.y + 0.05, MAP.z + 2.7), tgt: V(x, MAP.y + 0.05, MAP.z), fov: 54 };
      },
      act: (t, f) => {
        for (let i = 0; i < 4; i++) {
          f.world.zones[i].scale.x = 1;
          const k = smoothstep(wi(109) + 0.5 + i * 0.5, wi(109) + 0.75 + i * 0.5, t);
          f.world.zoneClocks[i].group.scale.setScalar(Math.max(0.001, k * (1 + 0.25 * Math.sin(k * Math.PI))));
        }
      },
    },
    {
      // "At noon on November eighteenth, the new time went out by telegraph.": the key, tapping
      id: 'the telegraph key',
      a: wi(116), b: wi(128), look: DAY, dissolve: true, aperture: 1.8, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(116), wi(128), DESK.clone().add(V(0.9, 1.2, 1.9)), DESK.clone().add(V(0.6, 1.0, 1.3))), tgt: DESK.clone().add(V(0, 0.5, -0.1)), fov: 44 }),
      act: (t, f) => {
        f.railClocks(t, true);
        const tap = t > wi(121) ? Math.max(0, Math.sin(t * 22)) : 0;
        f.world.key.rotation.z = -0.12 * tap;
        f.put('eng', DESK.clone().add(V(0, 0, -0.75)), { face: t > wi(121) ? 'smug' : 'neutral', arms: 'carry', bob: 0.02 * tap, lean: 0.15 });
      },
    },
    {
      // "Across the country,": the spark races along the wires
      id: 'across the country: the wires',
      a: wi(128), b: wi(131), look: DAY, orbit: 0, hand: 0.4, shutterMax: 0.5,
      cam: (t) => {
        const x = 130 + 24 * (t - wi(128));
        return { pos: V(x - 7, 7.6, -0.6), tgt: V(x + 3, 6.4, -4.2), fov: 46 };
      },
      act: (t, f) => f.pulse(134 + 30 * (t - wi(128))),
    },
    {
      // "people stopped and reset their clocks.": the next town's square, its clock wound back to twelve
      id: 'people reset their clocks',
      a: wi(131), b: wi(137), look: HOT, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(131), wi(137), V(TB.x - 2, 2.2, TB.z + 14), V(TB.x - 1.4, 2.8, TB.z + 11.5)), tgt: V(TB.x, 7.2, TB.z - 9), fov: 54 }),
      act: (t, f) => {
        f.towers(f.world.towerB, 12, lerp(9, 0, smoothstep(wi(133), wi(136), t)));
        folk(f, t, TB, 30, 0.9, 3);
      },
    },
    {
      // "In New York, the sun had already said noon.": the city's tall tower, twelve o'clock
      id: 'New York: the tower',
      a: wi(137), b: wi(146), look: HOT, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(137), wi(146), V(CITY.x + 5, 3.5, CITY.z + 25), V(CITY.x + 4, 4.5, CITY.z + 21)), tgt: V(CITY.x, 15, CITY.z), fov: 50 }),
      act: (t, f) => {
        f.towers(f.world.cityClock, 12, 0);
        folk(f, t, CITY.clone().add(V(0, 0, 3)), 30, 0.9, 7);
      },
    },
    {
      // "Then the clocks went back four minutes.": the city clock's minute hand goes back to 11:56
      id: 'back four minutes',
      a: wi(146), b: wi(158), look: HOT, hand: 0.4, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(146), wi(158), CLK_C.clone().add(V(0.6, -0.4, 7)), CLK_C.clone().add(V(0.4, -0.3, 6))), tgt: CLK_C, fov: snap(t, wi(150) - 0.1, 36, 28) }),
      act: (t, f) => {
        const back = smoothstep(wi(148), wi(152), t);
        const fwd = smoothstep(wi(153), wi(158) + 1.2, t);
        f.towers(f.world.cityClock, 12, -4 * back + 4 * fwd);
      },
    },
    {
      // "it was noon again.": the engineer in the crowd, laughing, arms up
      id: 'noon again',
      a: wi(158), b: wi(162), look: HOT, aperture: 2.2, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(158), wi(162), V(CITY.x + 1.6, 1.0, CITY.z + 10.2), V(CITY.x + 1.5, 1.0, CITY.z + 9.8)), tgt: HEAD(V(CITY.x + 1, 0, CITY.z + 7.4), 0.95), fov: snap(t, wi(160) - 0.1, 44, 34) }),
      act: (t, f) => {
        f.towers(f.world.cityClock, 12, 0);
        folk(f, t, CITY.clone().add(V(0, 0, 3)), 30, 0.9, 7);
        f.put('eng', V(CITY.x + 1, 0, CITY.z + 7.4), { face: t > wi(160) ? 'laugh' : 'happy', arms: t > wi(160) ? 'up' : 'down', armsFrom: 'down', armsK: smoothstep(wi(160), wi(160) + 0.3, t), bob: t > wi(160) ? 0.08 * Math.abs(Math.sin(t * 9)) : 0 });
      },
    },
    {
      // "Not everyone was happy.": a grumpy citizen, arms crossed
      id: 'not everyone was happy',
      a: wi(162), b: wi(166), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(162), wi(166), V(TA.x - 3.2, 1.35, TA.z + 6.4), V(TA.x - 3.3, 1.32, TA.z + 6.0)), tgt: HEAD(V(TA.x - 4, 0, TA.z + 3.6), 1.0), fov: snap(t, wi(164) - 0.1, 42, 32) }),
      act: (t, f) => {
        folk(f, t, TA, 24, 0.5, 9);
        f.put('grump', V(TA.x - 4, 0, TA.z + 3.6), { face: 'angry', arms: 'cross', tilt: -0.1 });
      },
    },
    {
      // "A newspaper in Indianapolis complained that people would now": the newspaper, close
      id: 'the Indianapolis paper',
      a: wi(166), b: wi(175), look: DAY, hand: 0.5, orbit: 4, aperture: 1.4,
      cam: (t) => ({ pos: move(t, wi(166), wi(175), V(TA.x - 3.7, 1.25, TA.z + 5.3), V(TA.x - 3.75, 1.2, TA.z + 4.95)), tgt: V(TA.x - 3.9, 1.05, TA.z + 3.9), fov: 44 }),
      act: (t, f) => {
        f.put('grump', V(TA.x - 4, 0, TA.z + 3.6), { face: 'angry', arms: 'carry', tilt: 0.1 });
        f.paperIn('grump');
      },
    },
    {
      // "eat, sleep, work, and marry by railroad time.": he shakes the paper as a train roars past behind him
      id: 'marry by railroad time',
      a: wi(175), b: wi(183), look: DAY, aperture: 1.4, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(175), wi(183), V(41.2, 1.35, 7.6), V(41.0, 1.3, 7.0)), tgt: HEAD(V(40.4, 0, 4.4), 0.9), fov: snap(t, wi(181) - 0.1, 44, 34) }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.trainAt(10 + 15 * (t - wi(175)), t);
        f.put('grump', V(40.4, 0, 4.4), { face: t > wi(181) ? 'angry' : 'worried', arms: 'carry', bob: 0.03 * Math.abs(Math.sin(t * 11)), tilt: 0.1 * Math.sin(t * 6) });
        f.paperIn('grump', 0.02, 0.7);
      },
    },
    {
      // "The government only made it law in nineteen eighteen.": the banner unrolls down the dome's front
      id: 'law in 1918: the banner',
      a: wi(183), b: wi(192), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(183), wi(192), V(GOV.x + 2.5, 2.4, GOV.z + 17), V(GOV.x + 1.5, 3.2, GOV.z + 13)), tgt: V(GOV.x, 7, GOV.z), fov: 50 }),
      act: (t, f) => {
        f.world.banner.scale.y = Math.max(0.001, easeInOutSine(remap(t, wi(186), wi(190))));
        f.put('gov', V(GOV.x + 2.2, 1.2, GOV.z + 3.2), { face: 'smug', arms: 'point', turn: -0.6 });
      },
    },
    {
      // "Thirty-five years later.": the politician, pleased with himself; a snap
      id: 'thirty-five years later',
      a: wi(192), b: wi(195), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(192), wi(195), V(GOV.x + 2.9, 2.55, GOV.z + 6), V(GOV.x + 2.85, 2.5, GOV.z + 5.6)), tgt: HEAD(V(GOV.x + 2.2, 1.2, GOV.z + 3.2), 1.12), fov: snap(t, wi(193) - 0.1, 42, 31) }),
      act: (t, f) => {
        f.world.banner.scale.y = 1;
        f.put('gov', V(GOV.x + 2.2, 1.2, GOV.z + 3.2), { face: 'smug', arms: 'hips', blink: t > wi(193) && t < wi(193) + 0.25 });
      },
    },
    {
      // "Until then, America's official time belonged to the trains.": evening, a train past the town and its tower
      id: 'time belonged to the trains',
      a: wi(195), b: wi(204), look: DUSK, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(195), wi(204), V(TA.x - 10, 4.6, 13), V(TA.x - 6, 5, 13)), tgt: V(TA.x, 5.5, TA.z - 8), fov: 50 }),
      act: (t, f) => {
        f.trackSet(tr({}));
        f.towers(f.world.towerA, 6, 50);
        f.trainAt(TA.x - 22 + 10 * (t - wi(195)), t);
      },
    },
    {
      // "Nobody asked the sun.": the camera tilts from the tower up to the low sun
      id: 'nobody asked the sun',
      a: wi(204), b: END, look: DUSK, hand: 0.4, orbit: 0,
      cam: (t) => {
        const k = easeInOutSine(remap(t, wi(204) + 0.2, END - 0.3));
        const pos = V(TA.x + 4, 2.4, 5.0);
        const sun = pos.clone().addScaledVector(DUSK_DIR, 40);
        return { pos, tgt: CLK_A.clone().lerp(sun, k), fov: 50 };
      },
      act: (t, f) => {
        f.trackSet(tr({}));
        f.towers(f.world.towerA, 6, 52);
      },
    },
  ];
  joinAt(S, 'more than fifty', wi(64), 1.0);
  joinAt(S, 'New York', wi(146), 1.0);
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
type Who = 'mayor' | 'eng' | 'allen' | 'grump' | 'gov';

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
    this.world = buildNoon(s);
    this.cast = {
      // the mayor, later the stationmaster: green wool, big, a brown cap
      mayor: new YarnPerson({ wool: '#4a7a4a', wool2: '#e8d8b0', button: '#efe2c2', hat: 'beanie', hatColor: '#5a3a2a', height: 1.3, seed: 82 }),
      // the engineer: blue wool, a dark knitted cap (walker, telegraphist, New Yorker)
      eng: new YarnPerson({ wool: '#3a6ab0', wool2: '#efe2c2', button: '#2a1e1a', hat: 'beanie', hatColor: '#2a3a5a', height: 1.15, seed: 81 }),
      // William Allen: brown wool, a dark cap
      allen: new YarnPerson({ wool: '#9a6a3a', wool2: '#f0e0c0', button: '#2a1e1a', hat: 'cap', hatColor: '#2a2a30', height: 1.2, seed: 84 }),
      // the Indianapolis grump: grey wool, no hat
      grump: new YarnPerson({ wool: '#9a9aa8', wool2: '#f4f0e6', button: '#2a1e1a', hat: 'none', height: 1.15, seed: 83 }),
      // the politician: plum wool, a tall hat's worth of dignity
      gov: new YarnPerson({ wool: '#7a4a7a', wool2: '#e8d0e0', button: '#efe2c2', hat: 'beanie', hatColor: '#1a1418', height: 1.25, seed: 85 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.group);
      a.hide();
    }
    this.workers = new YarnCrowd({ wool: '#b0785a', plume: '#b0785a', helmet: '#4a3a30', n: 60, seed: 91 });
    this.blue = new YarnCrowd({ wool: '#c8a84a', plume: '#efe2c2', helmet: '#5a3a5a', n: 60, seed: 92 });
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

  /** a train with its front at xHead running +x (dir 1) or -x (dir -1); it bounces where an axle crosses a gap */
  private placeTrain(tr: Train, xHead: number, t: number, k: number, dir: number) {
    tr.group.visible = true;
    let x = xHead - dir * (tr.lengths[0] / 2 - 0.1);
    tr.cars.forEach((c, i) => {
      if (i > 0) x -= dir * (tr.lengths[i - 1] / 2 + 0.5 + tr.lengths[i] / 2);
      let bump = 0;
      if (this.gap > 0.001)
        for (const ax of tr.axles[i]) {
          const ux = x + dir * ax;
          const d = ux - Math.round(ux / JOINT) * JOINT;
          bump += Math.exp(-((d / 0.12) ** 2));
        }
      c.position.set(x, RAIL_TOP - Math.min(1, bump) * 0.05 * k, 0);
      c.rotation.set(Math.min(1, bump) * 0.012 * k * Math.sin(x * 3), dir > 0 ? 0 : Math.PI, 0);
      tr.wheels[i].forEach((w, j) => (w.rotation.z = (-dir * x) / (i === 0 ? 0.55 : 0.42) + j));
    });
    const loco = tr.cars[0];
    tr.smoke.forEach((p, i) => {
      const age = (t * 1.4 + i / tr.smoke.length) % 1;
      p.position.set(loco.position.x + dir * (2.7 - age * 4), loco.position.y + 2.5 + age * 2.2, loco.position.z + Math.sin(i * 2.1) * 0.3 * age);
      p.scale.setScalar(0.5 + age * 1.6);
    });
  }
  trainAt(xHead: number, t: number, k = 1) {
    this.placeTrain(this.world.train, xHead, t, k, 1);
  }
  /** the second train, running west (-x) with its front at xHead */
  train2At(xHead: number, t: number, k = 1) {
    this.placeTrain(this.world.train2, xHead, t, k, -1);
  }

  /** set every face of a tower (or any list of clocks) */
  towers(cs: Clock[], h: number, m: number) {
    for (const c of cs) c.set(h, m);
  }
  /** the station's three railway clocks: three different times, ticking (synced: all at noon for the telegraph) */
  railClocks(t: number, synced = false) {
    const offs = [-11, 0, 7];
    this.world.railClocks.forEach((c, i) => c.set(12, (synced ? 0 : offs[i]) + Math.floor(t * 2) / 120));
  }
  /** the wall of fifty, each hand jumping on its own beat */
  wallTick(t: number) {
    this.world.wallClocks.forEach((c, i) => c.set(hash(i, 8) * 12, hash(i, 9) * 60 + Math.floor(t * (1 + hash(i, 10))) * 0.5));
  }
  /** the telegraph's spark at x along both wires */
  pulse(x: number) {
    this.world.pulses.forEach((p, i) => p.position.set(x - i * 1.2, 6.5, -4.2 + (i ? 0.45 : -0.45)));
  }
  /** the newspaper held up in a hero's hands, turned to the camera */
  paperIn(who: Who, dy = 0.15, s = 1) {
    const p = this.world.paper;
    this.cast[who].group.updateMatrixWorld(true);
    p.position.copy(this.cast[who].handPos(-1)).add(V(0, dy, 0));
    p.scale.setScalar(s);
    const toCam = this.core.camera.position.clone().sub(p.position);
    toCam.y = 0;
    p.position.addScaledVector(toCam.normalize(), 0.12);
    p.lookAt(this.core.camera.position);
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

