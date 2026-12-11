// The Emu War (1932): our story in the reference's format. Words are placeholder timings until the user's recording.
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';

export const emu: FilmDef = {
  id: 'Emu',
  duration: DURATION,
  words: words as Word[],
  // ref 1: one word, centre y 70.5%, cap height ~61 px at 1080 wide (the default's 55 x 74 px font -> 82), +0.11 s on the voice
  captions: { words: 1, y: 0.705, lead: 0.11, size: 82 },
  create: (canvas, o) => Film.create(canvas, o),
};
