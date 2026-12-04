# „How? 8 steps“ – 3D-Gasse Schritt für Schritt

Format wie die viralen 3D-Breakdown-Reels: eine Szene entsteht in 8 Schritten,
mit Fortschrittsbalken oben, großer Nummer, gelber Label-Pille und Licht-Wischübergang.

| # | Label | Untertitel |
|---|-------|-----------|
| Hook | How? 8 steps | (bunter Blockout mit Regen) |
| 1 | model | the real shapes |
| 2 | base colour | one flat colour each |
| 3 | texture | dirt, cracks and stains |
| 4 | shading | wet, shiny or dull |
| 5 | lighting | street lamp + blue window |
| 6 | fog | now you can see the light |
| 7 | rain | every drop catches the lamp |
| 8 | camera | lens, focus and colour grade |

## So erzeugst du das Video

```bash
pip install bpy pillow numpy        # Blender als Python-Modul (passend zu Python 3.13)
python build_scene.py --out renders --scale 100     # ~10–15 min auf 4 CPU-Kernen
python make_video.py  --renders renders --out how_8_steps.mp4
```

Schneller Test: `python build_scene.py --out test --scale 30 --samples 16`
Nur einzelne Schritte neu rendern: `--only 5 6`

## Anpassen

- **Texte / Dauer / Wipe-Farbe** → Liste `STEPS` oben in `make_video.py`.
- **Szene** (Lampe, Feuertreppe, Mülltonnen, Fenster …) → `build_geometry()` in `build_scene.py`.
- **Licht** (Tag für 1–4, Nacht ab 5) → `setup_lights()` / `setup_world()`.
- **Nebel-Dichte** → `Density` in `set_fog()`.
- **Farblook Schritt 8** → `grade()` in `make_video.py`.

Ton: leichte Whoosh-/Tick-Sounds an jedem Schritt. Für TikTok/Reels am besten
zusätzlich einen Trend-Sound in der App drüberlegen. Ohne Ton: `--no-audio`.

Schrift: Inter (SIL Open Font License).
