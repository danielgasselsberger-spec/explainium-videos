"""A placeholder music bed made in code (no samples, no rights to clear): plucked strings (Karplus-Strong) over a soft
bass pulse and a light tick, steady from the first second to the last, in a sneaky-playful minor mood.

python tools/music_bed.py <out.wav> [--secs 70] [--bpm 100] [--seed 3]

The user's own music (or CC0) replaces it: drop it at public/<film>/music.mp3 and run scripts/music.py --check."""
import sys, wave
import numpy as np

args = sys.argv[1:]
out = args[0]
opt = lambda k, d: type(d)(args[args.index(k) + 1]) if k in args else d
secs, bpm, seed = opt('--secs', 70.0), opt('--bpm', 100.0), opt('--seed', 3)
SR = 44100
rng = np.random.default_rng(seed)
n = int(secs * SR)
mix = np.zeros(n)
beat = 60 / bpm

def pluck(freq, dur, amp, bright=0.5):
    N = int(SR / freq)
    buf = rng.uniform(-1, 1, N)
    out = np.empty(int(dur * SR))
    for i in range(len(out)):
        out[i] = buf[i % N]
        buf[i % N] = 0.5 * (buf[i % N] + buf[(i + 1) % N]) * (0.994 + 0.005 * bright)
    return out * amp

def add(sig, t):
    i = int(t * SR)
    j = min(n, i + len(sig))
    if i < n:
        mix[i:j] += sig[: j - i]

# D minor, a sneaking pizzicato figure, 8 beats a bar pair, with a turnaround
A4 = 440.0
note = lambda semis: A4 * 2 ** (semis / 12)
D, F, A, C, E, Bb, G = -7, -4, 0, 3, -5, 1, -2
phrase = [D, A, F, A, D + 12, A, F, E, D, A, F, A, G, Bb, A, E]
bass = [D - 24, D - 24, Bb - 24, A - 24]
cache = {}
t = 0.0
k = 0
while t < secs:
    s = phrase[k % len(phrase)]
    key = ('p', s)
    if key not in cache:
        cache[key] = pluck(note(s), 0.5, 0.32)
    if not (k % 16 in (7, 15) and rng.random() < 0.5):
        add(cache[key] * (0.9 + 0.2 * rng.random()), t + 0.004 * rng.standard_normal())
    if k % 4 == 0:
        b = bass[(k // 4) % 4]
        kb = ('b', b)
        if kb not in cache:
            tt = np.arange(int(beat * 1.6 * SR)) / SR
            cache[kb] = 0.38 * np.sin(2 * np.pi * note(b) * tt) * np.exp(-tt * 2.2) * np.minimum(1, tt * 60)
        add(cache[kb], t)
    if k % 2 == 1:  # a soft tick on the off-beats
        tt = np.arange(int(0.04 * SR)) / SR
        add(0.05 * rng.uniform(-1, 1, len(tt)) * np.exp(-tt * 140), t)
    t += beat / 2
    k += 1
# gentle room: a short feedback echo, then normalise to -14 dBFS RMS-ish peak headroom
d = int(0.19 * SR)
for i in range(d, n):
    mix[i] += 0.22 * mix[i - d]
mix /= np.max(np.abs(mix)) + 1e-9
mix *= 0.6
pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
st = np.stack([pcm, pcm], 1).reshape(-1)
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(st.tobytes())
print(f'{out}: {secs:.0f} s at {bpm:.0f} bpm')
