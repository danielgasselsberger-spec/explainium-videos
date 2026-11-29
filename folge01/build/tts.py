"""Sprachspur + Wort-Zeitstempel. Stimme: en-US-AndrewMultilingualNeural (edge-tts), spricht Deutsch.
Aufruf: python3 tts.py <out_dir>"""
import json, subprocess, sys, os, re, ssl, asyncio, time
import numpy as np
import edge_tts.network as _n, edge_tts.communicate as _c
_ctx = ssl.create_default_context(cafile=os.environ.get("SSL_CERT_FILE", "/root/.ccr/ca-bundle.crt"))
_n.SSL_CTX = _ctx; _c.SSL_CTX = _ctx
import edge_tts

OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
VOICE, RATE = "en-US-AndrewMultilingualNeural", "+6%"
SR = 24000
GAP, SCENE_GAP, END_HOLD = 0.18, 0.32, 2.8

SEGS = [  # (Szene, gesprochen, Untertitel)
 (1, "In meiner Stadt fliegt jeden Freitag raus, wer die wenigsten Follower hat.", None),
 (2, "Raus heißt: hinter die Mauer.", None),
 (2, "Von da kam noch nie jemand zurück.", None),
 (3, "Letzten Freitag hat es meinen besten Freund erwischt.", None),
 (4, "Und jetzt rate mal, wer diese Woche Letzter ist.", None),
 (5, "Ich.", None),
 (5, "Mit null Followern.", "Mit 0 Followern."),
 (6, "Freitag ist in drei Tagen.", "Freitag ist in 3 Tagen."),
 (7, "Jeder Follow hier zählt bei uns.", None),
 (7, "Du kannst mich retten.", None),
 (8, "Ich habe drei Pläne.", "Ich habe 3 Pläne."),
 (8, "Aber nur einer überlebt den Freitag.", None),
 (9, "Plan eins: Ich fake ein virales Video.", "Plan 1: Ich fake ein virales Video."),
 (10, "Plan zwei: Ich klaue den Account vom beliebtesten Typen der Stadt.", "Plan 2: Ich klaue den Account vom beliebtesten Typen der Stadt."),
 (11, "Plan drei: Ich klettere heute Nacht über die Mauer und hole meinen Freund zurück.", "Plan 3: Ich klettere heute Nacht über die Mauer und hole meinen Freund zurück."),
 (12, "Schreib die Nummer.", None),
 (12, "Wählst du falsch, bin ich Freitag weg.", None),
]

def synth(text, path):
    mp3 = path + ".mp3"
    for k in range(8):
        try:
            asyncio.run(edge_tts.Communicate(text, VOICE, rate=RATE).save(mp3))
            if os.path.getsize(mp3) > 2000: break
        except Exception as e:
            print("  retry", k, type(e).__name__); time.sleep(2 + k)
    else:
        raise RuntimeError("TTS fehlgeschlagen: " + text)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mp3, "-ac", "1", "-ar", str(SR), "-f", "f32le", path], check=True)
    a = np.fromfile(path, dtype=np.float32)
    env = np.convolve(np.abs(a), np.ones(256) / 256, mode="same")
    idx = np.where(env > 0.008)[0]
    return a[max(0, idx[0] - 400): idx[-1] + 1500]

from faster_whisper import WhisperModel
model = WhisperModel("small", device="cpu", compute_type="int8")
def syl(w): return max(1, len(re.findall(r"[aeiouäöüy]+", w.lower())))
def word_times(a, spoken, shown):
    a16 = np.interp(np.arange(0, len(a), SR / 16000), np.arange(len(a)), a).astype(np.float32)
    sw, dur = shown.split(), len(a) / SR
    for prompt in (None, spoken):
        segs, _ = model.transcribe(a16, language="de", word_timestamps=True, initial_prompt=prompt)
        ww = [w for s in segs for w in s.words]
        if len(ww) == len(sw):
            return [(w.start, min(w.end, dur), x) for w, x in zip(ww, sw)], True
    sy = [syl(w) for w in spoken.split()]; tot, t, out = sum(sy), .05, []
    for s, x in zip(sy, sw):
        d = (dur - .1) * s / tot; out.append((t, t + d, x)); t += d
    return out, False

audio, words, scenes, segments, t, prev = [], [], {}, [], 0.0, None
for i, (sc, spoken, shown) in enumerate(SEGS):
    shown = shown or spoken
    if prev is not None:
        g = SCENE_GAP if sc != prev else GAP
        audio.append(np.zeros(int(g * SR), np.float32)); t += g
    if sc != prev: scenes.setdefault(sc, {})["start"] = t
    a = synth(spoken, f"{OUT}/seg{i:02d}.f32")
    wt, ok = word_times(a, spoken, shown)
    print(f"seg {i:2d} sc{sc:2d} {len(a)/SR:5.2f}s {'ok' if ok else 'FALLBACK'}  {shown}")
    words += [{"t0": round(t + s, 3), "t1": round(t + e, 3), "w": w, "seg": i, "scene": sc} for s, e, w in wt]
    segments.append({"t0": round(t, 3), "t1": round(t + len(a) / SR, 3), "scene": sc, "text": shown})
    audio.append(a); t += len(a) / SR; prev = sc
audio.append(np.zeros(int(END_HOLD * SR), np.float32)); t += END_HOLD
ids = sorted(scenes)
for j, sc in enumerate(ids): scenes[sc]["end"] = scenes[ids[j + 1]]["start"] if j + 1 < len(ids) else t
full = np.concatenate(audio); full = full / max(1e-6, np.abs(full).max()) * 0.9
full.astype(np.float32).tofile(f"{OUT}/voice.f32")
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", f"{OUT}/voice.f32", f"{OUT}/voice.wav"], check=True)
json.dump({"duration": round(t, 3), "scenes": {str(k): v for k, v in scenes.items()}, "segments": segments, "words": words},
          open(f"{OUT}/timing.json", "w"), indent=1, ensure_ascii=False)
print("total", round(t, 2))
