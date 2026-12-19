import React from 'react';
import { useVideoConfig } from 'remotion';
import type { Timeline, Word } from './types';
import { backOut, clamp } from './engine/util';

// Big punchy captions: a chunk of up to 3 words at a time (a new chunk at punctuation), the spoken word in
// yellow with a small pop. 'word' mode shows one word at a time.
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

export const Captions: React.FC<{ tl: Timeline; t: number }> = ({ tl, t }) => {
  const { width, height } = useVideoConfig();
  const sc = tl.scenes.find((s) => t >= s.t0 && t < s.t1);
  if (!sc || !sc.words.length) return null;
  const groups = chunks(sc.words, tl.captions === 'word' ? 1 : 3);
  const g = groups.find((c, i) => t >= c[0].s - 0.02 && t < (groups[i + 1]?.[0].s ?? sc.t1));
  if (!g) return null;
  const k = width / 1080;
  const pop = backOut(clamp((t - g[0].s) / 0.16));
  const total = g.map((w) => w.w).join(' ').length;
  const size = Math.min(118, 1150 / Math.max(6, total * 0.62)) * k;
  return (
    <div
      style={{
        position: 'absolute',
        left: 50 * k,
        right: 50 * k,
        top: height * 0.6,
        textAlign: 'center',
        fontFamily: 'CapSans',
        fontSize: size,
        lineHeight: 1.08,
        textTransform: 'uppercase',
        transform: `scale(${0.75 + 0.25 * pop})`,
      }}
    >
      {g.map((w, i) => {
        const on = t >= w.s - 0.02;
        const now = t >= w.s - 0.02 && t < (g[i + 1]?.s ?? w.e + 0.4);
        return (
          <span
            key={i}
            style={{
              color: now ? '#ffe53b' : on ? '#ffffff' : 'rgba(255,255,255,0.9)',
              WebkitTextStroke: `${12 * k}px #000`,
              paintOrder: 'stroke fill',
              textShadow: `0 ${8 * k}px 0 rgba(0,0,0,0.55)`,
              display: 'inline-block',
              margin: `0 ${0.16 * size}px`,
              transform: now ? 'scale(1.08) rotate(-1.5deg)' : 'none',
            }}
          >
            {w.w.replace(/^[^\w$£€%]+|[^\w$£€%!?]+$/g, '')}
          </span>
        );
      })}
    </div>
  );
};
