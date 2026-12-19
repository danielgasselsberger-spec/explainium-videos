import React from 'react';
import { Composition } from 'remotion';
import { Film, FilmProps } from './Film';
import type { Timeline } from './types';

// One composition, "World". The timeline comes in as props (scripts/render.mjs reads public/films/<id>/timeline.json);
// in the studio, the sample film in public/films is loaded by calculateMetadata.
export const Root: React.FC = () => (
  <Composition
    id="World"
    component={Film as unknown as React.FC<Record<string, unknown>>}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={300}
    defaultProps={{ film: 'sample', timeline: null, captions: true } as unknown as Record<string, unknown>}
    calculateMetadata={async ({ props }) => {
      const p = props as unknown as FilmProps;
      let tl: Timeline | null = p.timeline;
      if (!tl) {
        const { staticFile } = await import('remotion');
        tl = (await (await fetch(staticFile(`films/${p.film}/timeline.json`))).json()) as Timeline;
      }
      const fps = tl.fps ?? 30;
      const [w, h] = tl.size ?? [1080, 1920];
      return { durationInFrames: Math.ceil(tl.duration * fps), fps, width: w, height: h, props: { ...p, timeline: tl } as unknown as Record<string, unknown> };
    }}
  />
);
