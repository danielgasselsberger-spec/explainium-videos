---
name: in-this-world
description: "Make a blocky-3D 'In this world...' story Short (9:16) from one line: the user gives a rule ('In this world, every lie makes you shrink') or just a topic, and Claude finds the rule, writes a 45-80 s story with a twist, voices narrator and characters with free neural voices, builds every shot in three.js (toy-block people with drawn faces, block-built sets, a cutting camera, punchy word-by-word captions), synthesises music and sound effects, and hands over the mp4 plus title, description and tags. Use for 'Roblox-style' or blocky 'In this world' Shorts, rule-based what-if story Shorts, /in-this-world, or 'make an In this world video about ...'."
---

# In This World

One line in, a finished blocky-3D Short out. The format: a world with one strange rule, a character the rule hits
hardest, three escalating beats, a "But..." and a twist that turns the rule around. Our own look throughout:
rounded-cube heads with big drawn eyes, box bodies, toy-block sets. Never use a game's real avatars, logos, names,
sounds (no "oof") or UI: the style is "blocky 3D", the characters and world are ours.

Reply to the user in their language. Ask no technical questions; ask about the story only if the line is unclear.

## What it needs (set up once)

- Node 18+, ffmpeg, Python 3.10+.
- Network: `speech.platform.bing.com` (the voices). In a Claude Code cloud environment, add it to the
  environment's allowed hosts if voice.py can't connect.
- Setup, from this skill's folder:
  ```
  uv venv .venv && uv pip install --python .venv/bin/python edge-tts numpy     # or: python -m venv .venv && .venv/bin/pip install edge-tts numpy
  cd kit && npm install
  ```
  Windows: the venv's Python is `.venv\Scripts\python.exe`.
- Rendering needs a Chrome: Remotion downloads its own on the first render. If that host is blocked, point it at
  one that's already there: `export REMOTION_BROWSER=/path/to/chrome-headless-shell` (on Claude Code cloud
  machines: `/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`).
- No GPU (cloud Linux): add `--gl swangle` to every render/stills command. A 36 s film renders at 720x1280 in
  about 3 minutes on 4 CPU cores; 1080x1920 takes about twice as long.

## The steps

Work inside `kit/` (the skill's own copy is fine: each film lives in its own folders `films/<id>/`,
`public/films/<id>/`, `out/<id>/`). `<id>` is a short lowercase slug.

### 1. Find the rule and the story

Read `references/story.md` first: it has the structure, the timing rules, rule ideas and what makes a twist.
From the user's line, pick one rule (or offer three if they only gave a topic, then go with their pick). Write the
script as 14-26 scenes, each one sentence of 6-14 words (shorter lines make too many quick cuts). The
default voice is first person: "In this town, ...", then "My name is ...". Read `references/story.md`. Show the user the script in a few lines only if they asked to
see it first; otherwise go straight on.

### 2. Write films/<id>/film.json

Read `references/film-format.md` for every field. In short: a `cast` (looks + optional voices for characters
who speak), and `scenes`, each with `say` (the line), `set`, `actors`, `cam`, and optional `props`, `fx`, `sfx`,
`music`, `big`, `hud`, `check`. `films/sample/film.json` is a full worked example: copy its shape.

Directing rules (they make it look like a real Short, not a slideshow):
- The first scene is one long `establish` shot (3-5 s, no cut): outdoors a drone view looking down over the
  whole town, the rule said plainly. Both reference reels open this way.
- Outdoor scenes get `crowd: 8-14` (extras walking about behind the action): the worlds always look busy.
- A new shot about every 2 s (the director splits scenes and puts cuts on word starts). Alternate wide and
  close; wides show lots of world, characters about 35-45 % of the frame height.
- Fill the world: shelves packed with things, walls of gifts, snow, crowds. Empty sets look cheap.
- Every scene has a visible reaction: faces change (`faceAt`), actions (`do`/`doAt`), effects on the rule's
  moment (`shrink:max@0.4`).
- Characters who speak get `speaker` (their own voice, mouth moves). Narration stays the default voice.
- Defaults match the viral style: one continuous dreamy music bed under the voice (`music: "dreamy"`),
  no automatic sound effects (`sfx: "minimal"`, put a sound in a scene's `sfx` only where it really lands),
  one-word lime pop captions (`captions: "pop"`). Use `big` sparingly (the hook or the turn).
- Use labels (`label: "HP 3"`, `"AGE 90"`) and `hud` when the rule has a number.

### 3. Make it

```
bash scripts/make.sh <id> --gl swangle --size 720x1280     # voice -> picture -> sound -> upload text
```
or step by step:
```
../.venv/bin/python -I scripts/voice.py <id> [--keep]      # voices + timeline (public/films/<id>/timeline.json)
node scripts/stills.mjs --id <id> --scenes --gl swangle      # one still per scene: LOOK at them before rendering
node scripts/render.mjs --id <id> --name draft --gl swangle [--size 720x1280] [--from 0 --to 120]
../.venv/bin/python -I scripts/sound.py <id>                 # music + sfx + mix -> out/<id>/<id>_final.mp4
../.venv/bin/python -I scripts/upload.py <id>                # out/<id>/upload.txt + thumb.jpg
```
`--keep` reuses voice clips whose line and voice didn't change (fast re-runs after edits to the picture).

### 4. Check before you deliver

- Look at the stills contact sheet (`ffmpeg -pattern_type glob -i 'out/<id>/stills/*.jpg' -vf scale=270:-1,tile=8x2 -frames:v 1 out/<id>/sheet.jpg`):
  every face readable, nobody cut in half by a wall, captions not over a face, the rule's moment visible.
- After the render, a strip of the final video (`-vf fps=1/1.5,scale=180:-1,tile=8x3`) to check the motion.
- Fix in film.json (positions, cams, timing of effects) and re-render only what changed (`--from/--to`).
- Loudness is set to -14 LUFS by sound.py; the voice must sit clearly above the music.

### 5. Deliver

The mp4 (`out/<id>/<id>_final.mp4`), the text from `out/<id>/upload.txt` (title, description, tags), and one
line on what to change if they want another version. Default size for delivery is 1080x1920 (drop `--size`)
unless the user wants faster drafts.

## Files

- `kit/src/engine/blocky.ts`: the characters (looks, jackets, scarves, gloves, pets (dog, cat),
  15 faces, 26 actions, talking mouths, labels).
- `kit/src/engine/sets.ts`: 18 sets (void, spawn, street, park, city, house, bedroom, classroom, shop, office,
  kitchen, field, hospital, plain, beach, snowtown, cabin, tunnel) and day/sunset/dawn/night/storm lighting.
  `films/snow/film.json` is the worked example in the reference style (24 scenes, first person, pets).
- `kit/src/engine/props.ts`: props (sign, board, bigtext, coins, money, phone, trophy, heart, crown, box, gift,
  cake, car, tree, house, bed, table, chair, door, arrow, clock, tv, sofa, cage, portal, scale, meter, snowflake,
  shovel, shovels, boots, photo ...).
- `kit/src/engine/fx.ts`: particles (confetti, coins, money, hearts, sparkle, smoke, explode, rain, snow, tears,
  zzz, beam, glow, flakes) and the list of overlay and actor effects.
- `kit/src/engine/director.ts`: scenes, shots, camera moves, actor timing, effects on the timeline.
- `kit/src/Captions.tsx`, `kit/src/Overlay.tsx`: captions, big text, HUD, ticks, flashes, alerts.
- `kit/scripts/`: voice.py, sound.py (synthesised music and effects, no samples), render.mjs, stills.mjs,
  upload.py, make.sh.

Something missing (a set, a prop, an action)? Add it to the engine in the same pattern, keep it generic, and use
it from film.json. New sets and props stay in the kit for the next film.
