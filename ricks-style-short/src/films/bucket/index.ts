// Der Krieg um einen Eimer (1325): the War of the Bucket, told by yarn people. Voice: Kokoro am_fenrir (PILES.md).
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';

export const bucket: FilmDef = {
  id: 'Bucket',
  duration: DURATION,
  words: words as Word[],
  voice: 'bucket/voice.wav',
  captions: { words: 1, y: 0.705, lead: 0.11, size: 82 },
  create: (canvas, o) => Film.create(canvas, o),
};
