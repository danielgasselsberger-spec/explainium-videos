"""Write out/<id>/upload.txt: title, description and tags from film.json's "upload" block (for YouTube Shorts,
TikTok and Reels), plus a thumbnail frame picked from the hook scene.

    python scripts/upload.py <id>
"""
import json
import subprocess
import sys
from pathlib import Path

fid = sys.argv[1] if len(sys.argv) > 1 else sys.exit(__doc__)
root = Path(__file__).resolve().parent.parent
spec = json.loads((root / "films" / fid / "film.json").read_text(encoding="utf-8"))
up = spec.get("upload") or {}
title = up.get("title") or spec["title"]
desc = up.get("description") or f"In this world, {spec['rule']}..."
tags = up.get("tags") or ["in this world", "shorts", "animation", "story"]
out = root / "out" / fid
out.mkdir(parents=True, exist_ok=True)
text = f"TITLE\n{title}\n\nDESCRIPTION\n{desc}\n\nTAGS\n{', '.join(tags)}\n\nHASHTAGS\n" + " ".join("#" + t.replace(" ", "") for t in tags[:5]) + "\n"
(out / "upload.txt").write_text(text, encoding="utf-8")
final = out / f"{fid}_final.mp4"
if final.exists():
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "1.2", "-i", str(final), "-frames:v", "1", "-q:v", "2", str(out / "thumb.jpg")], check=False)
print(text)
print(f"-> {out / 'upload.txt'}")
