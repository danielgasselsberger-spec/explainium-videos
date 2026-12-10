"""Shared helpers for the kit's scripts: a film's paths and ffmpeg.

Every script takes --film <name> (default: mill), the folder under src/films/. A film's files:
  src/films/<name>/script.txt   the narration, as it will be read
  src/films/<name>/voice.json   (not used: no ElevenLabs in this install)
  src/films/<name>/words.json   every word with its start and end (from words.py, on your own recording)
  src/films/<name>/sound.json   the mix: the bed level, the voice EQ, the effects and when they land
  public/<name>/voice.wav       the narration the film plays (voice_orig.wav: the untouched take)
  public/<name>/music.mp3       the music bed
  public/<name>/sfx/*.wav       the effects
  out/<name>/                   renders, stills, mixes (never shipped)

The narration is always the user's own recording (no ElevenLabs in this install).
"""
import json, os, pathlib, re, subprocess, sys, time

ROOT = pathlib.Path(__file__).resolve().parents[1]


def film_name(argv=None):
    argv = sys.argv if argv is None else argv
    if '--film' in argv:
        return argv[argv.index('--film') + 1]
    return 'mill'


def args_without_film(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if '--film' in argv:
        i = argv.index('--film')
        del argv[i:i + 2]
    return argv


class Film:
    def __init__(self, name):
        self.name = name
        self.src = ROOT / 'src/films' / name
        self.pub = ROOT / 'public' / name
        self.out = ROOT / 'out' / name
        if not self.src.is_dir():
            sys.exit(f'No film folder {self.src}. Copy src/films/mill to start one.')
        self.pub.mkdir(parents=True, exist_ok=True)
        self.out.mkdir(parents=True, exist_ok=True)

    @property
    def words(self):
        return self.src / 'words.json'

    @property
    def voice(self):
        return self.pub / 'voice.wav'

    def read_json(self, name, default=None):
        p = self.src / name
        if not p.exists():
            if default is not None:
                return default
            sys.exit(f'Missing {p}')
        return json.loads(p.read_text(encoding='utf-8'))


def ff(args):
    return subprocess.run(['ffmpeg', '-hide_banner', '-y', *args], capture_output=True, text=True, check=True)


def dur(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(p)],
                       capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def per_second_db(path):
    """The RMS level of every second of an audio file, in dBFS (mono, 8 kHz is plenty to see a fade)."""
    import array, math
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', '8000', '-f', 's16le', '-'],
                       capture_output=True, check=True)
    a = array.array('h')
    a.frombytes(r.stdout[:len(r.stdout) // 2 * 2])
    out = []
    for i in range(0, len(a) - 7999, 8000):
        sec = a[i:i + 8000]
        rms = math.sqrt(sum(x * x for x in sec) / len(sec)) / 32768
        out.append(20 * math.log10(rms) if rms > 0 else -99.0)
    return out


def loud(path, af=''):
    """Integrated loudness (LUFS), true peak and range, by ffmpeg's loudnorm, optionally after a filter chain."""
    r = ff(['-i', str(path), '-af', (af + ',' if af else '') + 'loudnorm=I=-14:TP=-2:print_format=json', '-f', 'null', '-'])
    return json.loads(re.findall(r'\{[^{}]*"input_i"[^{}]*\}', r.stderr)[-1])

