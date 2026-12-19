// The film format. Claude writes films/<id>/film.json (FilmSpec); scripts/voice.py adds the timings and writes
// public/films/<id>/timeline.json (Timeline), which is all the renderer reads.

export type Face =
  | 'happy' | 'neutral' | 'sad' | 'shock' | 'angry' | 'smug' | 'scared' | 'cry' | 'love' | 'dead' | 'wink'
  | 'sleepy' | 'evil' | 'nervous' | 'excited';

export type Action =
  | 'idle' | 'walk' | 'run' | 'talk' | 'wave' | 'point' | 'jump' | 'fall' | 'sit' | 'cheer' | 'shrug' | 'cry'
  | 'dance' | 'facepalm' | 'think' | 'float' | 'shake' | 'lie' | 'kneel' | 'hold' | 'push' | 'sleep' | 'flex'
  | 'panic' | 'clap' | 'bow';

export type Hair =
  | 'short' | 'spiky' | 'long' | 'bald' | 'bun' | 'cap' | 'crown' | 'tophat' | 'helmet' | 'mohawk' | 'pigtails'
  | 'beanie' | 'hood' | 'swoop' | 'messy' | 'none';

export interface Look {
  kind?: 'person' | 'dog' | 'cat'; // a pet is a four-legged blocky animal (skin = fur colour)
  skin?: string; // hex
  shirt?: string;
  pants?: string;
  shoes?: string;
  hair?: Hair;
  hairColor?: string;
  glasses?: boolean;
  beard?: boolean;
  shirtText?: string; // one or two letters / a short word printed on the chest
  jacket?: boolean; // a puffy jacket: collar, zip, darker hem
  gloves?: string; // mitten colour (default: skin)
  scarf?: string; // scarf colour
  faceStyle?: 'simple' | 'toon'; // simple (default): small dark eyes, thin brows; toon: big white cartoon eyes
  height?: number; // 1 = adult (about 2.9 m tall in world units), 0.7 = child
  width?: number; // 1 = normal
}

/** One actor in one scene. */
export interface ActorSpec {
  who: string; // a key of cast
  x?: number; // metres, 0 = centre; +x is screen right in a wide shot
  z?: number; // +z towards the default camera
  y?: number; // lift (standing on a box)
  to?: [number, number]; // walk/run to [x, z] during the scene
  face?: Face;
  faceAt?: [number, Face][]; // switch face at a fraction of the scene: [[0.6, 'shock']]
  do?: Action;
  doAt?: [number, Action][];
  turn?: number; // degrees, 0 = facing the camera, 90 = facing screen right
  look?: 'cam' | string; // face the camera or another actor
  scale?: number; // whole-body scale at the scene's start
  scaleTo?: number; // ...and at its end (shrink / grow rules)
  label?: string; // a floating tag above the head: "HP 3", "$1,000,000", "AGE 12"
  labelColor?: string;
  hidden?: boolean;
  glow?: string; // an aura colour
  tint?: string; // tint the whole body (turned to gold, frozen, sick)
  ghost?: boolean; // half transparent
}

export interface PropSpec {
  kind: string; // see engine/props.ts: sign, coin, coins, money, phone, trophy, heart, crown, box, car, tree, bed,
  // table, chair, door, cake, gift, arrow, bigtext, number, house, lamp, rock, ball, clock, tv, sofa, cage, ...
  x?: number;
  y?: number;
  z?: number;
  turn?: number;
  scale?: number;
  color?: string;
  text?: string;
  to?: [number, number, number]; // move to x, y, z during the scene
  spin?: boolean;
  fallFrom?: number; // drop in from this height
  appearAt?: number; // fraction of the scene when it pops in
  size?: [number, number, number]; // for 'box'
  hold?: string; // stuck to this actor's right hand
}

export type CamName =
  | 'wide' | 'push' | 'pull' | 'orbit' | 'top' | 'low' | 'close' | 'face' | 'over' | 'follow' | 'side' | 'dutch'
  | 'pan' | 'crane' | 'hero' | 'establish' | 'aerial';

export interface SceneSpec {
  say: string; // the narration (or the line a character speaks)
  speaker?: string; // a cast key: this character says the line in its own voice (mouth moves)
  set: string; // see engine/sets.ts
  time?: 'day' | 'sunset' | 'night' | 'storm' | 'dawn';
  actors?: ActorSpec[];
  props?: PropSpec[];
  cam?: string | string[]; // 'push', 'close:bob', ['wide', 'face:bob'] (split the scene into shots)
  fx?: string[]; // 'shrink:bob', 'confetti', 'flash', 'coins', 'hearts', 'smoke:bob', 'shake', 'zoom', 'rain',
  // 'snow', 'sparkle:bob', 'explode', 'glitch', 'freeze', 'redalert', 'lightning', 'beam:bob', 'tears:bob'
  sfx?: string[]; // extra sound effects: 'pop', 'ding', 'boing', 'whoosh', 'thud', 'cash', 'buzz', 'magic',
  // 'riser', 'boom', 'grow', 'shrink', 'click', 'tick', 'gasp', 'laugh', 'scream'; 'name@0.5' plays at half the scene
  music?: 'dreamy' | 'happy' | 'tense' | 'sad' | 'epic' | 'mystery' | 'silly' | 'stop' | 'drop';
  hud?: string; // a text bar at the top ("DAY 1", "RULE: NO LYING")
  big?: string; // big centred text that pops in (the rule, a number, "BUT...")
  check?: 'yes' | 'no'; // a big green tick or red cross
  pause?: number; // extra seconds of silence after the line (default 0.05)
  crowd?: number; // background extras walking about behind the action (outdoor sets: 6-14 looks busy)
}

export interface CastMember extends Look {
  name?: string;
  voice?: string; // an edge-tts voice for its spoken lines
  rate?: string;
  pitch?: string;
}

export interface FilmSpec {
  id: string;
  title: string;
  rule: string; // "every time you lie, you shrink"
  voice?: { name?: string; rate?: string; pitch?: string };
  size?: [number, number]; // default [1080, 1920]
  fps?: number; // default 30
  cast: Record<string, CastMember>;
  scenes: SceneSpec[];
  music?: string; // the bed when no scene sets one: dreamy (default), happy, silly, tense, sad, epic, mystery
  sfx?: 'minimal' | 'auto'; // minimal (default): only sounds a scene asks for; auto: whooshes on cuts and fx sounds
  captions?: 'pop' | 'chunk' | 'word' | 'off'; // pop (default): one word at a time, lime yellow
  upload?: { title?: string; description?: string; tags?: string[] };
}

export interface Word {
  w: string;
  s: number; // seconds, film time
  e: number;
}

export interface TimedScene extends SceneSpec {
  t0: number;
  t1: number;
  words: Word[];
}

export interface Timeline extends Omit<FilmSpec, 'scenes'> {
  duration: number;
  scenes: TimedScene[];
}
