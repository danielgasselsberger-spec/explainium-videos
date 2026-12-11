// The Emu War, 1932: an original story-explainer in the reference's format (a true story with a twist), built on the
// starter's machinery. Our cast (the Major, his gunner, a soldier, the farmer, the emus), our sets (world.ts), our light.
import * as THREE from 'three';
import { Core, DEFAULT_GRADE, Grade } from '../../engine/core';
import { Actor, Pose } from '../../engine/cast';
import { Sky } from '../../engine/sky';
import { easeInOutCubic, easeInOutSine, easeOutBack, easeOutCubic, easeSnap, lerp, noise1, remap, smoothstep } from '../../engine/util';
import { EmuFlock, EmuState } from '../../engine/emu';
import { Word } from '../../types';
import { buildWorld, CAMP, DAM, DAM_R, drawTally, FARM, FIELD, GUN_SPOT, MOON_SKY, TRACK_Z, World } from './world';
import { DAY, DUSK, EnvKind, Look, skyLight, TRIM } from './looks';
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
/** How far the emus run ahead of the truck in the chase: slowly gaining, then pulling away after "faster". Continuous
 *  (a jump at 'faster' teleported the birds once the voice stretched the shot). */
function emuLead(t: number) {
  return 3.5 + 0.6 * (Math.min(t, W.faster) - W.but) + 2.2 * Math.max(0, t - W.faster);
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

// ---------------------------------------------------------------- the word times we cut on
// Placeholder timings (tools/guide_words.py at 288 wpm while talking, the reference's ref 1 pace) until the user's own
// recording is timed by scripts/words.py: then nothing here changes, every shot follows its words.
const WORDS = words as Word[];
function at(w: string, n = 0) {
  const hit = WORDS.filter((x) => x.w === w)[n];
  if (!hit) throw new Error(`emu: "${w}" (#${n}) is not in words.json: update W in film.ts`);
  return hit.s;
}
const endOf = (w: string, n = 0) => WORDS.filter((x) => x.w === w)[n].e;
const W = {
  open: 0,
  australia: at('Australia'),
  and: at('And'),
  twenty: at('Twenty'),
  farmers: at('farmers'),
  army: at('army'),
  bullets: at('bullets'),
  should: at('It'),
  day: at('On'),
  fire: at('fire'),
  birds: at('birds', 1),
  split: at('split'),
  twoDays: at('Two'),
  perfect: at('Perfect'),
  gun: at('gun'),
  jammed: at('jammed'),
  so: at('So'),
  but: at('But'),
  faster: at('faster'),
  after: at('After'),
  they: at('They'),
  final: at('final'),
  ten: at('Ten'),
  major: at('Major', 2),
  beat: at('beat'),
  inTheEnd: at('In', 1),
  worked: at('That'),
  never: at('never'),
  armyDid: at('army', 3),
  end: WORDS[WORDS.length - 1].e + 0.45,
};
export const DURATION = W.end;

function mouth(t: number) {
  for (const x of WORDS) {
    if (t < x.s - 0.03 || t >= x.e) continue;
    const k = Math.floor((t - x.s + 0.03) * 15);
    const h = Math.abs(Math.sin(k * 12.9898 + x.s * 78.233) * 43758.5453) % 1;
    return k === 0 ? 2 : h < 0.4 ? 3 : h < 0.65 ? 2 : h < 0.85 ? 4 : 1;
  }
  return 1;
}

// the places (world.ts) and who stands where
const MAJ = FIELD.clone().add(V(1.2, 0, 3.4)); // the Major at the field's edge, in front of the fence
const GUNNER = FIELD.clone().add(V(-0.2, 0, 3.6));
const FARMER = FARM.clone().add(V(0.6, 0, 3.4));
const HEAD = (p: THREE.Vector3, h = 1.3) => p.clone().add(V(0, h, 0));
const hash = (i: number, s = 0) => {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** A flock grazing in the wheat: n birds in a patch, pecking and lifting their heads on their own clocks. */
function graze(f: Film, t: number, n: number, cx: number, cz: number, w: number, d: number, seed = 0) {
  for (let i = 0; i < n; i++) {
    const x = cx + (hash(i, seed) - 0.5) * w;
    const z = cz - hash(i, seed + 1) * d;
    const ph = (t * 0.6 + hash(i, seed + 2) * 3) % 3;
    f.emu({ x, z, pose: ph < 1.4 ? 'peck' : 'stand', left: hash(i, seed + 3) < 0.5 });
  }
}
/** The flock bursting apart from a centre: every bird runs away from it on its own heading, fast. */
function scatter(f: Film, t: number, t0: number, n: number, cx: number, cz: number, seed = 0) {
  for (let i = 0; i < n; i++) {
    const a = hash(i, seed) * Math.PI * 2;
    const r0 = 1 + hash(i, seed + 1) * 6;
    const s = Math.max(0, t - t0) * (7 + hash(i, seed + 2) * 4);
    const x = cx + Math.cos(a) * (r0 + s);
    const z = cz + Math.sin(a) * (r0 + s) * 0.8;
    f.emu({ x, z, pose: t > t0 ? 'run' : 'alarm', phase: t * 2.6 + hash(i, seed + 3), left: Math.cos(a) < 0 });
  }
}

function shots(): Shot[] {
  const S: Shot[] = [
    {
      // the hook: one emu's head rises out of the wheat right in front of the lens, and gives us a look
      id: 'hook: an emu rises from the wheat',
      a: W.open, b: W.australia, look: DAY, aperture: 3, shutterMax: 0.3,
      cam: (t) => ({ pos: move(t, 0, W.australia, V(0.2, 1.3, 1.6), V(0.15, 1.45, 1.2)), tgt: V(0.0, 1.35, -1.4), fov: 42 }),
      act: (t, f) => f.emu({ x: 0.1, z: -1.4, y: lerp(-1.2, 0, easeOutBack(remap(t, 0.05, 0.55))), pose: t < 0.5 ? 'alarm' : 'smug' }),
    },
    {
      // a low angle on the Major at the fence, the gun beside him: the army
      id: 'the Major at the fence (low)',
      a: W.australia, b: W.and, look: DAY, hand: 1.2,
      cam: (t) => ({ pos: move(t, W.australia, W.and, MAJ.clone().add(V(1.1, 0.5, 2.4)), MAJ.clone().add(V(0.8, 0.55, 2.0))), tgt: HEAD(MAJ, 1.1), fov: 46 }),
      act: (t, f) => {
        f.gunAt(MAJ.clone().add(V(-0.9, 0, -0.3)), 0.1);
        f.put('major', MAJ, { face: 'determined', arms: 'hips', turn: 0.3, talk: undefined });
        graze(f, t, 6, 0, -3, 10, 6, 3);
      },
    },
    {
      // "And lost.": the same pair, the Major deflated, an emu stalking past behind him
      id: 'and lost: the Major sags',
      a: W.and, b: W.twenty, look: DAY, aperture: 2, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, W.and, W.twenty, HEAD(MAJ, 1.2).add(V(0.6, 0.1, 2.6)), HEAD(MAJ, 1.2).add(V(0.5, 0.05, 2.2))), tgt: HEAD(MAJ, 1.15), fov: snap(t, at('lost') - 0.1, 40, 31) }),
      act: (t, f) => {
        f.put('major', MAJ, { face: 'worried', arms: 'shrug', armsFrom: 'hips', armsK: smoothstep(W.and, W.and + 0.3, t), turn: -0.2 });
        f.emu({ x: MAJ.x + lerp(-2.2, 1.8, remap(t, W.and, W.twenty)), z: MAJ.z - 1.4, pose: 'run', phase: t * 2.2 });
      },
    },
    {
      // the invasion: a rising flight over the paddock, the flock eating the crop, the farmer at the front, furious
      id: 'the invasion: flight over the eaten wheat',
      a: W.twenty, b: W.farmers, look: DAY, hand: 0.5,
      cam: (t) => {
        const k = easeInOutSine(remap(t, W.twenty, W.farmers));
        return { pos: V(lerp(-3, 2, k), lerp(6.5, 3.2, k), lerp(9, 6.5, k)), tgt: V(lerp(0, 0.5, k), 0.6, lerp(-6, -2, k)), fov: 50 };
      },
      act: (t, f) => {
        graze(f, t, 34, 0, -1, 22, 13, 7);
        f.put('farmer', FIELD.clone().add(V(-1.4, 0, 2.9)), { face: 'angry', arms: 'flail', phase: t * 2, turn: 0.2, shake: 2 });
      },
    },
    {
      // the farmer at his house begs for help, hands up
      id: 'the farmer begs (farmhouse)',
      a: W.farmers, b: W.army, look: DAY, aperture: 2,
      cam: (t) => ({ pos: move(t, W.farmers, W.army, HEAD(FARMER, 1.1).add(V(-1.4, 0.2, 3.0)), HEAD(FARMER, 1.1).add(V(-1.0, 0.1, 2.3))), tgt: HEAD(FARMER, 0.9), fov: 44 }),
      act: (t, f) => f.put('farmer', FARMER, { face: 'worried', arms: 'raise', armsFrom: 'down', armsK: smoothstep(W.farmers, W.farmers + 0.4, t), turn: 0.3, talk: mouth(t) }),
    },
    {
      // the army arrives: the camp, the Major and his two men in a row, the crates behind them
      id: 'the army: Major, two men, the crates',
      a: W.army, b: W.bullets, look: DAY, hand: 0.7,
      cam: (t) => {
        const k = easeInOutSine(remap(t, W.army, W.bullets + 0.4));
        return { pos: CAMP.clone().add(V(lerp(-1.5, -2.6, k), lerp(1.7, 1.2, k), lerp(7.5, 3.6, k))), tgt: CAMP.clone().add(V(lerp(-0.6, -2.3, k), lerp(1.3, 0.7, k), 0)), fov: 48 };
      },
      act: (t, f) => {
        const c = CAMP;
        f.put('major', c.clone().add(V(0.2, 0, 1.6)), { face: 'smug', arms: 'hips', turn: -0.2 });
        f.put('soldier', c.clone().add(V(-1.2, 0, 1.9)), { face: 'determined', arms: 'down', turn: 0.2 });
        f.put('gunner', c.clone().add(V(1.5, 0, 1.8)), { face: 'neutral', arms: 'cross', turn: -0.3 });
        f.gunAt(c.clone().add(V(-0.6, 0, 2.6)), Math.PI);
      },
    },
    {
      // the ammunition: a push into the stacked crates, "ten thousand bullets"
      id: 'ten thousand bullets: the crates',
      a: W.bullets, b: W.should, look: DAY, aperture: 3,
      // round 7: the whole stack with its top and the ground (v5: a wall of crates cut on every side)
      cam: (t) => ({ pos: move(t, W.bullets, W.should, CAMP.clone().add(V(-1.6, 2.4, 6.2)), CAMP.clone().add(V(-1.8, 2.1, 5.2))), tgt: CAMP.clone().add(V(-2.6, 0.5, -0.4)), fov: 44 }),
    },
    {
      // "It should have been easy.": the Major, smug, close
      id: 'should have been easy: Major close',
      a: W.should, b: W.day, look: DAY, aperture: 3, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, W.should, W.day, HEAD(CAMP.clone().add(V(0.2, 0, 1.6)), 1.25).add(V(0.7, 0.05, 2.6)), HEAD(CAMP.clone().add(V(0.2, 0, 1.6)), 1.25).add(V(0.6, 0.05, 2.2))), tgt: HEAD(CAMP.clone().add(V(0.2, 0, 1.6)), 1.2), fov: 40 }),
      act: (t, f) => f.put('major', CAMP.clone().add(V(0.2, 0, 1.6)), { face: 'smirk', arms: 'hips', turn: -0.3 }),
    },
    {
      // day one: behind the gun at the field's edge, the flock out in the wheat; it opens fire
      id: 'day one: open fire',
      a: W.day, b: W.split, look: DAY, hand: 1.4,
      // round 3: back far enough that the gunner and the Major are whole (v1 cut both at the frame's edges)
      cam: (t) => ({ pos: move(t, W.day, W.split, V(2.6, 1.9, 9.4), V(2.0, 1.7, 8.4)), tgt: V(0.6, 0.9, -1.5), fov: 46 }),
      act: (t, f) => {
        const firing = t > W.fire;
        f.gunAt(V(0.3, 0, 4.2), Math.PI, firing ? t : -1);
        f.put('gunner', V(0.15, 0, 4.9), { face: firing ? 'angry' : 'determined', arms: 'grope', turn: 0, shake: firing ? 3 : 0 });
        f.put('major', V(1.8, 0, 4.6), { face: firing ? 'determined' : 'smug', arms: 'point', turn: -0.4 });
        graze(f, t, 12, 0, -4, 14, 8, 11);
      },
      grade: (t) => ({ flash: t > W.fire ? 0.025 * smoothstep(W.fire, W.fire + 0.2, t) : 0 }), // a steady warm glow, no strobe
    },
    {
      // they split up: high and wide, birds bursting out of the wheat in every direction
      id: 'they split: birds scatter',
      a: W.split, b: W.twoDays, look: DAY, hand: 0.6,
      cam: (t) => ({ pos: move(t, W.split, W.twoDays, V(0, 9, 10), V(0, 11, 13), easeOutCubic), tgt: V(0, 0, -4), fov: 50 }),
      act: (t, f) => scatter(f, t, W.split + 0.1, 30, 0, -4, 13),
    },
    {
      // two days later: the dam, a crowd of emus at the water, the gun set up on the bank in the foreground
      id: 'the dam: a thousand emus',
      a: W.twoDays, b: W.perfect, look: DAY, dissolve: true, hand: 0.5,
      cam: (t) => {
        const k = easeInOutSine(remap(t, W.twoDays, W.perfect + 0.3));
        return { pos: GUN_SPOT.clone().add(V(lerp(4, 1.5, k), lerp(6, 2.2, k), lerp(8, 3.2, k))), tgt: DAM.clone().add(V(0, 0.6, lerp(6, 4, k))), fov: 50 };
      },
      act: (t, f) => {
        for (let i = 0; i < 60; i++) {
          const a = hash(i, 21) * Math.PI * 2;
          const r = DAM_R + 0.6 + hash(i, 22) * 3.5;
          const walk = smoothstep(W.twoDays, W.perfect, t);
          const rr = r + (1 - walk) * 6 * hash(i, 23);
          f.emu({ x: DAM.x + Math.cos(a) * rr, z: DAM.z + Math.sin(a) * rr * 0.8, pose: walk < 0.95 && hash(i, 24) < 0.6 ? 'run' : 'peck', phase: t * 1.4 + hash(i, 25), left: Math.cos(a) > 0 });
        }
        f.gunAt(GUN_SPOT, Math.PI);
        f.put('gunner', GUN_SPOT.clone().add(V(-0.2, 0, 0.7)), { face: 'determined', arms: 'grope', turn: 0 });
      },
    },
    {
      // "Perfect target.": the Major rubs his hands behind the gun
      id: 'perfect target: Major',
      a: W.perfect, b: W.gun, look: DAY, aperture: 2.5,
      cam: (t) => ({ pos: move(t, W.perfect, W.gun, HEAD(GUN_SPOT.clone().add(V(1.0, 0, 0.9)), 1.2).add(V(0.8, 0.1, 2.6)), HEAD(GUN_SPOT.clone().add(V(1.0, 0, 0.9)), 1.2).add(V(0.7, 0.05, 2.2))), tgt: HEAD(GUN_SPOT.clone().add(V(1.0, 0, 0.9)), 1.15), fov: 42 }),
      act: (t, f) => f.put('major', GUN_SPOT.clone().add(V(1.0, 0, 0.9)), { face: 'smug', arms: 'belly', turn: -0.4 }),
    },
    {
      // the gun fires, then jams: a close shot of the gun, the flash dies, the gunner's shock
      id: 'twelve shots, and jammed',
      a: W.gun, b: W.so, look: DAY, hand: 1.6, aperture: 2, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, W.gun, W.so, GUN_SPOT.clone().add(V(1.7, 1.15, 1.6)), GUN_SPOT.clone().add(V(1.45, 1.1, 1.15))), tgt: GUN_SPOT.clone().add(V(0, 0.9, -0.3)), fov: snap(t, W.jammed - 0.1, 44, 33) }),
      act: (t, f) => {
        const firing = t < W.jammed;
        f.gunAt(GUN_SPOT, Math.PI, firing ? t : -1);
        f.put('gunner', GUN_SPOT.clone().add(V(-0.2, 0, 0.7)), { face: firing ? 'angry' : 'shock', arms: firing ? 'grope' : 'up', armsFrom: 'grope', armsK: smoothstep(W.jammed, W.jammed + 0.25, t), shake: firing ? 3 : 0, emanata: firing ? 0 : 1 });
      },
      grade: (t) => ({ flash: 0.025 * (1 - smoothstep(W.jammed, W.jammed + 0.15, t)) }), // a steady warm glow that dies on the jam
    },
    {
      // the truck: the gun bolted on the tray, the Major proud beside it
      id: 'the gun on a truck',
      a: W.so, b: W.but, look: DAY, hand: 0.8,
      cam: (t) => ({ pos: move(t, W.so, W.but, V(-0.6, 2.0, TRACK_Z + 15), V(-0.7, 1.9, TRACK_Z + 13.5)), tgt: V(-0.7, 1.2, TRACK_Z), fov: 46 }), // round 6: the whole truck (v4: a wall of green)
      act: (t, f) => {
        f.truckAt(-1, 0, 0);
        f.put('major', V(1.6, 0, TRACK_Z + 1.6), { face: 'smug', arms: 'point', turn: -0.6 });
      },
    },
    {
      // the chase: tracking beside the truck as it bounces, the birds pulling away ahead of it
      id: 'the chase: the truck bounces, emus outrun it',
      a: W.but, b: W.after, look: DAY, hand: 1.6, shutter: 0.5,
      cam: (t) => {
        const x = (t - W.but) * 6;
        // round 3: from ahead and to the side, looking back down the track: birds big in front, the truck chasing behind (v1: the truck filled the frame)
        // voice round: the camera keeps pace with the birds, so the truck falls behind as they pull away (with the real
        // voice the shot is longer and the birds ran past a camera tied to the truck)
        const ld = emuLead(t);
        return { pos: V(x + ld + 11, 1.3, TRACK_Z + 4.5), tgt: V(x + ld * 0.7, 1.2, TRACK_Z), fov: 40 };
      },
      act: (t, f) => {
        const x = (t - W.but) * 6;
        f.truckAt(x, Math.abs(Math.sin(t * 9)) * 0.22, Math.sin(t * 7) * 0.06);
        const lead = emuLead(t);
        for (let i = 0; i < 8; i++) f.emu({ x: x + lead + hash(i, 31) * 5, z: TRACK_Z - 1.5 + hash(i, 32) * 3, pose: 'run', phase: t * 3 + hash(i, 33) });
      },
    },
    {
      // after a week: dusk, the truck drives off, an emu watches it go
      id: 'the army pulls out (dusk)',
      a: W.after, b: W.they, look: DUSK, dissolve: true, hand: 0.5,
      cam: (t) => ({ pos: move(t, W.after, W.they, V(4, 1.1, TRACK_Z + 4), V(3.6, 1.2, TRACK_Z + 3.4)), tgt: V(-6, 1.2, TRACK_Z), fov: 46 }),
      act: (t, f) => {
        f.truckAt(lerp(-4, -16, easeInOutSine(remap(t, W.after, W.they + 0.5))), 0, 0, true);
        f.emu({ x: 2.4, z: TRACK_Z - 0.6, pose: 'smug' });
      },
    },
    {
      // they came back: the tally board at the camp counting up, bullets and birds
      id: 'the final count: the tally',
      a: W.they, b: W.ten, look: DAY, dissolve: true, aperture: 2,
      cam: (t) => ({ pos: move(t, W.they, W.ten, CAMP.clone().add(V(1.6, 1.6, 6.4)), CAMP.clone().add(V(1.7, 1.55, 5.5))), tgt: CAMP.clone().add(V(1.8, 1.25, 0.3)), fov: 44 }),
      act: (t, f) => {
        const k = easeOutCubic(remap(t, W.final, W.ten - 0.2));
        f.tally(9860 * k, 986 * k);
        f.put('major', CAMP.clone().add(V(1.05, 0, 1.2)), { face: 'worried', arms: 'cross', turn: 0.4 });
      },
    },
    {
      // "Ten bullets per emu.": push in on the tally, the Major's face beside it
      id: 'ten bullets per emu',
      a: W.ten, b: W.major, look: DAY, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, W.ten, W.major, HEAD(CAMP.clone().add(V(0.9, 0, 1.2)), 1.25).add(V(0.9, 0.05, 2.5)), HEAD(CAMP.clone().add(V(0.9, 0, 1.2)), 1.25).add(V(0.7, 0.05, 2.1))), tgt: HEAD(CAMP.clone().add(V(0.9, 0, 1.2)), 1.2), fov: snap(t, at('emu') - 0.13, 40, 30.5) }),
      act: (t, f) => {
        f.tally(9860, 986);
        f.put('major', CAMP.clone().add(V(0.9, 0, 1.2)), { face: 'shock', arms: 'cross', turn: 0.3, emanata: 0.8 });
      },
    },
    {
      // the Major's verdict: he salutes the flock across the field, birds strutting behind
      id: 'the Major: tough as these birds',
      a: W.major, b: W.inTheEnd, look: DAY, hand: 0.8,
      cam: (t) => ({ pos: move(t, W.major, W.inTheEnd, MAJ.clone().add(V(0.6, 1.3, 3.8)), MAJ.clone().add(V(0.3, 1.4, 2.9))), tgt: HEAD(MAJ, 1.0), fov: 46 }),
      act: (t, f) => {
        f.put('major', MAJ, { face: t < W.beat ? 'determined' : 'smirk', arms: t < W.beat ? 'point' : 'raise', talk: mouth(t), turn: 0.2 });
        for (let i = 0; i < 7; i++) f.emu({ x: MAJ.x - 4 + i * 1.3, z: MAJ.z - 3 - hash(i, 41) * 2, pose: 'run', phase: t * 1.6 + hash(i, 42), left: false });
      },
    },
    {
      // in the end: the farmhouse, the bounty poster, the farmer with a coin
      id: 'the reward: farmer and poster',
      a: W.inTheEnd, b: W.worked, look: DAY, dissolve: true, aperture: 2,
      cam: (t) => ({ pos: move(t, W.inTheEnd, W.worked, FARM.clone().add(V(0.4, 1.5, 3.6)), FARM.clone().add(V(0.1, 1.45, 2.7))), tgt: FARM.clone().add(V(-0.1, 1.3, 0)), fov: 44 }),
      act: (t, f) => f.put('farmer', FARM.clone().add(V(0.7, 0, 1.3)), { face: 'smirk', arms: 'coin', turn: -0.3 }),
    },
    {
      // "That worked.": the farmer laughing, a pile of reward coins
      id: 'that worked: farmer laughs',
      a: W.worked, b: W.never, look: DAY, aperture: 2.5, shutterMax: 0.25,
      cam: (t) => ({ pos: move(t, W.worked, W.never, HEAD(FARMER, 1.2).add(V(0.6, 0.05, 2.5)), HEAD(FARMER, 1.2).add(V(0.5, 0.05, 2.1))), tgt: HEAD(FARMER, 1.15), fov: snap(t, at('worked') - 0.1, 40, 32) }),
      act: (t, f) => f.put('farmer', FARMER, { face: 'laugh', arms: 'up', armsFrom: 'coin', armsK: smoothstep(W.worked, W.worked + 0.3, t), turn: 0.2 }),
    },
    {
      // the button: an emu, smug, front and centre; behind it the Major raises his hands, then the camera pulls back
      id: 'the emus never surrendered; the army did',
      a: W.never, b: W.end, look: DAY, hand: 0.6,
      cam: (t) => {
        const k = easeInOutSine(remap(t, W.never, W.end));
        return { pos: V(lerp(0.3, 0.6, k), lerp(1.45, 2.4, k), lerp(1.4, 5.4, k)), tgt: V(lerp(0.1, 0.4, k), lerp(1.4, 1.2, k), -1.0), fov: 42 };
      },
      act: (t, f) => {
        f.emu({ x: 0.1, z: -0.6, pose: 'smug' });
        f.put('major', V(1.5, 0, -4), { face: 'worried', arms: t > W.armyDid - 0.1 ? 'up' : 'down', armsFrom: 'down', armsK: smoothstep(W.armyDid - 0.1, W.armyDid + 0.25, t), turn: 0 });
        graze(f, t, 10, 0, -2.5, 14, 8, 51);
      },
    },
  ];
  // fewer cuts, more camera moves (the reference's cuts are 13 of 16 "transition"s, flights between beats)
  joinAt(S, 'the army: Major', W.bullets, 0.8); // first: a joined shot takes both names
  joinAt(S, 'the farmer begs', W.army, 1.0, 1.2);
  joinAt(S, 'the gun on a truck', W.but, 0.9);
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
type Who = 'major' | 'gunner' | 'soldier' | 'farmer';

export class Film {
  core: Core;
  scene = new THREE.Scene();
  world: World;
  sky = new Sky();
  cast: Record<Who, Actor>;
  hemi = new THREE.HemisphereLight();
  key = new THREE.DirectionalLight('#ffffff', 1);
  fog = new THREE.FogExp2('#000000', 0.01);
  env: Record<EnvKind, THREE.Texture>;
  readonly shots: Shot[];
  private trim: Partial<Grade>;
  private placed = new Set<Who>();
  private redraw = true;
  private curT = 0;
  private probeCams = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];
  flock = new EmuFlock(64);
  private tint: [number, number, number] = [1, 1, 1];
  private lastTally = '';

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
    this.key.shadow.camera.far = 140;
    this.sky.mat.uniforms.uMoonDir.value.copy(MOON_SKY);
    this.world = buildWorld(s);
    // our cast: an army Major in khaki with a mustache, his gunner and a soldier, and a wheat farmer in petrol
    this.cast = {
      major: new Actor({ body: '#8a8456', shirt: '#efe4c8', hat: 'cap', hatColor: '#5e5c3a', hair: '#6a4a30', mustache: true, height: 1.72, seed: 11 }),
      gunner: new Actor({ body: '#958f5e', shirt: '#efe4c8', hat: 'flatcap', hatColor: '#6a6844', hair: '#c9844a', blush: true, height: 1.58, seed: 12 }),
      soldier: new Actor({ body: '#857f52', shirt: '#efe4c8', hat: 'cap', hatColor: '#5e5c3a', hair: '#2a1e18', height: 1.64, seed: 13 }),
      farmer: new Actor({ body: '#2f6f73', shirt: '#f3efe6', hat: 'flatcap', hatColor: '#c99a52', hair: '#8a5a3a', belly: 0.35, scarf: '#e07a3a', height: 1.6, seed: 14 }),
    };
    s.add(this.flock.group);
    for (const a of Object.values(this.cast)) {
      s.add(a.mesh, a.blob);
      a.hide();
    }
    this.core.collect(s); // last: every mesh built so far gets its normal material for the ink pass
  }

  /** Place a character with its feet at p, facing the camera, in a Pose (engine/cast.ts: face, arms, turn, walk, talk). */
  put(who: Who, p: THREE.Vector3, pose: Pose, flip = false) {
    const a = this.cast[who];
    a.place(p.x, p.y, p.z, this.core.camera, flip);
    if (this.redraw) a.draw(this.alive(who, pose)); // drawn once a frame, not per motion-blur subframe
    this.placed.add(who);
  }

  /** Place an emu (engine/emu.ts) in this shot. */
  emu(s: EmuState) {
    this.flock.put(s, this.core.camera, this.tint);
  }

  /** Stand the gun at p, its muzzle turned `yaw` (0 = towards +z); firing: a clock in seconds, -1 for no fire. */
  gunAt(p: THREE.Vector3, yaw = 0, firing = -1) {
    const g = this.world.gun;
    g.position.copy(p);
    g.rotation.y = yaw;
    // round 5: no on/off strobe (v3: 10 Hz blinking read as six cuts in a second, and fast full flashes are hard on
    // photosensitive viewers); the flame stays lit while firing and only flickers in size
    const flick = 0.75 + 0.25 * Math.abs(Math.sin(firing * 37)) * (0.6 + 0.4 * Math.abs(Math.sin(firing * 13)));
    this.world.gunFlash.scale.setScalar(firing >= 0 ? flick : 0.001);
    g.children[3].position.x = firing >= 0 ? Math.sin(firing * 90) * 0.008 : 0;
  }

  /** The truck at x along the track, bounced up and rolled; away: facing -x (driving off). */
  truckAt(x: number, bounce = 0, roll = 0, away = false) {
    const tr = this.world.truck;
    tr.position.set(x, bounce, TRACK_Z);
    tr.rotation.set(roll, away ? Math.PI : 0, 0);
    for (const w of this.world.truckWheels) w.rotation.z = -x / 0.48;
  }

  /** Chalk the tally board: bullets and birds. */
  tally(bullets: number, birds: number) {
    const key = `${Math.round(bullets)}|${Math.round(birds)}`;
    if (key === this.lastTally) return;
    this.lastTally = key;
    drawTally(this.world.tallyTex, bullets, birds);
  }

  /** Nobody is ever still: a slow sway, breathing and a blink every 3.2 s, each actor on his own phase. */
  private alive(who: Who, pose: Pose): Pose {
    const T = this.curT;
    const ph = 1.7 * (Object.keys(this.cast).indexOf(who) + 1);
    const closed = pose.face === 'laugh' || pose.face === 'sleepy' || pose.face === 'blow';
    return {
      ...pose,
      tilt: (pose.tilt ?? 0) + 0.05 * Math.sin(T * 1.6 + ph) + 0.02 * Math.sin(T * 3.3 + 2 * ph),
      lean: (pose.lean ?? 0) + 0.02 * Math.sin(T * 1.05 + 3 * ph),
      bob: (pose.bob ?? 0) + 2.5 * Math.sin(T * 2.3 + ph),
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
    const [cx, cz, half] = look.shadow;
    this.key.target.position.set(cx, 0, cz);
    this.key.position.set(cx, 0, cz).addScaledVector(look.keyDir, 60);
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
    this.sky.mesh.position.copy(cam.pos); // the dome follows the camera: it's at infinity
    this.world.houseGlass.emissiveIntensity = 1.2 * look.lamp;
    this.tint = look.tint;
    for (const a of Object.values(this.cast)) {
      (a.colorMat.uniforms.uTint.value as THREE.Color).setRGB(...look.tint);
      (a.colorMat.uniforms.uRim.value as THREE.Color).setRGB(0, 0, 0); // a warm rim from a fire (mill's blast): off
    }
  }

  /** Point a camera along a Cam (the film's camera, or a probe for the shutter). */
  private aim(q: THREE.PerspectiveCamera, c: Cam) {
    q.fov = c.fov ?? 50;
    q.updateProjectionMatrix();
    q.position.copy(c.pos);
    q.up.set(0, 1, 0);
    q.lookAt(c.tgt);
    if (c.roll) q.rotateZ(c.roll);
    q.updateMatrixWorld();
  }

  /** How far the picture moves over the shutter, in output pixels: the most-moving of 27 probe points 2.5, 5 and 15 m
   *  out along the frame's rays (mill round 64). Drives the adaptive shutter and the number of subframes. */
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
    // a thumbnail can set its own fixed camera (Film.tsx's `thumbCam` prop); unset for the film
    const tc = (globalThis as { __thumbCam?: { pos: number[]; tgt: number[]; fov: number } | null }).__thumbCam;
    // a joined shot: the part on screen for the action, lens and handheld; inside the move, the two looks blended
    const bl = this.blendAt(shot, t);
    const p: Shot = { ...(shot.part ? shot.part(t) : shot), look: bl.look, aperture: bl.aperture };
    const cam = tc ? { pos: V(tc.pos[0], tc.pos[1], tc.pos[2]), tgt: V(tc.tgt[0], tc.tgt[1], tc.tgt[2]), fov: tc.fov } : handheld(life(shot, shot.cam(t), t), t, p.hand ?? 1);
    this.aim(this.core.camera, cam); // before act: put() turns the cast to face this camera
    this.placed.clear();
    this.curT = t;
    this.world.gun.position.set(0, -50, 0);
    this.world.truck.position.set(0, -50, 0);
    this.world.windmill.rotation.z = -t * 2.2;
    this.flock.begin();
    p.act?.(t, this);
    this.flock.end();
    for (const k of Object.keys(this.cast) as Who[]) if (!this.placed.has(k)) this.cast[k].hide();
    this.sky.mat.uniforms.uTime.value = t; // the clouds drift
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

  /** The look at t: a plain shot's own; inside a join's move, the two parts' looks blended (numbers, colours,
   *  directions and the sky), so the light never switches in one frame (the detector counts that as a cut). */
  private blendAt(s0: Shot, t: number): { look: Look; aperture: number } {
    const m = s0.mix ? s0.mix(t) : null;
    if (!m) {
      const x = s0.part ? s0.part(t) : s0;
      return { look: x.look, aperture: x.aperture ?? 1.2 }; // set round: a little depth of field everywhere (theirs: the far set always a touch soft)
    }
    const a = this.blendAt(m.A, t);
    const b = this.blendAt(m.B, t);
    return { look: blendObj(a.look, b.look, m.k) as Look, aperture: lerp(a.aperture, b.aperture, m.k) };
  }

  /** Draw the frame at t seconds. quality 0: one subframe (stills, previews); 1: each shot's motion blur. */
  frame(t: number, fps: number, quality: number) {
    const shots = this.shotsAt(t);
    // a dissolve's two shots go into two accumulators, are graded on their own and mixed on screen (mill round 79)
    const two = shots.length === 2;
    this.core.begin();
    shots.forEach(([shot, w], li) => {
      this.core.setLayer(two ? li : 0);
      let n = quality > 0 ? shot.blur ?? 2 : 1;
      // the adaptive shutter (mill rounds 91 and 109): 0.15 of a frame on slow moves rising to 0.3 on fast ones (25 to
      // 70 px a frame), so drifts stay crisp and whips streak; enough subframes to sit at most 5 px apart (up to 24)
      const fast = shot.shutter === undefined && quality > 0 ? smoothstep(25, 70, this.shutterPx(shot, t - 0.5 / fps, t + 0.5 / fps)) : 0;
      const shutter = Math.min(shot.shutterMax ?? 1, shot.shutter ?? lerp(0.15, 0.3, fast)) / fps;
      if (n > 1) n = Math.max(n, Math.min(24, Math.ceil(this.shutterPx(shot, t - shutter / 2, t + shutter / 2) / 5)));
      for (let s = 0; s < n; s++) {
        this.redraw = s === 0;
        this.renderShot(shot, n > 1 ? t + ((s + 0.5) / n - 0.5) * shutter : t, (two ? 1 : w) / n);
      }
    });
    this.core.setLayer(0);
    const gradeOf = (s0: Shot): Grade => {
      const m = s0.mix ? s0.mix(t) : null;
      if (m) return blendObj(gradeOf(m.A), gradeOf(m.B), m.k) as Grade; // inside a join's move the grade travels too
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
