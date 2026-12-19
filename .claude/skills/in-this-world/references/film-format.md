# film.json: every field

The full types are in `kit/src/types.ts`. `kit/films/sample/film.json` is a complete example.

```jsonc
{
  "id": "lies-shrink",                 // = the folder name under films/
  "title": "In this world, every lie makes you shrink",
  "rule": "every time you tell a lie, you shrink",
  "voice": { "name": "en-US-BrianMultilingualNeural", "rate": "+3%", "pitch": "+10Hz" },   // the narrator
  "size": [1080, 1920],                // optional; render.mjs --size overrides it for drafts
  "captions": "pop",                   // "pop" (default: one word, lime, pops in), "chunk" (up to 3 words), "word", "off"
  "music": "dreamy",                   // the bed for the whole film (default dreamy); a scene's music changes it from there
  "sfx": "minimal",                    // default: only the sounds you list in scenes; "auto" adds whooshes and effect sounds
  "cast": { "max": { ...look, "voice": "en-US-AndrewNeural", "rate": "+15%", "pitch": "+25Hz" } },
  "scenes": [ ... ],
  "upload": { "title": "...", "description": "...", "tags": ["..."] }
}
```

## Looks (cast members)

| field | values |
|---|---|
| skin, shirt, pants, shoes, hairColor | hex colours. Unset ones are picked from the name, so extras still differ |
| kind | person (default), dog, cat: a pet on four legs (front legs move like arms) |
| hair | short, spiky, long, bun, pigtails, mohawk, cap, beanie, hood, tophat, crown, helmet, bald, swoop, messy, none |
| jacket | true: a puffy winter jacket in the shirt colour (taller boots) |
| scarf, gloves | hex colours |
| faceStyle | simple (default: small dark eyes, thin brows), toon (big drawn eyes) |
| glasses, beard | true / false |
| shirtText | a short print on the chest ("A+", "BOSS", "7") |
| height | 1 adult (2.8 m), 0.75-0.8 child (bigger head), 1.2 tall |
| width | 1 normal, 1.3 broad |

## Scenes

| field | what it does |
|---|---|
| say | the line; each scene is voiced on its own and lasts as long as its line (+ `pause`, default 0.05 s) |
| speaker | a cast key: that character says the line in its own voice and its mouth moves |
| set | void, spawn, street, park, city, house, bedroom, classroom, shop, office, kitchen, field, hospital, plain, beach, snowtown (falling flakes unless fx has `clear`), cabin, tunnel |
| time | day (default), sunset, dawn, night, storm (adds rain) |
| actors | who is in the shot (below) |
| props | objects (below) |
| cam | one camera, or a list that splits the scene into shots: `"push"`, `["wide", "face:max"]` |
| fx | effects, `name[:target][@fraction]`: `"shrink:max@0.4"`, `"confetti@0.7"`, `"shake@0.5"` |
| sfx | extra sounds, `name[@fraction]` (many come automatically, see below) |
| music | the bed from here on: dreamy, happy, silly, tense, sad, epic, mystery; `drop` (silence + hit for this scene), `stop`. Leave it out to keep one bed |
| big | big text that pops in at the top (the rule, "BUT...", "3 DAYS LATER") |
| hud | a bar at the top ("DAY 1", "LIES: 3") |
| check | "yes" (green tick) or "no" (red cross), top right |
| pause | seconds of silence after the line |
| crowd | number of background extras walking or standing behind the action (8-14 outdoors, 3-6 in rooms) |

Fractions (`@0.4`, `faceAt`, `doAt`, `appearAt`) are parts of the scene: 0 = start, 1 = end.

### Actors

| field | what it does |
|---|---|
| who | cast key (an unknown key makes an extra with a random look) |
| x, z, y | position in metres. x: -5..5 left/right, z: 0..3 is the front stage (desks and furniture sit at z < 0 in rooms). y lifts |
| to | `[x, z]`: walk (or run, with `do: "run"`) there during the scene |
| turn | degrees, 0 = facing the camera, 90 = facing screen right, -90 left, 180 away |
| look | "cam" or another actor's key: turn towards them |
| face | happy, neutral, sad, shock, angry, smug, scared, cry, love, dead, wink, sleepy, evil, nervous, excited |
| faceAt | `[[0.6, "shock"]]`: change face during the scene |
| do | idle, walk, run, talk, wave, point, jump, fall, sit, cheer, shrug, cry, dance, facepalm, think, float, shake, lie, kneel, hold, push, sleep, flex, panic, clap, bow |
| doAt | `[[0.5, "fall"]]` |
| scale, scaleTo | body size at the start and the end (the change happens in the middle 60 % of the scene) |
| label, labelColor | a tag floating over the head ("HP 3", "$1,000,000") |
| hidden | in the scene but not shown (for an `appear` effect) |
| tint | colour the whole body; ghost: half see-through |

### Props

| field | what it does |
|---|---|
| kind | sign, board, bigtext, number, coin, coins, money, cash, phone, trophy, heart, crown, box, gift, cake, car, tree, house, bed, table, chair, door, arrow, lamp, rock, ball, clock, tv, sofa, cage, portal, scale, meter, snowflake (glows), shovel, shovels (a rack), boots, photo |
| x, y, z, turn, scale, color | placement and colour |
| text | for sign, board, bigtext, number, clock, tv, scale; meter takes a percentage ("70") |
| size | `[w, h, d]` for box |
| to | `[x, y, z]`: move there during the scene |
| spin | turn slowly |
| fallFrom | drop in from this height (with a bounce) |
| appearAt | pop in at this fraction |
| hold | an actor's key: the prop sits in that actor's right hand (use with `do: "hold"`) |

## Cameras

| cam | shot |
|---|---|
| wide | everyone in frame with lots of world, camera a little high, slow push in |
| establish / aerial | outdoors: a drone view looking down over the whole town; indoors: high and far (the opening shot) |
| push / pull | dolly in / out on the group |
| orbit | swing around the group |
| top | from above |
| low:who | low angle up at someone (power, giant) |
| hero:who | low angle, slowly circling |
| close:who | head and chest |
| face:who | face only (reactions, spoken lines) |
| over:who | a front three-quarter two-shot: who near the middle, the other actor at the edge |
| follow:who | tracks someone walking |
| side | from the side |
| dutch | tilted wide (something is wrong) |
| pan | pans across the group, left to right |
| crane | rises up and away (endings) |

Every shot has a little handheld drift. Rooms keep the camera inside their walls.

## Effects

- Actor effects (need `:who`): shrink, grow, vanish, appear, gold, freeze, spin, launch, squash.
- Particles (at an actor with `:who`, else the middle of the group): confetti, coins, money, hearts, sparkle,
  smoke, explode, rain, snow, tears, zzz, beam, glow, flakes. `clear` turns off a set's automatic weather.
- Screen and camera: flash, whiteout, blackout, redalert, glitch, freeze, lightning, shake, zoom.

## Sounds

With `"sfx": "auto"` only (the default `minimal` adds none): a soft whoosh on every cut; shrink/grow sounds; pop on confetti, appear, vanish, smoke; cash on coins
and money; boom on explode and flash; magic on sparkle, hearts, beam, gold, freeze; thunder on lightning; buzz on
redalert, glitch and a red cross; ding on a green tick; a thud under every `big`; a boom on `music: "drop"`.

Extra (in `sfx`): pop, ding, boing, whoosh, thud, cash, buzz, magic, riser (ends on its cue), boom, grow, shrink,
click, tick, gasp, thunder.
