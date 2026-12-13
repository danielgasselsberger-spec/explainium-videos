// The man who sold the Eiffel Tower (Paris, 1925): an original story-explainer in the reference's format, told by
// yarn people under a knitted-iron tower. Facts: FACTS.md.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Sky } from '../../engine/sky';
import { YarnPerson, YarnPose } from '../../engine/yarn';
import { YarnCrowd } from '../../engine/yarncrowd';
import { easeInOutCubic, easeInOutSine, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { Word } from '../../types';
import { MOON_SKY, RAIL_TOP, TRACK_DEFAULT, TrackState } from '../rail/world';
import { buildTower, CAFE, HOME, HOTEL, PARIS, PLATFORM, POLICE, ROOM, World } from './world';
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
const L0 = V(3.2, 0, 1171); // Lustig on the plaza, the tower behind him
const LC = CAFE.clone().add(V(-0.8, 0, 0)); // Lustig at the cafe table
const PAPER_AT = CAFE.clone().add(V(-0.35, 1.05, 0.5));
const LR = ROOM.clone().add(V(-3.3, 0, 0)); // Lustig at the head of the table
const PR = ROOM.clone().add(V(1.4, 0, 1.15)); // Poisson's place at the table
const LQ = ROOM.clone().add(V(2.9, 0, -2.6)); // the quiet corner: Lustig
const PQ = ROOM.clone().add(V(3.9, 0, -2.3)); // and Poisson
const WIFE = HOME.clone().add(V(0.2, 0, -1.0));
const HUSB = HOME.clone().add(V(1.3, 0, -1.1));
const running = (t: number, face: YarnPose['face'] = 'shock'): YarnPose => ({ face, arms: 'carry', walk: t * 2.8, lean: 0.25, bob: 0.04 * Math.abs(Math.sin(t * 2.8 * Math.PI * 2)) });

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // the hook: Lustig on the plaza with a SOLD sign, the tower behind him
      id: 'hook: SOLD',
      a: 0, b: wi(9), look: DAY, hand: 0.5, orbit: 0,
      cam: (t) => ({ pos: move(t, 0, wi(9), V(4.0, 1.1, 1175.6), V(3.7, 1.1, 1174.8)), tgt: V(1.5, 10, 1130), fov: 66 }),
      act: (t, f) => {
        f.put('lustig', L0, { face: 'smug', arms: 'carry', tilt: 0.08 * Math.sin(t * 2) });
        f.propIn('sold', 'lustig', 0.15);
        f.strollers(t, 18);
      },
    },
    {
      // "Twice.": his grin; a snap
      id: 'twice',
      a: wi(9), b: wi(10), look: DAY, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: HEAD(L0, 0.95).add(V(0.45, 0.02, 1.7)), tgt: HEAD(L0, 0.9), fov: snap(t, wi(9) + 0.05, 40, 30) }),
      act: (t, f) => f.put('lustig', L0, { face: 'laugh', arms: 'hips' }),
    },
    {
      // "Paris. The tower was rusting, and the repairs cost a fortune.": the tower over the plaza
      id: 'Paris: rusting',
      a: wi(10), b: wi(21), look: DAY, dissolve: true, hand: 0.4, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(10), wi(21), V(-28, 3, 1196), V(-22, 4, 1190)), tgt: V(0, 26, 1130), fov: 58 }),
      grade: () => ({ warm: 0.06 }),
      act: (t, f) => f.strollers(t, 40),
    },
    {
      // "A newspaper wrote about it.": the front page
      id: 'a newspaper',
      a: wi(21), b: wi(26), look: DAY, aperture: 2.6, hand: 0.4, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, wi(21), wi(26), PAPER_AT.clone().add(V(0.15, 0.1, 1.1)), PAPER_AT.clone().add(V(0.12, 0.08, 0.95))), tgt: PAPER_AT, fov: 40 }),
      act: (t, f) => {
        f.put('lustig', LC, { face: 'neutral', arms: 'carry' }, 0.6);
        f.fixProp('paper', PAPER_AT);
      },
    },
    {
      // "Victor Lustig read that article. And had an idea.": the paper comes down; the grin
      id: 'had an idea',
      a: wi(26), b: wi(35), look: DAY, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(26), wi(35), CAFE.clone().add(V(1.6, 1.5, 3.4)), CAFE.clone().add(V(1.2, 1.4, 2.8))), tgt: HEAD(LC, 0.75), fov: 46 }),
      act: (t, f) => {
        const idea = t > wi(33);
        f.put('lustig', LC, { face: idea ? 'smug' : 'neutral', arms: 'carry', tilt: idea ? 0.15 : 0 });
        f.propIn('paper', 'lustig', idea ? -0.12 : 0.18);
      },
    },
    {
      // "He printed fake government letterhead,": the letter, held up
      id: 'fake letterhead',
      a: wi(35), b: wi(40), look: DAY, aperture: 2.2, hand: 0.4,
      cam: (t) => ({ pos: move(t, wi(35), wi(40), HEAD(LC, 0.6).add(V(0.4, 0.1, 1.8)), HEAD(LC, 0.6).add(V(0.35, 0.08, 1.5))), tgt: HEAD(LC, 0.55), fov: 44 }),
      act: (t, f) => {
        f.put('lustig', LC, { face: 'smug', arms: 'carry' });
        f.propIn('letter', 'lustig', -0.05);
      },
    },
    {
      // "and invited six scrap metal dealers": six men in hats crossing to the hotel
      id: 'six dealers',
      a: wi(40), b: wi(46), look: DAY, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(40), wi(46), V(27, 2.2, 1196), V(26.5, 2.1, 1198)), tgt: V(24, 1.8, 1218), fov: 54 }),
      act: (t, f) => f.dealersWalk(t, wi(40)),
    },
    {
      // "to a secret meeting, in one of the finest hotels in Paris.": the meeting room
      id: 'the secret meeting',
      a: wi(46), b: wi(58), look: LAB_L, dissolve: true, hand: 0.5, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(46), wi(58), ROOM.clone().add(V(3.6, 2.4, 3.3)), ROOM.clone().add(V(3.0, 2.3, 2.8))), tgt: ROOM.clone().add(V(-0.8, 1.1, 0)), fov: 56 }),
      act: (t, f) => f.meeting(t, false),
    },
    {
      // "The government, he told them, was quietly selling the tower.": Lustig, leaning in
      id: 'quietly selling the tower',
      a: wi(58), b: wi(68), look: LAB_L, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(58), wi(68), LR.clone().add(V(1.3, 1.55, 2.2)), LR.clone().add(V(1.1, 1.5, 1.9))), tgt: HEAD(LR, 0.7), fov: 50 }),
      act: (t, f) => f.meeting(t, true),
    },
    {
      // "For scrap.": Poisson's face; a snap
      id: 'for scrap',
      a: wi(68), b: wi(70), look: LAB_L, aperture: 2.4, shutterMax: 0.25,
      cam: (t) => ({ pos: HEAD(PR, 0.95).add(V(-0.4, 0.05, 1.7)), tgt: HEAD(PR, 0.9), fov: snap(t, wi(68) + 0.05, 40, 30) }),
      act: (t, f) => f.put('poisson', PR, { face: 'shock', arms: 'up' }, -0.2),
    },
    {
      // "Seven thousand tons of iron.": up through the legs
      id: 'seven thousand tons',
      a: wi(70), b: wi(75), look: DAY, hand: 0.4, orbit: 16,
      cam: (t) => ({ pos: move(t, wi(70), wi(75), V(0.5, 1.6, 1153), V(0.3, 1.8, 1151)), tgt: V(0, 34, 1130), fov: 66 }),
      act: () => {},
    },
    {
      // "One dealer, Andre Poisson, really wanted it.": Poisson, beaming
      id: 'Andre Poisson',
      a: wi(75), b: wi(82), look: LAB_L, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(75), wi(82), HEAD(PR, 0.7).add(V(-0.6, 0.2, 2.4)), HEAD(PR, 0.7).add(V(-0.5, 0.15, 2.0))), tgt: HEAD(PR, 0.7), fov: 44 }),
      act: (t, f) => f.put('poisson', PR, { face: t > wi(79) ? 'laugh' : 'happy', arms: t > wi(79) ? 'up' : 'carry' }, -0.25),
    },
    {
      // "But his wife thought something was off.": at their door, arms folded
      id: 'his wife',
      a: wi(82), b: wi(89), look: DAY, dissolve: true, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(82), wi(89), HOME.clone().add(V(0.75, 1.5, -4.6)), HOME.clone().add(V(0.75, 1.45, -4.0))), tgt: HOME.clone().add(V(0.75, 0.95, -1.0)), fov: 50 }),
      act: (t, f) => {
        f.put('wife', WIFE, { face: t > wi(85) ? 'angry' : 'worried', arms: 'cross', tilt: -0.12 });
        f.put('poisson', HUSB, { face: 'happy', arms: 'wave', phase: t });
      },
    },
    {
      // "So Lustig confessed. Officials were badly paid, he said.": in a corner, his saddest face
      id: 'badly paid',
      a: wi(89), b: wi(98), look: LAB_L, dissolve: true, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(89), wi(98), ROOM.clone().add(V(3.2, 1.6, 1.6)), ROOM.clone().add(V(3.3, 1.55, 1.0))), tgt: ROOM.clone().add(V(3.4, 1.0, -2.45)), fov: 50 }),
      act: (t, f) => {
        f.put('lustig', LQ, { face: 'sad', arms: 'down', tilt: 0.2 });
        f.put('poisson', PQ, { face: 'worried', arms: 'carry' });
      },
    },
    {
      // "Perhaps a small bribe could help?": the grin comes back; a snap
      id: 'a small bribe',
      a: wi(98), b: wi(104), look: LAB_L, aperture: 2.4, shutterMax: 0.3,
      cam: (t) => ({ pos: HEAD(LQ, 0.95).add(V(0.25, 0.02, 1.8)), tgt: HEAD(LQ, 0.9), fov: snap(t, wi(100) - 0.1, 42, 32) }),
      act: (t, f) => f.put('lustig', LQ, { face: 'smug', arms: 'carry', tilt: -0.15 }),
    },
    {
      // "That convinced them. Only a real official would ask for a bribe.": at home, both laughing
      id: 'only a real official',
      a: wi(104), b: wi(116), look: DAY, dissolve: true, aperture: 1.8, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(104), wi(116), HOME.clone().add(V(0.75, 1.5, -4.4)), HOME.clone().add(V(0.75, 1.45, -3.8))), tgt: HOME.clone().add(V(0.75, 0.95, -1.0)), fov: 50 }),
      act: (t, f) => {
        f.put('wife', WIFE, { face: 'laugh', arms: 'up' });
        f.put('poisson', HUSB, { face: 'laugh', arms: 'hips' });
      },
    },
    {
      // "Poisson paid.": the suitcase changes hands
      id: 'Poisson paid',
      a: wi(116), b: wi(118), look: LAB_L, aperture: 2.2, shutterMax: 0.3,
      cam: (t) => ({ pos: ROOM.clone().add(V(3.4, 1.5, 0.4)), tgt: ROOM.clone().add(V(3.4, 0.9, -2.45)), fov: 46 }),
      act: (t, f) => {
        f.put('lustig', LQ, { face: 'laugh', arms: 'carry' });
        f.put('poisson', PQ, { face: 'happy', arms: 'carry' });
        f.propIn('suitcase', t < wi(117) ? 'poisson' : 'lustig', 0.0);
      },
    },
    {
      // "Lustig took the train to Vienna, with a suitcase full of cash.": waving from the last carriage
      id: 'the train to Vienna',
      a: wi(118), b: wi(130), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => {
        const u = Math.max(0, t - wi(119));
        const rear = 66 + 1.2 * u * u;
        return { pos: V(rear - 5, 2.0, PLATFORM.z + 1.6), tgt: V(rear - 0.6, 1.6, 0), fov: 50 };
      },
      act: (t, f) => {
        const u = Math.max(0, t - wi(119));
        f.trainWithLustig(66 + 1.2 * u * u, t);
      },
    },
    {
      // "And Poisson?": alone in the empty room
      id: 'and Poisson?',
      a: wi(130), b: wi(132), look: LAB_L, aperture: 1.8,
      cam: (t) => ({ pos: ROOM.clone().add(V(2.2, 1.7, 3.7)), tgt: ROOM.clone().add(V(0.4, 1.0, 1.6)), fov: 52 }),
      act: (t, f) => f.put('poisson', ROOM.clone().add(V(0.4, 0, 1.6)), { face: 'worried', arms: 'down', turn: Math.sin(t * 3) }),
    },
    {
      // "Too embarrassed to go to the police.": at the police door, he turns round
      id: 'too embarrassed',
      a: wi(132), b: wi(139), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, wi(132), wi(139), POLICE.clone().add(V(-5.5, 1.7, 3.4)), POLICE.clone().add(V(-5, 1.65, 3.0))), tgt: POLICE.clone().add(V(-1.6, 1.4, 0.2)), fov: 52 }),
      act: (t, f) => {
        const back = smoothstep(wi(135), wi(137), t);
        f.put('poisson', POLICE.clone().add(V(-1.2 - 2.2 * back, 0, 0.4 + 0.6 * back)), { face: back > 0.1 ? 'sad' : 'worried', arms: 'down', walk: back > 0 && back < 1 ? t * 1.6 : 0, tilt: 0.25 * back });
      },
    },
    {
      // "So a month later, Lustig came back,": striding across the plaza, the tower behind
      id: 'a month later',
      a: wi(139), b: wi(146), look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => {
        const z = 1170 + 1.4 * (t - wi(139));
        return { pos: V(3.2, 1.5, z + 5.4), tgt: V(1.4, 2.4, z - 4), fov: 54 };
      },
      act: (t, f) => {
        const z = 1170 + 1.4 * (t - wi(139));
        f.put('lustig', V(1.6, 0, z), { face: 'smug', arms: 'carry', walk: t * 1.5 }, 0);
        f.propIn('suitcase', 'lustig', -0.1);
        f.strollers(t, 18);
      },
    },
    {
      // "and tried to sell it again.": a new table of dealers
      id: 'sell it again',
      a: wi(146), b: wi(152), look: LAB_L, dissolve: true, hand: 0.5, orbit: 10,
      cam: (t) => ({ pos: move(t, wi(146), wi(152), ROOM.clone().add(V(-3.0, 2.3, 3.2)), ROOM.clone().add(V(-2.4, 2.2, 2.8))), tgt: ROOM.clone().add(V(-1.0, 1.1, 0)), fov: 56 }),
      act: (t, f) => f.meeting(t, true, true),
    },
    {
      // "This time, someone called the police.": a policeman at the hotel door, whistle
      id: 'called the police',
      a: wi(152), b: wi(158), look: DAY, dissolve: true, aperture: 1.8, hand: 0.6,
      cam: (t) => ({ pos: move(t, wi(152), wi(158), HOTEL.clone().add(V(1.6, 1.6, -5.4)), HOTEL.clone().add(V(1.4, 1.55, -4.6))), tgt: HOTEL.clone().add(V(0.4, 1.4, -1.2)), fov: 48 }),
      act: (t, f) => {
        f.put('off', HOTEL.clone().add(V(0.4, 0, -1.4)), { face: 'angry', arms: t > wi(155) ? 'up' : 'point' });
        f.propIn('whistle', 'off', 0.45);
      },
    },
    {
      // "Lustig escaped.": out across the plaza with the suitcase
      id: 'Lustig escaped',
      a: wi(158), b: wi(160), look: DAY, hand: 0.8, shutterMax: 0.3,
      cam: (t) => {
        const x = 12 - 4.5 * (t - wi(158));
        return { pos: V(x - 6, 1.5, 1206), tgt: V(x - 1, 1.0, 1201), fov: 52 };
      },
      act: (t, f) => {
        const x = 12 - 4.5 * (t - wi(158));
        f.put('lustig', V(x, 0, 1200), running(t, 'laugh'), -Math.PI / 2);
        f.propIn('suitcase', 'lustig', -0.1);
        f.put('off', V(x + 5, 0, 1200.4), running(t, 'angry'), -Math.PI / 2);
      },
    },
    {
      // "The tower is still there.": evening
      id: 'still there',
      a: wi(160), b: END, look: DUSK, dissolve: true, hand: 0.4, orbit: 8,
      cam: (t) => ({ pos: move(t, wi(160), END, V(-24, 2.2, 1190), V(-21, 5, 1186)), tgt: V(0, 28, 1130), fov: 60 }),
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
type Who = 'lustig' | 'poisson' | 'wife' | 'off';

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
    this.world = buildTower(s);
    this.cast = {
      // Victor Lustig: charcoal wool, a black cap
      lustig: new YarnPerson({ wool: '#3a3644', wool2: '#d8d0c0', button: '#d8b04a', hat: 'cap', hatColor: '#1a1418', height: 1.2, seed: 71 }),
      // Andre Poisson: brown wool, bare-headed
      poisson: new YarnPerson({ wool: '#8a6a4a', wool2: '#e8d8b0', button: '#2a1e1a', hat: 'none', height: 1.15, seed: 72 }),
      // his wife: plum wool, a tan beanie
      wife: new YarnPerson({ wool: '#7a4a6a', wool2: '#e8d8c0', button: '#efe2c2', hat: 'beanie', hatColor: '#b08a5a', height: 1.1, seed: 73 }),
      // a policeman: navy wool, a dark cap
      off: new YarnPerson({ wool: '#23305a', wool2: '#c8c0d8', button: '#d8b04a', hat: 'cap', hatColor: '#1a1a2a', height: 1.2, seed: 74 }),
    };
    for (const a of Object.values(this.cast)) {
      s.add(a.group);
      a.hide();
    }
    this.workers = new YarnCrowd({ wool: '#6a6a72', plume: '#2a2420', helmet: '#2a2420', n: 40, seed: 91 });
    this.blue = new YarnCrowd({ wool: '#9a7a6a', plume: '#4a3a5a', helmet: '#4a3a5a', n: 60, seed: 92 });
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

  /** a prop held in front of a hero's hands, turned to the camera */
  propIn(kind: 'paper' | 'letter' | 'envelope' | 'suitcase' | 'sold' | 'whistle', who: Who, dy: number) {
    const o = this.world[kind] as THREE.Object3D;
    this.cast[who].group.updateMatrixWorld(true);
    o.position.copy(this.cast[who].handPos(-1)).add(V(0, dy, 0));
    const cp = this.core.camera.position;
    o.position.add(V(cp.x - o.position.x, 0, cp.z - o.position.z).normalize().multiplyScalar(kind === 'sold' ? 0.3 : 0.1));
    o.rotation.set(0, 0, 0);
    o.lookAt(cp.x, o.position.y, cp.z);
  }
  /** a prop at a fixed place, turned to the camera */
  fixProp(kind: 'paper' | 'letter', p: THREE.Vector3) {
    const o = this.world[kind] as THREE.Object3D;
    o.position.copy(p);
    o.rotation.set(0, 0, 0);
    o.lookAt(this.core.camera.position);
  }
  /** Parisians strolling about the plaza (n of them), never right by the lens */
  strollers(t: number, n: number) {
    const cp = this.core.camera.position;
    for (let i = 0; i < n; i++) {
      const a = hash(i, 3) * 6.28;
      const sp = 0.6 + hash(i, 4) * 0.6;
      const r0 = 12 + hash(i, 5) * 30;
      const ang = a + (t * sp) / r0;
      const x = PARIS.x + Math.cos(ang) * r0 * 1.3;
      const z = PARIS.z - 12 + Math.sin(ang) * r0 * 0.8;
      if (Math.hypot(x - cp.x, z - cp.z) < 3) continue;
      this.blue.put({ x, z, yaw: ang + Math.PI, march: t * 0.9 + i, pike: false });
    }
  }
  /** the six dealers crossing the plaza to the hotel door (Poisson among them) */
  dealersWalk(t: number, t0: number) {
    const u = t - t0;
    for (let i = 0; i < 5; i++) {
      const x = HOTEL.x - 3 + i * 1.3 + hash(i, 6) * 0.4;
      const z = 1206 + 1.6 * u - hash(i, 7) * 2.5;
      this.workers.put({ x, z, yaw: 0, march: t * 1.4 + i, pike: false });
    }
    this.put('poisson', V(HOTEL.x + 3.6, 0, 1205 + 1.6 * u), { face: 'happy', arms: 'carry', walk: t * 1.4 }, 0);
  }
  /** the meeting: Lustig at the head, the dealers along the table (Poisson in his place); again: other dealers */
  meeting(t: number, talking: boolean, again = false) {
    const cp = this.core.camera.position;
    this.put('lustig', ROOM.clone().add(V(-3.3, 0, 0)), { face: 'smug', arms: talking ? (Math.sin(t * 2) > 0 ? 'point' : 'hips') : 'carry' }, Math.PI / 2);
    let k = 0;
    for (const side of [-1, 1])
      for (let j = 0; j < 3; j++) {
        const x = ROOM.x - 1.4 + j * 1.4;
        const z = ROOM.z + side * 1.15;
        if (!again && side > 0 && j === 2) continue; // Poisson's place
        if (Math.hypot(x - cp.x, z - cp.z) < 2.4) continue;
        (again ? this.blue : this.workers).put({ x, z, yaw: side > 0 ? Math.PI : 0, pike: false, y: 0.02 * Math.sin(t * 2 + k++) });
      }
    if (!again) this.put('poisson', ROOM.clone().add(V(1.4, 0, 1.15)), { face: talking ? 'happy' : 'neutral', arms: 'carry' }, Math.PI);
  }
  /** the train leaving for Vienna, its last carriage's rear at xRear; Lustig on the rear platform, waving */
  trainWithLustig(xRear: number, t: number) {
    const tr = this.world.train;
    tr.group.visible = true;
    const n = tr.cars.length;
    let total = 0;
    tr.lengths.forEach((l, i) => (total += l + (i ? 0.5 : 0)));
    let x = xRear + total - tr.lengths[0] / 2;
    tr.cars.forEach((c, i) => {
      if (i > 0) x -= tr.lengths[i - 1] / 2 + 0.5 + tr.lengths[i] / 2;
      c.position.set(x, RAIL_TOP, 0);
      c.rotation.set(0, 0, 0);
      tr.wheels[i].forEach((w, j) => (w.rotation.z = -x / (i === 0 ? 0.55 : 0.42) + j));
    });
    const loco = tr.cars[0];
    tr.smoke.forEach((p, i) => {
      const age = (t * 1.4 + i / tr.smoke.length) % 1;
      p.position.set(loco.position.x + (2.7 - age * 4), loco.position.y + 2.5 + age * 2.2, Math.sin(i * 2.1) * 0.3 * age);
      p.scale.setScalar(0.5 + age * 1.6);
    });
    const last = tr.cars[n - 1].position.x - tr.lengths[n - 1] / 2;
    this.world.balcony.position.set(last - 0.45, RAIL_TOP + 0.55, 0);
    this.put('lustig', V(last - 0.45, RAIL_TOP + 0.6, 0.3), { face: 'laugh', arms: 'wave', phase: t }, -Math.PI / 2 + 0.5);
    this.propIn('suitcase', 'lustig', -0.05);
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
    for (const o of [w.paper, w.letter, w.envelope, w.suitcase, w.sold, w.whistle, w.balcony]) o.position.set(0, -60, 0);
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


