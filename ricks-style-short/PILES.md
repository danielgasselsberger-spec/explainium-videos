# Two piles: keep their rules, make the rest ours

Reference: Ricks Clips 3000, three Shorts the user sent as files (ref 1 "The Ancient Jar That Warned an Empire",
ref 2 "The Job Nobody Wants in Japan", ref 3 "Why the Second Draw Always Wins"), measured with reverse-video in
`teardown/ricksclips-style/`. Numbers in STYLE.md.

## Keep: what makes their videos work (the loop matches these to theirs)

| Keep | Theirs (target) |
|---|---|
| Story shape | a true story told as a tale: a strange claim acted out in the first second, a stubborn authority, a foil who's right, the turn about two thirds in, a short explainer, a dry last line |
| Length | 56 to 65 s |
| Narrator's pace | ref 1: 288 wpm while talking, 209 overall, talking 73% of the time (refs 2 and 3: STYLE.md) |
| Edit | ref 1: 14.8 cuts a minute, 13 of 16 cuts are camera flights ("transition"), first cut at 0.9 s, 4 cuts in the first 5 s |
| Camera | always moving: handheld push/pull 77%, push-ins 13%, pull-outs 9% (ref 1) |
| Captions | one word at a time, centre at 70.5% of the height, cap height ~61 px at 1080 wide, white with a near-black outline, +0.11 s on the voice |
| Mix | a music bed under the whole film (ref 1: 95% of the time), about 25 dB under the voice, a handful of added effects (ref 1: 4) |
| Finish | crisp ink outlines, painted 3D sets, depth of field on close-ups, a light warm grade |

## Ours: what makes their videos theirs (never moved back towards theirs)

The user was asked (in chat, 2026-12-10) and hasn't answered yet; these are Claude's suggestions, used until they do.
Each one is a single line to change.

| Ours | Theirs | Our choice (suggested, waiting for the user's OK) |
|---|---|---|
| Characters | a different cast per story (an emperor, office workers, cowboys) | the Emu War's own: Major Meredith (khaki, mustache), his gunner and a soldier, a wheat farmer in petrol green, and the emus (our own drawn birds, engine/emu.ts) |
| World | ancient China, a Tokyo office, the Old West | Western Australia, 1932: golden wheat on red earth, a weatherboard farmhouse with a windmill, a dam, an army tent |
| Colours | purple-blue shadows, plum, warm gold (ref 1 palette: #393149 #7A686D #967653 #5054A1) | sunset orange and petrol: red earth #b8643a, wheat #d9a646, teal sky #1f8aa6, petrol accents #2f6f73 |
| Caption font | a heavy rounded grotesque | Archivo Black (open licence), white, thick black outline |
| Music | tense suspense, strings (heard: CLAP "tense suspense music" 0.71) | placeholder made in code (tools/music_bed.py): sneaky-playful D minor pizzicato, 100 bpm. The user's own track replaces it |
| Voice | their narrator | at the user's request (2026-12-11): a local open voice, Kokoro `am_fenrir` at speed 1.25 (warmth +9.2 dB, theirs +8 to +10; no ElevenLabs, nothing sent out). The user's own recording can replace it any time: `scripts/words.py --film emu <file>` |
| Story | their subjects | the Emu War, 1932 (true; checked facts below) |

## The story's facts (true)

- Late 1932, the Campion district of Western Australia: about 20,000 emus moved onto the wheat farms after breeding.
- Farmers (many of them WWI veterans) asked the Defence Minister for help; he sent Major G. P. W. Meredith of the Royal
  Australian Artillery with two soldiers, two Lewis guns and 10,000 rounds.
- 2 November: about 50 emus sighted, fired on; the birds split into small groups and ran out of range.
- 4 November: about 1,000 emus near a dam; about a dozen shot before the gun jammed.
- A gun was mounted on a truck; the ground was too rough to aim and the birds outran it.
- 8 November: the operation was withdrawn. It resumed on 13 November; by 10 December Meredith reported 986 kills
  with 9,860 rounds, ten rounds a bird.
- Meredith: with a division with "the bullet-carrying capacity of these birds" he could face any army in the world
  (our line paraphrases this).
- Later requests for the army were refused; a bounty system worked far better (57,034 bounties paid in six months, 1934).
- Invented: the faces, the farmer, the exact places and what anyone says besides the paraphrase.
