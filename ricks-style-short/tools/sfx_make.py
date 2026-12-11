"""Sound effects made in code (no samples, no rights to clear), for the Emu film: public/emu/sfx/*.wav.

python tools/sfx_make.py <sfx folder>

boing.wav    a cartoon spring (the hook's emu popping up)       burst.wav   a machine-gun burst (about 1 s)
clank.wav    a metal jam clunk (the gun jams)                    ticker.wav  a mechanical counter running (the tally)
whoosh.wav   a soft air whoosh (a flight between places)"""
import sys, wave
from pathlib import Path
import numpy as np

SR = 44100
rng = np.random.default_rng(7)
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
t_ = lambda d: np.arange(int(d * SR)) / SR

def save(name, x):
    x = x / (np.max(np.abs(x)) + 1e-9) * 0.9
    with wave.open(str(out / name), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())

# boing: a sine whose pitch wobbles down and back, decaying
t = t_(0.7)
f = 260 + 140 * np.exp(-t * 4) * np.cos(2 * np.pi * 9 * t)
save('boing.wav', np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 4.5) * np.minimum(1, t * 200))

# one gunshot: a noise crack over a low thump; a burst is 9 of them at 10 a second
t = t_(0.16)
shot = rng.uniform(-1, 1, len(t)) * np.exp(-t * 45) + 0.9 * np.sin(2 * np.pi * 70 * t) * np.exp(-t * 25)
burst = np.zeros(int(1.05 * SR))
for i in range(9):
    j = int(i * 0.1 * SR)
    burst[j:j + len(shot)] += shot * (0.85 + 0.3 * rng.random())
save('burst.wav', burst)

# clank: two inharmonic metal partials and a click
t = t_(0.5)
clank = (np.sin(2 * np.pi * 523 * t) + 0.7 * np.sin(2 * np.pi * 1187 * t) + 0.5 * np.sin(2 * np.pi * 1993 * t)) * np.exp(-t * 14)
clank[:300] += rng.uniform(-1, 1, 300) * 1.5
save('clank.wav', clank)

# ticker: a fast mechanical counter, clicks at 18 a second slowing to a stop over 1.6 s
x = np.zeros(int(1.8 * SR))
tt = 0.0
gap = 1 / 18
while tt < 1.6:
    j = int(tt * SR)
    c = t_(0.012)
    x[j:j + len(c)] += rng.uniform(-1, 1, len(c)) * np.exp(-c * 500) + 0.6 * np.sin(2 * np.pi * 3200 * c) * np.exp(-c * 400)
    tt += gap
    gap *= 1.04
save('ticker.wav', x)

# whoosh: band-passed noise swelling and fading
t = t_(0.8)
n = rng.uniform(-1, 1, len(t))
spec = np.fft.rfft(n)
fr = np.fft.rfftfreq(len(n), 1 / SR)
spec *= np.exp(-((fr - 900) / 700) ** 2)
w = np.fft.irfft(spec, len(n)) * np.sin(np.pi * t / 0.8) ** 2
save('whoosh.wav', w)
print('made', sorted(p.name for p in out.glob('*.wav')))
