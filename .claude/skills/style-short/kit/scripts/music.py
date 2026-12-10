"""Check the music bed you bring: public/<film>/music.mp3, one steady cue under the whole film.

python scripts/music.py --film <name> --check       free: the level per second of the music.mp3 already there

Bring any instrumental you have the rights to (your own, or CC0 from Openverse or Freesound), saved as
public/<name>/music.mp3, then --check it. (ElevenLabs music generation was removed from this install.)

It prints the level of every second, finds the steady part and suggests "music_start" for sound.json (mix.py starts
the bed there). If the steady part is shorter than the film, loop it by hand: two cuts a whole number of bars apart,
joined with a 0.25 s crossfade (ffmpeg acrossfade), saved as a new file.

Pick the music from the reference's teardown (reverse-video's listen.py names the genre, mood and instruments).
A bed CLAP hears as "playful" when the reference reads "tense" is a gap: check the mood with listen.py on the mix.
"""
import os as _os, sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import sys  # noqa: E402
from _common import Film, film_name, args_without_film, per_second_db  # noqa: E402


def check(path, need):
    """Print the level of every second, and where the steady part starts and ends."""
    db = per_second_db(path)
    loud = sorted(db)[len(db) // 2] if db else -99  # the median second
    steady = [i for i, d in enumerate(db) if d > loud - 6]
    print('level per second (dBFS):', ' '.join(f'{d:.0f}' for d in db))
    if not steady:
        print('No steady part found: the file is silent or broken.')
        return
    a, b = steady[0], steady[-1] + 1
    gaps = [i for i in range(a, b) if db[i] <= loud - 6]
    print(f'steady from {a} s to {b} s ({b - a} s; the film needs {need:.1f} s)' + (f'; dips at {gaps} s' if gaps else ''))
    if a > 0:
        print(f'set "music_start": {a} in sound.json, so the bed skips the {a} s fade-in')
    if b - a < need:
        print(f'TOO SHORT: the steady part is {need - (b - a):.1f} s shorter than the film. Loop it (see this file\'s top) '
              'or bring a longer cue.')


f = Film(film_name())
rest = args_without_film()
S = f.read_json('sound.json', default={})
film_len = float(S.get('end', 60))
out = f.pub / 'music.mp3'
if '--check' not in rest:
    sys.exit(__doc__)
if not out.exists():
    sys.exit(f'No {out} yet: put your own music there first.')
check(out, film_len)
