import React from 'react';
import { useVideoConfig } from 'remotion';
import type { Timeline } from './types';
import { parseFx } from './engine/director';
import { backOut, clamp, hash } from './engine/util';

// Everything drawn flat over the 3D picture: the HUD bar, the big pop-in text, ticks and crosses, flashes,
// the red alert, glitch, freeze tint, lightning, a fade at the very end, and a light vignette.
export const Overlay: React.FC<{ tl: Timeline; t: number }> = ({ tl, t }) => {
  const { width, height } = useVideoConfig();
  const k = width / 1080;
  const si = tl.scenes.findIndex((s) => t >= s.t0 && t < s.t1);
  const sc = tl.scenes[si < 0 ? tl.scenes.length - 1 : si];
  const d = Math.max(0.01, sc.t1 - sc.t0);
  const u = t - sc.t0;
  const f = u / d;
  const layers: React.ReactNode[] = [];

  for (const fc of (sc.fx ?? []).map(parseFx)) {
    const lu = (f - fc.at) * d;
    if (lu < 0) continue;
    if (fc.name === 'flash' || fc.name === 'explode') layers.push(<div key={`fl${fc.at}`} style={{ position: 'absolute', inset: 0, background: '#fff', opacity: Math.max(0, 1 - lu / 0.35) }} />);
    if (fc.name === 'whiteout') layers.push(<div key="wo" style={{ position: 'absolute', inset: 0, background: '#fff', opacity: clamp(lu / 0.6) }} />);
    if (fc.name === 'blackout') layers.push(<div key="bo" style={{ position: 'absolute', inset: 0, background: '#000', opacity: clamp(lu / 0.6) }} />);
    if (fc.name === 'redalert')
      layers.push(<div key="ra" style={{ position: 'absolute', inset: 0, boxShadow: `inset 0 0 ${260 * k}px ${80 * k}px rgba(255,0,0,${0.35 + 0.3 * Math.abs(Math.sin(lu * 6))})` }} />);
    if (fc.name === 'freeze') layers.push(<div key="fz" style={{ position: 'absolute', inset: 0, background: 'rgba(120,200,255,0.18)', mixBlendMode: 'screen' }} />);
    if (fc.name === 'lightning') {
      const on = [0, 0.08, 0.22].some((x) => lu > x && lu < x + 0.05);
      if (on) layers.push(<div key="lt" style={{ position: 'absolute', inset: 0, background: 'rgba(230,240,255,0.85)' }} />);
    }
    if (fc.name === 'glitch' && lu < 0.6) {
      const n = Math.floor(t * 30);
      for (let i = 0; i < 6; i++) {
        const y = hash(n * 7 + i) * height;
        layers.push(
          <div key={`gl${i}`} style={{ position: 'absolute', left: 0, right: 0, top: y, height: (10 + hash(n + i) * 60) * k, background: i % 2 ? 'rgba(255,0,90,0.45)' : 'rgba(0,255,230,0.45)', transform: `translateX(${(hash(n * 3 + i) - 0.5) * 120 * k}px)` }} />,
        );
      }
    }
  }

  if (sc.hud)
    layers.push(
      <div key="hud" style={{ position: 'absolute', top: 120 * k, left: 0, right: 0, display: 'flex', justifyContent: 'center' }}>
        <div style={{ background: 'rgba(0,0,0,0.65)', color: '#fff', fontFamily: 'CapSans', fontSize: 54 * k, padding: `${14 * k}px ${34 * k}px`, borderRadius: 22 * k, border: `${5 * k}px solid #ffe53b`, textTransform: 'uppercase' }}>{sc.hud}</div>
      </div>,
    );

  if (sc.big) {
    const p = backOut(clamp((u - 0.05) / 0.3));
    layers.push(
      <div key="big" style={{ position: 'absolute', top: height * 0.13, left: 40 * k, right: 40 * k, textAlign: 'center', fontFamily: 'CapSans', fontSize: (sc.big.length > 12 ? 110 : 160) * k, lineHeight: 1.0, color: '#fff', WebkitTextStroke: `${16 * k}px #000`, paintOrder: 'stroke fill', textShadow: `0 ${10 * k}px 0 rgba(0,0,0,0.5)`, transform: `scale(${p}) rotate(${-3 + 3 * p}deg)`, textTransform: 'uppercase' }}>
        {sc.big}
      </div>,
    );
  }

  if (sc.check) {
    const p = backOut(clamp((u - 0.15) / 0.3));
    const yes = sc.check === 'yes';
    layers.push(
      // round 2: top right, small, so it never covers a face
      <div key="chk" style={{ position: 'absolute', top: height * 0.06, right: 60 * k, display: 'flex' }}>
        <div style={{ width: 230 * k, height: 230 * k, borderRadius: '50%', background: yes ? '#00c853' : '#ff1744', border: `${14 * k}px solid #fff`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontFamily: 'CapSans', fontSize: 150 * k, transform: `scale(${p})`, boxShadow: `0 ${12 * k}px 0 rgba(0,0,0,0.35)` }}>
          {yes ? '✓' : '✕'}
        </div>
      </div>,
    );
  }

  // a soft vignette and a fade out over the last half second
  layers.push(<div key="vig" style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,0.28) 100%)' }} />);
  const end = clamp((t - (tl.duration - 0.45)) / 0.45);
  if (end > 0) layers.push(<div key="end" style={{ position: 'absolute', inset: 0, background: '#000', opacity: end }} />);
  return <>{layers}</>;
};
