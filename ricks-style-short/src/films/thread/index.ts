// In This Town: The Loose Thread, part 1. v2: the reference's look (block people, bold captions, yellow key words).
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';

export const thread: FilmDef = {
  id: 'Thread',
  duration: DURATION,
  words: words as Word[],
  captions: {
    words: 3, minHold: 0.5, y: 0.7, lead: 0.08, size: 96, stroke: 12, strokeColor: '#000000', shadow: '0px 6px 0px rgba(0,0,0,0.85)', pop: 0.12,
    highlight: ['thread', 'everything', 'mayor', 'loose', 'pulled', 'sock', 'laughed', 'knot', 'sleep', 'backwards', 'bridge', 'gone', 'red', 'moving', 'nobody'],
  },
  create: (canvas, o) => Film.create(canvas, o),
};
