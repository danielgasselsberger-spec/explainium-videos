import React from 'react';
import { useVideoConfig } from 'remotion';
import type { Timeline, Word } from './types';
import { backOut, clamp } from './engine/util';

// Round 1 against the reference (measured): one word at a time (98 % single words), as spoken (lower case),
// lime yellow #E0F52D with a thin black outline, caps about 5 % of the frame high (69 px at 1080 wide), centred
// at 67 % of the height, popping in from nothing over about 5 frames with a little overshoot (strip 0:28.3).
// 'chunk' keeps the older up-to-3-words style.
function chunks(words: Word[], max: number) {
  const out: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    cur.push(w);
    if (cur.length >= max || /[.,!?;:…]$/.test(w.w)) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

const clean = (w: string) => w.replace(/^[^\w$£€%]+|[^\w$£€%]+$/g, '');

export const Captions: React.FC<{ tl: Timeline; t: number }> = ({ tl, t }) => {
  const { width, height } = useVideoConfig();
  const k = width / 1080;
  const sc = tl.scenes.find((s) => t >= s.t0 && t < s.t1);
  if (!sc || !sc.words.length) return null;
  const mode = tl.captions ?? 'pop';

  if (mode === 'pop' || mode === 'word') {
    const ws = sc.words;
    const i = ws.findIndex((w, j) => t >= w.s - 0.03 && t < (ws[j + 1]?.s ?? w.e + 0.35) - 0.03);
    if (i < 0) return null;
    const w = ws[i];
    const p = clamp((t - (w.s - 0.03)) / 0.17);
    const sc2 = p < 1 ? backOut(p) : 1; // 0 -> ~1.1 -> 1
    return (
      <div style={{ position: 'absolute', left: 0, right: 0, top: height * 0.67, height: 0, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <div
          style={{
            fontFamily: 'CapBold',
            fontWeight: 700,
            fontSize: 92 * k,
            lineHeight: 1,
            color: '#E3F52C',
            WebkitTextStroke: `${9 * k}px #0b0b06`,
            paintOrder: 'stroke fill',
            letterSpacing: -1 * k,
            whiteSpace: 'nowrap',
            transform: `translateY(-50%) scale(${sc2})`,
          }}
        >
          {clean(w.w)}
        </div>
      </div>
    );
  }

  const groups = chunks(sc.words, 3);
  const g = groups.find((c, i) => t >= c[0].s - 0.02 && t < (groups[i + 1]?.[0].s ?? sc.t1));
  if (!g) return null;
  const pop = backOut(clamp((t - g[0].s) / 0.16));
  const total = g.map((w) => w.w).join(' ').length;
  const size = Math.min(118, 1150 / Math.max(6, total * 0.62)) * k;
  return (
    <div style={{ position: 'absolute', left: 50 * k, right: 50 * k, top: height * 0.6, textAlign: 'center', fontFamily: 'CapSans', fontSize: size, lineHeight: 1.08, textTransform: 'uppercase', transform: `scale(${0.75 + 0.25 * pop})` }}>
      {g.map((w, i) => {
        const now = t >= w.s - 0.02 && t < (g[i + 1]?.s ?? w.e + 0.4);
        return (
          <span key={i} style={{ color: now ? '#ffe53b' : '#ffffff', WebkitTextStroke: `${12 * k}px #000`, paintOrder: 'stroke fill', textShadow: `0 ${8 * k}px 0 rgba(0,0,0,0.55)`, display: 'inline-block', margin: `0 ${0.16 * size}px`, transform: now ? 'scale(1.08) rotate(-1.5deg)' : 'none' }}>
            {clean(w.w)}
          </span>
        );
      })}
    </div>
  );
};
