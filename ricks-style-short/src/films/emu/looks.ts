// The starter's light: one Look per place and time of day (YOURS: a Look for each of your places), the film-wide
// grade trim, and the image-based light. A new place's Look is usually a spread of another: { ...NIGHT, fog: '#...' }.
// DAY is the one this kit doesn't ship elsewhere (films/mill is all night and lamp-lit rooms); NIGHT and ROOM are
// mill's EXT and INT_LIT in these fields.
import * as THREE from 'three';
import { Grade } from '../../engine/core';
import { DUSK_DIR, SUN_DIR } from './world';

/** The image-based light: one per kind of light (skyLight below). */
export type EnvKind = 'day' | 'dusk';

/** The sky dome (engine/sky.ts's uniforms). By day: a blue gradient and white clouds, stars, moon and bands at 0. At night:
 *  royal blue, stars, the moon's disc (placed by uMoonDir, set once in the constructor), thin pale bands near it.
 *  `bottom` is below the horizon: match it to the fog so the ground's far edge melts into the sky. sky.ts also has
 *  uRanges (far mountains with the worked example's castle drawn in at one bearing): left at 0 here. */
export interface SkyLook { top: string; horizon: string; bottom: string; clouds: number; cloudCol: string; stars: number; moon: number; bands: number; sun: number }
export interface Look {
  hemiSky: string; hemiGround: string; hemi: number; // the fill: a hemisphere light, one colour from above, one from below
  envKind: EnvKind; env: number; // the image-based light (skyLight below) and its strength: soft fill and gloss
  key: number; keyColor: string; keyDir: THREE.Vector3; // the sun or the moon: the one light that casts shadows
  fog: string; fogDensity: number; clear: string; // clear: behind everything, where nothing is drawn
  tint: [number, number, number]; // the cast are unlit cartoons: this multiplies them so they sit in the place's light
  ink: number; bloom: number; bloomThreshold: number; // the set's ink lines (0 to 1); bloom on what's over the threshold
  grade: Partial<Grade>; // core.ts: exposure, lift (the black floor), liftTint, gain, sat, warm, contrast, gamma
  shadow: [number, number, number]; // the key's shadow box: centre x, z and half size in metres (keep it tight: sharper)
  sky: SkyLook;
  lamp: number; // the set's practical lights (the lamp post, the window): 0 off, 1 on
}
/** The outback by day (ours, PILES.md: warm, sunset orange and petrol): a high warm sun, a teal-leaning sky, red earth
 *  bouncing warm light up. Started from the starter's DAY. */
export const DAY: Look = {
  hemiSky: '#bfe4ea', hemiGround: '#a8603a', hemi: 1.1, envKind: 'day', env: 0.85,
  // set round (the user: "the background looks cheap, not real"): their sets sit in warm, hazy, glowing light with
  // plum shadows. A warmer, stronger sun; haze that melts the far set into the sky; bloom on the highlights
  key: 3.0, keyColor: '#ffd8a6', keyDir: SUN_DIR,
  fog: '#e8c29c', fogDensity: 0.0075, clear: '#7cc4cf', tint: [1, 0.97, 0.93],
  ink: 0.55, bloom: 0.34, bloomThreshold: 0.95,
  grade: { exposure: 1.0, lift: 0.07, gain: 1.0, sat: 1.05, contrast: 1.0, warm: 0.03, liftTint: [0.95, 0.82, 1.12] },
  shadow: [0, 0, 14],
  sky: { top: '#1d7fa6', horizon: '#c4e4e0', bottom: '#e8c29c', clouds: 0.55, cloudCol: '#fff3e4', stars: 0, moon: 0, bands: 0, sun: 1 },
  lamp: 0,
};
/** Dusk, the army's retreat: a low orange sun behind, long shadows, the house window lit. */
export const DUSK: Look = {
  hemiSky: '#e8a07a', hemiGround: '#5a3048', hemi: 0.8, envKind: 'dusk', env: 0.8,
  key: 2.2, keyColor: '#ffae6a', keyDir: DUSK_DIR,
  fog: '#e08a6a', fogDensity: 0.012, clear: '#e08a6a', tint: [1.02, 0.88, 0.82],
  ink: 0.7, bloom: 0.3, bloomThreshold: 1.0,
  grade: { exposure: 0.95, lift: 0.09, gain: 0.95, sat: 1.15, contrast: 1.02, warm: 0.04, liftTint: [1.0, 0.85, 1.05] },
  shadow: [0, 6, 16],
  sky: { top: '#3a3a7a', horizon: '#ff9a5a', bottom: '#e08a6a', clouds: 0.4, cloudCol: '#ffb08a', stars: 0.2, moon: 0, bands: 0.3, sun: 1.3 },
  lamp: 1,
};

/** The film-wide trim, multiplied onto every shot's grade: set on full-size renders against the reference's numbers. */
// round 3: v1 measured brightness 0.588 and blacks 0.249 against their 0.43-0.52 and ~0.15; midtones down
export const TRIM: Partial<Grade> = { exposure: 0.93, gamma: 1.32, lift: 1, contrast: 1.06, sat: 0.86 }; // round 4: sat 0.483 → their 0.39-0.44

/** The image-based light (soft fill and gloss on every surface): a gradient sky with a glow where the sun or the moon
 *  is, blurred into an environment map, one per kind of light. Look.envKind picks one, Look.env sets its strength.
 *  'warm' (mill's, for ROOM): an orange dome with lantern glows overhead and to either side. */
export function skyLight(renderer: THREE.WebGLRenderer) {
  const env = (top: string, horizon: string, ground: string, glows: [THREE.Vector3, string, number, number][]) => {
    const s = new THREE.Scene();
    const dome = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTop: { value: new THREE.Color(top) }, uHor: { value: new THREE.Color(horizon) }, uGround: { value: new THREE.Color(ground) } },
      vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `uniform vec3 uTop, uHor, uGround; varying vec3 vDir;
        void main(){ float y = normalize(vDir).y;
          vec3 c = y > 0.0 ? mix(uHor, uTop, pow(y, 0.55)) : mix(uHor, uGround, smoothstep(0.0, 0.12, -y));
          gl_FragColor = vec4(c, 1.0); }`,
    });
    s.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), dome));
    for (const [dir, color, size, i] of glows) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(size, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i) }));
      m.position.copy(dir).setLength(40);
      s.add(m);
    }
    const pm = new THREE.PMREMGenerator(renderer);
    const tex = pm.fromScene(s, 0.02).texture;
    pm.dispose();
    return tex;
  };
  return {
    day: env('#2a96b4', '#f0e6d4', '#a8603a', [[SUN_DIR, '#fff0d4', 4, 3.0]]),
    dusk: env('#3a3a7a', '#ff9a5a', '#4a2a3a', [[DUSK_DIR, '#ffb070', 5, 3.2]]),
  };
}
