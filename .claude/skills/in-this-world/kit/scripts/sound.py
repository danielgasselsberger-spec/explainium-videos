"""Make the music bed and the sound effects, mix them under the voice, and put the sound on the picture.

    python scripts/sound.py <id> [--video out/<id>/draft.mp4] [--out out/<id>/<id>_final.mp4] [--music 1.0] [--sfx 1.0]

Everything is synthesised here from numbers (no samples, no licences, no accounts): a music bed that follows each
scene's "music" mood (happy, silly, tense, sad, epic, mystery; "drop" cuts it for a beat and hits; "stop" is
silence), sound effects at the cues a scene asks for (sfx) plus automatic ones (a soft whoosh on every cut, a
shrink sound on shrink, a boom on explode ...). The music ducks under the voice. Loudness ends at about -14 LUFS.
Writes out/<id>/mix.wav, and the final mp4 if a video is given (or out/<id>/draft.mp4 exists).
"""
import json
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

SR = 48000
BPM = 108  # round 2: the reference's bed is ~108 BPM
BEAT = 60 / BPM
rng = np.random.default_rng(7)


# ---------------- small synth ----------------

def t_(d):
    return np.arange(int(d * SR)) / SR


def env(d, a=0.005, decay=0.3):
    t = t_(d)
    e = np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / max(decay, 1e-4))
    return e


def note(f):
    return 440 * 2 ** ((f - 69) / 12)


def pluck(f, d=0.5, bright=1.0):
    t = t_(d)
    x = np.sin(2 * np.pi * f * t) + 0.5 * bright * np.sin(4 * np.pi * f * t) + 0.25 * bright * np.sin(6 * np.pi * f * t)
    return np.tanh(1.4 * x) * env(d, 0.003, d * 0.35)


def flute(f, d=0.5):
    t = t_(d)
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t / 0.2)
    x = np.sin(2 * np.pi * np.cumsum(f * vib) / SR) + 0.12 * np.sin(4 * np.pi * np.cumsum(f * vib) / SR)
    breath = lp(rng.standard_normal(len(t)), 0.3) * 0.04
    a = np.minimum(1, t / 0.06) * np.minimum(1, (d - t) / 0.08)
    return (x + breath) * np.clip(a, 0, 1)


def bassn(f, d=0.4):
    t = t_(d)
    x = np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t)
    return x * env(d, 0.004, d * 0.6)


def pad(fs, d):
    t = t_(d)
    x = sum(np.sin(2 * np.pi * f * t * (1 + dt)) for f in fs for dt in (-0.003, 0.003)) / (2 * len(fs))
    a = np.minimum(1, t / 0.4) * np.minimum(1, (d - t) / 0.4)
    return x * a


def kick(d=0.35, f0=130, f1=42):
    t = t_(d)
    f = f1 + (f0 - f1) * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)


def noise(d):
    return rng.standard_normal(int(d * SR))


def hp(x, k=0.95):
    y = np.zeros_like(x)
    p = 0.0
    px = 0.0
    for i in range(len(x)):  # short buffers only
        p = k * (p + x[i] - px)
        px = x[i]
        y[i] = p
    return y


def lp(x, k=0.1):
    # a one-pole low pass, vectorised by chunks via lfilter-free trick
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc += k * (x[i] - acc)
        y[i] = acc
    return y


HAT = hp(noise(0.05) * env(0.05, 0.001, 0.012))
SNARE = (hp(noise(0.18), 0.8) * env(0.18, 0.001, 0.05) * 0.7 + np.sin(2 * np.pi * 190 * t_(0.18)) * env(0.18, 0.001, 0.04) * 0.5)
KICK = kick()


def place(buf, x, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf) or i + len(x) <= 0:
        return
    if i < 0:
        x = x[-i:]
        i = 0
    n = min(len(x), len(buf) - i)
    buf[i : i + n] += x[:n] * gain


# ---------------- music ----------------

PROG = {
    # (root midi notes of chords, minor?)
    "happy": ([60, 67, 69, 65], False),
    "silly": ([60, 65, 67, 60], False),
    "epic": ([57, 53, 60, 55], False),
    "tense": ([57, 57, 58, 57], True),
    "sad": ([57, 53, 48, 52], True),
    "mystery": ([57, 60, 56, 55], True),
    "dreamy": ([62, 59, 55, 57], False),
}


def chord(root, minor):
    return [root, root + (3 if minor else 4), root + 7]


def music_track(mood, dur):
    buf = np.zeros(int(dur * SR) + SR)
    roots, minor = PROG[mood]
    bars = int(dur / (4 * BEAT)) + 2
    for b in range(bars):
        t0 = b * 4 * BEAT
        r = roots[b % 4]
        ch = chord(r, minor if mood not in ("sad", "mystery") else (b % 4 != 3))
        if mood in ("happy", "silly"):
            for k in range(8):  # 8th note plucks, bouncy
                f = note(ch[[0, 1, 2, 1, 0, 2, 1, 2][k]] + 12)
                place(buf, pluck(f, 0.3, 1.2 if mood == "silly" else 0.8), t0 + k * BEAT / 2, 0.16)
            for k in range(4):
                place(buf, bassn(note(r - 24 + (7 if k % 2 else 0)), 0.35), t0 + k * BEAT, 0.5)
                place(buf, KICK, t0 + k * BEAT, 0.55 if k % 2 == 0 else 0.3)
                place(buf, HAT, t0 + k * BEAT + BEAT / 2, 0.25)
                if k % 2:
                    place(buf, SNARE, t0 + k * BEAT, 0.3)
            if mood == "silly":
                place(buf, pluck(note(ch[2] + 24), 0.15, 1.6), t0 + 3.5 * BEAT, 0.12)
        elif mood == "tense":
            for k in range(8):
                place(buf, bassn(note(r - 24), 0.22), t0 + k * BEAT / 2, 0.55)
                place(buf, HAT, t0 + k * BEAT / 2, 0.18)
            place(buf, pad([note(r), note(r + 1), note(r + 7)], 4 * BEAT), t0, 0.12)
            place(buf, KICK, t0, 0.5)
            place(buf, KICK, t0 + 2 * BEAT, 0.5)
        elif mood == "sad":
            place(buf, pad([note(n) for n in ch], 4 * BEAT + 0.3), t0, 0.22)
            for k in (0, 1.5, 2, 3):
                place(buf, pluck(note(ch[int(k) % 3] + 12), 1.2, 0.4), t0 + k * BEAT, 0.12)
        elif mood == "epic":
            place(buf, pad([note(r - 12), note(r - 5), note(r)], 4 * BEAT + 0.3), t0, 0.3)
            for k in range(4):
                place(buf, KICK, t0 + k * BEAT, 0.7)
                if k % 2:
                    place(buf, SNARE, t0 + k * BEAT, 0.45)
            for k in range(8):
                place(buf, HAT, t0 + k * BEAT / 2, 0.2)
        elif mood == "dreamy":
            # round 2, after listening to the reference: one continuous, dreamy bed: pizzicato plucks, a soft
            # flute-like lead with vibrato, a string pad, no drums (AST: flute, violin; CLAP: dreamy 0.60)
            place(buf, pad([note(n) for n in ch] + [note(ch[0] - 12)], 4 * BEAT + 0.3), t0, 0.16)
            for k in range(8):
                f = note(ch[[0, 2, 1, 2, 0, 2, 1, 2][k]] + 12)
                place(buf, pluck(f, 0.35, 0.5), t0 + k * BEAT / 2, 0.13)
            mel = [ch[2] + 12, ch[1] + 12, ch[0] + 12, ch[1] + 12]
            for k, m in enumerate(mel):
                place(buf, flute(note(m), BEAT * 0.95), t0 + k * BEAT, 0.1 if (b % 2 == 0 or k % 2 == 0) else 0.0)
            place(buf, bassn(note(r - 24), 4 * BEAT * 0.9), t0, 0.28)
        elif mood == "mystery":
            for k in (0, 0.75, 1.5, 2.5, 3.25):
                place(buf, pluck(note(ch[int(k * 2) % 3] + 12), 0.8, 0.5), t0 + k * BEAT, 0.14)
            place(buf, pad([note(r - 12), note(r - 5)], 4 * BEAT + 0.3), t0, 0.12)
    # a simple room: two echoes
    out = buf.copy()
    for dly, g in ((0.11, 0.25), (0.23, 0.12)):
        place(out, buf, dly, g)
    return out[: int(dur * SR)]


# ---------------- sound effects ----------------

def sweep(f0, f1, d, wobble=0.0):
    t = t_(d)
    f = f0 * (f1 / f0) ** (t / d)
    if wobble:
        f = f * (1 + wobble * np.sin(2 * np.pi * 14 * t))
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def bell(f, d=1.0):
    t = t_(d)
    return sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * (2 + m)) for m, a in ((1, 1), (2.76, 0.4), (5.4, 0.2)))


def add(*xs):
    out = np.zeros(max(len(x) for x in xs))
    for x in xs:
        out[: len(x)] += x
    return out


def magic():
    notes = [1047, 1319, 1568, 2093, 2637, 3136]
    out = np.zeros(int((0.8 + 0.06 * len(notes)) * SR))
    for i, f in enumerate(notes):
        place(out, bell(f, 0.8) * 0.3, i * 0.06)
    return out


def whoosh(d=0.45):
    n = noise(d)
    e = np.sin(np.pi * np.linspace(0, 1, len(n))) ** 2
    return lp(n, 0.08) * e * 2.5


SFX = {
    "pop": lambda: sweep(500, 1300, 0.09) * env(0.09, 0.001, 0.04),
    "ding": lambda: bell(1320, 1.2) * 0.6,
    "boing": lambda: sweep(180, 420, 0.5, wobble=0.25) * env(0.5, 0.002, 0.25),
    "whoosh": lambda: whoosh(0.45),
    "thud": lambda: add(kick(0.4, 110, 38), lp(noise(0.2), 0.1) * env(0.2, 0.001, 0.05)),
    "cash": lambda: np.concatenate([bell(2093, 0.12), bell(2637, 0.9)]) * 0.5 + np.pad(hp(noise(0.3)) * env(0.3, 0.001, 0.1) * 0.3, (0, int(0.72 * SR))),
    "buzz": lambda: np.tanh(4 * np.sin(2 * np.pi * 110 * t_(0.55))) * env(0.55, 0.005, 0.5) * 0.35,
    "magic": lambda: magic(),
    "riser": lambda: (lp(noise(1.4), 0.15) * np.linspace(0, 1, int(1.4 * SR)) ** 2 * 1.5 + sweep(200, 1200, 1.4) * np.linspace(0, 1, int(1.4 * SR)) ** 3 * 0.3),
    "boom": lambda: kick(1.6, 90, 28) * 1.2 + lp(noise(1.6), 0.03) * env(1.6, 0.002, 0.5) * 3,
    "grow": lambda: sweep(160, 820, 0.7, wobble=0.12) * env(0.7, 0.01, 0.6) * 0.6,
    "shrink": lambda: sweep(900, 140, 0.7, wobble=0.12) * env(0.7, 0.01, 0.6) * 0.6,
    "click": lambda: hp(noise(0.02)) * env(0.02, 0.0005, 0.004),
    "tick": lambda: np.sin(2 * np.pi * 2400 * t_(0.03)) * env(0.03, 0.0005, 0.006),
    "gasp": lambda: lp(hp(noise(0.45), 0.7), 0.4) * np.sin(np.pi * np.linspace(0, 1, int(0.45 * SR))) * 1.2,
    "thunder": lambda: lp(noise(2.0), 0.02) * env(2.0, 0.01, 0.7) * 5,
}
SFX["laugh"] = SFX["boing"]
SFX["scream"] = SFX["riser"]
SFX_GAIN = {"whoosh": 0.35, "riser": 0.5, "boom": 0.9, "thunder": 0.8, "gasp": 0.4, "tick": 0.5, "click": 0.5}

_cache = {}


def sfx(n):
    if n not in _cache:
        _cache[n] = SFX[n]()
    return _cache[n]


AUTO = {  # fx name -> sound
    "shrink": "shrink", "grow": "grow", "confetti": "pop", "coins": "cash", "money": "cash", "explode": "boom",
    "flash": "boom", "sparkle": "magic", "appear": "pop", "vanish": "pop", "hearts": "magic", "lightning": "thunder",
    "redalert": "buzz", "glitch": "buzz", "launch": "whoosh", "zoom": "whoosh", "beam": "magic", "smoke": "pop",
    "gold": "magic", "freeze": "magic", "squash": "thud", "spin": "whoosh",
}


def cuts(sc):
    """Shot starts inside a scene, computed the same way as shotsFor() in src/engine/director.ts."""
    d = sc["t1"] - sc["t0"]
    cam = sc.get("cam")
    given = len(cam) if isinstance(cam, list) else 1
    n = 1 if (sc["t0"] < 0.01 and d < 4.4 and given == 1) else max(given, round(d / 2.1) or 1)
    starts = [w["s"] for w in sc["words"]]
    out = [sc["t0"]]
    for i in range(1, n):
        t0 = sc["t0"] + d * i / n
        cand = [s for s in starts if out[-1] + 1.0 < s < sc["t1"] - 0.9]
        if cand:
            best = min(cand, key=lambda s: abs(s - t0))
            if abs(best - t0) < 1.0:
                t0 = best - 0.03
        out.append(t0)
    return out[1:]


def parse(s):
    main, _, at = s.partition("@")
    name, _, target = main.partition(":")
    return name.strip(), target.strip(), float(at) if at else 0.0


def read_wav(p):
    with wave.open(str(p)) as w:
        a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
        if w.getnchannels() == 2:
            a = a.reshape(-1, 2).mean(1)
        return a


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    fid = sys.argv[1]
    args = sys.argv[2:]
    opt = lambda k, d=None: args[args.index(k) + 1] if k in args else d
    root = Path(__file__).resolve().parent.parent
    pub = root / "public" / "films" / fid
    tl = json.loads((pub / "timeline.json").read_text(encoding="utf-8"))
    voice = read_wav(pub / "voice.wav")
    dur = tl["duration"]
    N = int(dur * SR)
    voice = np.pad(voice, (0, max(0, N - len(voice))))[:N]

    # ---- music: one track per mood, switched by scene with short crossfades ----
    sfx_style = tl.get("sfx", "minimal")  # minimal (default, like the reference): only the sounds a scene asks for
    moods = []
    cur = tl.get("music", "dreamy")
    for sc in tl["scenes"]:
        cur = sc.get("music") or (cur if cur not in ("drop",) else "tense")
        moods.append(cur)
    music = np.zeros(N)
    tracks = {}
    fade = int(0.12 * SR)
    for sc, m in zip(tl["scenes"], moods):
        a, b = int(sc["t0"] * SR), min(N, int(sc["t1"] * SR))
        if m in ("stop",):
            continue
        if m == "drop":
            continue  # silence for this scene; the hit is added below
        if m not in tracks:
            tracks[m] = music_track(m, dur + 1)
        seg = tracks[m][a:b].copy()
        if len(seg) > 2 * fade:
            seg[:fade] *= np.linspace(0, 1, fade)
            seg[-fade:] *= np.linspace(1, 0, fade)
        music[a : a + len(seg)] += seg
    # duck under the voice
    win = int(0.05 * SR)
    lvl = np.sqrt(np.convolve(voice ** 2, np.ones(win) / win, "same"))
    talking = np.convolve((lvl > 0.02).astype(float), np.ones(int(0.25 * SR)) / int(0.25 * SR), "same")
    # round 2: the reference's bed sits ~14 dB under the voice and barely ducks (+1.6 dB in pauses)
    music *= (0.23 - 0.04 * np.clip(talking, 0, 1)) * float(opt("--music", 1.0))

    # ---- sound effects ----
    fx = np.zeros(N + 3 * SR)
    for i, sc in enumerate(tl["scenes"]):
        d = sc["t1"] - sc["t0"]
        asked = []
        for s in sc.get("sfx", []):
            n, _, at = parse(s)
            asked.append((n, sc["t0"] + at * d))
        names = {n for n, _ in asked}
        for s in (sc.get("fx", []) if sfx_style != "minimal" else []):
            n, _, at = parse(s)
            snd = AUTO.get(n)
            if snd and snd not in names:
                asked.append((snd, sc["t0"] + (at + (0.2 if n in ("shrink", "grow") else 0)) * d))
                names.add(snd)
        if sfx_style == "minimal":
            pass
        elif sc.get("check") == "yes" and "ding" not in names:
            asked.append(("ding", sc["t0"] + 0.15))
        if sc.get("check") == "no" and "buzz" not in names:
            asked.append(("buzz", sc["t0"] + 0.15))
        if sc.get("big") and sfx_style != "minimal":
            asked.append(("thud", sc["t0"] + 0.05))
        if sc.get("music") == "drop" and sfx_style != "minimal":
            asked.append(("boom", sc["t0"]))
        for n, at in asked:
            if n not in SFX:
                print(f"  no sound called {n!r}; skipped")
                continue
            x = sfx(n)
            if n == "riser":  # a riser ends on its cue
                at = max(0, at - len(x) / SR + 0.05)
            place(fx, x, at, SFX_GAIN.get(n, 0.7))
        # a soft whoosh on every cut (scene changes and shots inside)
        if sfx_style != "minimal":
            for c in ([sc["t0"]] if i else []) + cuts(sc):
                place(fx, sfx("whoosh"), c - 0.2, 0.22)
    fx = fx[:N] * float(opt("--sfx", 1.0))

    mix = voice + music + fx
    mix = np.tanh(mix * 1.1) / np.tanh(1.1)  # a soft limiter
    out = root / "out" / fid
    out.mkdir(parents=True, exist_ok=True)
    wav = out / "mix.wav"
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(mix, -1, 1) * 32767).astype(np.int16).tobytes())
    print(f"mix -> {wav}")

    video = Path(opt("--video", out / "draft.mp4"))
    if video.exists():
        final = Path(opt("--out", out / f"{fid}_final.mp4"))
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", str(video), "-i", str(wav), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
             "-af", "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000", "-c:a", "aac", "-b:a", "192k", "-ac", "2", "-shortest", str(final)],
            check=True,
        )
        print(f"final -> {final}")
    else:
        print(f"(no video at {video}: render first, then run this again)")


if __name__ == "__main__":
    main()
