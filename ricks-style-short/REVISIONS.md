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
