# Emu: revision log

The Ricks-Clips-style film "Australia went to war against birds" (the Emu War, 1932; original script, our cast, our
sets). Each round: the gap found against their videos, the fix, and where it was checked. Their numbers:
`teardown/ricksclips-style/` (measured with reverse-video). Ours: the same measure.py on our renders. Scores are out of
10, the keep pile for closeness to their videos and the ours pile against our choices in PILES.md: look, motion, edit
pace, captions, sound, story. "Claude scored it": these are Claude's judgement, and they drift up; the measured
tables keep them honest.

Working conditions: a cloud container with no GPU (WebGL through SwiftShader on 4 CPU cores), so stills take ~5 s a
frame and a full render takes a long time. The words are placeholder timings at the reference's pace until the user
records the narration; the music and effects are made in code until the user brings their own.

## Version 0 (2026-12-11 05:50): first stills

- World, cast, the emu flock (engine/emu.ts), 21 shots (18 after joins) on placeholder timings. Contact sheet
  `out/emu_sheet0.jpg`.
- Seen: close-ups cropped the cap at the top (theirs keep head and chest with air above: ref 1 0:21 "Now"); the truck
  read as a locomotive; the gun close-up filled the frame.

## Round 1: close-ups too tight, the truck, the gun shot (05:52)

- **Gap**: five close-ups cropped the top of the head.
- **Fix** (`film.ts`): camera 2.2 to 2.6 m from the face instead of 1.0 to 1.6 m; the gun shot pulled back to 1.6 m;
  the truck rebuilt (a long narrow bonnet, running boards, headlamps, black mudguards).
- **Checked**: `out/emu_sheet1.jpg`.

## Round 2: their snap zooms, fewer effects (06:30)

- **Gap**: their reaction beats snap-zoom in (ref 2: 14% of shots); ours had none. Six effects against their 1 to 4.
- **Fix** (`film.ts`, `sound.json`): `snap()` on "lost", "jammed", "emu" (Ten bullets per emu) and "worked"; the whoosh
  dropped (5 effects).

## Version 1 measured (07:15): `out/emu/v1_mix.mp4`, quality 0, no voice yet

| | theirs (3 videos) | v1 |
|---|---|---|
| Cuts per minute | 11.7 to 21.8 | 28.9 measured; 23 real (21 shots in 54 s; muzzle flashes and the counter read as cuts at 0:25 and 0:50) |
| Brightness | 0.43 to 0.52 | **0.588** |
| Blacks | 0.146 to 0.153 | **0.249** |
| Whites | 0.81 to 0.84 | 0.85 |
| Saturation | 0.386 to 0.435 | 0.402 |
| Detail (edge pixels) | 1.6 to 4.0% | 1.80% |
| Captions | 1 word, y 70.5%, 4.4% high | 1 word, y 70.7%, 4.48% high |
| Loudness | about -14 LUFS | -14.1 LUFS |
| Music under the voice | 23 to 25 dB | not measurable until the voice is in |

Scores (Claude scored it): keep pile 6/10 (captions and pace right; too bright, washed blacks); ours pile 6/10 (the
chase shot was a truck filling the frame; the tally board was cut off).

## Round 3: too bright, two shots framed wrong (07:40)

- **Gap**: brightness 0.588 and blacks 0.249 against their 0.43 to 0.52 and ~0.15. The chase ("so they put the gun on a
  truck") showed only the truck; the tally lost half the board and the Major behind the frame edge.
- **Fix**: `looks.ts` TRIM exposure 0.93, gamma 1.32, contrast 1.06 (midtones down, blacks and whites kept). The chase
  shot from ahead and to the side, looking back down the track: emus big in front, the truck behind them. The tally
  pulled back with the Major beside the board.
- **Checked** on stills (mean luminance per frame): 0.635 → 0.534 (farmer), 0.678 → 0.584 (chase), 0.579 → 0.492
  (tally); 5th percentile 0.27-0.29 → 0.12-0.18. `out/r3_peek.jpg`. Full measure on version 2.

## Version 2 measured (07:30): `out/emu/v2_mix.mp4`

| | theirs | v1 | v2 |
|---|---|---|---|
| Brightness | 0.43 to 0.52 | 0.588 | **0.529** |
| Blacks | 0.146 to 0.153 | 0.249 | **0.172** |
| Whites | 0.81 to 0.84 | 0.85 | 0.817 |
| Saturation | 0.386 to 0.435 | 0.402 | **0.483** (the darker midtones made the colours richer) |
| Snap zooms inside shots | 0 / 24 / 4 | 0 | 0: all four read as jump cuts (0:02.8, 0:26.0, 0:41.8, 0:50.4) |

Scores (Claude scored it): keep pile 7/10 (brightness in; colours now too strong; snaps measure as cuts); ours pile
7/10 (the chase and the tally read; the poster showed a lone £).

## Round 4: colours too strong, snap zooms counted as cuts, the poster (07:45)

- **Gap**: saturation 0.483 against 0.39 to 0.44. Our snaps (fov down ~38% in 0.2 s) read as cuts; theirs measure as
  zooms within a shot. The reward poster's lone "£" looked like a missing number.
- **Fix**: TRIM sat 0.86. `snap()` 0.35 s and a smaller jump (40 → 31 to 32 instead of 28 to 31). The poster gets a red
  stamp "57,034 PAID", the checked number of bounties (PILES.md), since the sum per emu isn't checked.
- **Checked** on stills: saturation per frame 0.38 to 0.45 (0.25 on the pale poster). `out/r4_peek.jpg`.

## Version 3 measured (08:05): `out/emu/v3_mix.mp4`

| | theirs | v2 | v3 |
|---|---|---|---|
| Brightness | 0.43 to 0.52 | 0.529 | 0.529 |
| Blacks | ~0.15 | 0.172 | 0.173 |
| Saturation | 0.386 to 0.435 | 0.483 | **0.436** |
| Snap zooms read as cuts | - | 4 | 1 ("lost" and "worked" now stay inside their shots) |
| Cuts per minute (measured) | 11.7 to 21.8 | 28.9 | 33.3: six false cuts in one second at 0:25, the muzzle flash |

Scores (Claude scored it): keep pile 7.5/10; ours pile 7/10.

## Round 5: the gun strobes (08:15)

- **Gap**: the gun's flame blinked on and off at 10 Hz, with a full-frame flash on every blink. The detector read it as
  six cuts in a second; worse, fast full flashes are a risk for photosensitive viewers. Their gunfire is never a strobe.
- **Fix** (`film.ts`): the flame stays lit while firing and only flickers in size; the full-frame flash is now a steady
  faint warm glow (0.025) that rises when the gun starts and dies on the jam.
- **Checked**: four frames 0.1 s apart in the firing shot, mean luminance 143.0, 142.8, 142.4, 142.0 (no blink).
  `out/r5_peek.jpg`.

## Version 4 measured (08:30): `out/emu/v4_mix.mp4`

| | theirs | v3 | v4 |
|---|---|---|---|
| Cuts per minute (measured) | 11.7 to 21.8 | 33.3 | **23.3** (21 real shots; "jammed" now reads as a punch-in x1.19, as their snaps do) |
| Brightness / blacks / saturation | 0.43-0.52 / ~0.15 / 0.39-0.44 | 0.529 / 0.173 / 0.436 | 0.530 / 0.172 / 0.435 |
| Cuts on a word start | 44 to 82% | - | 0% measured (no voice to hear); checked against words.json: 18 of 18 within 0.06 s |

Scores (Claude scored it): keep pile 8/10 (the measured numbers sit in or at the edge of theirs); ours pile 7/10
(contact sheet `out/v4_sheet.jpg`: the truck still a green box in four shots).

## Round 6: the truck (08:45)

- **Gap**: in four shots (0:26 to 0:33) the truck read as a green box on a flatbed. Its side windows were narrower than
  the cab, so from the side they sat inside it and never showed; the tray gun hid behind the tray's sides; "the gun on
  a truck" was framed so tight that it was a wall of green.
- **Fix** (`world.ts`, `film.ts`): a round bonnet (a tube on a lower box) with a grille as wide as it, a lower cab
  with side windows wider than the cab, pillars, a windscreen and an overhanging roof; the gun on a pedestal above the
  tray's sides; the truck shot from 13.5 to 15 m, the whole truck with the Major pointing at it.
- **Checked**: `out/r6/f0826.png`, `f0858.png`, `f0952.png`, `out/r6_peek.jpg`. Tried first: a curved roof from a
  cylinder arc; it came out as a drum on the cab's side, so a flat overhanging roof instead.

## Version 5 measured (09:00): `out/emu/v5_mix.mp4`

| | theirs | v4 | v5 |
|---|---|---|---|
| Cuts per minute | 11.7 to 21.8 | 23.3 | 23.3 |
| Brightness / blacks / saturation | 0.43-0.52 / ~0.15 / 0.39-0.44 | 0.530 / 0.172 / 0.435 | 0.533 / 0.177 / 0.435 |

Contact sheet `out/v5_sheet.jpg`: the truck reads as a 1930s truck in all four shots. Scores (Claude scored it): keep
pile 8/10; ours pile 7.5/10 (the ammunition insert a flat wall of crates).

## Round 7: the ammunition insert (09:10)

- **Gap**: "ten thousand bullets" (0:12.8, 0.8 s) was a wall of crates cut on every side, the same fault the tally had.
- **Fix** (`film.ts`): the push starts at 6.2 m and 2.4 m up instead of 2.2 m at chest height: the stack's top, its
  stepped shape and the ground show.
- **Checked**: `out/r7/f0385.png`, `f0405.png`. Tried first: 3.6 m at 1.5 m up, still a wall (`out/r7_peek.jpg` history).

## Version 6 measured (09:40): `out/emu/v6_mix.mp4` (sent to the user as `v6_share.mp4`, 720p)

| | theirs | v1 | v6 |
|---|---|---|---|
| Cuts per minute (measured) | 11.7 to 21.8 | 28.9 | 23.3 (21 real shots in 54 s) |
| Brightness | 0.43 to 0.52 | 0.588 | 0.534 |
| Blacks | ~0.15 | 0.249 | 0.177 |
| Saturation | 0.386 to 0.435 | 0.402 | 0.435 |
| Captions | 1 word, y 70.5%, 4.4% | same | same |
| Loudness | about -14 LUFS | -14.1 | -14.1 |

Contact sheet `out/v6_sheet.jpg`: the ammunition insert now shows the stack. Scores (Claude scored it): keep pile 8/10;
ours pile 7.5/10.

### Where it stands (hand-back)

- Score history (keep / ours): v1 6/6, v2 7/7, v3 7.5/7, v4 8/7, v5 8/7.5, v6 8/7.5.
- For the user to judge: the voice (theirs; the words are placeholder timings until it's recorded, then
  `scripts/words.py` re-times everything), the music (a code-made placeholder bed), the topic and script (the Emu War
  was chosen while the questions were unanswered), the cast's look and colours (ours pile, suggested).
- Honest gaps: 54 s against their 56 to 65 s and 194 words against 221 to 227 (the recording will move this; the
  script can grow by a beat or two once approved). Renders here are quality 0 (no motion blur): quality 1 needs a GPU
  or hours. The truck and the sets are simpler than their painted worlds. The tool cannot check cuts against the voice
  or the music level under it until the voice is in.

## Voice round (12:00): the user asked for a voice

- **Voice**: Kokoro (open model, run locally, free; no ElevenLabs, the script goes nowhere). Five male voices measured
  for warmth (low band 100-300 Hz against 800-1200 Hz) and read back by Whisper: am_fenrir +9.2 dB, theirs +8 to +10;
  all five read back word for word. One take per sentence, 0.2 s between sentences, 0.3 s between lines.
- **words.py**: decodes with ffmpeg first (this faster-whisper/av pair refused a path); where Whisper wrote digits
  ("20,000", "986") the captions keep the script's words, the heard span shared between them by length.
- **Music** 24 dB under the voice (theirs 23 to 25; was 21).
- **The chase**: the emus' lead was a jump at "faster", which teleported them once the real timing stretched the shot;
  now continuous (`emuLead`), and the camera keeps pace with the birds so the truck falls behind.

### Version 7 measured: `out/emu/v7_mix.mp4` (speed 1.15, 194 words)

| | theirs | v7 |
|---|---|---|
| Length | 56 to 65 s | 59.4 s |
| Cuts per minute | 11.7 to 21.8 | 21.2 |
| Cuts on a word start | 44 to 82% | 90.5% |
| Captions against the voice | ±0.11 s | -0.1 s |
| Speech while talking | 226 to 288 wpm | **209 wpm** (opening 8 words in 3 s, theirs 10 to 14) |
| Words | 221 to 227 | 194 |

## Round 8: the narrator too slow (12:40)

- **Gap**: 209 wpm against 226 to 288; but faster alone would cut the film to ~53 s.
- **Fix**: two lines of checked facts (PILES.md): the farmers "many of them war veterans themselves", and the bounty
  "Fifty-seven thousand of them in six months" (it plays over the poster's 57,034 stamp). 207 words, speed 1.25:
  58.6 s.
- **Checked**: stills at "veterans", "faster", "Fifty-seven", "worked" (`out/vo_peek.jpg`); every shot's word found.

### Version 8 measured: `out/emu/v8_mix.mp4` (sent as `v8_share.mp4`)

| | theirs | v7 | v8 |
|---|---|---|---|
| Length | 56 to 65 s | 59.4 s | 58.6 s |
| Speech while talking | 226 to 288 wpm | 209 | **223** |
| Opening | 10 to 14 words in 3 s; first cut 0.2 to 0.9 s | 8; 1.0 s | 8; 1.37 s |
| Cuts per minute | 11.7 to 21.8 | 21.2 | 20.4 |
| Cuts on a word start | 44 to 82% | 90.5% | 95% |
| Captions against the voice | ±0.11 s | -0.10 s | -0.13 s |
| Brightness / saturation | 0.43-0.52 / 0.39-0.44 | 0.534 / 0.438 | 0.540 / 0.432 |
| Loudness | about -14 LUFS | -14.1 | -14.0 (true peak -0.6 dBFS after AAC) |

Scores (Claude scored it): keep pile 8.5/10 (pace just under theirs; the opening slower than theirs); ours pile 7.5/10.
Still open: the opening line ("In 1932, Australia went to war against birds.") is 8 words in its first 3 s against
their 10 to 14, and the first cut comes at 1.37 s against 0.2 to 0.9.

## Round 9, the user's notes on v8: "the camera isn't smooth, it doesn't move all the time; the background looks cheap, not real" (15:00)

Measured first (`camflow.py`: median optical flow per frame, cuts skipped):

| | theirs (jar / japan / draw) | v8 |
|---|---|---|
| Frame-to-frame jitter (px/frame, median) | 0.035 / 0.029 / 0.031 | **0.086** |
| Jitter against motion | 0.06 / 0.04 / 0.05 | **0.19** |
| Camera motion (px/frame, median) | 0.60 / 0.75 / 0.59 | 0.47 |
| Frames with a still camera | 23 / 12 / 31% | 8% |

- **Camera** (`film.ts`): the handheld wobble at 2 to 6 Hz becomes a slow float (0.2 to 0.7 Hz); `move()` glides (65% of
  its speed left at the cut, 40% more travel) instead of easing to a stop; every shot arcs 14° around its target
  (`life()`, side picked per shot). First 6 s re-rendered: jitter 0.053 → **0.015**, jitter/motion 0.12 → 0.03,
  motion 0.43 → 0.54, still 7% → 0%.
- **Sets** (`world.ts`, `looks.ts`, `engine/sky.ts`), against their frames (dense sets, warm glowing light, haze,
  soft far planes): gum trees (pale trunks, limbs, canopies of soft lumpy clumps, deep greens) replace the faceted
  blobs, 80 of them around the places; 900 saltbush domes, 45,000 grass blades in tufts, 260 red rocks, all
  instanced, kept off the track, paddocks and places; three rings of ridges and mesas instead of five domes; haze
  (fog 0.0075), a warmer sun, bloom 0.34 over 0.95, plum shadows (lift tint); a sun glow in the sky with lit cloud
  edges; a little depth of field on every shot (aperture 1.2 unless a shot sets its own).
- **Checked**: `out/set1_peek.jpg` (v8 above, now below), `out/set2_peek.jpg`. First try washed the sky to grey
  (haze 0.011 and a wide sun halo) and the tufts read as white spikes: haze and halo down, tufts finer and darker,
  leaves deeper.

### Version 9 measured: `out/emu/v9_mix.mp4` (sent as `v9_share.mp4`)

| | theirs | v8 | v9 |
|---|---|---|---|
| Jitter (px/frame) | 0.029 to 0.035 | 0.086 | **0.027** |
| Jitter against motion | 0.04 to 0.06 | 0.19 | **0.05** |
| Camera motion (px/frame) | 0.59 to 0.75 | 0.47 | 0.54 |
| Still camera | 12 to 31% | 8% | 1% |
| Push rate (median) | 4.2 to 15.7%/s | 4.4%/s | 10.95%/s |
| Snap zooms inside shots | 0 / 24 / 4 | 0 | 10 |
| Cuts per minute | 11.7 to 21.8 | 20.4 | 22.5 |
| Brightness / saturation / whites | 0.43-0.52 / 0.39-0.44 / 0.81-0.84 | 0.540 / 0.432 / 0.819 | 0.536 / **0.454** / 0.845 |

Scores (Claude scored it): keep pile 8.5/10; ours pile 8/10 (contact sheet `out/v9_sheet.jpg`: trees, scrub, ridges and
haze give depth). Open: saturation and whites a touch over theirs after the warmer light; the poster shot runs 6 s
with little happening; the gun close-up crops the gunner.
