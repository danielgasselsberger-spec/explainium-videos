# Build Folge 1
1. `pip install edge-tts faster-whisper`
2. `python3 tts.py <out_dir>` → `voice.wav` + `timing.json` (Stimme Andrew Multilingual, Wortzeiten per Whisper)
3. `node render.js <out_dir>/timing.json <out_dir>/voice.wav ../folge01.mp4` (Playwright + ffmpeg, 1080×1920, 30 fps)
   Vorschau: `node render.js timing.json x prev/p --preview 2,5,8`
