// The 1904 Olympic marathon (a true story, told our own way with yarn people).
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';

export const marathon: FilmDef = {
  id: 'Marathon',
  duration: DURATION,
  words: words as Word[],
  captions: { words: 1, y: 0.705, lead: 0.11, size: 82 },
  create: (canvas, o) => Film.create(canvas, o),
};
