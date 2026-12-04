---
name: mach
description: Erstellt aus einer Videoidee ein fertiges 9:16-Reel im Stil "How? 8 steps": eine 3D-Szene (Blender/bpy) entsteht Schritt für Schritt (model, base colour, texture, shading, lighting, fog, rain, camera) mit Fortschrittsbalken, großer Nummer, gelber Label-Pille und Licht-Wipes. Aufruf mit /mach <Idee>, z. B. "/mach eine Stadt bei Nacht".
---

# /mach – 3D-Breakdown-Reel aus einer Idee

Der Nutzer schreibt `/mach <Idee>` (meist auf Deutsch). Du baust daraus **eine eigene 3D-Szene**,
renderst die 9 Bilder (Hook + 8 Schritte) und setzt daraus das Reel zusammen.
Antworte dem Nutzer auf Deutsch, kurz und einfach.

Alles liegt in `steps3d/` dieses Repos:
- `steps3d/build_scene.py`: Szene + Materialien + Licht, rendert `step_0_blockout.png` … `step_8_camera.png`.
  Ohne `--scene` ist das die Beispiel-Gasse (Referenz für Stil und Qualität).
- `steps3d/make_video.py`: baut das MP4 (1080×1920, 30 fps) aus den Bildern. Texte über `--config`.
- `steps3d/scenes/`: eine Datei pro Videoidee.

## Ablauf

1. **Idee in eine Szene übersetzen** (nicht nachfragen, außer die Idee ist völlig unklar):
   - Bildaufbau wie im Original: Kamera auf Augenhöhe, eine Zentralperspektive mit Tiefe
     (Gasse, Straße, Gang, Brücke, Zimmer …), links/rechts Wände/Objekte als Rahmen,
     hinten ein Blickziel, **eine Hauptlichtquelle** (Lampe, Laterne, Fenster, Feuer, Neon),
     die ab Schritt 5 die Nacht dominiert und im Nebel (6) sichtbar wird.
   - Hook-Zeile (1. Bild) und 8 Untertitel passend zur Szene festlegen.
   - Englische Labels wie im Original lassen (model, base colour, texture, shading, lighting, fog,
     rain, camera). Schritt 7 darf statt rain auch etwas anderes sein (snow, sparks, dust, embers),
     das baust du dann in `build_rain()` nach (z. B. andere Form/Farbe/Emission der Partikel).

2. **Umgebung vorbereiten** (einmal pro Sitzung):
   ```bash
   S=<scratchpad>; python3 -m venv $S/bvenv && $S/bvenv/bin/pip install -q bpy
   ```
   (bpy ≈ 430 MB, passt zu Python 3.13. Prüfen mit `$S/bvenv/bin/python -c "import bpy"`.)

3. **Szenen-Datei schreiben**: `steps3d/scenes/<kurzer_name>.py`. Sie wird im Namensraum von
   `build_scene.py` ausgeführt; du **überschreibst Funktionen/Variablen**:
   - `def build_geometry():` alle Objekte mit den Helfern
     `box(name, x0,x1, y0,y1, z0,z1, role, loc=, rot=)`, `cyl(name, cx, cy, z0, z1, r0, r1, role, axis="Z"|"X")`,
     `blob(name, center, r, role)`, `wire(name, p0, p1, sag)`. Koordinaten in Metern, Blick entlang **+Y**,
     Boden z=0. Kamera steht standardmäßig bei (0.15, −2.6, 1.6).
   - `FLAT[...]`: Grundfarbe je Rolle (für neue Rollen Eintrag hinzufügen). Eingebaute Rollen mit Spezial-Textur:
     `brick_l`, `brick_r`, `building` (Ziegel), `ground` (Asphalt, Risse, Pfützen). Alle anderen Rollen bekommen
     Farbe + Schmutz-Noise; Glanz/Metall über das `props`-Dict in `textured_mat()` (unbekannt = matt).
     Leuchtende Rollen ab Schritt 5: `bulb`, `glass_lit`, `glass_blue`; weitere in `materials_for()` ergänzen,
     indem du `materials_for` in der Szene wrappst.
   - `def setup_lights(stage):` Tag (stage ≤ 4: Sonne) und Nacht (≥ 5: deine Hauptlichtquelle als SPOT/POINT/AREA
     mit `add_light(...)`). Vorlage: Original in `build_scene.py`.
   - `def setup_camera(stage, w, h):` nur wenn nötig (Fokus `dof.focus_distance` auf die Hauptlichtquelle).
   - `RAIN_BOUNDS`, `FOG_BOUNDS` = (x0, x1, y0, y1, z0, z1), `FOG_DENSITY` (0.03–0.06).
   - `def build_grid():` / `def build_blockout():` überschreiben, wenn die Szene nicht gassenförmig ist
     (Raster liegt sonst bei x = ±2, Blockout-Extras an den Gassenwänden).

4. **Schnelltest** (≈ 1 min), Bilder ansehen und korrigieren, bis es gut aussieht:
   ```bash
   cd steps3d && $S/bvenv/bin/python build_scene.py --scene scenes/<name>.py --out $S/test_<name> --scale 30 --samples 16
   ffmpeg -v error -y -pattern_type glob -i "$S/test_<name>/step_*.png" -vf "scale=240:-1,tile=9x1" $S/sheet.jpg
   ```
   Achte auf: Lichtquelle sichtbar und im Bild oben/mittig, Nacht nicht zu dunkel, nichts verdeckt die Kamera,
   jeder Schritt sieht klar anders aus als der vorige.

5. **Final rendern** (≈ 10–20 min, im Hintergrund laufen lassen, dem Nutzer kurz Bescheid geben):
   ```bash
   $S/bvenv/bin/python build_scene.py --scene scenes/<name>.py --out renders_<name> --scale 100
   ```

6. **Texte** in `steps3d/scenes/<name>.json`:
   ```json
   {"hook_title": "How?", "hook_sub": "8 steps",
    "steps": [{"label": "model", "sub": "..."}, {"label": "base colour", "sub": "..."}, ... 8 Einträge]}
   ```
   Untertitel kurz (max. ~30 Zeichen), wie im Original: "the real shapes", "one flat colour each",
   "dirt, cracks and stains", "wet, shiny or dull", "<Licht> + <zweites Licht>", "now you can see the light".

7. **Video bauen**:
   ```bash
   python3 make_video.py --renders renders_<name> --config scenes/<name>.json --out ../videos3d/<name>.mp4
   ```
   Ein paar Frames prüfen (Text lesbar, Übergänge sauber).

8. **Abliefern**: Video mit `SendUserFile` schicken (display "render"), Szene + JSON + Video committen und
   auf den Arbeits-Branch pushen (Render-PNGs nicht committen). Dem Nutzer in 2–3 Sätzen sagen,
   was die Szene zeigt, und eine passende Caption für TikTok/Reels vorschlagen
   (Muster: "Wait for number 5, when the lamp turns on 💡").

## Regeln
- Eigene Szenen bauen, keine bekannten Spiele, Filme oder Marken nachbauen.
- Wenn ein Render-Schritt scheitert: Fehler lesen, Szene korrigieren, nicht aufgeben.
- Kosten: alles lokal mit Blender, keine kostenpflichtigen Generatoren, außer der Nutzer will das ausdrücklich.
