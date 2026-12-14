// In This Town: The Loose Thread, part 1. A town where everything is knitted, and a thread that someone is pulling.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Sky } from '../../engine/sky';
import { YarnPose } from '../../engine/yarn';
import { BlockCrowd, BlockPerson } from '../../engine/block';
import { easeInOutCubic, easeInOutSine, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { MOON_SKY, TRACK_DEFAULT, TrackState } from '../rail/world';
import { BRIDGE, buildThread, HALL, HOME, NIGHT, RING_Y0, RIVER_Z, SQ, TOWER_RINGS, World } from './world';
import { DAY, DUSK, EnvKind, Look, skyLight, TRIM } from '../rail/looks';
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
const TW = V(HALL.x, 0, HALL.z - 3.5); // the tower's axis
const STUB = V(HALL.x + 1.8, RING_Y0 + 3.2, HALL.z - 1.68); // the loose thread's root
const MAYOR = HALL.clone().add(V(1.9, 0, 2.2));
const ME = SQ.clone().add(V(-3, 0, 6));
const BANK = V(BRIDGE.x - 1.5, 0, RIVER_Z - 5.5);

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // "In this town, everything is made of yarn.": flying in over the knitted roofs to the tower
      id: 'hook: a town of yarn',
      a: 0, b: wi(8), look: DAY, hand: 0.4, orbit: 0,
      cam: (t) => ({ pos: move(t, 0, wi(8), V(-26, 16, SQ.z + 34), V(-14, 10, SQ.z + 22)), tgt: TW.clone().add(V(0, 6, 0)), fov: 54 }),
      act: (t, f) => f.townsfolk(t, 'stroll'),
    },
    {
      // "The houses.": a knitted house, close
      id: 'the houses',
      a: wi(8), b: wi(10), look: DAY, aperture: 1.8, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(8), wi(10), V(SQ.x + 11, 2.4, SQ.z + 2), V(SQ.x + 11.6, 2.6, SQ.z + 1.4)), tgt: V(SQ.x + 16, 3.0, SQ.z - 0.5), fov: 48 }),
      act: () => {},
    },
    {
      // "The trees.": pompom trees
      id: 'the trees',
      a: wi(10), b: wi(12), look: DAY, aperture: 1.8, hand: 0.4, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(10), wi(12), V(SQ.x - 22, 1.6, SQ.z + 34), V(SQ.x - 21, 2.0, SQ.z + 33)), tgt: V(SQ.x - 30, 3.4, SQ.z + 40), fov: 52 }),
      act: () => {},
    },
    {
      // "Even us.": the narrator waves
      id: 'even us',
      a: wi(12), b: wi(14), look: DAY, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(12), wi(14), HEAD(ME, 0.6).add(V(0.4, 0.2, 2.6)), HEAD(ME, 0.6).add(V(0.35, 0.15, 2.2))), tgt: HEAD(ME, 0.65), fov: 46 }),
      act: (t, f) => {
        f.put('me', ME, { face: 'happy', arms: 'wave', phase: t });
        f.townsfolk(t, 'stroll');
      },
    },
    {
      // "And nobody ever asks what holds it all together.": a slow push on the square and the hall
      id: 'what holds it together',
      a: wi(14), b: wi(23), look: DAY, dissolve: true, hand: 0.4, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(14), wi(23), V(SQ.x + 6, 3.2, SQ.z + 16), V(SQ.x + 4, 3.6, SQ.z + 11)), tgt: TW.clone().add(V(0, 7, 0)), fov: 56 }),
      act: (t, f) => f.townsfolk(t, 'stroll'),
    },
    {
      // "This morning, the mayor found a loose thread on the town hall.": he looks up at it
      id: 'the mayor found a thread',
      a: wi(23), b: wi(35), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(23), wi(35), MAYOR.clone().add(V(2.4, 1.2, 4.8)), MAYOR.clone().add(V(1.8, 1.3, 4.0))), tgt: MAYOR.clone().add(V(-0.3, 2.6, -1.0)), fov: 56 }),
      act: (t, f) => f.put('mayor', MAYOR, { face: t > wi(29) ? 'shock' : 'neutral', arms: t > wi(29) ? 'point' : 'hips' }, Math.PI - 0.3),
    },
    {
      // "Just a little one.": the stub, close; a snap
      id: 'a little one',
      a: wi(35), b: wi(39), look: DAY, aperture: 2.6, shutterMax: 0.25,
      cam: (t) => ({ pos: STUB.clone().add(V(0.9, -0.5, 2.0)), tgt: STUB.clone().add(V(0.1, -0.6, 0)), fov: snap(t, wi(35) + 0.05, 40, 30) }),
      act: () => {},
    },
    {
      // "So he pulled it.": the thread from his hand up to the tower
      id: 'he pulled it',
      a: wi(39), b: wi(43), look: DAY, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(39), wi(43), MAYOR.clone().add(V(3.0, 1.0, 3.2)), MAYOR.clone().add(V(2.6, 0.9, 2.8))), tgt: MAYOR.clone().add(V(-0.4, 1.8, -0.8)), fov: 56 }),
      act: (t, f) => {
        const pull = smoothstep(wi(41), wi(42), t);
        f.put('mayor', MAYOR.clone().add(V(0.3 * pull, 0, 0.5 * pull)), { face: 'angry', arms: 'up', lean: -0.25 * pull }, Math.PI - 0.3);
        f.dangleFromHand('mayor', STUB.clone().add(V(0.1, -1.3, 0.25)));
        f.world.stub.visible = false;
      },
    },
    {
      // "The top of the clock tower came off like an old sock.": the rings come undone from the top
      id: 'came off like a sock',
      a: wi(43), b: wi(55), look: DAY, hand: 0.5, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(43), wi(55), V(HALL.x + 9, 3.0, HALL.z + 14), V(HALL.x + 8, 3.4, HALL.z + 12)), tgt: TW.clone().add(V(0, 8.5, 0)), fov: 56 }),
      act: (t, f) => {
        const k = smoothstep(wi(45), wi(54), t);
        f.tower(3 * k);
        f.world.stub.visible = false;
        f.put('mayor', MAYOR.clone().add(V(0.3, 0, 0.5)), { face: 'shock', arms: 'up', lean: -0.3 }, Math.PI - 0.3);
        f.dangleFromHand('mayor', TW.clone().add(V(1.6, RING_Y0 + TOWER_RINGS - 3 * k, 1.8)));
        f.sockAt(MAYOR.clone().add(V(0.8, 0, 1.1)), k);
        f.townsfolk(t, 'gather');
      },
    },
    {
      // "Everyone laughed.": the square laughing, the mayor too
      id: 'everyone laughed',
      a: wi(55), b: wi(57), look: DAY, hand: 0.6, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(55), wi(57), MAYOR.clone().add(V(1.6, 1.5, 6)), MAYOR.clone().add(V(1.2, 1.4, 5.4))), tgt: MAYOR.clone().add(V(0, 1.0, 0)), fov: 56 }),
      act: (t, f) => {
        f.tower(3);
        f.world.stub.visible = false;
        f.sockAt(MAYOR.clone().add(V(0.8, 0, 1.1)), 1);
        f.put('mayor', MAYOR.clone().add(V(0.3, 0, 0.5)), { face: 'laugh', arms: 'hips' });
        f.townsfolk(t, 'laugh');
      },
    },
    {
      // "He tied a knot, and we all went home.": a knot on the short tower; the square empties
      id: 'a knot, and home',
      a: wi(57), b: wi(66), look: DUSK, dissolve: true, hand: 0.4, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(57), wi(66), V(HALL.x - 7, 2.6, HALL.z + 15), V(HALL.x - 6, 3.4, HALL.z + 17)), tgt: TW.clone().add(V(0, 5, 0)), fov: 56 }),
      act: (t, f) => {
        f.tower(3);
        f.world.stub.visible = false;
        f.world.knot.position.copy(TW).add(V(1.8, RING_Y0 + TOWER_RINGS - 3 - 0.2, 1.85));
        f.put('mayor', HALL.clone().add(V(1.5 - 1.2 * (t - wi(57)), 0, 4)), { face: 'happy', arms: 'carry', walk: t * 1.4 }, -Math.PI / 2);
        f.townsfolk(t, 'leave');
      },
    },
    {
      // "But that night, I couldn't sleep.": the narrator at his door under the moon
      id: "couldn't sleep",
      a: wi(66), b: wi(72), look: NIGHT, dissolve: true, aperture: 1.8, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(66), wi(72), HOME.clone().add(V(4.6, 1.5, 2.4)), HOME.clone().add(V(4.0, 1.45, 2.0))), tgt: HOME.clone().add(V(1.4, 1.1, 0)), fov: 48 }),
      act: (t, f) => {
        f.night();
        f.put('me', HOME.clone().add(V(1.4, 0, 0.3)), { face: 'worried', arms: 'down', blink: false });
      },
    },
    {
      // "I heard a sound.": he turns; a snap
      id: 'a sound',
      a: wi(72), b: wi(76), look: NIGHT, aperture: 2.4, shutterMax: 0.3,
      cam: (t) => ({ pos: HEAD(HOME, 0.95).add(V(2.6, 0, 1.2)), tgt: HEAD(HOME.clone().add(V(1.4, 0, 0.3)), 0.98), fov: snap(t, wi(73) - 0.05, 50, 41) }),
      act: (t, f) => {
        f.night();
        f.put('me', HOME.clone().add(V(1.4, 0, 0.3)), { face: 'shock', arms: 'down', turn: 0.6 * smoothstep(wi(72), wi(74), t) });
      },
    },
    {
      // "Soft and slow, like someone knitting backwards.": in the dark, the thread creeps across the square
      id: 'knitting backwards',
      a: wi(76), b: wi(83), look: NIGHT, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(76), wi(83), V(SQ.x + 2.8, 0.5, SQ.z + 3.5), V(SQ.x + 2.6, 0.45, SQ.z + 4.5)), tgt: V(SQ.x + 0.8, 0.05, SQ.z + 14), fov: 46 }),
      act: (t, f) => {
        f.night();
        f.tower(3);
        f.world.stub.visible = false;
        f.threadShow(0.3 + 0.15 * smoothstep(wi(76), wi(83), t), t);
      },
    },
    {
      // "In the morning, the bridge was gone.": the river, no bridge, the townsfolk on the bank
      id: 'the bridge was gone',
      a: wi(83), b: wi(90), look: DAY, dissolve: true, hand: 0.5, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(83), wi(90), V(BRIDGE.x + 0.8, 3.2, RIVER_Z - 8.5), V(BRIDGE.x + 0.6, 3.0, RIVER_Z - 7.5)), tgt: V(BRIDGE.x, 0.6, RIVER_Z + 1), fov: 56 }),
      act: (t, f) => {
        f.gone(t);
        f.put('me', BANK, { face: 'shock', arms: 'down' }, Math.PI * 0.85);
        f.townsfolk(t, 'bank');
      },
    },
    {
      // "Not broken. Gone.": closer on the empty river; a snap on 'Gone'
      id: 'not broken: gone',
      a: wi(90), b: wi(93), look: DAY, aperture: 2, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(90), wi(93), V(BRIDGE.x + 3.4, 1.4, RIVER_Z - 6.5), V(BRIDGE.x + 3.1, 1.35, RIVER_Z - 6)), tgt: V(BRIDGE.x + 0.3, 0.4, RIVER_Z), fov: snap(t, wi(92) - 0.05, 46, 34) }),
      act: (t, f) => f.gone(t),
    },
    {
      // "Just one long red thread, leading out of town.": up and away along the thread
      id: 'leading out of town',
      a: wi(93), b: wi(102), look: DAY, dissolve: true, hand: 0.4, orbit: 6,
      cam: (t) => ({ pos: move(t, wi(93), wi(102), V(SQ.x - 6, 6, RIVER_Z - 8), V(SQ.x - 12, 22, RIVER_Z - 16)), tgt: V(SQ.x + 30, 0, RIVER_Z + 22), fov: 54 }),
      act: (t, f) => {
        f.gone(t);
        f.tower(3);
        f.world.stub.visible = false;
        f.threadShow(1, t);
      },
    },
    {
      // "And it was still moving.": the thread, close on the ground, crawling away
      id: 'still moving',
      a: wi(102), b: END, look: DAY, aperture: 2.4, hand: 0.3, orbit: 0,
      cam: (t) => ({ pos: move(t, wi(102), END, V(SQ.x + 8, 0.35, RIVER_Z + 23.6), V(SQ.x + 9, 0.32, RIVER_Z + 23.4)), tgt: V(SQ.x + 16, 0.05, RIVER_Z + 22.4), fov: 40 }),
      act: (t, f) => {
        f.gone(t);
        f.threadShow(1, t * 2.5);
      },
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
type Who = 'me' | 'mayor';

export class Film {
  core: Core;
  scene = new THREE.Scene();
  world: World;
  sky = new Sky();
  cast: Record<Who, BlockPerson>;
  workers: BlockCrowd;
  blue: BlockCrowd;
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
    this.world = buildThread(s);
    this.cast = {
      // the narrator: blue-and-white striped shirt, messy brown hair
      me: new BlockPerson({ skin: '#f2c89a', shirt: '#2f7fd8', shirt2: '#ffffff', print: 'stripes', pants: '#2a3a5a', hair: 'messy', hairColor: '#6a3a1e', tag: 'Milo', tagColors: ['#ffe14a', '#4ab8ff'], height: 1.1, seed: 141 }),
      // the mayor: a dark suit, a top hat
      mayor: new BlockPerson({ skin: '#e8b48a', shirt: '#2a2a3a', shirt2: '#ffffff', print: 'suit', pants: '#2a2a3a', hair: 'tophat', hairColor: '#18181e', tag: 'Mayor Bob', tagColors: ['#7ae05a', '#ffffff'], height: 1.25, seed: 142 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.group);
      a.hide();
    }
    this.workers = new BlockCrowd({ shirts: ['#e8483a', '#f0b62a', '#3ab86a', '#e86ab0'], pants: ['#2a3a5a', '#3a3a3a', '#5a3a2a'], skins: ['#f2c89a', '#e0a878', '#a8704a', '#f8dcc0'], hair: ['#2a1a10', '#6a3a1e', '#e8c25a', '#1a1a1a'], n: 30, seed: 91 });
    this.blue = new BlockCrowd({ shirts: ['#4a9ae8', '#9a6ae8', '#f07a3a', '#ffffff'], pants: ['#2a3a5a', '#4a4a50', '#2a2a2a'], skins: ['#f2c89a', '#c88a5a', '#8a5a3a', '#f8dcc0'], hair: ['#2a1a10', '#b84a2a', '#4a2a1a', '#1a1a1a'], n: 30, seed: 92 });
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

  /** the tower with n rings (0..3, fractional) come undone from the top; its cap rides down on what's left */
  tower(n: number) {
    const w = this.world;
    const left = TOWER_RINGS - n;
    w.rings.forEach((m, i) => {
      const f = Math.max(0, Math.min(1, left - i));
      m.visible = f > 0.01;
      m.scale.y = f;
      m.position.y = RING_Y0 + i + f / 2;
    });
    w.cap.position.y = RING_Y0 + left;
    w.cap.rotation.z = 0.03 * Math.sin(n * 9) * (n > 0 && n < 3 ? 1 : 0);
  }
  /** a red thread from the hero's hands up to a point */
  dangleFromHand(who: Who, to: THREE.Vector3) {
    this.cast[who].group.updateMatrixWorld(true);
    const h = this.cast[who].handPos(-1);
    const d = this.world.dangle;
    d.position.copy(h);
    const v = to.clone().sub(h);
    d.scale.set(1, v.length(), 1);
    d.quaternion.setFromUnitVectors(V(0, 1, 0), v.normalize());
  }
  /** the heap of undone wool growing at p (k 0..1) */
  sockAt(p: THREE.Vector3, k: number) {
    const s = this.world.sock;
    s.position.copy(p).add(V(0, 0.25 * k, 0));
    s.scale.set(0.2 + 0.6 * k, 0.15 + 0.35 * k, 0.2 + 0.6 * k);
    s.rotation.set(Math.PI / 2, 0, k * 2);
  }
  /** the long thread revealed to f (0..1), crawling with t */
  threadShow(f: number, t: number) {
    const w = this.world;
    w.thread.geometry.setDrawRange(0, Math.floor((f * w.threadCount) / 3) * 3);
    w.threadTex.offset.x = -t * 0.6;
  }
  /** the morning after: no bridge, a red thread across the river */
  gone(t: number) {
    this.world.bridge.visible = false;
    this.world.bridgeThread.visible = true;
    this.threadShow(1, t);
  }
  /** lit windows and the moon's light */
  night() {
    this.world.moonLight.intensity = 8;
  }
  /** the townsfolk: strolling the square, gathering round the mayor, laughing, going home, at the river bank */
  townsfolk(t: number, mode: 'stroll' | 'gather' | 'laugh' | 'leave' | 'bank') {
    const cp = this.core.camera.position;
    const n = 22;
    for (let i = 0; i < n; i++) {
      let x: number;
      let z: number;
      let yaw: number;
      let march: number | undefined;
      let y = 0;
      if (mode === 'stroll') {
        const a = hash(i, 1) * 6.28 + t * 0.12 * (hash(i, 2) > 0.5 ? 1 : -1);
        const rr = 5 + hash(i, 3) * 9;
        x = SQ.x + Math.cos(a) * rr * 1.2;
        z = SQ.z + 2 + Math.sin(a) * rr * 0.8;
        yaw = -a + (hash(i, 2) > 0.5 ? 0 : Math.PI);
        march = t * 1.2 + i;
      } else if (mode === 'leave') {
        const a = hash(i, 1) * 6.28;
        const rr = 3 + hash(i, 3) * 5 + (t - wi(57)) * 1.6;
        x = MAYOR.x + Math.cos(a) * rr;
        z = MAYOR.z + 3 + Math.abs(Math.sin(a)) * rr;
        yaw = Math.atan2(Math.cos(a), Math.abs(Math.sin(a)));
        march = t * 1.4 + i;
      } else if (mode === 'bank') {
        x = BRIDGE.x - 9 + (i % 11) * 1.6 + hash(i, 4) * 0.5;
        z = RIVER_Z - 4.6 - Math.floor(i / 11) * 1.3;
        yaw = 0;
      } else {
        const a = (i / n) * Math.PI + 0.1;
        const rr = 3.5 + (i % 3) * 1.3;
        x = MAYOR.x + Math.cos(a) * rr;
        z = MAYOR.z + 1 + Math.sin(a) * rr;
        yaw = Math.atan2(MAYOR.x - x, MAYOR.z - z);
        if (mode === 'laugh') y = 0.1 * Math.max(0, Math.sin(t * 9 + i * 1.7));
      }
      if (Math.hypot(x - cp.x, z - cp.z) < 2.8) continue;
      (i % 2 ? this.workers : this.blue).put({ x, z, yaw, march, y, pike: false });
    }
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
    this.tower(0);
    w.thread.geometry.setDrawRange(0, 0);
    w.stub.visible = true;
    w.dangle.position.set(0, -60, 0);
    w.sock.position.set(0, -60, 0);
    w.knot.position.set(0, -60, 0);
    w.bridge.visible = true;
    w.bridgeThread.visible = false;
    w.moonLight.intensity = 0;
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
      ink: 0,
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


