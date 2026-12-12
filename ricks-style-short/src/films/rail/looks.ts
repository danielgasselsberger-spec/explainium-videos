// The Rail film's light (from the Bucket's): an autumn day in the Po valley (warm low sun, golden leaves, hazy blue hills), the sunset at
// Zappolino, the night at Bologna's gate (torches), the museum's cool daylight and the poet's candle. Started from the
// Emu film's DAY (the set round: warm haze, plum shadows, bloom on the highlights) and its fields.
import * as THREE from 'three';
import { Grade } from '../../engine/core';
import { DUSK_DIR, HOT_DIR, SUN_DIR } from './world';

export type EnvKind = 'day' | 'dusk' | 'warm';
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

/** an English summer day: a warm sun, green fields, a soft haze */
export const DAY: Look = {
  hemiSky: '#cfe2ea', hemiGround: '#6a7a3a', hemi: 1.05, envKind: 'day', env: 0.85,
  key: 3.0, keyColor: '#ffe2b6', keyDir: SUN_DIR,
  fog: '#d8dccb', fogDensity: 0.0065, clear: '#9cc8d8', tint: [1, 0.98, 0.95],
  ink: 0.55, bloom: 0.34, bloomThreshold: 0.95,
  grade: { exposure: 1.0, lift: 0.07, gain: 1.0, sat: 1.05, contrast: 1.0, warm: 0.025, liftTint: [0.95, 0.86, 1.08] },
  shadow: [0, 0, 18],
  sky: { top: '#2a7ab8', horizon: '#d4e6e8', bottom: '#d8dccb', clouds: 0.6, cloudCol: '#fff6ea', stars: 0, moon: 0, bands: 0, sun: 1 },
  lamp: 0, candle: 0,
};
/** a heatwave: a white-hot sun high up, a bleached yellow sky, hard shadows, haze */
export const HOT: Look = {
  ...DAY,
  hemiSky: '#f2e6c0', hemiGround: '#a88a4a', hemi: 1.15, key: 3.8, keyColor: '#fff0c8', keyDir: HOT_DIR,
  fog: '#efe0b0', fogDensity: 0.009, clear: '#efe0b0', tint: [1.04, 0.98, 0.9],
  bloom: 0.5, bloomThreshold: 0.85,
  grade: { exposure: 1.04, lift: 0.08, gain: 1.02, sat: 1.0, contrast: 1.03, warm: 0.07, liftTint: [1.0, 0.9, 1.0] },
  sky: { top: '#5a9ac0', horizon: '#f4e8c0', bottom: '#efe0b0', clouds: 0.1, cloudCol: '#fff8e8', stars: 0, moon: 0, bands: 0, sun: 1.6 },
};
/** Goldschmidt's laboratory: window daylight, a lamp, warm walls */
export const LAB_L: Look = {
  ...DAY,
  hemiSky: '#f2e4c8', hemiGround: '#6a4a3a', hemi: 1.0, envKind: 'warm', env: 0.6,
  key: 0.4, fog: '#c8b89a', fogDensity: 0.004, clear: '#c8b89a', tint: [1, 0.96, 0.9],
  grade: { ...DAY.grade, warm: 0.04 },
  shadow: [0, -220, 8],
};
/** the last light: a low orange sun down the line */
export const DUSK: Look = {
  hemiSky: '#f0a87a', hemiGround: '#6a4a5a', hemi: 1.2, envKind: 'dusk', env: 1.0,
  key: 2.6, keyColor: '#ffa860', keyDir: DUSK_DIR,
  fog: '#e8a07a', fogDensity: 0.0075, clear: '#e8a07a', tint: [1.03, 0.9, 0.84],
  ink: 0.7, bloom: 0.42, bloomThreshold: 0.92,
  grade: { exposure: 1.06, lift: 0.09, gain: 1.0, sat: 1.1, contrast: 1.03, warm: 0.05, liftTint: [1.0, 0.84, 1.08] },
  shadow: [0, 0, 24],
  sky: { top: '#4a5a9a', horizon: '#ffa06a', bottom: '#e8a07a', clouds: 0.45, cloudCol: '#ffb88a', stars: 0, moon: 0, bands: 0.2, sun: 1.5 },
  lamp: 0, candle: 0,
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
    day: env('#2a86b4', '#f0e6d4', '#6a7a3a', [[SUN_DIR, '#fff0d4', 4, 3.0]]),
    dusk: env('#4a4a8a', '#ff9a5a', '#4a2a3a', [[DUSK_DIR, '#ffb070', 5, 3.2]]),
    warm: env('#e8d4b4', '#c8946a', '#5a3a2a', [[new THREE.Vector3(0.6, 0.6, 0.5).normalize(), '#fff4e0', 6, 1.6], [new THREE.Vector3(-0.5, 0.7, -0.5).normalize(), '#ffcf9a', 5, 1.0]]),
  };
}
