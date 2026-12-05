"""
Kostenlose deutsche Sprachausgabe mit Piper (lokal, offline nach dem ersten Download).

    from tts import speak
    dur, words = speak("Hallo Welt.", "out.wav")   # words = [(wort, start, ende), ...]

Piper finden: Umgebungsvariable PIPER_BIN oder `piper` im PATH.
Stimme: PIPER_VOICE (Pfad zu *.onnx), sonst wird de_DE-thorsten-high nach ~/.cache/piper geladen.
"""
import os
import shutil
import subprocess
import urllib.request
import wave

VOICE_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/high/de_DE-thorsten-high.onnx"


def _voice():
    v = os.environ.get("PIPER_VOICE")
    if v and os.path.exists(v):
        return v
    d = os.path.expanduser("~/.cache/piper")
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, "de_DE-thorsten-high.onnx")
    for suffix in ("", ".json"):
        if not os.path.exists(p + suffix):
            urllib.request.urlretrieve(VOICE_URL + suffix, p + suffix)
    return p


def _piper():
    b = os.environ.get("PIPER_BIN") or shutil.which("piper")
    if not b:
        raise SystemExit("Piper nicht gefunden: `pip install piper-tts` und PIPER_BIN setzen.")
    return b


EDGE_VOICES = {"andrew": "en-US-AndrewMultilingualNeural", "guy": "en-US-GuyNeural", "roger": "en-US-RogerNeural",
               "christopher": "en-US-ChristopherNeural", "brian": "en-US-BrianMultilingualNeural",
               "ryan": "en-GB-RyanNeural"}


def speak_edge(text, out_wav, voice="andrew", rate="+6%", pitch="+0Hz"):
    """Edge-Stimme (Andrew …). Python mit edge-tts: EDGE_PY (sonst dieses Python)."""
    import json
    import sys
    py = os.environ.get("EDGE_PY") or sys.executable
    mp3, js = out_wav + ".mp3", out_wav + ".json"
    here = os.path.dirname(os.path.abspath(__file__))
    import time
    for attempt in range(4):  # der Dienst bricht gelegentlich ab -> neu versuchen
        r = subprocess.run([py, os.path.join(here, "edge_say.py"), text, mp3, js, EDGE_VOICES.get(voice, voice), rate, pitch],
                           capture_output=True)
        if r.returncode == 0 and os.path.getsize(mp3) > 0:
            break
        time.sleep(2 * (attempt + 1))
    else:
        raise RuntimeError("Edge-TTS fehlgeschlagen: " + r.stderr.decode()[-400:])
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mp3, "-ac", "1", "-ar", "24000", out_wav], check=True)
    with wave.open(out_wav) as w:
        dur = w.getnframes() / w.getframerate()
    words = [tuple(x) for x in json.load(open(js))]
    os.remove(mp3)
    os.remove(js)
    return dur, words


def speak(text, out_wav, speed=0.92, voice="piper", rate="+6%", pitch="+0Hz"):
    """Spricht `text` in out_wav. speed < 1 = schneller. Gibt Dauer und Wort-Zeiten zurück."""
    if voice != "piper":
        return speak_edge(text, out_wav, voice, rate, pitch)
    subprocess.run([_piper(), "-m", _voice(), "-f", out_wav, "--length-scale", str(speed)],
                   input=text.encode("utf-8"), check=True, capture_output=True)
    with wave.open(out_wav) as w:
        dur = w.getnframes() / w.getframerate()
    words = text.split()
    # Wortzeiten grob nach Länge verteilen (Satzzeichen = kleine Pause)
    lead, tail = 0.12, 0.15
    weights = [len(w.strip(".,!?:;„“\"")) + 2 + (4 if w[-1] in ".!?:" else 1.5 if w[-1] == "," else 0) for w in words]
    total = sum(weights)
    t, out = lead, []
    span = max(dur - lead - tail, 0.1)
    for w, k in zip(words, weights):
        d = span * k / total
        out.append((w, t, t + d))
        t += d
    return dur, out
