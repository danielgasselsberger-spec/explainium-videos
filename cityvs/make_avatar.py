"""
Profilbild: freigestellter Junge (shot_avatar.png aus build_city.py --only avatar)
vor geteiltem Hintergrund Rot (Ronaldo) / Blau (Messi).

    python make_avatar.py renders/shot_avatar.png ../videos3d/profilbild.png
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

S = 1080
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "..", "steps3d", "Inter-Black.otf")
RED, BLUE = np.array([215, 32, 40]), np.array([45, 130, 235])


def main(src, out):
    # Hintergrund: diagonal geteilt, zur Mitte heller
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    left = (xx + (yy - S / 2) * 0.18) < S / 2
    bg = np.where(left[..., None], RED, BLUE).astype(np.float32)
    r = np.sqrt((xx - S / 2) ** 2 + (yy - S / 2) ** 2) / (S / 2)
    bg *= np.clip(1.25 - 0.45 * r, 0.6, 1.25)[..., None]
    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8)).convert("RGBA")

    nums = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(nums)
    f = ImageFont.truetype(FONT, 330)
    d.text((S * 0.2, S * 0.36), "7", font=f, fill=(255, 255, 255, 60), anchor="mm")
    d.text((S * 0.8, S * 0.36), "10", font=f, fill=(255, 255, 255, 60), anchor="mm")
    img = Image.alpha_composite(img, nums)
    # weiße Trennlinie
    line = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ld = ImageDraw.Draw(line)
    ld.line([(S / 2 + S / 2 * 0.18, 0), (S / 2 - S / 2 * 0.18, S)], fill=(255, 255, 255, 230), width=14)
    img = Image.alpha_composite(img, line)

    boy = Image.open(src).convert("RGBA")
    boy = boy.crop(boy.getchannel("A").getbbox())
    boy = boy.crop((0, 0, boy.width, int(boy.height * 0.66)))  # Kopf + Oberkörper, ohne Ball/Beine
    boy = boy.crop(boy.getchannel("A").getbbox())
    scale = 920 / boy.height
    boy = boy.resize((int(boy.width * scale), int(boy.height * scale)), Image.LANCZOS)
    x, y = (S - boy.width) // 2, S - boy.height + 30
    # weißer Sticker-Rand + Schatten
    a = boy.getchannel("A")
    rim = a.filter(ImageFilter.MaxFilter(25))
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    shadow.paste(Image.new("RGBA", boy.size, (0, 0, 0, 140)), (x + 12, y + 18), rim)
    img = Image.alpha_composite(img, shadow.filter(ImageFilter.GaussianBlur(14)))
    layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    layer.paste(Image.new("RGBA", boy.size, (255, 255, 255, 255)), (x, y), rim)
    layer.paste(boy, (x, y), boy)
    img = Image.alpha_composite(img, layer)
    img.convert("RGB").save(out)
    print("fertig:", out)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
