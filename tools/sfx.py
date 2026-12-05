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
    x += lowpass(_rng.normal(0, 1, n), 30) * np.exp(-t * 12) * 0.6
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
    hat = (_rng.normal(0, 1, hn) - lowpass(_rng.normal(0, 1, hn), 3)) * np.exp(-np.arange(hn) / SR * 90) * 0.25
    cn = int(0.15 * SR)
    clap = (lowpass(_rng.normal(0, 1, cn), 3) * np.exp(-np.arange(cn) / SR * 25) * 0.5)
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
