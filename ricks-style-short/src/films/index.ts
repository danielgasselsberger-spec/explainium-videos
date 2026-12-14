// Every film in this project. A new film: copy films/starter (the minimal template, a day and a night look) or
// films/mill (the full worked example) to films/<name>, then add it here.
import { FilmDef } from '../types';
import { mill } from './mill';
import { starterDay, starterNight } from './starter';
import { emu } from './emu';
import { yarnLab } from './yarnlab';
import { bucket } from './bucket';
import { rail } from './rail';
import { noon } from './noon';
import { gauge } from './gauge';
import { dance } from './dance';
import { marathon } from './marathon';
import { pig } from './pig';
import { tower } from './tower';
import { thread } from './thread';

export const FILMS: FilmDef[] = [mill, starterDay, starterNight, emu, yarnLab, bucket, rail, noon, gauge, dance, marathon, pig, tower, thread];
