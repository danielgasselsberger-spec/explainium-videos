#!/usr/bin/env bash
# One command from film.json to the finished video:
#   bash scripts/make.sh <id> [--size 720x1280] [--gl swangle]
# voice -> picture -> sound + upload text. Output: out/<id>/<id>_final.mp4 and out/<id>/upload.txt
set -euo pipefail
cd "$(dirname "$0")/.."
ID="${1:?usage: bash scripts/make.sh <id> [render options]}"; shift || true
PY="${PY:-../.venv/bin/python}"
[ -x "$PY" ] || PY="../.venv/Scripts/python.exe"
"$PY" -I scripts/voice.py "$ID" --keep
node scripts/render.mjs --id "$ID" --name draft "$@"
"$PY" -I scripts/sound.py "$ID"
"$PY" -I scripts/upload.py "$ID"
