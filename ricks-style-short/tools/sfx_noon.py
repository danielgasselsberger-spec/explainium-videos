"""Sound effects made in code for the Noon film: public/noon/sfx/*.wav.

python tools/sfx_noon.py <sfx folder>

bell.wav     a tower bell: one deep strike with long inharmonic partials
tick.wav     a clock's tick-tock (two soft wooden clicks)
whistle.wav  a steam whistle: a breathy chord, rising in and falling off
tap.wav      a telegraph key: a quick run of short brass clicks"""
import sys, wave
from pathlib import Path
import numpy as np

SR = 44100
rng = np.random.default_rng(18)
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
t_ = lambda d: np.arange(int(d * SR)) / SR

def save(name, x):
    x = x / (np.max(np.abs(x)) + 1e-9) * 0.9
    with wave.open(str(out / name), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())

# bell: partials of a church bell (hum, prime, tierce, quint, nominal) over a 196 Hz strike
t = t_(3.5)
f0 = 196
bell = sum(a * np.sin(2 * np.pi * f0 * r * t + rng.uniform(0, 6)) * np.exp(-t * d)
           for r, a, d in [(0.5, 0.5, 0.8), (1.0, 0.8, 1.2), (1.2, 0.5, 1.6), (1.5, 0.3, 2.0), (2.0, 0.6, 1.8), (2.74, 0.25, 3.0), (3.6, 0.15, 4)])
bell += 0.3 * rng.uniform(-1, 1, len(t)) * np.exp(-t * 80)
save('bell.wav', bell)

def click(f, d=0.05, a=1.0):
    t = t_(d)
    return a * (np.sin(2 * np.pi * f * t) * np.exp(-t * 160) + 0.6 * rng.uniform(-1, 1, len(t)) * np.exp(-t * 500))

x = np.zeros(int(0.9 * SR))
for at, f in [(0.0, 2400), (0.45, 1900)]:
    c = click(f, 0.06)
    i = int(at * SR)
    x[i:i + len(c)] += c
save('tick.wav', x)

t = t_(1.6)
env = np.minimum(1, t / 0.12) * np.exp(-np.maximum(0, t - 1.0) * 6)
wh = sum(np.sin(2 * np.pi * f * t * (1 + 0.004 * np.sin(2 * np.pi * 5 * t))) for f in [523, 659, 784])
noise = rng.uniform(-1, 1, len(t))
breath = np.convolve(noise, np.ones(8) / 8, 'same')
save('whistle.wav', env * (wh * 0.5 + breath * 0.35))

x = np.zeros(int(1.0 * SR))
at = 0.0
for i in range(9):
    c = click(3200 + rng.uniform(-200, 200), 0.03, 0.8)
    j = int(at * SR)
    x[j:j + len(c)] += c
    at += [0.06, 0.18][i % 3 == 2]
save('tap.wav', x)
print('sfx ->', out)
