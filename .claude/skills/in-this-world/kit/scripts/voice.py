"""Voice every scene and write the timeline.

    python scripts/voice.py <id>            # reads films/<id>/film.json
    python scripts/voice.py <id> --keep     # reuse clips whose text and voice did not change

For each scene it records the line with Microsoft's free neural voices (edge-tts, no key needed), keeps the
word timings, trims the tail, and lays the clips end to end. Writes:
  public/films/<id>/voice.wav       the whole narration, 48 kHz mono
  public/films/<id>/timeline.json   film.json plus t0/t1 and words per scene, and the duration
Needs network access to speech.platform.bing.com.
"""
import asyncio
import hashlib
import json
import os
import ssl
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

DEFAULT_VOICE = {"name": "en-US-BrianMultilingualNeural", "rate": "+12%", "pitch": "+15Hz"}
SR = 48000
LEAD = 0.25  # silence before the first line (the picture gets a beat to land)


def ca_patch():
    # behind a TLS-inspecting proxy, edge-tts's own SSL context (certifi only) fails; trust the system bundle too
    import edge_tts.network as net

    ctx = ssl.create_default_context()
    for f in (os.environ.get("SSL_CERT_FILE"), os.environ.get("REQUESTS_CA_BUNDLE"), "/root/.ccr/ca-bundle.crt"):
        if f and os.path.exists(f):
            ctx.load_verify_locations(f)
    try:
        import certifi

        ctx.load_verify_locations(certifi.where())
    except Exception:
        pass
    net.SSL_CTX = ctx
    import edge_tts.communicate as com

    com.SSL_CTX = ctx


async def tts(text, voice, rate, pitch, mp3):
    import edge_tts

    words = []
    c = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, boundary="WordBoundary")
    with open(mp3, "wb") as fh:
        async for ch in c.stream():
            if ch["type"] == "audio":
                fh.write(ch["data"])
            elif ch["type"] == "WordBoundary":
                s = ch["offset"] / 1e7
                words.append({"w": ch["text"], "s": s, "e": s + ch["duration"] / 1e7})
    return words


def decode(mp3):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(mp3), "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"], check=True, capture_output=True
    ).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768


def attach_punct(words, text):
    """edge-tts gives bare words; put the punctuation from the script back so captions can break on it."""
    out, pos = [], 0
    for w in words:
        i = text.find(w["w"], pos)
        if i < 0:
            out.append(w)
            continue
        j = i + len(w["w"])
        while j < len(text) and text[j] in ".,!?;:…'\"’”)":
            j += 1
        out.append({**w, "w": text[i:j].strip()})
        pos = j
    return out


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    fid = sys.argv[1]
    keep = "--keep" in sys.argv
    root = Path(__file__).resolve().parent.parent
    spec = json.loads((root / "films" / fid / "film.json").read_text(encoding="utf-8"))
    work = root / "work" / fid
    work.mkdir(parents=True, exist_ok=True)
    pub = root / "public" / "films" / fid
    pub.mkdir(parents=True, exist_ok=True)
    ca_patch()

    fv = {**DEFAULT_VOICE, **(spec.get("voice") or {})}
    pieces = [np.zeros(int(LEAD * SR), np.float32)]
    t = LEAD
    scenes = []
    for i, sc in enumerate(spec["scenes"]):
        who = spec["cast"].get(sc.get("speaker") or "", {}) if sc.get("speaker") else {}
        voice = who.get("voice") or fv["name"]
        rate = who.get("rate") or fv["rate"]
        pitch = who.get("pitch") or fv["pitch"]
        text = sc["say"].strip()
        tag = hashlib.sha1(f"{text}|{voice}|{rate}|{pitch}".encode()).hexdigest()[:10]
        mp3 = work / f"s{i:02d}_{tag}.mp3"
        wj = mp3.with_suffix(".json")
        if keep and mp3.exists() and wj.exists():
            words = json.loads(wj.read_text())
        else:
            for attempt in range(4):
                try:
                    words = asyncio.run(tts(text, voice, rate, pitch, mp3))
                    break
                except Exception as e:  # the service drops a request now and then
                    if attempt == 3:
                        raise
                    print(f"  retry scene {i}: {e}")
            wj.write_text(json.dumps(words))
        a = decode(mp3)
        # round 2: cut each clip's lead-in silence (the reference talks 95 % of the time)
        lead = max(0.0, words[0]["s"] - 0.03) if words else 0.0
        a = a[int(lead * SR):]
        words = [{**w, "s": w["s"] - lead, "e": w["e"] - lead} for w in words]
        end = (words[-1]["e"] + 0.06) if words else len(a) / SR
        a = a[: int(min(len(a) / SR, end) * SR)]
        # a 15 ms fade at the cut so no click
        n = min(len(a), int(0.015 * SR))
        if n:
            a[-n:] *= np.linspace(1, 0, n)
        gap = float(sc.get("pause", 0.05))
        dur = len(a) / SR + gap
        ws = [{"w": w["w"], "s": round(t + w["s"], 3), "e": round(t + w["e"], 3)} for w in attach_punct(words, text)]
        scenes.append({**sc, "t0": round(t if i else 0.0, 3), "t1": round(t + dur, 3), "words": ws})
        pieces += [a, np.zeros(int(gap * SR), np.float32)]
        t += dur
        print(f"  scene {i:2d}  {dur:5.2f}s  {voice} {rate} {pitch}  {text[:60]}")
    tail = 0.6
    pieces.append(np.zeros(int(tail * SR), np.float32))
    scenes[-1]["t1"] = round(t + tail, 3)
    audio = np.concatenate(pieces)
    peak = float(np.max(np.abs(audio))) or 1
    audio = audio / peak * 0.89
    with wave.open(str(pub / "voice.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((audio * 32767).astype(np.int16).tobytes())
    tl = {**{k: v for k, v in spec.items() if k != "scenes"}, "duration": round(t + tail, 3), "scenes": scenes}
    (pub / "timeline.json").write_text(json.dumps(tl, indent=1, ensure_ascii=False), encoding="utf-8")
    print(f"voice {t + tail:.2f}s -> {pub / 'voice.wav'}\ntimeline -> {pub / 'timeline.json'}")


if __name__ == "__main__":
    main()
