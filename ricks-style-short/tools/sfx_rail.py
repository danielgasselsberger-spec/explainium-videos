"""Sound effects made in code for the Rail film: public/rail/sfx/*.wav.

python tools/sfx_rail.py <sfx folder>

clack.wav    clickety-clack: two pairs of metal knocks (wheels over a joint)
sizzle.wav   thermite: a roaring hiss that dies down
clang.wav    a sledgehammer on steel
creak.wav    a low metal groan (the track bending)"""
import sys, wave
from pathlib import Path
import numpy as np

SR = 44100
rng = np.random.default_rng(13)
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
t_ = lambda d: np.arange(int(d * SR)) / SR

def save(name, x):
    x = x / (np.max(np.abs(x)) + 1e-9) * 0.9
    with wave.open(str(out / name), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())

def knock(f=900, d=0.18):
    t = t_(d)
    return (0.6 * np.sin(2 * np.pi * f * t) * np.exp(-t * 60) + 0.5 * np.sin(2 * np.pi * f * 2.7 * t) * np.exp(-t * 90)
            + 0.5 * rng.uniform(-1, 1, len(t)) * np.exp(-t * 400) + 0.4 * np.sin(2 * np.pi * 110 * t) * np.exp(-t * 30))

x = np.zeros(int(1.1 * SR))
for at, f in ((0.0, 950), (0.13, 900), (0.62, 950), (0.75, 880)):
    k = knock(f)
    i = int(at * SR)
    x[i:i + len(k)] += k
save('clack.wav', x)
t = t_(2.2)
nz = rng.uniform(-1, 1, len(t))
nz = nz - np.convolve(nz, np.ones(30) / 30, 'same')
crackle = (rng.random(len(t)) < 0.002) * rng.uniform(-3, 3, len(t))
save('sizzle.wav', (nz * 0.6 + crackle) * np.minimum(1, t * 20) * np.exp(-t * 1.2))
t = t_(0.9)
save('clang.wav', sum(np.sin(2 * np.pi * f * t) * np.exp(-t * d) / (i + 1) for i, (f, d) in enumerate(((523, 5), (1290, 7), (2410, 9), (3480, 12)))) + 0.6 * rng.uniform(-1, 1, len(t)) * np.exp(-t * 200))
t = t_(1.4)
f = 60 + 25 * np.sin(2 * np.pi * 0.7 * t) + 8 * rng.standard_normal(len(t)).cumsum() / np.sqrt(len(t))
ph = 2 * np.pi * np.cumsum(f) / SR
x = sum(np.sin(k * ph) / k for k in range(1, 12)) * (1 + 0.6 * np.sin(2 * np.pi * 13 * t))
save('creak.wav', x * np.minimum(1, t * 4) * np.minimum(1, (1.4 - t) * 3))
print('sfx ->', out)
