# goopie.yt: "In this town…" (TikTok), style teardown

Six videos were measured with the reverse-video skill: the five most-viewed "In this town" videos of the channel's last 50 that downloaded (17.3M, 10M, 5.5M, 4.8M and 4.6M views) plus one typical one (384K). A 4.9M video (keys) didn't download: TikTok served no video stream for it. Numbers come from `work/<id>/measures.json` and `listen.json`. The side-by-side table is in `goopie6_vs_ours.md`.

## The style in one paragraph

These are two-minute first-person stories in a bright, saturated, low-poly Roblox-style 3D world. A male narrator speaks almost without pause, at about 200 wpm. A new picture comes about every 1.4 s, and almost every shot slowly pushes in. One yellow caption word with a black outline sits in the lower third. One mysterious "tiptoe" track plays the whole time, loud: pizzicato, flute and strings, about 14 dB under the voice. There are almost no added sound effects. The script runs on one formula: a rule for the town, then examples, then "But me?", an underdog, a journey, a climax and a twist.

## What stays the same across all six (STEADY, measured)

| | median | range |
|---|---|---|
| Length | 120.6 s | 115-136 s |
| Speech rate while talking | 203 wpm | 197-214 |
| Share of time talking | 96.7 % | 94.6-98.6 |
| Mean shot | 1.4 s | 1.05-1.84 |
| Cuts per min | 42 | 32-57 |
| Punch-ins | 3.8 % | 0.8-11 |
| Main camera move | push in | push in on 5 of 6 |
| Music | 100 % of the time | 93-100 |
| Bed vs voice | −14.1 dB | −12 to −15.3 |
| Tempo | 108.5 BPM | 105-112 |
| Loudness | −14.6 LUFS | |
| Added effects (heard) | 0-5 per video | listen.py found the rest to be the music |

- **The music is the same track in every video.** The CLAP similarity between the six beds is 0.92 (heard). It is E major / C♯ minor with an augmented chord (E-G♯-C), almost no bass, and 45-50 % of its energy at 400-1000 Hz. It has about 1.8 note onsets per second. CLAP calls it "tense suspense music" (0.58-0.82), mood tense/dreamy, with flute and violin (measured with `bedana.py` and `clapscore.py` in the scratchpad).
- **Captions**: one word at a time, bold rounded sans, yellow fill with a thick black outline, at about 72 % of the frame height (seen in sheet_01, 0:00-0:23). There are no emoji or label chips. Text only appears inside the world (signs: "100 FT", a name over a door).
- **Picture**: the whole world is a sunny, colourful low-poly town. Shots are wide and medium (world, groups, creatures), with fewer face close-ups than ours (seen in sheet_01). Saturation is 0.47, brightness 0.54 (median).

## What changes per video (VARIES)

The cut rate goes with the topic: 32-57 cuts per minute, and the top two videos cut fastest (53 and 57). How many questions are asked, and the colour palette, also change from video to video.

## Script formula (from the transcripts; new example words, not theirs)

1. **0-6 s: rule.** "In this town, [impossible rule]." A visual example follows right away.
2. **6-25 s: name and catalogue.** "My name is __, and in my town __." Then 3-6 one-line gags about neighbours, the mayor and grandma, each with its own picture ("See that guy? He __. Now he __.").
3. **About 25 s: "But me?"** The narrator is the underdog ("the weakest arms in town").
4. **25-80 s: journey.** He trains, saves up, tries. Short, fast escalation lines.
5. **80-110 s: climax.** Big action, then a beat of "silence. One hour. Two hours. Nothing."
6. **110-120 s: twist or cliffhanger.**

## Ours (Part 2 with intro) against goopie, before the change

| | goopie | ours |
|---|---|---|
| Length | 120 s | 67 s |
| Mean shot | 1.4 s | 0.6 s |
| Punch-ins | 4 % | 42 % |
| Bed vs voice | −14 dB, no ducking | −29 dB, ducked |
| Music | tense pizzicato/flute, 108 BPM | tech-house pulse, 86 BPM |
| Effects/min (candidates) | 21 (nearly all music) | 62 (whooshes, pops, clicks) |
| wpm | 203 | 219 |
| Saturation | 0.47 | 0.32 |
| Captions | yellow + black, lower third, no chips | white, centre, plus emoji chips |

## Recreate plan (Stick3D pack, Remotion), round 1, done

- **Length** → two parts per episode. Episode 1 = Part 1 + Part 2 from its 2nd line (`Episode1.tsx`, about 129 s).
- **wpm** → every Brian line 8 percentage points slower (+34 % → +26 %), re-voiced (`02-videos/kosher1g`, `kosher2g`).
- **Shot length** → punch-ins off. Scenes shorter than 0.66 s fold into the one before (`MIN_SHOT` in `k1y_cuts.ts` / `k2_cuts.ts`).
- **Music** → new `tools/music_suspense.py`: pizzicato quarters, tremolo strings, flute and glockenspiel in E / E+ / C♯m at 108 BPM. It runs the whole time with no ducking (`mix_sfx.py --no-duck`), at `MDB=-14`. Its CLAP similarity to the goopie bed is 0.66 (our old bed: 0.52).
- **Effects** → per-cut whooshes, pops and clicks removed. About 8 story sounds are kept per part.
- **Look** → `saturate(1.4)`, captions yellow #ffe14a with a 10 px black stroke at y 880, chips off (`GOOPIE` flag), lighter flashes and grain.

Next rounds: measure the render with measure.py and listen.py, then close the largest remaining gap. Known open gaps: more wide shots and fewer face close-ups, and the episode script still follows our two-part structure rather than the formula above.
