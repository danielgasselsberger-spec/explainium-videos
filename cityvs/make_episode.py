"""
Schneidet eine Folge "Ronaldo City vs. Messi City" (9:16, Stimme, Wort-Untertitel, harte Schnitte).

    python make_episode.py --episode episodes/teil1.json --renders renders --out ../videos3d/ronaldo_messi_teil1.mp4

Die Folge steht in einer JSON-Datei:
{
  "teil": 1, "ronaldo": 0, "messi": 0,
  "lines": [ {"shot": "wide", "text": "Das sind zwei Städte.", "zoom": "in", "card": null}, ... ]
}
"card": optionale Info-Karte ("ronaldo_rule", "messi_rule", "cta").
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "tools"))
from tts import speak  # noqa: E402

W, H, FPS = 1080, 1920, 30
FONT_BLACK = os.path.join(HERE, "..", "steps3d", "Inter-Black.otf")
FONT_BOLD = os.path.join(HERE, "..", "steps3d", "Inter-ExtraBold.otf")
YELLOW, DARK, WHITE = (247, 201, 40), (20, 20, 22), (255, 255, 255)
RED, BLUE = (205, 30, 35), (60, 140, 235)
PAD = 0.15  # Pause nach jeder Zeile
TXT = {
    "de": dict(res="Einwohner", part="TEIL", comment="Kommentar:", plus="= +1 Einwohner in {city}",
               write="Schreib in die Kommentare:", each="Jeder Kommentar = 1 Einwohner",
               follow_t="+1 FOLLOWER", follow_s="= +1 Haus", follow_s2="für die Stadt, die vorne liegt",
               stad_t="DAS STADION", stad_s="bekommt die größere Stadt"),
    "en": dict(res="residents", part="PART", comment="Comment:", plus="= +1 resident in {city}",
               write="Comment now:", each="Every comment = 1 resident",
               follow_t="+1 FOLLOWER", follow_s="= +1 new house", follow_s2="for the city that's winning",
               stad_t="THE STADIUM", stad_s="goes to the bigger city"),
}
L = TXT["de"]


def F(path, size):
    return ImageFont.truetype(path, size)


def ease(t):
    t = min(max(t, 0), 1)
    return t * t * (3 - 2 * t)


def pop(t):
    t = min(max(t, 0), 1)
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


# ----------------------------------------------------------------- overlays --
def scoreboard(d, ronaldo, messi, teil):
    y0, h = 150, 150
    for i, (name, n, col) in enumerate((("RONALDO CITY", ronaldo, RED), ("MESSI CITY", messi, BLUE))):
        x0 = 60 if i == 0 else W // 2 + 15
        x1 = W // 2 - 15 if i == 0 else W - 60
        d.rounded_rectangle((x0, y0, x1, y0 + h), 28, fill=col + (235,), outline=WHITE + (255,), width=5)
        cx = (x0 + x1) // 2
        d.text((cx, y0 + 42), name, font=F(FONT_BLACK, 40), fill=WHITE, anchor="mm")
        d.text((cx, y0 + 103), f"{n} {L['res']}", font=F(FONT_BOLD, 44), fill=WHITE, anchor="mm")
    d.rounded_rectangle((W // 2 - 62, y0 + h - 4, W // 2 + 62, y0 + h + 50), 20, fill=DARK + (230,))
    d.text((W // 2, y0 + h + 23), f"{L['part']} {teil}", font=F(FONT_BLACK, 30), fill=YELLOW, anchor="mm")
    d.ellipse((W // 2 - 46, y0 + h / 2 - 46, W // 2 + 46, y0 + h / 2 + 46), fill=DARK + (255,), outline=WHITE, width=5)
    d.text((W // 2, y0 + h / 2), "VS", font=F(FONT_BLACK, 40), fill=YELLOW, anchor="mm")


def captions(lay, words, t):
    """Wort-für-Wort: Gruppen à 3 Wörter, aktives Wort gelb hinterlegt."""
    d = ImageDraw.Draw(lay)
    cur = None
    for i, (w, a, b) in enumerate(words):
        if a <= t < b + 0.05:
            cur = i
    if cur is None:
        if words and t >= words[-1][2]:
            cur = len(words) - 1
        else:
            return
    f = F(FONT_BLACK, 80)
    space = 24
    # Wörter gierig zu Zeilen zusammenfassen, die in die Breite passen (max. 3 Wörter)
    groups, g = [], []
    for i, (w, _, _) in enumerate(words):
        trial = g + [i]
        width = sum(d.textlength(words[j][0], font=f) for j in trial) + space * (len(trial) - 1)
        if g and (width > W - 140 or len(g) >= 3):
            groups.append(g)
            g = [i]
        else:
            g = trial
    groups.append(g)
    idx = next(gr for gr in groups if cur in gr)
    g0 = idx[0]
    group = [words[j] for j in idx]
    widths = [d.textlength(w, font=f) for w, _, _ in group]
    total = sum(widths) + space * (len(group) - 1)
    x = (W - total) / 2
    y = 1340
    for k, ((w, a, b), wd) in enumerate(zip(group, widths)):
        active = g0 + k == cur
        s = pop((t - a) / 0.18) if active else 1.0
        if active:
            pad = 16
            d.rounded_rectangle((x - pad, y - 62 * s, x + wd + pad, y + 50 * s), 22, fill=YELLOW + (255,),
                                outline=DARK + (255,), width=5)
            d.text((x, y), w, font=f, fill=DARK, anchor="lm")
        else:
            d.text((x, y), w, font=f, fill=WHITE, anchor="lm", stroke_width=8, stroke_fill=DARK)
        x += wd + space


def card(lay, kind, t):
    if not kind:
        return
    d = ImageDraw.Draw(lay)
    s = pop(t / 0.3)
    if s <= 0.02:
        return
    cx, cy = W // 2, 860
    if kind in ("ronaldo_rule", "messi_rule"):
        col = RED if kind == "ronaldo_rule" else BLUE
        word = "RONALDO" if kind == "ronaldo_rule" else "MESSI"
        city = "Ronaldo City" if kind == "ronaldo_rule" else "Messi City"
        w, h = 820 * s, 330 * s
        d.rounded_rectangle((cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2), 40, fill=WHITE + (245,),
                            outline=col + (255,), width=10)
        d.text((cx, cy - 95 * s), L["comment"], font=F(FONT_BOLD, int(46 * s)), fill=DARK, anchor="mm")
        d.text((cx, cy - 10 * s), (f"„{word}“" if L is TXT["de"] else f"\"{word}\""), font=F(FONT_BLACK, int(100 * s)), fill=col, anchor="mm")
        d.text((cx, cy + 95 * s), L["plus"].format(city=city), font=F(FONT_BOLD, int(44 * s)), fill=DARK,
               anchor="mm")
    elif kind == "cta":
        w, h = 900 * s, 380 * s
        d.rounded_rectangle((cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2), 40, fill=DARK + (235,),
                            outline=YELLOW + (255,), width=8)
        d.text((cx, cy - 110 * s), L["write"], font=F(FONT_BOLD, int(48 * s)), fill=WHITE,
               anchor="mm")
        fb = F(FONT_BLACK, max(int(92 * s), 4))
        parts = [("RONALDO", (255, 80, 80)), (" / ", WHITE), ("MESSI", (110, 180, 255))]
        tw = sum(d.textlength(p, font=fb) for p, _ in parts)
        x = cx - tw / 2
        for p, c in parts:
            d.text((x, cy + 10 * s), p, font=fb, fill=c, anchor="lm")
            x += d.textlength(p, font=fb)
        d.text((cx, cy + 120 * s), L["each"], font=F(FONT_BOLD, int(46 * s)), fill=YELLOW,
               anchor="mm")
    elif kind == "follower":
        w, h = 820 * s, 330 * s
        d.rounded_rectangle((cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2), 40, fill=DARK + (235,),
                            outline=YELLOW + (255,), width=8)
        d.text((cx, cy - 80 * s), L["follow_t"], font=F(FONT_BLACK, int(90 * s)), fill=YELLOW, anchor="mm")
        d.text((cx, cy + 20 * s), L["follow_s"], font=F(FONT_BLACK, int(64 * s)), fill=WHITE, anchor="mm")
        d.text((cx, cy + 100 * s), L["follow_s2"], font=F(FONT_BOLD, int(42 * s)), fill=WHITE, anchor="mm")
    elif kind == "stadium":
        d.text((cx, cy - 40), L["stad_t"], font=F(FONT_BLACK, int(120 * s)), fill=YELLOW, anchor="mm",
               stroke_width=12, stroke_fill=DARK)
        d.text((cx, cy + 70), L["stad_s"], font=F(FONT_BLACK, int(64 * s)), fill=WHITE, anchor="mm",
               stroke_width=9, stroke_fill=DARK)
    elif kind == "title":
        d.text((cx, cy - 60), "RONALDO", font=F(FONT_BLACK, int(150 * s)), fill=(255, 70, 70), anchor="mm",
               stroke_width=12, stroke_fill=DARK)
        d.text((cx, cy + 60), "vs", font=F(FONT_BLACK, int(90 * s)), fill=YELLOW, anchor="mm", stroke_width=10,
               stroke_fill=DARK)
        d.text((cx, cy + 175), "MESSI", font=F(FONT_BLACK, int(150 * s)), fill=(110, 180, 255), anchor="mm",
               stroke_width=12, stroke_fill=DARK)


def ken(img, k, mode):
    z = 1.0 + 0.09 * (ease(k) if mode == "in" else 1 - ease(k)) if mode in ("in", "out") else 1.0
    cw, ch = W / z, H / z
    cx, cy = W / 2, H * 0.48
    return img.transform((W, H), Image.EXTENT, (cx - cw / 2, cy - ch / 2, cx + cw / 2, cy + ch / 2), Image.BICUBIC)


# --------------------------------------------------------------------- main --
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--episode", required=True)
    ap.add_argument("--renders", default=os.path.join(HERE, "renders"))
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    ep = json.load(open(args.episode, encoding="utf-8"))
    global L
    L = TXT[ep.get("lang", "de")]
    voice = ep.get("voice", "piper")

    tmp = tempfile.mkdtemp()
    segs, audio = [], []
    sr = None
    for i, ln in enumerate(ep["lines"]):
        wav = os.path.join(tmp, f"l{i}.wav")
        dur, words = speak(ln["text"], wav, voice=voice, rate=ep.get("rate", "+6%"))
        with wave.open(wav) as w:
            sr = w.getframerate()
            pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16)
        audio.append(pcm)
        audio.append(np.zeros(int(PAD * sr), dtype=np.int16))
        segs.append(dict(ln, dur=dur + PAD, words=words))
    full = np.concatenate(audio)
    voice_wav = os.path.join(tmp, "voice.wav")
    with wave.open(voice_wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(full.tobytes())

    cache = {}

    def shot(name):
        if name not in cache:
            im = Image.open(os.path.join(args.renders, f"shot_{name}.png")).convert("RGB")
            cache[name] = im.resize((W, H), Image.LANCZOS) if im.size != (W, H) else im
        return cache[name]

    total = sum(s["dur"] for s in segs)
    n = int(round(total * FPS))
    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                           "-r", str(FPS), "-i", "-", "-i", voice_wav,
                           "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
                           "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
                           "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", args.out],
                          stdin=subprocess.PIPE)
    for fi in range(n):
        t = fi / FPS
        acc = 0.0
        for s in segs:
            if t < acc + s["dur"] or s is segs[-1]:
                break
            acc += s["dur"]
        tl = t - acc
        frame = ken(shot(s["shot"]), tl / s["dur"], s.get("zoom", "in")).convert("RGBA")
        lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        scoreboard(d, ep["ronaldo"], ep["messi"], ep["teil"])
        card(lay, s.get("card"), tl)
        captions(lay, s["words"], tl)
        frame.alpha_composite(lay)
        ff.stdin.write(frame.convert("RGB").tobytes())
    ff.stdin.close()
    ff.wait()
    print("fertig:", args.out, f"({total:.1f}s)")


if __name__ == "__main__":
    main()
