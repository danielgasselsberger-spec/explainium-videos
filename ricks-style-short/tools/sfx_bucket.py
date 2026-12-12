"""Sound effects made in code for the Bucket film: public/bucket/sfx/*.wav.

python tools/sfx_bucket.py <sfx folder>

knock.wav    a hollow wooden knock (the bucket)          horn.wav     a low war horn (the armies meet)
unravel.wav  a falling slide whistle (wool unravelling)  scratch.wav  a quill scratching on paper"""
import sys, wave
from pathlib import Path
import numpy as np

SR = 44100
rng = np.random.default_rng(11)
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
t_ = lambda d: np.arange(int(d * SR)) / SR

def save(name, x):
    x = x / (np.max(np.abs(x)) + 1e-9) * 0.9
    with wave.open(str(out / name), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())

# knock: two damped wooden modes and a click
t = t_(0.35)
x = 0.8 * np.sin(2 * np.pi * 310 * t) * np.exp(-t * 28) + 0.5 * np.sin(2 * np.pi * 740 * t) * np.exp(-t * 45) + 0.4 * rng.uniform(-1, 1, len(t)) * np.exp(-t * 300)
save('knock.wav', x)
# horn: a sawtooth-ish tone with a slow swell and a little pitch scoop, softened
t = t_(1.6)
f = 110 * (1 - 0.04 * np.exp(-t * 6))
ph = 2 * np.pi * np.cumsum(f) / SR
x = sum(np.sin(k * ph) / k ** 1.4 for k in range(1, 9))
env = np.minimum(1, t / 0.25) * np.minimum(1, (1.6 - t) / 0.4)
save('horn.wav', x * env * (1 + 0.05 * np.sin(2 * np.pi * 5 * t)))
# unravel: a slide whistle falling, with a wobble
t = t_(0.9)
f = 1400 * np.exp(-t * 1.6) + 300
x = np.sin(2 * np.pi * np.cumsum(f * (1 + 0.03 * np.sin(2 * np.pi * 7 * t))) / SR) * np.minimum(1, t * 40) * np.minimum(1, (0.9 - t) * 6)
save('unravel.wav', x)
# scratch: band-limited noise in short strokes
t = t_(0.8)
nz = rng.uniform(-1, 1, len(t))
nz = np.convolve(nz, np.ones(6) / 6, 'same') - np.convolve(nz, np.ones(40) / 40, 'same')
strokes = (np.sin(2 * np.pi * 6 * t) > 0.2).astype(float)
save('scratch.wav', nz * strokes * np.minimum(1, t * 30) * np.minimum(1, (0.8 - t) * 8))
print('sfx ->', out)
