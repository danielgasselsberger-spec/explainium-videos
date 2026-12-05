"""
Setzt die gerenderten Schritt-Bilder zu einem 9:16-Reel zusammen
(Fortschrittsbalken, große Nummer, gelbe Label-Pille, Licht-Wipes, Kamerafahrt).

    python make_video.py --renders renders --out how_8_steps.mp4

Texte/Labels stehen unten in STEPS und können frei geändert werden.
"""
import argparse
import math
import os
import subprocess
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 1080, 1920, 30
HERE = os.path.dirname(os.path.abspath(__file__))
FONT_BLACK = os.path.join(HERE, "Inter-Black.otf")
FONT_BOLD = os.path.join(HERE, "Inter-ExtraBold.otf")
YELLOW = (247, 201, 40)
DARK = (22, 22, 24)

# (Bild, Label, Untertitel, Dauer s, Wipe-Farbe, Wipe-Richtung)
STEPS = [
    ("step_1_model.png", "model", "the real shapes", 1.7, (90, 220, 230), "v"),
    ("step_2_base_colour.png", "base colour", "one flat colour each", 1.7, (255, 70, 70), "h"),
    ("step_3_texture.png", "texture", "dirt, cracks and stains", 1.7, (255, 190, 90), "v"),
    ("step_4_shading.png", "shading", "wet, shiny or dull", 1.7, (120, 200, 255), "h"),
    ("step_5_lighting.png", "lighting", "street lamp + blue window", 2.2, (255, 200, 120), "v"),
    ("step_6_fog.png", "fog", "now you can see the light", 1.8, (220, 220, 255), "h"),
    ("step_7_rain.png", "rain", "every drop catches the lamp", 1.8, (180, 220, 255), "v"),
    ("step_8_camera.png", "camera", "lens, focus and colour grade", 1.8, (255, 160, 90), "h"),
]
HOOK = ("step_0_blockout.png", 1.4)
OUTRO = 2.2      # Endbild ohne Nummer
TRANS = 0.38     # Dauer des Licht-Wipes
HOOK_TITLE, HOOK_SUB = "How?", "8 steps"
# Sprechertext: Hook, Schritte 1–8, Outro (per --config "voice": [...] änderbar)
VOICE = [
    "Wie baut man so eine Gasse in 3D? In acht Schritten.",
    "Eins: das Modell. Nur die Formen.",
    "Zwei: Grundfarben. Jedes Teil eine Farbe.",
    "Drei: Texturen. Dreck, Risse und Flecken.",
    "Vier: Shading. Nass, glänzend oder matt.",
    "Fünf: Licht. Und jetzt geht die Laterne an.",
    "Sechs: Nebel. Jetzt sieht man das Licht.",
    "Sieben: Regen.",
    "Acht: Kamera und Farblook.",
    "Welcher Schritt war dein Favorit? Schreib's in die Kommentare.",
]


def apply_config(path):
    """Optionale JSON-Datei: {"hook_title": "...", "hook_sub": "...",
    "steps": [{"label": "...", "sub": "...", "dur": 1.7}, ... 8 Einträge]}"""
    global STEPS, HOOK_TITLE, HOOK_SUB
    import json
    cfg = json.load(open(path, encoding="utf-8"))
    HOOK_TITLE = cfg.get("hook_title", HOOK_TITLE)
    HOOK_SUB = cfg.get("hook_sub", HOOK_SUB)
    global VOICE
    VOICE = cfg.get("voice", VOICE)
    new = []
    for base, over in zip(STEPS, cfg.get("steps", []) + [{}] * 8):
        img, label, sub, dur, col, dr = base
        new.append((img, over.get("label", label), over.get("sub", sub), over.get("dur", dur),
                    tuple(over.get("color", col)), over.get("dir", dr)))
    STEPS = new


# ------------------------------------------------------------------ grade ---
def grade(img):
    """Schritt 8: Bloom, Teal/Orange, Vignette, Korn."""
    a = np.asarray(img).astype(np.float32) / 255.0
    lum = a.mean(axis=2, keepdims=True)
    hi = np.clip((a - 0.72) * 2.5, 0, 1)
    hi_img = Image.fromarray((hi * 255).astype(np.uint8))
    bloom = np.asarray(hi_img.filter(ImageFilter.GaussianBlur(28))).astype(np.float32) / 255.0
    bloom2 = np.asarray(hi_img.filter(ImageFilter.GaussianBlur(90))).astype(np.float32) / 255.0
    a = a + bloom * 0.18 + bloom2 * 0.15
    shadows = np.clip(1 - lum * 2.2, 0, 1)
    highs = np.clip(lum * 1.6 - 0.4, 0, 1)
    a += shadows * np.array([-0.012, 0.01, 0.03]) + highs * np.array([0.05, 0.015, -0.035])
    a = np.clip(a, 0, 1)
    a = a * a * (3 - 2 * a) * 0.35 + a * 0.65  # sanfte S-Kurve
    yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
    d = np.sqrt(((xx - a.shape[1] / 2) / (a.shape[1] * 0.75)) ** 2 + ((yy - a.shape[0] * 0.45) / (a.shape[0] * 0.7)) ** 2)
    a *= np.clip(1.15 - d * 0.75, 0.45, 1)[..., None]
    rng = np.random.default_rng(3)
    a += rng.normal(0, 0.012, a.shape[:2])[..., None]
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


# ------------------------------------------------------------------- text ---
def font(path, size):
    return ImageFont.truetype(path, size)


def draw_text_center(d, xy, text, f, fill, stroke=0, stroke_fill=DARK):
    d.text(xy, text, font=f, fill=fill, anchor="mm", stroke_width=stroke, stroke_fill=stroke_fill)


def ease_out_back(t):
    c1, c3 = 1.70158, 2.70158
    t = min(max(t, 0), 1)
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


def overlay_layer(step_idx, t_in_step, done_segments, label, sub, alpha_number=1.0):
    """Gibt eine RGBA-Ebene mit allen UI-Elementen zurück."""
    lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    # Fortschrittsbalken (8 Segmente)
    n, seg_w, gap, bh = 8, 74, 12, 13
    total = n * seg_w + (n - 1) * gap
    x0, y0 = (W - total) // 2, 215
    for i in range(n):
        x = x0 + i * (seg_w + gap)
        if i < done_segments - 1:
            fill = YELLOW + (255,)
        elif i == done_segments - 1:
            k = min(t_in_step / 0.25, 1)  # Segment füllt sich
            d.rounded_rectangle((x, y0, x + seg_w, y0 + bh), bh // 2, fill=(255, 255, 255, 90))
            d.rounded_rectangle((x, y0, x + max(int(seg_w * k), bh), y0 + bh), bh // 2, fill=YELLOW + (255,))
            continue
        else:
            fill = (255, 255, 255, 90)
        d.rounded_rectangle((x, y0, x + seg_w, y0 + bh), bh // 2, fill=fill)
    if step_idx is None:
        return lay

    # große Nummer mit Pop-Animation
    s = ease_out_back(t_in_step / 0.35)
    if s > 0.02 and alpha_number > 0:
        size = max(int(170 * s), 8)
        num = Image.new("RGBA", (420, 420), (0, 0, 0, 0))
        nd = ImageDraw.Draw(num)
        draw_text_center(nd, (210, 210), str(step_idx), font(FONT_BLACK, size), YELLOW + (int(255 * alpha_number),),
                         stroke=max(int(9 * s), 1), stroke_fill=DARK + (int(255 * alpha_number),))
        lay.alpha_composite(num, (W // 2 - 210, 360 - 210))

    # gelbe Pille + Untertitel
    tp = min(max((t_in_step - 0.12) / 0.3, 0), 1)
    if tp > 0:
        sc = 0.85 + 0.15 * ease_out_back(tp)
        f = font(FONT_BLACK, int(76 * sc))
        tw = d.textlength(label, font=f)
        pw, ph = tw + 70 * sc, 112 * sc
        cx, cy = W // 2, 1145
        a = int(255 * tp)
        d.rounded_rectangle((cx - pw / 2, cy - ph / 2, cx + pw / 2, cy + ph / 2), ph / 2, fill=YELLOW + (a,))
        draw_text_center(d, (cx, cy - 4 * sc), label, f, DARK + (a,))
    ts = min(max((t_in_step - 0.3) / 0.3, 0), 1)
    if ts > 0 and sub:
        a = int(255 * ts)
        draw_text_center(d, (W // 2, 1262 + int(12 * (1 - ts))), sub, font(FONT_BOLD, 46), (255, 255, 255, a),
                         stroke=5, stroke_fill=(10, 10, 12, int(200 * ts)))
    return lay


def hook_layer(t):
    lay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    s = ease_out_back(t / 0.4)
    if s > 0.02:
        draw_text_center(d, (W // 2, 520), HOOK_TITLE, font(FONT_BLACK, max(int(190 * s), 8)), YELLOW,
                         stroke=max(int(11 * s), 1))
    s2 = ease_out_back((t - 0.2) / 0.4)
    if s2 > 0.02:
        draw_text_center(d, (W // 2, 680), HOOK_SUB, font(FONT_BLACK, max(int(110 * s2), 8)), (255, 255, 255),
                         stroke=max(int(9 * s2), 1))
    return lay


# ----------------------------------------------------------------- camera ---
def ken_burns(img, t_global, total):
    z = 1.0 + 0.12 * (t_global / total)
    cw, ch = W / z, H / z
    cx, cy = W / 2, H * 0.47
    box = (cx - cw / 2, cy - ch / 2, cx + cw / 2, cy + ch / 2)
    return img.transform((W, H), Image.EXTENT, box, Image.BICUBIC)


def wipe(a, b, k, color, direction):
    """Licht-Linie fährt über das Bild und deckt das neue auf."""
    k = k * k * (3 - 2 * k)
    A = np.asarray(a).astype(np.float32)
    B = np.asarray(b).astype(np.float32)
    if direction == "v":  # vertikale Linie von links nach rechts
        pos = k * (W + 200) - 100
        coord = np.arange(W)[None, :]
        mask = (coord < pos).astype(np.float32)[..., None]
        dist = np.abs(coord - pos)[..., None]
    else:  # horizontale Linie von unten nach oben
        pos = H + 100 - k * (H + 200)
        coord = np.arange(H)[:, None]
        mask = (coord > pos).astype(np.float32)[..., None]
        dist = np.abs(coord - pos)[..., None]
    out = A * (1 - mask) + B * mask
    glow = np.exp(-(dist / 9.0) ** 2) * 1.0 + np.exp(-(dist / 60.0) ** 2) * 0.35
    out = out + glow * np.array(color, dtype=np.float32)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


# ------------------------------------------------------------------ audio ---
def make_audio(path, total, cuts, voice=None, starts=None):
    sr = 22050
    n = int(total * sr)
    rng = np.random.default_rng(1)
    t = np.arange(n) / sr
    out = np.zeros(n, dtype=np.float32)
    for c in cuts:  # Whoosh: gefiltertes Rauschen mit Hüllkurve
        L = int(0.45 * sr)
        s0 = int(max(c - 0.08, 0) * sr)
        if s0 + L > n:
            L = n - s0
        nz = rng.normal(0, 1, L).astype(np.float32)
        nz = np.convolve(nz, np.ones(24) / 24, mode="same")
        env = np.sin(np.linspace(0, math.pi, L)) ** 2
        out[s0:s0 + L] += nz * env * 0.5
        # kleiner "Tick"
        tl = int(0.06 * sr)
        tt = np.arange(tl) / sr
        out[s0 + int(0.1 * sr):s0 + int(0.1 * sr) + tl] += np.sin(2 * math.pi * 1400 * tt) * np.exp(-tt * 60) * 0.25
    out /= max(np.abs(out).max(), 1e-6) / 0.6
    if voice:
        out *= 0.25  # Effekte leiser unter der Stimme
        for wav, st in zip(voice, starts):
            with wave.open(wav) as w:
                v = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32767
                if w.getframerate() != sr:
                    v = np.interp(np.arange(0, len(v), w.getframerate() / sr), np.arange(len(v)), v)
            s0 = int(st * sr)
            v = v[:max(n - s0, 0)]
            out[s0:s0 + len(v)] += v * 0.95
        out = np.clip(out, -1, 1)
    pcm = (out * 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())


# ------------------------------------------------------------------- main ---
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--renders", default=os.path.join(HERE, "renders"))
    ap.add_argument("--out", default=os.path.join(HERE, "how_8_steps.mp4"))
    ap.add_argument("--no-audio", action="store_true")
    ap.add_argument("--config", help="JSON mit eigenen Texten (siehe apply_config)")
    ap.add_argument("--no-voice", action="store_true", help="ohne Sprecherstimme")
    ap.add_argument("--wipe", action="store_true", help="Licht-Wischübergänge statt harter Schnitte")
    args = ap.parse_args()
    if args.config:
        apply_config(args.config)

    def load(name):
        im = Image.open(os.path.join(args.renders, name)).convert("RGB")
        return im.resize((W, H), Image.LANCZOS) if im.size != (W, H) else im

    hook_img = load(HOOK[0])
    imgs = [load(s[0]) for s in STEPS]
    imgs[-1] = grade(imgs[-1])

    segs = [("hook", HOOK[1])] + [(i, s[3]) for i, s in enumerate(STEPS)] + [("outro", OUTRO)]
    voice = None
    if not args.no_voice and not args.no_audio:
        import sys
        import tempfile
        sys.path.insert(0, os.path.join(HERE, "..", "tools"))
        from tts import speak
        tmpd = tempfile.mkdtemp()
        voice = []
        for k, txt in enumerate(VOICE[:len(segs)]):
            wav = os.path.join(tmpd, f"v{k}.wav")
            dur, _ = speak(txt, wav)
            voice.append(wav)
            segs[k] = (segs[k][0], max(segs[k][1], dur + 0.15))
    total = sum(d for _, d in segs)
    nframes = int(round(total * FPS))

    tmp_audio = args.out + ".wav"
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
           "-i", "-"]
    cuts, acc = [], 0.0
    for kind, d in segs:
        if isinstance(kind, int):
            cuts.append(acc)
        acc += d
    if not args.no_audio:
        make_audio(tmp_audio, total, cuts, voice, [sum(d for _, d in segs[:k]) for k in range(len(segs))])
        cmd += ["-i", tmp_audio, "-c:a", "aac", "-b:a", "160k", "-shortest"]
    cmd += ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            args.out]
    ff = subprocess.Popen(cmd, stdin=subprocess.PIPE)

    for fi in range(nframes):
        tg = fi / FPS
        acc = 0.0
        for si, (kind, d) in enumerate(segs):
            if tg < acc + d or si == len(segs) - 1:
                break
            acc += d
        tl = tg - acc
        if kind == "hook":
            frame = ken_burns(hook_img, tg, total)
            frame = frame.convert("RGBA")
            frame.alpha_composite(hook_layer(tl))
        elif kind == "outro":
            frame = ken_burns(imgs[-1], tg, total).convert("RGBA")
            frame.alpha_composite(overlay_layer(None, 1.0, 8, "", ""))
        else:
            i = kind
            cur = ken_burns(imgs[i], tg, total)
            prev = ken_burns(hook_img if i == 0 else imgs[i - 1], tg, total)
            if args.wipe and tl < TRANS:
                cur = wipe(prev, cur, tl / TRANS, STEPS[i][4], STEPS[i][5])
            frame = cur.convert("RGBA")
            label, sub = STEPS[i][1], STEPS[i][2]
            # Text blendet am Ende des Schritts kurz aus
            fade = min(max((d - tl) / 0.15, 0), 1)
            lay = overlay_layer(i + 1, tl, i + 1, label, sub, alpha_number=fade)
            if fade < 1:
                arr = np.asarray(lay).copy()
                arr[..., 3] = (arr[..., 3] * fade).astype(np.uint8)
                # Balken bleibt sichtbar
                bar = overlay_layer(None, 1.0, i + 1, "", "")
                lay = Image.alpha_composite(Image.fromarray(arr), bar)
            frame.alpha_composite(lay)
        ff.stdin.write(frame.convert("RGB").tobytes())
    ff.stdin.close()
    ff.wait()
    if os.path.exists(tmp_audio):
        os.remove(tmp_audio)
    print("fertig:", args.out, f"({total:.1f}s)")


if __name__ == "__main__":
    main()
