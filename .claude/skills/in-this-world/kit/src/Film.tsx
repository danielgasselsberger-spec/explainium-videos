import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Director } from './engine/director';
import type { Timeline } from './types';
import { Captions } from './Captions';
import { Overlay } from './Overlay';

export interface FilmProps {
  film: string;
  timeline: Timeline | null;
  captions: boolean;
}

let fontsReady: Promise<void> | null = null;
/** Open fonts only (SIL OFL, licences in public/fonts). */
export function loadFonts() {
  if (!fontsReady) {
    const faces = [
      new FontFace('Inter', `url(${staticFile('fonts/Inter-Black.ttf')}) format('truetype')`, { weight: '900' }),
      new FontFace('Inter', `url(${staticFile('fonts/Inter-Black.ttf')}) format('truetype')`, { weight: '700' }),
      new FontFace('CapBold', `url(${staticFile('fonts/Inter-Bold.ttf')}) format('truetype')`, { weight: '700' }),
      new FontFace('CapSans', `url(${staticFile('fonts/ArchivoBlack-Regular.ttf')}) format('truetype')`, { weight: '900' }),
    ];
    fontsReady = Promise.all(faces.map((f) => f.load())).then((fs) => {
      for (const f of fs) (document.fonts as unknown as { add: (f: FontFace) => void }).add(f);
    });
  }
  return fontsReady;
}

export const Film: React.FC<FilmProps> = ({ timeline, captions }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [dir, setDir] = useState<Director | null>(null);
  const [init] = useState(() => delayRender('building the world'));
  const first = useRef(true);

  useEffect(() => {
    if (!timeline) return;
    let d: Director | null = null;
    loadFonts()
      .then(() => {
        d = new Director(canvas.current!, timeline, width, height);
        setDir(d);
      })
      .catch((e) => cancelRender(e));
    return () => d?.dispose();
  }, [timeline, width, height]);

  useLayoutEffect(() => {
    if (!dir) return;
    const h = delayRender(`frame ${frame}`);
    try {
      dir.frame(frame / fps);
    } catch (e) {
      cancelRender(e);
    }
    continueRender(h);
    if (first.current) {
      first.current = false;
      continueRender(init);
    }
  }, [dir, frame, fps, init]);

  if (!timeline) return <AbsoluteFill style={{ background: '#000' }} />;
  const t = frame / fps;
  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {/* round 2: measured against the reference our picture was more saturated (0.64 vs 0.48) and cooler */}
      <canvas ref={canvas} width={width} height={height} style={{ width, height, filter: 'saturate(0.7) sepia(0.2) brightness(1.03)' }} />
      <Overlay tl={timeline} t={t} />
      {captions && timeline.captions !== 'off' ? <Captions tl={timeline} t={t} /> : null}
    </AbsoluteFill>
  );
};
