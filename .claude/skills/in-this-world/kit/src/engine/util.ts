import * as THREE from 'three';

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
export const easeIn = (t: number) => Math.pow(clamp(t), 3);
export const easeInOut = (t: number) => {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
/** A springy overshoot: 0 -> 1 with a bounce (pop-ins). */
export const backOut = (t: number) => {
  t = clamp(t);
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** Deterministic hash noise: every frame is a pure function of time, so parallel render tabs agree. */
export function hash(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}
export function strHash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}
/** Smooth 1D value noise in [-1, 1]. */
export function noise1(x: number, seed = 0) {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(i + seed * 101.3);
  const b = hash(i + 1 + seed * 101.3);
  return (lerp(a, b, smooth(f)) - 0.5) * 2;
}

export function rng(seed: number) {
  let s = Math.floor(seed * 2147483646) + 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export const col = (c: string | number) => new THREE.Color(c as THREE.ColorRepresentation);

export function shade(hex: string, k: number) {
  const c = col(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, clamp(hsl.l * k));
  return '#' + c.getHexString();
}

const texCache = new Map<string, THREE.Texture>();
/** A texture drawn in 2D, cached by key. */
export function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

/** Fit text to a box: returns the font size that fits. */
export function fitText(g: CanvasRenderingContext2D, text: string, maxW: number, maxH: number, font = '900 {}px Inter') {
  let size = maxH;
  while (size > 8) {
    g.font = font.replace('{}', String(size));
    if (g.measureText(text).width <= maxW) break;
    size -= 2;
  }
  return size;
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** A flat plane showing text (signs, boards, labels). Width in metres; height follows the text box ratio. */
export function textPlane(text: string, opts: { w?: number; h?: number; bg?: string; fg?: string; border?: string; font?: string; pad?: number } = {}) {
  const w = opts.w ?? 2;
  const h = opts.h ?? 0.8;
  const pxW = 512;
  const pxH = Math.max(64, Math.round((pxW * h) / w));
  const key = `tp|${text}|${w}|${h}|${opts.bg}|${opts.fg}|${opts.border}|${opts.font}`;
  const tex = canvasTex(key, pxW, pxH, (g, W, H) => {
    if (opts.bg !== 'none') {
      g.fillStyle = opts.bg ?? '#ffffff';
      roundRect(g, 0, 0, W, H, Math.min(W, H) * 0.12);
      g.fill();
    }
    if (opts.border) {
      g.strokeStyle = opts.border;
      g.lineWidth = H * 0.06;
      roundRect(g, H * 0.04, H * 0.04, W - H * 0.08, H - H * 0.08, Math.min(W, H) * 0.1);
      g.stroke();
    }
    const lines = text.split('\n');
    const pad = (opts.pad ?? 0.12) * H;
    const lh = (H - pad * 2) / lines.length;
    g.fillStyle = opts.fg ?? '#111111';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      const size = fitText(g, ln, W - pad * 2, lh * 0.9, opts.font ?? '900 {}px Inter');
      g.font = (opts.font ?? '900 {}px Inter').replace('{}', String(size));
      g.fillText(ln, W / 2, pad + lh * (i + 0.55));
    });
  });
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  return mesh;
}

export function disposeTree(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else if (mat) mat.dispose();
  });
}
