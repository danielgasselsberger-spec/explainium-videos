// Der Krieg um einen Eimer: the War of the Bucket, 1325. An original story-explainer in the reference's format, told
// by yarn people (engine/yarn.ts, the user's pick: balls of wool with button eyes that unravel when frightened) and
// yarn armies (engine/yarncrowd.ts), on the Emu film's camera machinery (glide, the always-flying orbit, the slow
// float, joins and snaps) and its light. Facts: FACTS.md.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Sky } from '../../engine/sky';
import { YarnPerson, YarnPose } from '../../engine/yarn';
import { Member, YarnCrowd } from '../../engine/yarncrowd';
import { easeInOutCubic, easeInOutSine, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { buildWorld, BUCKET_H, BUCKET_REST, CASE, DESK, FIELD, MOON_SKY, PIAZZA, TOWER, VILLAGE, villageY, WELL, World } from './world';
import { AERIAL, DAY, EnvKind, Look, MUSEUM_L, NIGHT, skyLight, STUDY_L, SUNSET, TRIM } from './looks';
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

// ---------------------------------------------------------------- the word times we cut on (from words.json: by the
// word's place in the script, so a new take of the same script moves every shot with it)
const WORDS = words as Word[];
const wi = (i: number) => WORDS[i].s;
const END = WORDS[WORDS.length - 1].e + 0.45;
export const DURATION = END;

// the places and who stands where
const HEAD = (p: THREE.Vector3, h = 1.0) => p.clone().add(V(0, h, 0));
const hash = (i: number, s = 0) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const MEADOW = V(10, 0, 18); // the tug of war, the glare
const FX = FIELD.x;
const ZAP_B = V(FX - 8.5, 0, 0); // Bologna's champion at the front of his army
const ZAP_M = V(FX + 8.5, 0, 0); // Modena's
const BUCKET_MID = BUCKET_REST.clone().add(V(0, 0.23, 0));
const PI = Math.PI;

/** A block of soldiers: n of them in a jittered grid over x0..x1, z0..z1, each made by mk (null: leave out). */
function block(c: YarnCrowd, n: number, x0: number, x1: number, z0: number, z1: number, seed: number, mk: (x: number, z: number, i: number) => Member | null) {
  const w = x1 - x0;
  const d = z1 - z0;
  const cols = Math.max(1, Math.round(Math.sqrt((n * w) / d)));
  const rows = Math.ceil(n / cols);
  for (let i = 0; i < n; i++) {
    const cx = i % cols;
    const rz = Math.floor(i / cols);
    const x = x0 + ((cx + 0.5 + (hash(i, seed) - 0.5) * 0.5) / cols) * w;
    const z = z0 + ((rz + 0.5 + (hash(i, seed + 1) - 0.5) * 0.5) / rows) * d;
    const m = mk(x, z, i);
    if (m) c.put(m);
  }
}
/** the two armies at Zappolino, standing */
function armies(f: Film, t: number, red = 1500, yellow = 340) {
  block(f.red, red, FX - 44, FX - 11, -20, 20, 3, (x, z, i) => ({ x, z, yaw: PI / 2 + (hash(i, 9) - 0.5) * 0.3, y: 0.015 * Math.sin(t * 3 + i) }));
  block(f.yellow, yellow, FX + 11, FX + 18, -13, 13, 5, (x, z, i) => ({ x, z, yaw: -PI / 2 + (hash(i, 9) - 0.5) * 0.3, y: 0.015 * Math.sin(t * 3 + i) }));
}

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // the hook: the bucket on the well's rim, the gate behind; a slow push
      id: 'hook: the bucket on the well',
      a: 0, b: wi(5), look: DAY, aperture: 3, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, 0, wi(5), BUCKET_MID.clone().add(V(0.95, 0.2, 1.7)), BUCKET_MID.clone().add(V(0.6, 0.12, 1.15))), tgt: BUCKET_MID.clone().add(V(-0.05, 0.02, 0)), fov: 40 }),
    },
    {
      // "went to war over a bucket": a Modenese and a Bolognese pull at it from either side
      id: 'tug of war over the bucket',
      a: wi(5), b: wi(11), look: DAY, hand: 1.2,
      cam: (t) => ({ pos: move(t, wi(5), wi(11), MEADOW.clone().add(V(0.25, 1.45, 4.4)), MEADOW.clone().add(V(0.1, 1.35, 3.7))), tgt: MEADOW.clone().add(V(0, 0.7, 0)), fov: 46 }),
      act: (t, f) => {
        const pull = 0.09 * Math.sin(t * 7);
        f.put('bologna', MEADOW.clone().add(V(-0.68 + pull, 0, 0)), { face: 'angry', arms: 'carry', lean: -0.14, phase: t }, PI / 2 - 0.45);
        f.put('modena', MEADOW.clone().add(V(0.68 + pull, 0, 0)), { face: 'angry', arms: 'carry', lean: -0.14, phase: t }, -PI / 2 + 0.45);
        f.bucketBetween('bologna', 'modena');
      },
    },
    {
      // "At least, that's the story.": they stop and look at us; a snap onto the Modenese, smug
      id: 'at least, that is the story',
      a: wi(11), b: wi(16), look: DAY, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(11), wi(16), MEADOW.clone().add(V(0.75, 1.1, 2.0)), MEADOW.clone().add(V(0.75, 1.07, 1.6))), tgt: HEAD(MEADOW.clone().add(V(0.6, 0, 0))), fov: snap(t, wi(15) - 0.1, 42, 31) }),
      act: (t, f) => {
        f.put('bologna', MEADOW.clone().add(V(-0.68, 0, 0)), { face: 'worried', arms: 'carry' });
        f.put('modena', MEADOW.clone().add(V(0.68, 0, 0)), { face: 'smug', arms: 'carry' });
        f.bucketBetween('bologna', 'modena');
      },
    },
    {
      // "Modena and Bologna were neighbours": from the air, Bologna near, Modena beyond it, the plain between
      id: 'the two cities from the air',
      a: wi(16), b: wi(21), look: AERIAL, dissolve: true, hand: 0.5, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(16), wi(21), V(150, 66, 300), V(128, 54, 286)), tgt: V(-25, 0, 266), fov: 46 }),
    },
    {
      // "and they hated each other.": nose to nose, glaring
      id: 'nose to nose',
      a: wi(21), b: wi(26), look: DAY, aperture: 2.5, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(21), wi(26), MEADOW.clone().add(V(0.1, 1.05, 1.95)), MEADOW.clone().add(V(0.05, 1.02, 1.55))), tgt: MEADOW.clone().add(V(0, 0.98, 0)), fov: 42 }),
      act: (t, f) => {
        const sh = 0.03 * Math.sin(t * 31);
        f.put('bologna', MEADOW.clone().add(V(-0.42, 0, 0)), { face: 'angry', arms: 'cross', tilt: sh, lean: 0.12 }, PI / 2 - 0.3);
        f.put('modena', MEADOW.clone().add(V(0.42, 0, 0)), { face: 'angry', arms: 'cross', tilt: -sh, lean: 0.12 }, -PI / 2 + 0.3);
      },
    },
    {
      // "Bologna backed the Pope.": under the Pope's keys
      id: 'Bologna and the Pope',
      a: wi(26), b: wi(30), look: DAY, hand: 0.8,
      cam: (t) => ({ pos: move(t, wi(26), wi(30), V(6.9, 1.5, 19.7), V(7.0, 1.55, 19.2)), tgt: V(6.95, 1.55, 16), fov: 46 }),
      act: (t, f) => flags(f, t),
    },
    {
      // "Modena backed the Emperor.": under the Emperor's eagle
      id: 'Modena and the Emperor',
      a: wi(30), b: wi(34), look: DAY, hand: 0.8,
      cam: (t) => ({ pos: move(t, wi(30), wi(34), V(12.9, 1.55, 19.2), V(13.1, 1.5, 18.8)), tgt: V(12.95, 1.55, 16), fov: 46 }),
      act: (t, f) => flags(f, t),
    },
    {
      // "For years, they had raided each other's castles and villages.": a raid through the village on its hill
      id: 'raids: through the village',
      a: wi(34), b: wi(44), look: DAY, hand: 1.3, shutterMax: 0.4,
      cam: (t) => {
        const x = raidX(t);
        const z = VILLAGE.z + 31;
        const y = villageY(x, z);
        return { pos: V(x - 0.6, y + 1.7, z + 5.2), tgt: V(x + 0.5, y + 0.7, z - 0.3), fov: 46 };
      },
      act: (t, f) => {
        const z = VILLAGE.z + 31;
        const xm = raidX(t) + 0.8;
        const xb = raidX(t) - 1.0;
        f.put('modena', V(xm, villageY(xm, z), z), { face: 'happy', arms: 'carry', walk: t * 2.6 }, PI / 2 + 0.5);
        f.put('bologna', V(xb, villageY(xb, z + 0.9), z + 0.9), { face: 'angry', arms: 'flail', walk: t * 2.6, phase: t }, PI / 2 + 0.4);
        const s = f.cast.modena.handPos(-1);
        f.world.sack.position.copy(s).add(V(0, -0.12, 0.05));
        for (let i = 0; i < 18; i++) {
          const c = i < 9 ? f.red : f.yellow;
          const dir = hash(i, 71) < 0.5 ? 1 : -1;
          const x = raidX(t) + (hash(i, 72) - 0.5) * 30 + dir * (t - wi(34)) * 3;
          const zz = z - 3 - hash(i, 73) * 12;
          c.put({ x, z: zz, y: villageY(x, zz), yaw: dir * PI / 2, run: t * 2.4 + hash(i, 74), pike: false });
        }
      },
    },
    {
      // "In the autumn of 1325, Bologna had had enough.": the wall in autumn; Bologna's champion stamps on top
      id: 'Bologna has had enough (the wall)',
      a: wi(44), b: wi(53), look: DAY, dissolve: true,
      cam: (t) => ({ pos: move(t, wi(44), wi(53), V(-10.6, 4.2, 19), V(-8.3, 8.1, 5.2)), tgt: V(-7.7, 8.85, 0.6), fov: 40 }),
      act: (t, f) => {
        const mad = smoothstep(wi(52) - 0.2, wi(52) + 0.1, t);
        f.put('bologna', V(-7.7, 8, 0.75), { face: 'angry', arms: mad > 0.5 ? 'flail' : 'cross', armsFrom: 'cross', armsK: mad, phase: t, bob: mad * Math.abs(Math.sin(t * 14)) * 0.06 });
      },
    },
    {
      // "It raised an army of thirty-two thousand men.": from its champion's face, a crane up over the whole army
      id: 'thirty-two thousand',
      a: wi(53), b: wi(61), look: DAY, hand: 0.6, orbit: 6,
      cam: (t) => {
        const k = easeInOutSine(remap(t, wi(53) - 0.2, wi(61) + 0.4));
        return { pos: V(lerp(0.4, 6, k), lerp(1.15, 15, k), lerp(66.3, 82, k)), tgt: V(lerp(0, 0, k), lerp(1.0, 0, k), lerp(64, 42, k)), fov: 44 };
      },
      act: (t, f) => {
        f.put('bologna', V(0, 0, 64), { face: 'smug', arms: 'hips' });
        block(f.red, 1500, -27, 27, 12, 61, 11, (x, z, i) => ({ x, z, yaw: (hash(i, 12) - 0.5) * 0.4, y: 0.015 * Math.sin(t * 3 + i) }));
        f.banner('bologna', V(-3, 0, 61.5), t);
        f.banner('pope', V(3.4, 0, 61.3), t + 1);
      },
    },
    {
      // "Modena had seven thousand.": its champion, a thin crowd behind him; a snap to his face
      id: 'seven thousand',
      a: wi(61), b: wi(65), look: DAY, aperture: 2, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(61), wi(65), V(FX + 0.7, 1.75, 5.6), V(FX + 0.6, 1.6, 4.9)), tgt: HEAD(V(FX, 0, 2)), fov: snap(t, wi(64) - 0.05, 46, 29) }),
      act: (t, f) => {
        f.put('modena', V(FX, 0, 2), { face: t > wi(63) ? 'worried' : 'neutral', arms: 'down' });
        block(f.yellow, 150, FX - 9, FX + 9, -9, -2, 13, (x, z, i) => ({ x, z, yaw: (hash(i, 14) - 0.5) * 0.4, y: 0.015 * Math.sin(t * 3 + i) }));
        f.banner('modena', V(FX + 1.6, 0, -2.5), t);
      },
    },
    {
      // "On the fifteenth of November, the two armies met near a village called Zappolino": sunset, a flight over
      // Bologna's army towards Modena's, the village on its hill behind
      id: 'Zappolino: the armies meet',
      a: wi(65), b: wi(79), look: SUNSET, dissolve: true, hand: 0.6, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(65), wi(79), V(FX - 30, 15, 30), V(FX - 6, 12, 27)), tgt: move(t, wi(65), wi(79), V(FX - 22, 0, -2), V(FX + 4, 0, -8)), fov: 46 }),
      act: (t, f) => {
        armies(f, t);
        f.banner('bologna', V(FX - 10, 0, -2), t);
        f.banner('modena', V(FX + 10, 0, 1.5), t + 2);
      },
    },
    {
      // "just as the sun was going down.": from behind Modena's line, into the sun over Bologna's army
      id: 'the sun going down',
      a: wi(79), b: wi(86), look: SUNSET, hand: 0.8, aperture: 1.6,
      cam: (t) => ({ pos: move(t, wi(79), wi(86), V(FX + 23, 2.1, 4), V(FX + 20.5, 1.9, 2.6)), tgt: V(FX - 11, 3.4, -19), fov: 44 }),
      act: (t, f) => {
        armies(f, t);
        f.banner('bologna', V(FX - 10, 0, -2), t);
        f.banner('modena', V(FX + 10, 0, 1.5), t + 2);
      },
    },
    {
      // "Everyone expected a slaughter.": Modena's champion gulps
      id: 'expected a slaughter',
      a: wi(86), b: wi(90), look: SUNSET, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(86), wi(90), ZAP_M.clone().add(V(-2.7, 1.12, 0.9)), ZAP_M.clone().add(V(-2.2, 1.08, 0.75))), tgt: HEAD(ZAP_M), fov: 42 }),
      act: (t, f) => {
        f.put('modena', ZAP_M, { face: 'worried', arms: 'down', bob: -0.03 * smoothstep(wi(89), wi(89) + 0.2, t) });
        armies(f, t, 0, 340);
      },
    },
    {
      // "They got one.": Bologna's champion, smug, his army behind him; a snap
      id: 'they got one',
      a: wi(90), b: wi(93), look: SUNSET, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(90), wi(93), ZAP_B.clone().add(V(2.7, 1.12, -0.7)), ZAP_B.clone().add(V(2.3, 1.1, -0.6))), tgt: HEAD(ZAP_B), fov: snap(t, wi(92) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.put('bologna', ZAP_B, { face: 'smug', arms: 'hips' });
        armies(f, t, 1500, 0);
      },
    },
    {
      // "Just not the one they expected.": Modena's champion roars and his little army charges
      id: 'Modena charges',
      a: wi(93), b: wi(99), look: SUNSET, hand: 1.4,
      cam: (t) => ({ pos: move(t, wi(93), wi(99), ZAP_M.clone().add(V(-2.2, 1.5, 5.4)), ZAP_M.clone().add(V(-5.2, 1.6, 4.8))), tgt: ZAP_M.clone().add(V(-2.5, 1.0, 0)), fov: 46 }),
      act: (t, f) => {
        const go = Math.max(0, t - wi(96));
        f.put('modena', ZAP_M.clone().add(V(-go * 3.2, 0, 0)), { face: 'angry', arms: 'up', armsFrom: 'down', armsK: smoothstep(wi(93), wi(93) + 0.3, t), walk: go > 0 ? t * 2.6 : undefined }, go > 0 ? -PI / 2 + 0.6 : undefined);
        block(f.yellow, 340, FX + 11, FX + 18, -13, 13, 5, (x, z, i) => ({ x: x - go * (3.4 + hash(i, 4)), z, yaw: -PI / 2, run: go > 0 ? t * 2.5 + hash(i, 6) : undefined, pike: go <= 0 }));
      },
    },
    {
      // "Before night fell, Bologna's giant army had broken and run.": the red army flees, its champion unravelling
      id: 'Bologna breaks and runs',
      a: wi(99), b: wi(109), look: DUSK_F, hand: 1.3, shutterMax: 0.4,
      cam: (t) => {
        const x = FX - 4 - 4.2 * (t - wi(99));
        return { pos: V(x - 1.5, 1.5, 3.4), tgt: V(x - 6.5, 1.0, 0), fov: 44 };
      },
      act: (t, f) => {
        const u = t - wi(99);
        const x = FX - 8.5 - 4.2 * u;
        f.put('bologna', V(x, 0, 0.6), { face: 'shock', arms: 'flail', phase: t, walk: t * 2.8, unravel: u / 2.4 }, -PI / 2 + 1.1);
        block(f.red, 1200, FX - 44, FX - 11, -20, 20, 3, (xx, z, i) => {
          const run = smoothstep(0, 0.6, u - hash(i, 8) * 0.8);
          return { x: xx - run * (u * 4.6 + 2), z, yaw: run > 0.1 ? -PI / 2 : PI / 2, run: run > 0.1 ? t * 2.6 + hash(i, 6) : undefined, pike: run < 0.1 };
        });
      },
    },
    {
      // "The Modenese chased them all the way to the gates of Bologna.": night, the road to the gate, red running
      // in front, yellow behind
      id: 'the chase to the gate (night)',
      a: wi(109), b: wi(121), look: NIGHT, dissolve: true, hand: 0.9, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(109), wi(121), V(7, 7.5, 74), V(4, 6, 54)), tgt: V(0, 2, 12), fov: 46 }),
      act: (t, f) => {
        const u = t - wi(109);
        block(f.red, 260, -14, 14, 30, 62, 21, (x, z, i) => {
          if (x > 2.6 && x < 6.6) x += 4.5;
          return { x, z: Math.max(3 + hash(i, 2) * 4, z - u * 7.5), yaw: PI, run: t * 2.6 + hash(i, 3), pike: false };
        });
        block(f.yellow, 140, -10, 10, 66, 84, 22, (x, z, i) => ({ x, z: z - u * 7.5, yaw: PI, run: t * 2.6 + hash(i, 3) }));
      },
    },
    {
      // "And right outside the gate, there was a well. With a wooden bucket.": from the torch-lit gate down to the well
      id: 'the well outside the gate',
      a: wi(121), b: wi(134), look: NIGHT, shutterMax: 0.3, aperture: 2,
      cam: (t) => {
        const k = easeInOutCubic(remap(t, wi(121), wi(129) + 0.2));
        return { pos: V(lerp(1.6, 5.4, k), lerp(3.6, 1.38, k), lerp(6.2, 11.2, k)).add(V(0, 0, -0.35 * remap(t, wi(129), wi(134)))), tgt: V(lerp(0, BUCKET_MID.x, k), lerp(3.4, BUCKET_MID.y, k), lerp(1.4, BUCKET_MID.z, k)), fov: snap(t, wi(133) - 0.1, 44, 33) };
      },
    },
    {
      // "They didn't take the city.": the Modenese champion before the shut gate, looking up
      id: 'the shut gate',
      a: wi(134), b: wi(139), look: NIGHT, hand: 0.7,
      cam: (t) => ({ pos: move(t, wi(134), wi(139), V(0.9, 0.45, 9.4), V(0.75, 0.5, 8.7)), tgt: V(0, 4.8, 2), fov: 52 }),
      act: (t, f) => f.put('modena', V(0.1, 0, 6.2), { face: 'neutral', arms: 'down', tilt: 0.1 }, PI),
    },
    {
      // "They took the bucket.": he holds it up, delighted; a snap
      id: 'they took the bucket',
      a: wi(139), b: wi(143), look: NIGHT, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(139), wi(143), V(WELL.x - 1.5, 1.12, 13.4), V(WELL.x - 1.45, 1.08, 12.8)), tgt: HEAD(V(WELL.x - 1.1, 0, 10.9), 0.8), fov: snap(t, wi(142) - 0.1, 42, 32) }),
      act: (t, f) => {
        f.put('modena', V(WELL.x - 1.1, 0, 10.9), { face: t > wi(142) ? 'laugh' : 'happy', arms: 'carry', armsFrom: 'down', armsK: smoothstep(wi(139), wi(139) + 0.35, t) });
        f.bucketIn('modena');
      },
    },
    {
      // "And marched home.": the Modenese column on the road at night, the bucket carried in front
      id: 'marched home',
      a: wi(143), b: wi(146), look: NIGHT, hand: 0.8,
      cam: (t) => {
        const hz = 20 + 1.3 * (t - wi(143));
        return { pos: V(0.9, 1.5, hz + 4.0 + 0.6 * (t - wi(143))), tgt: V(0, 1.0, hz - 2), fov: 46 };
      },
      act: (t, f) => {
        const hz = 20 + 1.3 * (t - wi(143));
        f.put('modena', V(0, 0, hz), { face: 'happy', arms: 'carry', walk: t * 1.3 }, 0);
        f.bucketIn('modena');
        for (let i = 0; i < 120; i++) {
          const row = Math.floor(i / 4);
          f.yellow.put({ x: -1.65 + (i % 4) * 1.1 + (hash(i, 5) - 0.5) * 0.2, z: hz - 1.6 - row * 1.05, yaw: 0, march: t * 1.3 + (row % 2) * 0.5 });
        }
      },
    },
    {
      // "Three hundred years later, a poet wrote a comic poem": the poet at his desk by candlelight
      id: 'the poet at his desk',
      a: wi(146), b: wi(156), look: STUDY_L, dissolve: true, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(146), wi(156), DESK.clone().add(V(0.7, 1.55, 3.3)), DESK.clone().add(V(0.35, 1.38, 2.1))), tgt: DESK.clone().add(V(0, 1.0, -0.35)), fov: 44 }),
      act: (t, f) => f.put('poet', DESK.clone().add(V(0.15, 0, -0.75)), { face: 'happy', arms: 'carry', lean: 0.12, tilt: 0.08 * Math.sin(t * 1.3), phase: t }),
    },
    {
      // "called The Stolen Bucket": the page
      id: 'the page: La Secchia Rapita',
      a: wi(156), b: wi(160), look: STUDY_L, aperture: 2.5, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(156), wi(160), DESK.clone().add(V(0.25, 1.5, 0.62)), DESK.clone().add(V(0.22, 1.38, 0.48))), tgt: DESK.clone().add(V(0.2, 0.865, 0.05)), fov: 38 }),
      act: (t, f) => f.put('poet', DESK.clone().add(V(0.15, 0, -0.75)), { face: 'happy', arms: 'carry', lean: 0.12 }),
    },
    {
      // "and people started to believe the whole war was about a pail.": the poet reads it out, the town laughs
      id: 'the town laughs',
      a: wi(160), b: wi(172), look: DAY, dissolve: true, hand: 0.8,
      cam: (t) => ({ pos: move(t, wi(160), wi(172), PIAZZA.clone().add(V(0.6, 1.6, 11.8)), PIAZZA.clone().add(V(-0.6, 1.4, 10.0))), tgt: PIAZZA.clone().add(V(-2, 1.0, 6.4)), fov: 46 }),
      act: (t, f) => {
        const P = PIAZZA;
        f.put('poet', P.clone().add(V(-2, 0, 6)), { face: 'happy', arms: 'carry' });
        f.bookIn('poet');
        const k = smoothstep(wi(161), wi(162), t);
        f.put('townA', P.clone().add(V(-2.95, 0, 6.8)), { face: k > 0.5 ? 'laugh' : 'happy', arms: 'up', armsFrom: 'down', armsK: k, bob: k * Math.abs(Math.sin(t * 9)) * 0.04 });
        f.put('townB', P.clone().add(V(-1.05, 0, 6.9)), { face: k > 0.5 ? 'laugh' : 'neutral', arms: 'cross', bob: k * Math.abs(Math.sin(t * 8 + 1)) * 0.04 });
      },
    },
    {
      // "It wasn't.": the Modenese champion, deadpan, shaking his head
      id: 'it was not',
      a: wi(172), b: wi(174), look: DAY, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, wi(172), wi(174), PIAZZA.clone().add(V(1.7, 1.06, 9.8)), PIAZZA.clone().add(V(1.65, 1.05, 9.4))), tgt: HEAD(PIAZZA.clone().add(V(1.5, 0, 7.5))), fov: snap(t, wi(173) - 0.08, 40, 32) }),
      act: (t, f) => f.put('modena', PIAZZA.clone().add(V(1.5, 0, 7.5)), { face: 'neutral', arms: 'cross', turn: 0.35 * Math.sin((t - wi(172)) * 12) }),
    },
    {
      // "But Modena kept the bucket anyway.": the museum, the bucket in its case, the Modenese proud beside it
      id: 'the bucket in its case',
      a: wi(174), b: wi(180), look: MUSEUM_L, dissolve: true, aperture: 1.8,
      cam: (t) => ({ pos: move(t, wi(174), wi(180), CASE.clone().add(V(2.2, 1.75, 4.4)), CASE.clone().add(V(1.0, 1.55, 2.5))), tgt: CASE.clone().add(V(0, 1.45, 0)), fov: 42 }),
      act: (t, f) => f.put('modena', CASE.clone().add(V(-1.05, 0, 0.7)), { face: 'smug', arms: 'hips' }),
    },
    {
      // "It's still there today, in Modena's town hall.": the bell tower, then down to the town hall
      id: 'the town hall today',
      a: wi(180), b: wi(188), look: DAY, dissolve: true, hand: 0.5, orbit: 6,
      cam: (t) => {
        const k = easeInOutSine(remap(t, wi(180), wi(188) + 0.3));
        return { pos: PIAZZA.clone().add(V(lerp(5, 1, k), lerp(2.2, 1.9, k), lerp(17, 13, k))), tgt: V(lerp(TOWER.x, PIAZZA.x - 6, k), lerp(46, 8, k), lerp(TOWER.z, PIAZZA.z - 7, k)), fov: 50 };
      },
    },
    {
      // "Bologna never got it back.": the Bolognese, hands on the glass, sad; we pull back from inside the case
      id: 'Bologna never got it back',
      a: wi(188), b: END, look: MUSEUM_L, aperture: 1.8,
      cam: (t) => ({ pos: move(t, wi(188), END, CASE.clone().add(V(0.3, 1.32, -0.95)), CASE.clone().add(V(0.55, 1.5, -1.9))), tgt: HEAD(CASE.clone().add(V(0, 0, 0.85))), fov: 44 }),
      act: (t, f) => f.put('bologna', CASE.clone().add(V(0, 0, 0.85)), { face: 'sad', arms: 'up', lean: 0.18, bob: 0.22 }),
    },
  ];
  joinAt(S, 'Bologna and the Pope', wi(30), 0.9);
  joinAt(S, 'the poet at his desk', wi(156), 1.0);
  return S;
}

/** where the raid runs: along the hillside below the village */
function raidX(t: number) {
  return VILLAGE.x - 6 + 2.4 * (t - wi(34));
}
/** both champions under their banners (the Pope's keys, the Emperor's eagle), for the pan between them */
function flags(f: Film, t: number) {
  f.put('bologna', V(7, 0, 16), { face: 'smug', arms: 'point' });
  f.banner('pope', V(6.2, 0, 15.6), t);
  f.put('modena', V(13, 0, 16), { face: 'smug', arms: 'point' });
  f.banner('emperor', V(12.2, 0, 15.6), t + 1.3);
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


/** the battle's end: the sunset going to night */
const DUSK_F = { ...(blendObj(SUNSET, NIGHT, 0.25) as Look), keyDir: SUNSET.keyDir, envKind: 'dusk' as EnvKind, sky: { ...(blendObj(SUNSET.sky, NIGHT.sky, 0.25) as Look['sky']), moon: 0, stars: 0.3 } };

// ---------------------------------------------------------------- the film
type Who = 'modena' | 'bologna' | 'poet' | 'townA' | 'townB';
type Flag = 'pope' | 'emperor' | 'bologna' | 'modena';

export class Film {
  core: Core;
  scene = new THREE.Scene();
  world: World;
  sky = new Sky();
  cast: Record<Who, YarnPerson>;
  red: YarnCrowd;
  yellow: YarnCrowd;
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
      // Modena: yellow wool, blue buttons and a blue plume (the city's yellow and blue)
      modena: new YarnPerson({ wool: '#e8b83a', wool2: '#2f5aa8', button: '#2f5aa8', hat: 'helmet', hatColor: '#9aa4b0', plume: '#2f5aa8', height: 1.2, seed: 11 }),
      // Bologna: red wool, white buttons, a red plume (the city's red and white)
      bologna: new YarnPerson({ wool: '#c8423a', wool2: '#f2ece0', button: '#f2ece0', hat: 'helmet', hatColor: '#9aa4b0', plume: '#c8423a', height: 1.2, seed: 22 }),
      // the poet, three hundred years later: plum wool, a cap
      poet: new YarnPerson({ wool: '#8a4a7a', wool2: '#e8d8b0', button: '#2a1e1a', hat: 'beanie', hatColor: '#3a2a4a', height: 1.15, seed: 44 }),
      townA: new YarnPerson({ wool: '#5f9a6a', wool2: '#e8d8b0', button: '#7a4a2a', hat: 'beanie', hatColor: '#a8643a', height: 1.05, seed: 33 }),
      townB: new YarnPerson({ wool: '#4a7aa8', wool2: '#f2ece0', button: '#2a1e1a', hat: 'none', height: 1.1, seed: 55 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.group);
      a.hide();
    }
    this.red = new YarnCrowd({ wool: '#c8423a', plume: '#f2ece0', n: 1600, seed: 61 });
    this.yellow = new YarnCrowd({ wool: '#e8b83a', plume: '#2f5aa8', n: 400, seed: 62 });
    s.add(this.red.group, this.yellow.group);
    this.core.collect(s); // last: every mesh built so far gets its normal material for the ink pass
  }

  /** A hero with its feet at p, facing the camera (or `yaw`, 0 = +z) in a YarnPose. */
  put(who: Who, p: THREE.Vector3, pose: YarnPose, yaw?: number) {
    const a = this.cast[who];
    a.place(p, this.core.camera, this.alive(who, pose));
    if (yaw !== undefined) a.group.rotation.y = yaw + (pose.turn ?? 0) * 0.8;
    this.placed.add(who);
  }

  /** the bucket hanging from both hands of a hero */
  bucketIn(who: Who) {
    const b = this.world.bucket;
    b.position.copy(this.cast[who].handPos(-1)).add(V(0, -(BUCKET_H + 0.12), 0));
    b.rotation.set(0, this.cast[who].group.rotation.y, 0);
    this.world.rope.visible = false;
  }
  /** the bucket between two heroes, each pulling at it */
  bucketBetween(a: Who, b: Who) {
    const p = this.cast[a].handPos(-1).add(this.cast[b].handPos(-1)).multiplyScalar(0.5);
    this.world.bucket.position.copy(p).add(V(0, -(BUCKET_H + 0.1), 0));
    this.world.bucket.rotation.set(0, Math.PI / 2, 0);
    this.world.rope.visible = false;
  }
  /** the poet's book, open in his hands */
  bookIn(who: Who) {
    this.world.book.position.copy(this.cast[who].handPos(-1)).add(V(0, 0.02, 0.04));
    this.world.book.rotation.set(-0.9, this.cast[who].group.rotation.y, 0);
  }
  /** a banner planted at p, its cloth flapping on its own clock */
  banner(kind: Flag, p: THREE.Vector3, t: number) {
    const b = this.world.banners[kind];
    b.group.position.copy(p);
    b.group.rotation.y = -0.35;
    b.cloth.rotation.y = 0.22 * Math.sin(t * 2.1) + 0.08 * Math.sin(t * 5.3);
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
    const w = this.world;
    for (const L of w.torches) L.intensity = 14 * look.lamp;
    w.flames.emissiveIntensity = 2.6 * Math.max(look.lamp, look.candle);
    w.candle.intensity = 2.6 * look.candle;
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
    w.bucket.position.copy(BUCKET_REST);
    w.bucket.rotation.set(0, 0, 0);
    w.rope.visible = true;
    for (const b of Object.values(w.banners)) b.group.position.set(0, -60, 0);
    w.sack.position.set(0, -60, 0);
    w.book.position.set(0, -60, 0);
    this.red.begin();
    this.yellow.begin();
    p.act?.(t, this);
    this.red.end();
    this.yellow.end();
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
