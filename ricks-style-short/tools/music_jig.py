"""A placeholder bed for the Bucket film, made in code (no samples, no rights to clear): a cheeky medieval jig in D
Dorian, a plucked lute (Karplus-Strong) in 6/8 over a drone fifth and a frame drum, steady from the first second to the last.

python tools/music_jig.py <out.wav> [--secs 60] [--bpm 116] [--seed 5]"""
import sys, wave
import numpy as np

args = sys.argv[1:]
out = args[0]
opt = lambda k, d: type(d)(args[args.index(k) + 1]) if k in args else d
secs, bpm, seed = opt('--secs', 60.0), opt('--bpm', 116.0), opt('--seed', 5)
SR = 44100
rng = np.random.default_rng(seed)
n = int(secs * SR)
mix = np.zeros(n)
eighth = 60 / bpm / 3  # 6/8: a dotted-quarter beat of three eighths

def pluck(freq, dur, amp, damp=0.996):
    N = int(SR / freq)
    buf = rng.uniform(-1, 1, N)
    o = np.empty(int(dur * SR))
    for i in range(len(o)):
        o[i] = buf[i % N]
        buf[i % N] = 0.5 * (buf[i % N] + buf[(i + 1) % N]) * damp
    # a lute's body: a touch of the octave
    return o * amp

def add(sig, t, g=1.0):
    i = int(t * SR)
    j = min(n, i + len(sig))
    if 0 <= i < n:
        mix[i:j] += g * sig[: j - i]

note = lambda s: 440.0 * 2 ** (s / 12)
# D Dorian: D E F G A B C
D, E, F, G, A, B, C = -7, -5, -4, -2, 0, 2, 3
tune = [
    [D, F, A, D + 12, A, F], [G, B, D + 12, B, A, G], [A, C + 12, A, G, F, E], [D, E, F, E, D, -1],
    [A, A, B, C + 12, B, A], [G, A, B, A, G, F], [E, G, F, E, D, C], [D, F, E, D, -1, -1],
]
cache = {}
t = 0.0
bar = 0
while t < secs:
    ph = tune[bar % len(tune)]
    for k, s in enumerate(ph):
        if s != -1:
            key = s
            if key not in cache:
                cache[key] = pluck(note(s), 0.45, 0.3)
            acc = 1.15 if k in (0, 3) else 0.85
            add(cache[key] * acc * (0.9 + 0.2 * rng.random()), t + k * eighth + 0.003 * rng.standard_normal())
    # the drone: D and A, low, a long soft pluck each bar
    for dr in (D - 24, A - 24):
        kd = ('d', dr)
        if kd not in cache:
            cache[kd] = pluck(note(dr), eighth * 6 + 0.3, 0.22, 0.9985)
        add(cache[kd], t)
    # frame drum: a low thump on 1, lighter on 4, a tap on 6
    for k, g in ((0, 0.5), (3, 0.3), (5, 0.12)):
        tt = np.arange(int(0.25 * SR)) / SR
        th = np.sin(2 * np.pi * (70 + 50 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 14)
        sk = rng.uniform(-1, 1, len(tt)) * np.exp(-tt * 60) * 0.3
        add((th + sk) * g, t + k * eighth)
    t += eighth * 6
    bar += 1
d = int(0.17 * SR)
for i in range(d, n):
    mix[i] += 0.2 * mix[i - d]
mix /= np.max(np.abs(mix)) + 1e-9
mix *= 0.6
pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(np.stack([pcm, pcm], 1).reshape(-1).tobytes())
print(f'{out}: {secs:.0f} s at {bpm:.0f} bpm')
