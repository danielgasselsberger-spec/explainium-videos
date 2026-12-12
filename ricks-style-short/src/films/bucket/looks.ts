// The Bucket's light: an autumn day in the Po valley (warm low sun, golden leaves, hazy blue hills), the sunset at
// Zappolino, the night at Bologna's gate (torches), the museum's cool daylight and the poet's candle. Started from the
// Emu film's DAY (the set round: warm haze, plum shadows, bloom on the highlights) and its fields.
import * as THREE from 'three';
import { Grade } from '../../engine/core';
import { NIGHT_DIR, SUN_DIR, SUNSET_DIR } from './world';

export type EnvKind = 'day' | 'dusk' | 'night' | 'warm';
export interface SkyLook { top: string; horizon: string; bottom: string; clouds: number; cloudCol: string; stars: number; moon: number; bands: number; sun: number }
export interface Look {
  hemiSky: string; hemiGround: string; hemi: number;
  envKind: EnvKind; env: number;
  key: number; keyColor: string; keyDir: THREE.Vector3;
  fog: string; fogDensity: number; clear: string;
  tint: [number, number, number];
  ink: number; bloom: number; bloomThreshold: number;
  grade: Partial<Grade>;
  shadow: [number, number, number]; // centre x, z and half size of the key's shadow box
  sky: SkyLook;
  lamp: number; // torches at the gate
  candle: number; // the poet's candle
}

/** autumn day: a warm sun from the front left, blue-green hills melting into a pale haze */
export const DAY: Look = {
  hemiSky: '#cfe2ea', hemiGround: '#8a6a3a', hemi: 1.05, envKind: 'day', env: 0.85,
  key: 3.0, keyColor: '#ffd8a6', keyDir: SUN_DIR,
  fog: '#e2cfae', fogDensity: 0.0075, clear: '#9cc8d8', tint: [1, 0.97, 0.93],
  ink: 0.55, bloom: 0.34, bloomThreshold: 0.95,
  grade: { exposure: 1.0, lift: 0.07, gain: 1.0, sat: 1.05, contrast: 1.0, warm: 0.03, liftTint: [0.95, 0.84, 1.1] },
  shadow: [0, 10, 18],
  sky: { top: '#2a7aa8', horizon: '#cfe2e0', bottom: '#e2cfae', clouds: 0.55, cloudCol: '#fff3e4', stars: 0, moon: 0, bands: 0, sun: 1 },
  lamp: 0, candle: 0,
};
/** the same day seen from high up: less haze so the two cities read, a bigger shadow box */
export const AERIAL: Look = { ...DAY, fogDensity: 0.0032, shadow: [0, 270, 110], ink: 0.45 };
/** sunset at Zappolino: a low orange sun behind the armies, long shadows, the hills going plum */
export const SUNSET: Look = {
  hemiSky: '#f0a87a', hemiGround: '#5a3048', hemi: 0.85, envKind: 'dusk', env: 0.8,
  key: 2.6, keyColor: '#ffa860', keyDir: SUNSET_DIR,
  fog: '#e8946a', fogDensity: 0.0085, clear: '#e8946a', tint: [1.03, 0.9, 0.82],
  ink: 0.7, bloom: 0.42, bloomThreshold: 0.92,
  grade: { exposure: 0.97, lift: 0.08, gain: 0.97, sat: 1.12, contrast: 1.03, warm: 0.05, liftTint: [1.0, 0.84, 1.08] },
  shadow: [170, 0, 30],
  sky: { top: '#4a4a8a', horizon: '#ff9a5a', bottom: '#e8946a', clouds: 0.45, cloudCol: '#ffb08a', stars: 0.05, moon: 0, bands: 0.25, sun: 1.5 },
  lamp: 0, candle: 0,
};
/** night at the gate: blue moonlight, the torches warm on the wall */
export const NIGHT: Look = {
  hemiSky: '#5a6aa8', hemiGround: '#2a2238', hemi: 0.7, envKind: 'night', env: 0.6,
  key: 1.1, keyColor: '#a8b8ff', keyDir: NIGHT_DIR,
  fog: '#2e3460', fogDensity: 0.012, clear: '#1e2448', tint: [0.8, 0.82, 1.0],
  ink: 0.7, bloom: 0.5, bloomThreshold: 0.85,
  grade: { exposure: 1.05, lift: 0.08, gain: 1.0, sat: 1.0, contrast: 1.02, warm: 0.0, liftTint: [0.9, 0.88, 1.15] },
  shadow: [2, 8, 16],
  sky: { top: '#141a3a', horizon: '#3a4680', bottom: '#2e3460', clouds: 0.25, cloudCol: '#6a7ab0', stars: 1, moon: 1, bands: 0.3, sun: 0 },
  lamp: 1, candle: 0,
};
/** the museum: soft cool daylight from the window, warm walls */
export const MUSEUM_L: Look = {
  ...DAY,
  hemiSky: '#f2ead8', hemiGround: '#8a5a3a', hemi: 1.25, envKind: 'warm', env: 0.7,
  key: 0.6, fog: '#d8c8b0', fogDensity: 0.004, clear: '#d8c8b0', tint: [1, 0.98, 0.95],
  grade: { ...DAY.grade, warm: 0.02 },
  shadow: [-170, -130, 8],
};
/** the poet's study at night: a candle, the window blue */
export const STUDY_L: Look = {
  ...NIGHT,
  hemiSky: '#6a5a7a', hemiGround: '#3a2418', hemi: 0.55, envKind: 'warm', env: 0.45,
  key: 0.3, fog: '#2a2030', fogDensity: 0.004, clear: '#2a2030', tint: [1.0, 0.9, 0.82],
  grade: { exposure: 1.08, lift: 0.07, gain: 1.0, sat: 1.05, contrast: 1.04, warm: 0.05, liftTint: [1.0, 0.86, 1.05] },
  shadow: [-170, -210, 8],
  lamp: 0, candle: 1,
};

/** the film-wide trim (the Emu film's, measured against the references) */
export const TRIM: Partial<Grade> = { exposure: 0.93, gamma: 1.32, lift: 1, contrast: 1.06, sat: 0.86 };

/** the image-based light, one per kind of light */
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
    day: env('#2a86b4', '#f0e6d4', '#8a6a3a', [[SUN_DIR, '#fff0d4', 4, 3.0]]),
    dusk: env('#4a4a8a', '#ff9a5a', '#4a2a3a', [[SUNSET_DIR, '#ffb070', 5, 3.2]]),
    night: env('#141a3a', '#3a4680', '#1a1428', [[NIGHT_DIR, '#c8d4ff', 3, 1.5]]),
    warm: env('#e8d4b4', '#c8946a', '#5a3a2a', [[new THREE.Vector3(0.6, 0.6, 0.5).normalize(), '#fff4e0', 6, 1.6], [new THREE.Vector3(-0.5, 0.7, -0.5).normalize(), '#ffcf9a', 5, 1.0]]),
  };
}
