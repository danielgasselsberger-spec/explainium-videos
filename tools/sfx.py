"""
Kleine, selbst erzeugte Soundeffekte + Beat (numpy, mono float32, -1..1).
Keine fremden Samples -> keine Lizenzprobleme.
"""
import math

import numpy as np

SR = 24000
_rng = np.random.default_rng(5)


def _env(n, attack=0.005, release=None):
    t = np.arange(n) / SR
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    if release:
        a *= np.exp(-t / release)
    return a


def lowpass(x, k):
    if k <= 1:
        return x
    return np.convolve(x, np.ones(k) / k, mode="same")


def whoosh(d=0.35):
    n = int(d * SR)
    x = _rng.normal(0, 1, n)
    x = lowpass(x, 6) - lowpass(x, 60)  # Bandpass
    env = np.sin(np.linspace(0, math.pi, n)) ** 2
    return (x * env * 0.5).astype(np.float32)


def pop(f=900):
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    fr = f * (1 + 2 * np.exp(-t * 60))
    x = np.sin(2 * math.pi * np.cumsum(fr) / SR) * np.exp(-t * 40)
    return (x * 0.6).astype(np.float32)


def boom(d=0.9):
    n = int(d * SR)
    t = np.arange(n) / SR
    fr = 30 + 110 * np.exp(-t * 9)
    x = np.sin(2 * math.pi * np.cumsum(fr) / SR) * np.exp(-t * 3.5)
    return (np.tanh(x * 1.5) * 0.9).astype(np.float32)


def riser(d=1.2):
    n = int(d * SR)
    t = np.arange(n) / SR
    x = lowpass(_rng.normal(0, 1, n), 4) - lowpass(_rng.normal(0, 1, n), 40)
    return (x * (t / d) ** 2 * 0.45).astype(np.float32)


def crowd(d=2.0):
    """Stadion-Rauschen (viele Stimmen ~ moduliertes Rauschen)."""
    n = int(d * SR)
    x = _rng.normal(0, 1, n)
    x = lowpass(x, 8) - lowpass(x, 80)
    mod = 1 + 0.35 * np.sin(2 * math.pi * 3.1 * np.arange(n) / SR + _rng.uniform(0, 6))
    env = np.minimum(1, np.minimum(np.arange(n), n - np.arange(n)) / (0.3 * SR))
    return (x * mod * env * 0.35).astype(np.float32)


def beat(total, bpm=124):
    """Einfacher Beat: Kick, Clap, Hi-Hat, Bass."""
    n = int(total * SR)
    out = np.zeros(n, np.float32)
    spb = 60 / bpm
    kn = int(0.25 * SR)
    t = np.arange(kn) / SR
    kick = (np.sin(2 * math.pi * np.cumsum(45 + 120 * np.exp(-t * 30)) / SR) * np.exp(-t * 9)).astype(np.float32)
    hn = int(0.04 * SR)
    hat = np.sin(2 * math.pi * 6000 * np.arange(hn) / SR) * np.exp(-np.arange(hn) / SR * 120) * 0.08
    cn = int(0.15 * SR)
    ct = np.arange(cn) / SR
    clap = np.sin(2 * math.pi * 220 * ct) * np.exp(-ct * 30) * 0.35  # tonaler Snare-Ersatz, kein Rauschen
    bass_notes = [55.0, 55.0, 65.4, 49.0]  # A, A, C, G
    beat_i = 0
    tt = 0.0
    while tt < total:
        s = int(tt * SR)
        def add(x, at):
            e = min(at + len(x), n)
            if at < n:
                out[at:e] += x[:e - at]
        add(kick, s)
        if beat_i % 2 == 1:
            add(clap.astype(np.float32), s)
        add(hat.astype(np.float32), s + int(spb / 2 * SR))
        # Bass auf jedem Schlag
        f = bass_notes[(beat_i // 4) % 4]
        bn = int(spb * SR * 0.9)
        bt = np.arange(bn) / SR
        add((np.sin(2 * math.pi * f * bt) * np.exp(-bt * 3) * 0.35).astype(np.float32), s)
        beat_i += 1
        tt += spb
    return out * 0.6


def mix_into(track, x, at, gain=1.0):
    s = int(at * SR)
    if s >= len(track):
        return
    e = min(s + len(x), len(track))
    track[s:e] += x[:e - s] * gain


# ---------------------------------------------------------------- Trailer ---
def _saw(f, t, harmonics=8):
    return sum(np.sin(2 * math.pi * f * k * t) / k for k in range(1, harmonics + 1))


def hit(d=0.6):
    """Tiefer Trailer-Schlag (rein tonal)."""
    n = int(d * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * math.pi * np.cumsum(55 + 60 * np.exp(-t * 25)) / SR) * np.exp(-t * 6)
    x += _saw(55, t, 5) * np.exp(-t * 9) * 0.25
    return (np.tanh(x * 1.8) * 0.8).astype(np.float32)


def rise(d=1.6):
    """Ansteigender Ton (Spannung), endet abrupt."""
    n = int(d * SR)
    t = np.arange(n) / SR
    f = 110 * 2 ** (t / d * 2)
    x = np.sin(2 * math.pi * np.cumsum(f) / SR) + 0.5 * np.sin(2 * math.pi * np.cumsum(f * 1.5) / SR)
    return (x * (t / d) ** 2 * 0.35).astype(np.float32)


def tension(total, bpm=100):
    """Spannungs-Track: Sub-Puls auf jedem Schlag, Uhr-Ticks, dunkle Akkordflächen, alle 8 Takte heller."""
    n = int(total * SR)
    t = np.arange(n) / SR
    out = np.zeros(n, np.float32)
    spb = 60 / bpm
    # Akkordfläche (Am - F - C - G, tief), langsam pulsierend
    chords = [(110.0, 130.8, 164.8), (87.3, 110.0, 130.8), (65.4, 82.4, 98.0), (98.0, 123.5, 146.8)]
    bar = spb * 4
    for i in range(int(total / bar) + 1):
        s0, s1 = int(i * bar * SR), min(int((i + 1) * bar * SR), n)
        if s0 >= n:
            break
        tt = t[s0:s1] - i * bar
        ch = chords[i % 4]
        pad = sum(_saw(f, tt, 4) for f in ch) / len(ch)
        env = np.minimum(1, tt / 0.3) * np.minimum(1, (bar - tt) / 0.3)
        out[s0:s1] += (pad * env * 0.10).astype(np.float32)
    # Sub-Kick + Bass-Puls auf jedem Schlag, Achtel-Ticks
    kn = int(0.3 * SR)
    kt = np.arange(kn) / SR
    kick = np.sin(2 * math.pi * np.cumsum(40 + 90 * np.exp(-kt * 28)) / SR) * np.exp(-kt * 8)
    tn = int(0.03 * SR)
    tick = np.sin(2 * math.pi * 3200 * np.arange(tn) / SR) * np.exp(-np.arange(tn) / SR * 160) * 0.10
    b = 0
    tb = 0.0
    while tb < total:
        s = int(tb * SR)
        mix_into(out, kick.astype(np.float32), tb, 0.55 if b % 4 in (0, 2) else 0.3)
        mix_into(out, tick.astype(np.float32), tb + spb / 2, 1.0)
        if (b // 32) % 2 == 1:  # zweite Hälfte jeder 32 Schläge: zusätzliche 16tel-Ticks
            mix_into(out, tick.astype(np.float32) * 0.6, tb + spb / 4, 1.0)
            mix_into(out, tick.astype(np.float32) * 0.6, tb + 3 * spb / 4, 1.0)
        b += 1
        tb += spb
    return out
