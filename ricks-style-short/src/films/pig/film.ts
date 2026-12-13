// The Pig War (San Juan Island, 1859): an original story-explainer in the reference's format, told by yarn people on
// a knitted island. Facts: FACTS.md.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Sky } from '../../engine/sky';
import { YarnPerson, YarnPose } from '../../engine/yarn';
import { YarnCrowd } from '../../engine/yarncrowd';
import { easeInOutCubic, easeInOutSine, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { MOON_SKY, TRACK_DEFAULT, TrackState } from '../rail/world';
import { buildPig, FARM, FLAG, GRAVE, HBC, ISLE, PARTY, SHORE_N, STUDY, UK_CAMP, US_CAMP, World } from './world';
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
const PIGP = FARM.clone().add(V(2.6, 0, 3.9)); // where the pig digs
const FARMER = FARM.clone().add(V(0.4, 0, 5.4));
const MID = PIGP.clone().add(FARMER).multiplyScalar(0.5); // between the farmer and the pig // where the farmer stands to shoot
const TO_PIG = Math.atan2(PIGP.x - FARMER.x, PIGP.z - FARMER.z);
const MEET = FARM.clone().add(V(8, 0, 6)); // the fence where the farmer and the company man argue
const FS = V(0, 0, SHORE_N - 45); // the flagship's middle
const ADM = FS.clone().add(V(-3, 2.22, 0.9));
const KAISER = STUDY.clone().add(V(0, 0, -2.3));

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // the hook: the American line and cannons on the shore, the British ships offshore
      id: 'hook: two armies',
      a: 0, b: wi(12), look: DAY, hand: 0.6, orbit: 8,
      cam: (t) => ({ pos: move(t, 0, wi(12), V(-60, 12, SHORE_N + 54), V(-55, 11, SHORE_N + 51)), tgt: V(-48, 1.0, SHORE_N + 4), fov: 56 }),
      act: (t, f) => {
        f.shipsAt(1, t);
        f.usArmy(160, t, -58, SHORE_N + 22, 20);
        f.sailors(14, t);
      },
    },
    {
      // "Over a pig.": the pig, digging up potatoes; a snap
      id: 'over a pig',
      a: wi(12), b: wi(15), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(12), wi(15), PIGP.clone().add(V(0.9, 0.85, 2.5)), PIGP.clone().add(V(0.8, 0.8, 2.2))), tgt: PIGP.clone().add(V(0, 0.45, 0.3)), fov: snap(t, wi(12) + 0.05, 40, 30) }),
      act: (t, f) => f.pigAt(PIGP, -Math.PI / 2, t, 'eat'),
    },
    {
      // "San Juan Island, between Canada and the U.S.": the island from the air, the mainland on the horizon
      id: 'San Juan Island',
      a: wi(15), b: wi(24), look: DAY, dissolve: true, hand: 0.3, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(15), wi(24), V(-45, 20, 1556), V(-38, 17, 1548)), tgt: V(-8, 0, 1492), fov: 56 }),
      act: () => {},
    },
    {
      // "Both countries said it was theirs.": two flags, side by side, a soldier under each
      id: 'both said it was theirs',
      a: wi(24), b: wi(30), look: DAY, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(24), wi(30), V(FLAG.x + 3.2, 2.4, FLAG.z + 8.5), V(FLAG.x + 3.2, 2.7, FLAG.z + 7.5)), tgt: V(FLAG.x + 3.2, 5.0, FLAG.z), fov: 58 }),
      act: (t, f) => {
        f.flagsWave(t);
        f.blue.put({ x: FLAG.x - 0.8, z: FLAG.z + 1.4, yaw: Math.PI / 2, pike: true });
        f.workers.put({ x: FLAG.x + 5.8, z: FLAG.z + 1.4, yaw: -Math.PI / 2, pike: true });
      },
    },
    {
      // "So both lived there.": the American farm and the British farm, neighbours
      id: 'both lived there',
      a: wi(30), b: wi(34), look: DAY, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(30), wi(34), MEET.clone().add(V(1.1, 1.7, 6.0)), MEET.clone().add(V(1.1, 1.65, 5.4))), tgt: MEET.clone().add(V(1.1, 1.0, 0)), fov: 54 }),
      act: (t, f) => {
        f.flagsWave(t);
        f.put('farmer', MEET.clone(), { face: 'happy', arms: 'wave', phase: t });
        f.put('mgr', MEET.clone().add(V(2.2, 0, -0.6)), { face: 'happy', arms: 'wave', phase: t + 0.4 });
      },
    },
    {
      // "One morning, an American farmer found a pig eating his potatoes.": he walks up; the pig doesn't care
      id: 'a pig eating his potatoes',
      a: wi(34), b: wi(45), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(34), wi(45), MID.clone().add(V(5.4, 1.9, 5.4)), MID.clone().add(V(5.0, 1.8, 5.0))), tgt: MID.clone().add(V(0, 0.6, 0)), fov: 56 }),
      act: (t, f) => {
        const k = smoothstep(wi(35), wi(39), t);
        f.put('farmer', FARMER.clone().add(V(-2.5 * (1 - k), 0, 1.2 * (1 - k))), { face: t > wi(42) ? 'angry' : 'worried', arms: t > wi(42) ? 'hips' : 'down', walk: k < 1 ? t * 1.8 : 0 }, TO_PIG);
        f.pigAt(PIGP, -Math.PI / 2, t, 'eat');
      },
    },
    {
      // "Again.": his face; a snap
      id: 'again',
      a: wi(45), b: wi(46), look: DAY, aperture: 2.6, shutterMax: 0.25,
      cam: (t) => ({ pos: HEAD(FARMER, 0.95).add(V(0.4, 0.05, -1.5)), tgt: HEAD(FARMER, 0.92), fov: snap(t, wi(45) + 0.05, 40, 30) }),
      act: (t, f) => f.put('farmer', FARMER, { face: 'angry', arms: 'cross' }, TO_PIG),
    },
    {
      // "So he shot it.": the rifle up, a puff, the pig rolls over
      id: 'he shot it',
      a: wi(46), b: wi(50), look: DAY, hand: 0.6, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(46), wi(50), MID.clone().add(V(4.6, 1.5, 4.6)), MID.clone().add(V(4.3, 1.45, 4.3))), tgt: MID.clone().add(V(0, 0.7, 0)), fov: 56 }),
      act: (t, f) => {
        const bang = wi(48) + 0.1;
        f.put('farmer', FARMER, { face: t > bang ? 'shock' : 'angry', arms: 'point' }, TO_PIG);
        f.rifleIn('farmer', TO_PIG, t > bang ? Math.min(1, (t - bang) * 3) : 0);
        f.pigAt(PIGP, -Math.PI / 2, t, t > bang + 0.15 ? 'dead' : 'eat');
      },
    },
    {
      // "The pig belonged to a British company.": the company man, outraged, at his sign
      id: 'belonged to a British company',
      a: wi(50), b: wi(57), look: DAY, dissolve: true, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(50), wi(57), HBC.clone().add(V(2.4, 1.7, 7.4)), HBC.clone().add(V(2.8, 1.6, 6.4))), tgt: HBC.clone().add(V(3.2, 1.4, 1.6)), fov: 46 }),
      act: (t, f) => f.put('mgr', HBC.clone().add(V(2.6, 0, 2.6)), { face: 'angry', arms: t > wi(55) ? 'flail' : 'hips' }),
    },
    {
      // "The farmer offered ten dollars.": at the fence, a banknote held out
      id: 'ten dollars',
      a: wi(57), b: wi(62), look: DAY, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(57), wi(62), MEET.clone().add(V(0.55, 1.5, 4.8)), MEET.clone().add(V(0.55, 1.45, 4.3))), tgt: MEET.clone().add(V(0.55, 0.95, 0)), fov: 52 }),
      act: (t, f) => {
        f.put('farmer', MEET, { face: 'worried', arms: 'carry' }, Math.PI / 2 - 0.5);
        f.propIn('note10', 'farmer', 0.05);
        f.put('mgr', MEET.clone().add(V(1.1, 0, 0)), { face: 'smug', arms: 'cross' }, -Math.PI / 2 + 0.5);
      },
    },
    {
      // "They wanted a hundred.": the company man's note; a snap
      id: 'a hundred',
      a: wi(62), b: wi(66), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(62), wi(66), MEET.clone().add(V(0.9, 1.3, 2.2)), MEET.clone().add(V(0.95, 1.28, 2.0))), tgt: HEAD(MEET.clone().add(V(1.1, 0, 0)), 0.75), fov: snap(t, wi(63) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.put('mgr', MEET.clone().add(V(1.1, 0, 0)), { face: 'smug', arms: 'carry' }, -Math.PI / 2 + 0.6);
        f.propIn('note100', 'mgr', 0.05);
      },
    },
    {
      // "The British threatened to arrest him.": a constable joins; the farmer backs off
      id: 'threatened to arrest him',
      a: wi(66), b: wi(72), look: DAY, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(66), wi(72), MEET.clone().add(V(0.8, 1.7, 6.2)), MEET.clone().add(V(0.8, 1.65, 5.6))), tgt: MEET.clone().add(V(0.8, 0.95, 0)), fov: 54 }),
      act: (t, f) => {
        const back = smoothstep(wi(69), wi(71), t);
        f.put('farmer', MEET.clone().add(V(-0.4 * back, 0, 0)), { face: 'worried', arms: 'up' }, Math.PI / 2 - 0.5);
        f.put('mgr', MEET.clone().add(V(1.1, 0, 0)), { face: 'angry', arms: 'point' }, -Math.PI / 2 + 0.4);
        f.put('off', MEET.clone().add(V(2.0, 0, -0.6)), { face: 'angry', arms: 'cross' }, -Math.PI / 2 + 0.6);
      },
    },
    {
      // "So the Americans sent soldiers.": a column marching along the shore, the captain at its head
      id: 'the Americans sent soldiers',
      a: wi(72), b: wi(77), look: DAY, dissolve: true, hand: 0.6,
      cam: (t) => {
        const x = -70 + 1.3 * (t - wi(72));
        return { pos: V(x + 6.5, 1.7, SHORE_N + 34), tgt: V(x - 1.5, 1.0, SHORE_N + 29), fov: 48 };
      },
      act: (t, f) => {
        const x = -70 + 1.3 * (t - wi(72));
        f.put('capt', V(x + 1.4, 0, SHORE_N + 29), { face: 'smug', arms: 'carry', walk: t * 1.6 }, Math.PI / 2);
        f.column(64, t, x, SHORE_N + 29);
      },
    },
    {
      // "Sixty-four of them.": the company drawn up, eight by eight
      id: 'sixty-four',
      a: wi(77), b: wi(80), look: DAY, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(77), wi(80), V(-52, 6.5, SHORE_N + 44), V(-52, 6.0, SHORE_N + 42)), tgt: V(-52, 0.6, SHORE_N + 26), fov: 50 }),
      act: (t, f) => {
        f.usArmy(64, t, -52, SHORE_N + 24, 8);
        f.put('capt', V(-52, 0, SHORE_N + 22), { face: 'smug', arms: 'hips' }, Math.PI);
      },
    },
    {
      // "The British sent warships.": five ships sail in
      id: 'the British sent warships',
      a: wi(80), b: wi(84), look: DAY, dissolve: true, hand: 0.5, orbit: 6,
      cam: (t) => ({ pos: move(t, wi(80), wi(84), V(-14, 2.4, SHORE_N - 4), V(-10, 2.6, SHORE_N - 6)), tgt: V(0, 5, SHORE_N - 55), fov: 38 }),
      act: (t, f) => f.shipsAt(smoothstep(wi(80) - 0.5, wi(84) + 0.5, t), t),
    },
    {
      // "The Americans sent more soldiers.": the formation grows, row by row
      id: 'more soldiers',
      a: wi(84), b: wi(89), look: DAY, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(84), wi(89), V(-52, 7.5, SHORE_N + 52), V(-52, 8.5, SHORE_N + 56)), tgt: V(-52, 0.6, SHORE_N + 30), fov: 52 }),
      act: (t, f) => {
        f.usArmy(Math.floor(lerp(64, 200, smoothstep(wi(84), wi(88), t)) / 8) * 8, t, -52, SHORE_N + 24, 8);
      },
    },
    {
      // "Within weeks, over four hundred Americans with fourteen cannons": along the line of guns
      id: 'fourteen cannons',
      a: wi(89), b: wi(98), look: DAY, hand: 0.6,
      cam: (t) => {
        const x = lerp(-94, -64, (t - wi(89)) / (wi(98) - wi(89)));
        return { pos: V(x, 1.6, SHORE_N + 6), tgt: V(x + 9, 1.1, SHORE_N + 15), fov: 50 };
      },
      act: (t, f) => f.usArmy(200, t, -58, SHORE_N + 20, 25),
    },
    {
      // "faced five British warships with more than two thousand men.": the ships, decks full
      id: 'two thousand men',
      a: wi(98), b: wi(108), look: DAY, hand: 0.5, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(98), wi(108), V(-34, 6, SHORE_N - 2), V(-26, 5.5, SHORE_N - 4)), tgt: V(-2, 3, SHORE_N - 48), fov: 46 }),
      act: (t, f) => {
        f.shipsAt(1, t);
        f.sailors(24, t);
      },
    },
    {
      // "Then the British admiral was told to land his troops.": on the flagship's deck, the orders
      id: 'land his troops',
      a: wi(108), b: wi(118), look: DAY, dissolve: true, aperture: 1.8, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(108), wi(118), ADM.clone().add(V(0.9, 1.5, 4.4)), ADM.clone().add(V(0.8, 1.4, 3.8))), tgt: ADM.clone().add(V(0.7, 1.0, 0)), fov: 44 }),
      act: (t, f) => {
        f.shipsAt(1, t);
        const deck = f.world.ships[2].group.position.y;
        f.put('adm', ADM.clone().add(V(0, deck, 0)), { face: 'neutral', arms: 'carry' }, 0.5);
        f.put('off', ADM.clone().add(V(1.4, deck, 0.1)), { face: 'worried', arms: 'carry' }, -0.6);
        f.propIn('letter', t < wi(114) ? 'off' : 'adm', 0.1);
      },
    },
    {
      // "He refused.": a snap to the admiral
      id: 'he refused',
      a: wi(118), b: wi(120), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: HEAD(ADM, 1.0).add(V(0.5, 0, 1.9)), tgt: HEAD(ADM, 0.95), fov: snap(t, wi(118) + 0.05, 40, 30) }),
      act: (t, f) => {
        f.shipsAt(1, t);
        f.world.ships[2].group.position.y = 0;
        f.put('adm', ADM, { face: 'angry', arms: 'cross' }, 0.5);
      },
    },
    {
      // "He would not start a war between two great nations": the admiral, arms wide
      id: 'two great nations',
      a: wi(120), b: wi(130), look: DAY, aperture: 1.8, hand: 0.6, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(120), wi(130), ADM.clone().add(V(-0.6, 1.3, 3.6)), ADM.clone().add(V(-0.4, 1.4, 3.0))), tgt: HEAD(ADM, 0.6), fov: 44 }),
      act: (t, f) => {
        f.shipsAt(1, t);
        f.world.ships[2].group.position.y = 0;
        f.put('adm', ADM, { face: t > wi(127) ? 'smug' : 'angry', arms: t > wi(127) ? 'up' : 'hips' }, 0.2);
      },
    },
    {
      // "over a pig.": the pig, where it fell
      id: 'over a pig (2)',
      a: wi(130), b: wi(133), look: DAY, aperture: 2.2, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(130), wi(133), PIGP.clone().add(V(0.7, 1.4, 2.4)), PIGP.clone().add(V(0.6, 1.3, 2.1))), tgt: PIGP.clone().add(V(0, 0.35, 0)), fov: snap(t, wi(130) + 0.05, 40, 32) }),
      act: (t, f) => f.pigAt(PIGP, -Math.PI / 2, t, 'dead'),
    },
    {
      // "So both sides stayed. For twelve years.": the camps, and the year board turning over
      id: 'twelve years',
      a: wi(133), b: wi(140), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(133), wi(140), V(-9, 2.8, PARTY.z + 9.5), V(-9.6, 2.6, PARTY.z + 7.5)), tgt: V(-11, 2.1, PARTY.z - 2), fov: 50 }),
      act: (t, f) => {
        f.flagsWave(t);
        f.year(Math.floor(12.99 * smoothstep(wi(137), wi(140) - 0.2, t)));
        f.campLife(t);
      },
    },
    {
      // "They shared the island, visited each other's camps, and threw parties.": lanterns, both colours round one table
      id: 'parties',
      a: wi(140), b: wi(151), look: DUSK, dissolve: true, hand: 0.5, orbit: 12,
      cam: (t) => ({ pos: move(t, wi(140), wi(151), PARTY.clone().add(V(3, 2.3, 7.5)), PARTY.clone().add(V(-1.5, 2.0, 6.6))), tgt: PARTY.clone().add(V(0, 1.2, 0)), fov: 50 }),
      act: (t, f) => {
        f.year(12);
        f.party(t, 1);
        f.put('capt', PARTY.clone().add(V(-0.6, 0, 2.7)), { face: 'laugh', arms: 'up', bob: 0.05 * Math.abs(Math.sin(t * 6)) });
        f.put('adm', PARTY.clone().add(V(0.6, 0, 2.7)), { face: 'laugh', arms: 'up', bob: 0.05 * Math.abs(Math.sin(t * 6 + 1)) });
      },
    },
    {
      // "In the end, the German Kaiser decided who got the island.": his study, the stamp in his hand
      id: 'the German Kaiser',
      a: wi(151), b: wi(162), look: LAB_L, dissolve: true, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(151), wi(162), STUDY.clone().add(V(0.6, 1.55, 0.6)), STUDY.clone().add(V(0.45, 1.5, 0.1))), tgt: KAISER.clone().add(V(0, 1.0, 0)), fov: 44 }),
      act: (t, f) => {
        f.put('kaiser', KAISER, { face: t > wi(157) ? 'smug' : 'neutral', arms: 'carry', tilt: 0.1 * Math.sin(t * 1.4) }, 0);
        f.propIn('stamp', 'kaiser', 0.12);
      },
    },
    {
      // "The Americans.": the stamp comes down
      id: 'the Americans',
      a: wi(162), b: wi(164), look: LAB_L, aperture: 2.2, shutterMax: 0.25,
      cam: (t) => ({ pos: STUDY.clone().add(V(0.35, 1.9, -0.45)), tgt: STUDY.clone().add(V(0.06, 1.0, -1.25)), fov: snap(t, wi(163) - 0.05, 40, 32) }),
      act: (t, f) => {
        f.put('kaiser', KAISER, { face: 'smug', arms: 'carry' }, 0);
        const k = smoothstep(wi(162), wi(163), t);
        const s = f.world.stamp;
        s.position.set(STUDY.x + 0.06, lerp(1.45, 1.04, k), STUDY.z - 1.22);
        s.rotation.set(0, 0, 0);
        f.world.stampMark.visible = t > wi(163);
        if (t > wi(163)) s.position.y = 1.04 + 0.4 * smoothstep(wi(163) + 0.15, wi(164), t);
      },
    },
    {
      // "Only one life was lost in the whole war.": evening over the quiet farm
      id: 'only one life',
      a: wi(164), b: wi(173), look: DUSK, dissolve: true, hand: 0.4, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(164), wi(173), FARM.clone().add(V(9, 3.5, 15)), FARM.clone().add(V(13, 5.5, 21))), tgt: FARM.clone().add(V(0, 1, 0)), fov: 50 }),
      act: (t, f) => f.flagsWave(t),
    },
    {
      // "The pig.": its little grave
      id: 'the pig',
      a: wi(173), b: END, look: DUSK, aperture: 2, hand: 0.3, orbit: 6,
      cam: (t) => ({ pos: move(t, wi(173), END, GRAVE.clone().add(V(0.8, 0.85, 2.4)), GRAVE.clone().add(V(0.7, 0.8, 2.1))), tgt: GRAVE.clone().add(V(0, 0.55, -0.5)), fov: 40 }),
      act: () => {},
    },
  ];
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
type Who = 'farmer' | 'mgr' | 'capt' | 'adm' | 'kaiser' | 'off';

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
    this.world = buildPig(s);
    this.cast = {
      // the American farmer: brown wool, a dark beanie
      farmer: new YarnPerson({ wool: '#9a7a4a', wool2: '#e8d8b0', button: '#2a1e1a', hat: 'beanie', hatColor: '#4a3a2a', height: 1.15, seed: 61 }),
      // the British company's man: dark red wool, a black cap
      mgr: new YarnPerson({ wool: '#8a2a2a', wool2: '#e8d8b0', button: '#efe2c2', hat: 'cap', hatColor: '#1a1418', height: 1.2, seed: 62 }),
      // the American captain: blue wool, a blue cap
      capt: new YarnPerson({ wool: '#3a4a7a', wool2: '#d8c89a', button: '#d8b04a', hat: 'cap', hatColor: '#2a2a3a', height: 1.2, seed: 63 }),
      // the British admiral: navy wool, a grey cap
      adm: new YarnPerson({ wool: '#23305a', wool2: '#d8c89a', button: '#d8b04a', hat: 'cap', hatColor: '#8a8478', height: 1.25, seed: 64 }),
      // the Kaiser: grey wool, a dark helmet
      kaiser: new YarnPerson({ wool: '#7a7a82', wool2: '#e8e2d4', button: '#d8b04a', hat: 'helmet', hatColor: '#2a2a2e', height: 1.2, seed: 65 }),
      // a constable / messenger: black wool
      off: new YarnPerson({ wool: '#2e2a36', wool2: '#c8c0d8', button: '#efe2c2', hat: 'cap', hatColor: '#1a1418', height: 1.2, seed: 66 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.group);
      a.hide();
    }
    this.workers = new YarnCrowd({ wool: '#b8382a', plume: '#f4f0e6', helmet: '#2a2a2a', n: 220, seed: 91 });
    this.blue = new YarnCrowd({ wool: '#4a5a8a', plume: '#2a2a3a', helmet: '#2a2a3a', n: 220, seed: 92 });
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

  /** the pig at p, facing yaw (its snout +x when yaw 0): eating (head bobbing), walking, or dead (rolled on its side) */
  pigAt(p: THREE.Vector3, yaw: number, t: number, mode: 'eat' | 'walk' | 'dead') {
    const g = this.world.pig;
    g.group.position.copy(p);
    g.group.rotation.set(0, yaw, 0);
    g.head.rotation.set(0, 0, 0);
    g.legs.forEach((l, i) => (l.rotation.z = mode === 'walk' ? 0.5 * Math.sin(t * 9 + i * Math.PI) : 0));
    if (mode === 'eat') {
      g.head.rotation.z = -0.35 - 0.2 * Math.abs(Math.sin(t * 7));
      g.group.rotation.z = 0.04 * Math.sin(t * 3);
    }
    if (mode === 'dead') {
      g.group.rotation.set(Math.PI / 2, yaw, 0, 'YXZ');
      g.group.position.y = p.y + 0.42;
      g.legs.forEach((l) => (l.rotation.z = 0.2));
    }
  }
  /** the five warships: k 0 (far out) .. 1 (anchored off the north shore), rolling */
  shipsAt(k: number, t: number) {
    this.world.ships.forEach((s, i) => {
      s.group.position.set(-60 + i * 30 + (1 - k) * 20, 0.15 * Math.sin(t * 0.8 + i), SHORE_N - 45 - (i % 2) * 14 - 80 * (1 - k));
      s.group.rotation.set(0.02 * Math.sin(t * 0.7 + i), 0, 0.015 * Math.sin(t * 0.9 + i * 2));
    });
  }
  /** red-coated sailors and marines on the five decks, n each */
  sailors(n: number, t: number) {
    const cp = this.core.camera.position;
    this.world.ships.forEach((s, si) => {
      const p = s.group.position;
      for (let j = 0; j < n; j++) {
        const x = p.x - 7 + (j % 10) * 1.5 + hash(j, si) * 0.3;
        const z = p.z - 1.3 + Math.floor(j / 10) * 1.2;
        if (Math.hypot(x - cp.x, z - cp.z) < 3) continue;
        this.workers.put({ x, z, yaw: 0, y: p.y + 2.22, pike: j % 3 === 0, scale: 0.95 });
      }
    });
  }
  /** n American soldiers drawn up in rows of `cols`, facing the sea (-z), front row at z0 */
  usArmy(n: number, t: number, cx: number, z0: number, cols: number) {
    const cp = this.core.camera.position;
    for (let i = 0; i < n; i++) {
      const x = cx + ((i % cols) - (cols - 1) / 2) * 1.35;
      const z = z0 + Math.floor(i / cols) * 1.35;
      if (Math.hypot(x - cp.x, z - cp.z) < 3) continue;
      this.blue.put({ x, z, yaw: Math.PI, pike: true });
    }
  }
  /** a marching column, four abreast, behind a head at x (heading +x) */
  column(n: number, t: number, x: number, z: number) {
    const cp = this.core.camera.position;
    for (let i = 0; i < n; i++) {
      const px = x - 1.4 - Math.floor(i / 4) * 1.3;
      const pz = z - 2 + (i % 4) * 1.3;
      if (Math.hypot(px - cp.x, pz - cp.z) < 3) continue;
      this.blue.put({ x: px, z: pz, yaw: Math.PI / 2, march: t * 1.6, pike: true });
    }
  }
  /** soldiers of both sides strolling about the two camps */
  campLife(t: number) {
    for (let i = 0; i < 24; i++) {
      const us = i % 2 === 0;
      const c = us ? US_CAMP : UK_CAMP;
      const a = hash(i, 7) * 6.28 + t * 0.2 * (hash(i, 8) - 0.5);
      const x = c.x + Math.cos(a) * (6 + 6 * hash(i, 9));
      const z = c.z + 4 + Math.sin(a) * (4 + 4 * hash(i, 10));
      (us ? this.blue : this.workers).put({ x, z, yaw: a + Math.PI / 2, march: t * 0.8 + i, pike: false });
    }
  }
  /** the party: both colours round the table, bouncing; lanterns lit (k 0..1) */
  party(t: number, k: number) {
    const cp = this.core.camera.position;
    for (let i = 0; i < 28; i++) {
      const side = i % 2 ? 1 : -1;
      const x = PARTY.x - 6.5 + (i >> 1) * 1.0;
      const z = PARTY.z + side * 1.25;
      if (Math.hypot(x - cp.x, z - cp.z) < 3) continue;
      const jump = 0.12 * Math.max(0, Math.sin(t * 7 + i * 1.3));
      ((i >> 1) % 2 ? this.workers : this.blue).put({ x, z, yaw: side > 0 ? Math.PI : 0, y: jump, pike: false });
    }
    for (const l of this.world.lanterns) (l.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.2 + 1.1 * k;
    this.world.partyLight.intensity = 9 * k;
  }
  /** the year board (0: 1860 .. 12: 1872) */
  year(i: number) {
    const m = this.world.yearBoard.material as THREE.MeshStandardMaterial;
    m.map = this.world.yearTex[Math.max(0, Math.min(12, i))];
  }
  flagsWave(t: number) {
    this.world.flags.forEach((f, i) => {
      const p = f.geometry.attributes.position as THREE.BufferAttribute;
      for (let j = 0; j < p.count; j++) {
        const x = p.getX(j);
        p.setZ(j, 0.18 * (x / 2.4) * Math.sin(t * 4 - x * 2.2 + i));
      }
      p.needsUpdate = true;
    });
  }
  /** the farmer's rifle in his hands, pointing along yaw; puff 0..1 the shot's smoke at the muzzle */
  rifleIn(who: Who, yaw: number, puff: number) {
    this.cast[who].group.updateMatrixWorld(true);
    const h = this.cast[who].handPos(-1);
    const r = this.world.rifle;
    r.position.copy(h);
    r.rotation.set(0, yaw - Math.PI / 2, 0.08);
    const d = V(Math.sin(yaw), 0.08, Math.cos(yaw));
    const pf = this.world.puff;
    if (puff > 0) {
      pf.position.copy(h).addScaledVector(d, 0.95 + 0.4 * puff);
      pf.scale.setScalar(0.3 + 0.6 * puff);
    }
  }
  /** a prop held in front of a hero's hands */
  propIn(kind: 'note10' | 'note100' | 'letter' | 'stamp', who: Who, dy: number) {
    const o = this.world[kind] as THREE.Object3D;
    this.cast[who].group.updateMatrixWorld(true);
    o.position.copy(this.cast[who].handPos(-1)).add(V(0, dy, 0));
    o.rotation.set(0, 0, 0);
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
    w.pig.group.position.y = -60;
    for (const sh of w.ships) sh.group.position.set(0, -80, 0);
    for (const o of [w.rifle, w.puff, w.note10, w.note100, w.letter, w.stamp]) o.position.set(0, -60, 0);
    w.stampMark.visible = false;
    w.partyLight.intensity = 0;
    for (const l of w.lanterns) (l.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.2;
    this.year(0);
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


