"""
Schneidet eine Folge "Ronaldo City vs. Messi Town" (9:16, Stimme, Wort-Untertitel, schnelle harte Schnitte,
Zoom-Punches, Blitze, Wackler, Soundeffekte, Beat).

    python make_episode.py --episode episodes/part1_v2.json --renders renders --out ../videos3d/x.mp4

Folge als JSON:
{
  "teil": 1, "lang": "en", "voice": "andrew", "rate": "+10%", "ronaldo": 0, "messi": 0, "music": true,
  "lines": [
    {"shots": ["match_faceoff", "match_aerial"], "text": "...", "card": "title",
     "flash": true, "shake": true, "sfx": ["boom"], "crowd": true, "score": false}
  ]
}
- shots: eine oder mehrere Kamera-Einstellungen -> die Zeile wird gleichmäßig darauf verteilt (schnelle Schnitte)
- card: title | zero | join_ronaldo | join_messi | player | referee | final | follow | cta
- flash / shake: weißer Blitz bzw. Wackler am Zeilenanfang; sfx: boom | pop | riser | whoosh; crowd: Jubel
- score: Anzeige oben (Standard an)
"""
import argparse
import json
import math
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
import sfx  # noqa: E402

W, H, FPS = 1080, 1920, 30
FONT_BLACK = os.path.join(HERE, "..", "steps3d", "Inter-Black.otf")
FONT_BOLD = os.path.join(HERE, "..", "steps3d", "Inter-ExtraBold.otf")
YELLOW, DARK, WHITE = (247, 201, 40), (20, 20, 22), (255, 255, 255)
RED, BLUE = (215, 35, 40), (50, 135, 235)
LRED, LBLUE = (255, 80, 80), (110, 180, 255)
PAD = 0.12
R_NAME, M_NAME = "RONALDO CITY", "MESSI TOWN"

TXT = {
    "en": dict(unit="players", part="PART", join="join", comment="Comment", each="1 comment = 1 player",
               write="Comment now:", follow="FOLLOW", follow_s="to see the final match",
               ref="THE REFEREE", final="THE FINAL", final_s="all fans. one match.",
               title_a="ALL RONALDO FANS", title_b="ALL MESSI FANS", player="+1 PLAYER",
               days_s="until the final", ticket_t="+1 FOLLOW =", ticket_m="1 TICKET", ticket_s="your seat at the final"),
    "de": dict(unit="Spieler", part="TEIL", join="tritt bei", comment="Kommentar", each="1 Kommentar = 1 Spieler",
               write="Schreib jetzt:", follow="FOLGEN", follow_s="um das Finale zu sehen",
               ref="DER SCHIRI", final="DAS FINALE", final_s="alle Fans. ein Spiel.",
               title_a="ALLE RONALDO-FANS", title_b="ALLE MESSI-FANS", player="+1 SPIELER",
               days_s="bis zum Finale", ticket_t="+1 FOLLOW =", ticket_m="1 TICKET", ticket_s="dein Platz beim Finale"),
}
L = TXT["en"]
_fonts = {}


def F(path, size):
    key = (path, max(int(size), 4))
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(path, key[1])
    return _fonts[key]


def clamp(t):
    return min(max(t, 0.0), 1.0)


def ease(t):
    t = clamp(t)
    return t * t * (3 - 2 * t)


def pop(t):
    t = clamp(t)
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


def txt(d, xy, s, font, fill, stroke=0, sf=DARK):
    d.text(xy, s, font=font, fill=fill, anchor="mm", stroke_width=stroke, stroke_fill=sf)


# ----------------------------------------------------------------- overlays --
def scoreboard(d, ronaldo, messi, teil, tickets=None):
    y0, h = 150, 140
    for i, (name, n, col) in enumerate(((R_NAME, ronaldo, RED), (M_NAME, messi, BLUE))):
        x0 = 50 if i == 0 else W // 2 + 12
        x1 = W // 2 - 12 if i == 0 else W - 50
        d.rounded_rectangle((x0, y0, x1, y0 + h), 28, fill=col + (240,), outline=WHITE + (255,), width=5)
        cx = (x0 + x1) // 2
        txt(d, (cx, y0 + 40), name, F(FONT_BLACK, 40), WHITE)
        txt(d, (cx, y0 + 98), f"{n} {L['unit']}", F(FONT_BOLD, 44), WHITE)
    d.rounded_rectangle((W // 2 - 66, y0 + h - 4, W // 2 + 66, y0 + h + 48), 20, fill=DARK + (235,))
    txt(d, (W // 2, y0 + h + 22), f"{L['part']} {teil}", F(FONT_BLACK, 30), YELLOW)
    if tickets is not None:
        d.rounded_rectangle((W // 2 - 120, y0 + h + 56, W // 2 + 120, y0 + h + 104), 20, fill=YELLOW + (240,))
        txt(d, (W // 2, y0 + h + 80), f"{tickets} TICKETS", F(FONT_BLACK, 30), DARK)
    d.ellipse((W // 2 - 46, y0 + h / 2 - 46, W // 2 + 46, y0 + h / 2 + 46), fill=DARK + (255,), outline=WHITE, width=5)
    txt(d, (W // 2, y0 + h / 2), "VS", F(FONT_BLACK, 40), YELLOW)


def captions(d, words, t):
    """Wort-für-Wort, max. 3 Wörter, aktives Wort gelb hinterlegt."""
    cur = None
    for i, (w, a, b) in enumerate(words):
        if a <= t < b + 0.05:
            cur = i
    if cur is None:
        if words and t >= words[-1][2]:
            cur = len(words) - 1
        else:
            return
    words = [(w.upper(), a, b) for w, a, b in words]
    f = F(FONT_BLACK, 78)
    space = 24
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
    group = [words[j] for j in idx]
    widths = [d.textlength(w, font=f) for w, _, _ in group]
    x = (W - sum(widths) - space * (len(group) - 1)) / 2
    y = 1360
    for k, ((w, a, b), wd) in enumerate(zip(group, widths)):
        if idx[k] == cur:
            s = 0.75 + 0.25 * pop((t - a) / 0.14)  # Kasten startet nie flach (sähe sonst wie Durchstreichen aus)
            d.rounded_rectangle((x - 16, y - 62 * s, x + wd + 16, y + 50 * s), 22, fill=YELLOW + (255,),
                                outline=DARK + (255,), width=5)
            d.text((x, y), w, font=f, fill=DARK, anchor="lm")
        else:
            d.text((x, y), w, font=f, fill=WHITE, anchor="lm", stroke_width=8, stroke_fill=DARK)
        x += wd + space


def panel(d, cx, cy, w, h, fill, outline, width=8, r=40):
    d.rounded_rectangle((cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2), r, fill=fill, outline=outline, width=width)


def card(d, kind, t, ep, line=None):
    line = line or {}
    if not kind:
        return
    s = pop(t / 0.28)
    if s <= 0.03:
        return
    cx, cy = W // 2, 860
    if kind == "title":
        a = pop(t / 0.25); b = pop((t - 0.35) / 0.25); c = pop((t - 0.7) / 0.25)
        if a > 0.03:
            txt(d, (cx, 700), L["title_a"], F(FONT_BLACK, 92 * a), LRED, 11)
        if b > 0.03:
            txt(d, (cx, 835), "VS", F(FONT_BLACK, 130 * b), YELLOW, 12)
        if c > 0.03:
            txt(d, (cx, 970), L["title_b"], F(FONT_BLACK, 92 * c), LBLUE, 11)
    elif kind == "score":
        rs, ms = str(ep["ronaldo"]), str(ep["messi"])
        size = 300 if max(len(rs), len(ms)) <= 2 else 220
        fb = F(FONT_BLACK, size * s)
        gap = 70 * s
        txt(d, (cx - gap - d.textlength(rs, font=fb) / 2, cy), rs, fb, LRED, 16)
        txt(d, (cx, cy), ":", F(FONT_BLACK, 220 * s), WHITE, 14)
        txt(d, (cx + gap + d.textlength(ms, font=fb) / 2, cy), ms, fb, LBLUE, 16)
    elif kind == "tickets":
        panel(d, cx, cy, 760 * s, 300 * s, YELLOW + (250,), DARK + (255,), 10)
        txt(d, (cx, cy - 40 * s), f"{ep.get('tickets', 0)} TICKETS", F(FONT_BLACK, 110 * s), DARK)
        txt(d, (cx, cy + 75 * s), L["ticket_s"], F(FONT_BOLD, 46 * s), DARK)
    elif kind == "big":  # frei: "big", "big_sub", "big_color" (yellow|red|blue)
        col = {"red": LRED, "blue": LBLUE}.get(line.get("big_color"), YELLOW)
        top = line.get("big_top")
        if top:
            panel(d, cx, cy - 175, 640 * s, 96 * s, DARK + (240,), col + (255,), 6, 30)
            txt(d, (cx, cy - 175), top, F(FONT_BLACK, 50 * s), col)
        txt(d, (cx, cy - 20), line.get("big", ""), F(FONT_BLACK, 150 * s), col, 15)
        if line.get("big_sub"):
            txt(d, (cx, cy + 115), line["big_sub"], F(FONT_BLACK, 60 * s), WHITE, 10)
    elif kind == "zero":
        txt(d, (cx - 200, cy), "0", F(FONT_BLACK, 300 * s), LRED, 16)
        txt(d, (cx, cy), ":", F(FONT_BLACK, 220 * s), WHITE, 14)
        txt(d, (cx + 200, cy), "0", F(FONT_BLACK, 300 * s), LBLUE, 16)
    elif kind in ("join_ronaldo", "join_messi"):
        col = RED if kind == "join_ronaldo" else BLUE
        word = "RONALDO" if kind == "join_ronaldo" else "MESSI"
        city = R_NAME if kind == "join_ronaldo" else M_NAME
        panel(d, cx, cy, 860 * s, 360 * s, WHITE + (248,), col + (255,), 12)
        txt(d, (cx, cy - 115 * s), L["comment"], F(FONT_BOLD, 48 * s), DARK)
        txt(d, (cx, cy - 15 * s), f"\"{word}\"" if L is TXT["en"] else f"„{word}“", F(FONT_BLACK, 112 * s), col)
        txt(d, (cx, cy + 100 * s), f"→ {L['join']} {city}" if L is TXT["en"] else f"→ {city}", F(FONT_BLACK, 52 * s),
            DARK)
    elif kind == "player":
        txt(d, (cx, cy - 40), L["player"], F(FONT_BLACK, 150 * s), YELLOW, 14)
        txt(d, (cx, cy + 95), L["each"], F(FONT_BLACK, 58 * s), WHITE, 9)
    elif kind == "referee":
        panel(d, cx, cy - 250, 700 * s, 150 * s, DARK + (240,), YELLOW + (255,), 8, 34)
        txt(d, (cx, cy - 250), L["ref"], F(FONT_BLACK, 82 * s), YELLOW)
    elif kind == "final":
        txt(d, (cx, cy - 60), L["final"], F(FONT_BLACK, 170 * s), YELLOW, 16)
        txt(d, (cx, cy + 80), L["final_s"], F(FONT_BLACK, 64 * s), WHITE, 10)
    elif kind == "follow":
        panel(d, cx, cy, 820 * s, 300 * s, DARK + (240,), YELLOW + (255,), 8)
        txt(d, (cx, cy - 50 * s), "+ " + L["follow"], F(FONT_BLACK, 110 * s), YELLOW)
        txt(d, (cx, cy + 75 * s), L["follow_s"], F(FONT_BOLD, 50 * s), WHITE)
    elif kind == "days":
        txt(d, (cx, cy - 60), f"{ep.get('days_left', 30)} DAYS", F(FONT_BLACK, 190 * s), YELLOW, 16)
        txt(d, (cx, cy + 90), L["days_s"], F(FONT_BLACK, 66 * s), WHITE, 10)
    elif kind == "ticket":
        panel(d, cx, cy, 820 * s, 330 * s, YELLOW + (250,), DARK + (255,), 10)
        txt(d, (cx, cy - 85 * s), L["ticket_t"], F(FONT_BLACK, 70 * s), DARK)
        txt(d, (cx, cy + 15 * s), L["ticket_m"], F(FONT_BLACK, 96 * s), DARK)
        txt(d, (cx, cy + 105 * s), L["ticket_s"], F(FONT_BOLD, 46 * s), DARK)
    elif kind == "cta":
        panel(d, cx, cy, 920 * s, 380 * s, DARK + (240,), YELLOW + (255,), 8)
        txt(d, (cx, cy - 115 * s), L["write"], F(FONT_BOLD, 54 * s), WHITE)
        fb = F(FONT_BLACK, 88 * s)
        parts = [("RONALDO", LRED), (" / ", WHITE), ("MESSI", LBLUE)]
        tw = sum(d.textlength(p, font=fb) for p, _ in parts)
        x = cx - tw / 2
        for p, c in parts:
            d.text((x, cy + 5 * s), p, font=fb, fill=c, anchor="lm")
            x += d.textlength(p, font=fb)
        txt(d, (cx, cy + 120 * s), L["each"], F(FONT_BOLD, 50 * s), YELLOW)


# ------------------------------------------------------------------ kamera --
def camera(img, tl_shot, dur_shot, zoom_dir, shake_t, seed):
    # langsame Fahrt + Punch beim Schnitt
    k = tl_shot / max(dur_shot, 1e-3)
    z = 1.04 + 0.08 * (ease(k) if zoom_dir == "in" else 1 - ease(k))
    z += 0.12 * (1 - ease(tl_shot / 0.22))  # Punch: startet reingezoomt, federt zurück
    dx = dy = 0.0
    if shake_t is not None and shake_t < 0.45:
        amp = 28 * (1 - shake_t / 0.45)
        rr = np.random.default_rng(int(shake_t * 1000) + seed)
        dx, dy = rr.uniform(-amp, amp), rr.uniform(-amp, amp)
    cw, ch = W / z, H / z
    cx, cy = W / 2 + dx, H * 0.48 + dy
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
    L = TXT[ep.get("lang", "en")]
    voice, rate = ep.get("voice", "andrew"), ep.get("rate", "+8%")

    # 1) Stimme je Zeile
    tmp = tempfile.mkdtemp()
    segs, t0 = [], 0.0
    sr = sfx.SR
    voice_track = []
    for i, ln in enumerate(ep["lines"]):
        wav = os.path.join(tmp, f"l{i}.wav")
        dur, words = speak(ln["text"], wav, voice=voice, rate=rate, pitch=ep.get("pitch", "+0Hz"))
        with wave.open(wav) as w:
            pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32767
            if w.getframerate() != sr:
                pcm = np.interp(np.arange(0, len(pcm), w.getframerate() / sr), np.arange(len(pcm)), pcm)
        if ep.get("voice_fx", True):  # Stimme etwas präsenter: leichte Sättigung
            pcm = np.tanh(pcm * 1.4) / np.tanh(1.4)
        d = dur + ln.get("pause", ep.get("pause", PAD))
        shots = ln.get("shots") or [ln["shot"]]
        segs.append(dict(ln, start=t0, dur=d, words=words, shots=shots, pcm=pcm))
        t0 += d
    total = t0

    # 2) Audio: Stimme + Beat + Effekte
    n = int(total * sr) + sr
    track = np.zeros(n, np.float32)
    m = ep.get("music", True)
    if m == "tension":
        sfx.mix_into(track, sfx.tension(total + 0.5), 0, 0.35)
    elif m:
        sfx.mix_into(track, sfx.beat(total + 0.5), 0, 0.22)
    for s in segs:
        sfx.mix_into(track, s["pcm"], s["start"], 1.0)
        per = s["dur"] / len(s["shots"])
        if ep.get("noise_sfx", False):
            for k in range(len(s["shots"])):
                sfx.mix_into(track, sfx.whoosh(), max(s["start"] + k * per - 0.12, 0), 0.35)
        if not ep.get("effects", True):  # nur Stimme, keine Effekte
            continue
        if s.get("card"):
            sfx.mix_into(track, sfx.pop(), s["start"] + 0.02, 0.5)
        for e in s.get("sfx", []):
            if e in ("riser", "whoosh", "crowd") and not ep.get("noise_sfx", False):
                continue
            snd = getattr(sfx, e)()
            at = s["start"] if e not in ("riser", "rise") else s["start"] + s["dur"] - len(snd) / sr
            sfx.mix_into(track, snd, max(at, 0), 0.8)
        if s.get("crowd") and ep.get("noise_sfx", False):
            sfx.mix_into(track, sfx.crowd(s["dur"] + 0.3), s["start"], 0.55)
    track = np.tanh(track * 1.1) * 0.92
    audio_wav = os.path.join(tmp, "mix.wav")
    with wave.open(audio_wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((track * 32767).astype(np.int16).tobytes())

    # 3) Bilder
    cache = {}

    anim_files = {}

    def anim_frame(name, tls):
        if name not in anim_files:
            dd = os.path.join(args.renders, "anim_" + name)
            anim_files[name] = sorted(os.path.join(dd, f) for f in os.listdir(dd) if f.endswith(".png"))
        files = anim_files[name]
        k = min(int(tls * FPS * ep.get("anim_speed", 1.0)), len(files) - 1)
        key = ("anim", files[k])
        if key not in cache:
            for kk in [x for x in cache if isinstance(x, tuple)]:
                del cache[kk]
            cache[key] = Image.open(files[k]).convert("RGB").resize((W, H), Image.LANCZOS)
        return cache[key]

    def shot(name, tls=0.0):
        if name.startswith("anim:"):
            return anim_frame(name[5:], tls)
        if name not in cache:
            im = Image.open(os.path.join(args.renders, f"shot_{name}.png")).convert("RGB")
            cache[name] = im.resize((W, H), Image.LANCZOS) if im.size != (W, H) else im
        return cache[name]

    ff = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
                           "-r", str(FPS), "-i", "-", "-i", audio_wav,
                           "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
                           "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-pix_fmt", "yuv420p",
                           "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", args.out],
                          stdin=subprocess.PIPE)
    nf = int(round(total * FPS))
    si = 0
    for fi in range(nf):
        t = fi / FPS
        while si < len(segs) - 1 and t >= segs[si + 1]["start"]:
            si += 1
        s = segs[si]
        tl = t - s["start"]
        per = s["dur"] / len(s["shots"])
        k = min(int(tl / per), len(s["shots"]) - 1)
        tls = tl - k * per
        zoom = s.get("zoom", "in") if k % 2 == 0 else ("out" if s.get("zoom", "in") == "in" else "in")
        frame = camera(shot(s["shots"][k], tls), tls, per, zoom, tl if s.get("shake") else None, si).convert("RGBA")
        lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        if s.get("score", True):
            scoreboard(d, ep["ronaldo"], ep["messi"], ep["teil"], ep.get("tickets"))
        card(d, s.get("card"), tl, ep, s)
        captions(d, s["words"], tl)
        frame.alpha_composite(lay)
        if s.get("flash") and tl < 0.18:
            a = int(230 * (1 - tl / 0.18))
            frame.alpha_composite(Image.new("RGBA", (W, H), (255, 255, 255, a)))
        ff.stdin.write(frame.convert("RGB").tobytes())
    ff.stdin.close()
    ff.wait()
    print("fertig:", args.out, f"({total:.1f}s)")


if __name__ == "__main__":
    main()
