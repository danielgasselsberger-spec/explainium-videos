"""
Ronaldo City vs. Messi City – 3D-Szene (Blender/bpy).

    python build_city.py --out renders --ronaldo 0 --messi 0 --scale 100

--ronaldo / --messi = Anzahl Einwohner (kleine Figuren) je Stadt -> für spätere Folgen.
Rendert die Kamera-Einstellungen in SHOTS als PNG.
"""
import argparse
import math
import os
import random
import sys

import bpy

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "steps3d"))
import build_scene as K  # Helfer: box, cyl, blob, Materialien, Lichter  # noqa: E402

rng = random.Random(11)

# Farben
R_RED, R_GREEN = (0.75, 0.04, 0.05), (0.02, 0.35, 0.12)
M_BLUE, M_WHITE = (0.18, 0.5, 0.95), (0.92, 0.93, 0.95)
MATS = {}


def mat(key, col, rough=0.7, metal=0.0, emit=0.0):
    if key not in MATS:
        m = K.make_flat_mat(key, col, rough, metal)
        if emit:
            b = K.bsdf_of(m)
            b.inputs["Emission Color"].default_value = (*col, 1)
            b.inputs["Emission Strength"].default_value = emit
        MATS[key] = m
    return MATS[key]


def windows_mat(key, wall, glass):
    """Fassade mit Fensterraster (Brick-Textur-Trick)."""
    if key in MATS:
        return MATS[key]
    m = K.new_mat(key)
    nt = K.NT(m)
    b = K.bsdf_of(m)
    tc = nt.new("ShaderNodeTexCoord")
    sep = nt.new("ShaderNodeSeparateXYZ")
    nt.link(tc.outputs["Object"], sep.inputs[0])
    comb = nt.new("ShaderNodeCombineXYZ")
    nt.link(nt.math("ADD", sep.outputs["X"], sep.outputs["Y"]), comb.inputs[0])
    nt.link(sep.outputs["Z"], comb.inputs[1])
    br = nt.new("ShaderNodeTexBrick")
    nt.link(comb.outputs[0], br.inputs["Vector"])
    br.offset = 0.0
    br.inputs["Color1"].default_value = (*glass, 1)
    br.inputs["Color2"].default_value = tuple(c * 0.8 for c in glass) + (1,)
    br.inputs["Mortar"].default_value = (*wall, 1)
    br.inputs["Scale"].default_value = 0.55
    br.inputs["Mortar Size"].default_value = 0.1
    br.inputs["Brick Width"].default_value = 0.6
    br.inputs["Row Height"].default_value = 0.55
    nt.link(br.outputs["Color"], b.inputs["Base Color"])
    rough = nt.ramp(br.outputs["Fac"], [(0.0, (0.15, 0.15, 0.15)), (0.5, (0.8, 0.8, 0.8))])
    nt.link(rough, b.inputs["Roughness"])
    MATS[key] = m
    return m


def put(ob, m):
    ob.data.materials.clear()
    ob.data.materials.append(m)
    return ob


def bx(name, x0, x1, y0, y1, z0, z1, m, **kw):
    return put(K.box(name, x0, x1, y0, y1, z0, z1, "city", **kw), m)


def text(name, body, loc, size, m, rot=(math.radians(90), 0, 0), extrude=0.08):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.size = size
    cu.extrude = extrude
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    ob = bpy.data.objects.new(name, cu)
    ob.location = loc
    ob.rotation_euler = rot
    K.link(ob)
    ob.data.materials.append(m)
    return ob


# ------------------------------------------------------------------ figur ---
def person(name, x, y, scale, shirt, pants, skin=(0.8, 0.55, 0.4), hair=(0.12, 0.07, 0.03), face_rot=0.0,
           ball=False, number=None):
    """Klötzchen-Figur (Junge / Einwohner). Steht bei (x, y), schaut Richtung -Y."""
    s = scale
    parts = []
    def b(n, x0, x1, y0, y1, z0, z1, m):
        parts.append(bx(f"{name}_{n}", x + x0 * s, x + x1 * s, y + y0 * s, y + y1 * s, z0 * s, z1 * s, m))
    ms, mp, mk, mh = mat(f"shirt{shirt}", shirt, 0.8), mat(f"pants{pants}", pants, 0.85), mat("skin", skin, 0.6), \
        mat(f"hair{hair}", hair, 0.9)
    shoe = mat("shoe", (0.95, 0.95, 0.95), 0.5)
    b("shoeL", -0.22, -0.04, -0.12, 0.1, 0.0, 0.1, shoe)
    b("shoeR", 0.04, 0.22, -0.12, 0.1, 0.0, 0.1, shoe)
    b("legL", -0.2, -0.04, -0.07, 0.07, 0.1, 0.62, mp)
    b("legR", 0.04, 0.2, -0.07, 0.07, 0.1, 0.62, mp)
    b("body", -0.24, 0.24, -0.1, 0.1, 0.6, 1.08, ms)
    b("armL", -0.36, -0.24, -0.07, 0.07, 0.62, 1.06, ms)
    b("armR", 0.24, 0.36, -0.07, 0.07, 0.62, 1.06, ms)
    b("handL", -0.355, -0.245, -0.06, 0.06, 0.52, 0.62, mk)
    b("handR", 0.245, 0.355, -0.06, 0.06, 0.52, 0.62, mk)
    b("head", -0.17, 0.17, -0.15, 0.15, 1.1, 1.46, mk)
    b("hair", -0.18, 0.18, -0.16, 0.17, 1.4, 1.52, mh)
    b("hairback", -0.18, 0.18, 0.08, 0.17, 1.2, 1.5, mh)
    eye = mat("eye", (0.02, 0.02, 0.03), 0.3)
    b("eyeL", -0.1, -0.05, -0.155, -0.15, 1.28, 1.34, eye)
    b("eyeR", 0.05, 0.1, -0.155, -0.15, 1.28, 1.34, eye)
    b("mouth", -0.05, 0.05, -0.155, -0.15, 1.18, 1.2, mat("mouth", (0.4, 0.1, 0.08), 0.5))
    if number:
        t = text(f"{name}_num", number, (x, y - 0.105 * s, 0.86 * s), 0.22 * s, mat("numwhite", (1, 1, 1), 0.6),
                 extrude=0.005)
    if ball:
        bo = K.blob(f"{name}_ball", (x + 0.42 * s, y - 0.25 * s, 0.11 * s), 0.11 * s, "city", squash=1.0, lumpy=0.0)
        put(bo, mat("ball", (0.95, 0.95, 0.95), 0.4))
    return parts


# ---------------------------------------------------------------- stadt ----
def building(name, x0, x1, y0, y1, h, wall, glass, roof):
    put(K.box(name, x0, x1, y0, y1, 0, h, "city"), windows_mat(f"win_{wall}_{glass}", wall, glass))
    bx(f"{name}_roof", x0 - 0.15, x1 + 0.15, y0 - 0.15, y1 + 0.15, h, h + 0.25, mat(f"roof{roof}", roof, 0.8))
    if rng.random() < 0.5:  # Dachaufbau
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        bx(f"{name}_ac", cx - 0.6, cx + 0.6, cy - 0.5, cy + 0.5, h + 0.25, h + 0.9, mat("roofbox", (0.6, 0.6, 0.6)))


def flag(name, x, y, colors, number, h=6.0, txtcol=(1, 1, 1)):
    K.cyl(f"{name}_pole", x, y, 0, h, 0.06, 0.05, "city", seg=10)
    put(OBJ(), mat("pole", (0.8, 0.8, 0.82), 0.3, 1.0))
    w, fh = 2.2, 1.4
    n = len(colors)
    for i, c in enumerate(colors):  # vertikale Streifen
        x0 = x + 0.06 + w * i / n
        bx(f"{name}_f{i}", x0, x0 + w / n, y - 0.02, y + 0.02, h - fh, h, mat(f"flag{c}", c, 0.9))
    text(f"{name}_n", number, (x + 0.06 + w / 2, y - 0.03, h - fh / 2), 0.9, mat(f"t{txtcol}", txtcol, 0.6),
         extrude=0.01)


def OBJ():
    return K.OBJECTS[-1][0]


def tree(name, x, y, s=1.0):
    K.cyl(f"{name}_t", x, y, 0, 1.2 * s, 0.12 * s, 0.1 * s, "city", seg=8)
    put(OBJ(), mat("trunk", (0.3, 0.18, 0.08)))
    K.cyl(f"{name}_c", x, y, 1.0 * s, 3.2 * s, 0.9 * s, 0.05, "city", seg=10)
    put(OBJ(), mat("leaf", (0.12, 0.42, 0.12), 0.8))


def lamp(name, x, y, side):
    K.cyl(f"{name}_p", x, y, 0, 4.2, 0.06, 0.05, "city", seg=8)
    put(OBJ(), mat("lamppole", (0.15, 0.15, 0.17), 0.4, 1.0))
    bx(f"{name}_h", x - 0.35 * side, x + 0.05 * side if side > 0 else x, y - 0.12, y + 0.12, 4.1, 4.25,
       mat("lamppole", (0.15, 0.15, 0.17)))


def city(side, wall_cols, glass, roof, flag_cols, number, title, title_col, residents, shirt, pants, sign_bg):
    sx = side  # -1 links (Ronaldo), +1 rechts (Messi)
    # Häuserblöcke
    for row in range(7):
        y0 = 4 + row * 9
        for col in range(3):
            xa = 6.5 + col * 9
            w = rng.uniform(5, 7.5); d = rng.uniform(5, 7.5)
            h = rng.uniform(5, 9) + row * 1.6 + col * 2.5
            x0, x1 = (xa, xa + w) if sx > 0 else (-xa - w, -xa)
            building(f"b{sx}_{row}_{col}", x0, x1, y0, y0 + d, h, rng.choice(wall_cols), glass, roof)
    # Ein Wahrzeichen-Turm
    tx = 14 * sx
    building(f"tower{sx}", tx - 3, tx + 3, 70, 76, 34, wall_cols[0], glass, roof)
    # Gehweg + Bäume + Laternen + Flaggen an der Straße
    bx(f"walk{sx}", min(4.0 * sx, 6.4 * sx), max(4.0 * sx, 6.4 * sx), -20, 90, 0, 0.15, mat("walk", (0.55, 0.55, 0.55), 0.9))
    for k in range(9):
        y = 1 + k * 8
        tree(f"tr{sx}_{k}", 5.6 * sx, y + 3.5, rng.uniform(0.9, 1.2))
        flag(f"fl{sx}_{k}", 4.6 * sx - (2.4 if sx > 0 else 0) * 0, y, flag_cols, number)
    # Stadt-Schild an der Einfahrt (zur Kamera gedreht)
    sxc = 7.6 * sx
    bx(f"signpost{sx}a", sxc - 2.6, sxc - 2.4, 1.2, 1.4, 0, 5.2, mat("pole", (0.8, 0.8, 0.82)))
    bx(f"signpost{sx}b", sxc + 2.4, sxc + 2.6, 1.2, 1.4, 0, 5.2, mat("pole", (0.8, 0.8, 0.82)))
    bx(f"signbg{sx}", sxc - 3.0, sxc + 3.0, 1.1, 1.25, 3.6, 5.4, mat(f"signbg{sign_bg}", sign_bg, 0.6))
    text(f"sign{sx}", title, (sxc, 1.07, 4.5), 0.95, mat(f"title{title_col}", title_col, 0.4, emit=0.3))
    # großes Dach-Schild, im Weitwinkel lesbar
    gx = 11.0 * sx
    bx(f"bigsign_bg{sx}", gx - 6.2, gx + 6.2, 14.0, 14.3, 9.0, 12.4, mat(f"signbg{sign_bg}", sign_bg, 0.6))
    for px in (gx - 5, gx + 5):
        bx(f"bigsign_leg{sx}_{px}", px - 0.15, px + 0.15, 14.1, 14.3, 0, 9.0, mat("pole", (0.8, 0.8, 0.82)))
    text(f"bigsign{sx}", title, (gx, 13.95, 10.7), 1.75, mat("title_white", (1, 1, 1), 0.4, emit=0.6))
    # Einwohner
    # Einwohner (eigener Zufall, damit die Häuser bei jeder Anzahl gleich bleiben)
    if residents > 0:
        rr = random.Random(100 + sx)
        spread = min(8 + residents * 0.35, 60)
        spots = []
        for i in range(residents):
            x = sx * (rr.uniform(0.6, 3.6) if rr.random() < 0.7 else rr.uniform(4.3, 6.2))
            y = rr.uniform(2.5, 2.5 + spread)
            spots.append((x, y, rr.uniform(-0.5, 0.5), rr.uniform(0.9, 1.0)))
        pants = (0.95, 0.95, 0.95) if sx < 0 else (0.1, 0.12, 0.2)
        new = min(NEW.get(sx, 0), residents)
        old_spots, new_spots = spots[:residents - new], spots[residents - new:]
        if old_spots:
            crowd(f"res{sx}", old_spots, shirt, pants=pants)
        if new_spots:
            crowd(f"res{sx}_new", new_spots, shirt, pants=pants)


GROUPS = {"full": []}  # Objekte, die nur in bestimmten Shots sichtbar sind


def crowd(name, spots, shirt, pants=(0.1, 0.1, 0.12), skins=((0.85, 0.6, 0.45), (0.6, 0.4, 0.28), (0.95, 0.75, 0.6)),
          hairs=((0.12, 0.07, 0.03), (0.05, 0.04, 0.03), (0.5, 0.35, 0.15))):
    """Viele Klötzchen-Figuren als EIN Mesh. spots = [(x, y, winkel, scale), ...]; winkel 0 = Blick nach -Y."""
    verts, faces, mids = [], [], []
    parts = [  # (x0,x1,y0,y1,z0,z1, slot)
        (-0.2, -0.04, -0.07, 0.07, 0.0, 0.62, 2), (0.04, 0.2, -0.07, 0.07, 0.0, 0.62, 2),
        (-0.24, 0.24, -0.1, 0.1, 0.6, 1.08, 0), (-0.36, -0.24, -0.07, 0.07, 0.6, 1.06, 0),
        (0.24, 0.36, -0.07, 0.07, 0.6, 1.06, 0), (-0.17, 0.17, -0.15, 0.15, 1.1, 1.46, 1),
        (-0.18, 0.18, -0.16, 0.17, 1.4, 1.52, 3), (-0.1, -0.05, -0.16, -0.15, 1.28, 1.34, 4),
        (0.05, 0.1, -0.16, -0.15, 1.28, 1.34, 4),
    ]
    F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    skin_ids = []
    for sp in spots:
        x, y, ang, sc = sp[:4]
        z0f = sp[4] if len(sp) > 4 else 0.0
        ca, sa = math.cos(ang), math.sin(ang)
        sk = rng.randrange(len(skins)); hr = rng.randrange(len(hairs))
        for (x0, x1, y0, y1, z0, z1, slot) in parts:
            b = len(verts)
            for (px, py, pz) in [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
                                 (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]:
                px, py, pz = px * sc, py * sc, pz * sc
                verts.append((x + px * ca - py * sa, y + px * sa + py * ca, pz + z0f))
            for f in F:
                faces.append(tuple(b + i for i in f))
                mids.append(slot if slot not in (1, 3) else (5 + sk if slot == 1 else 5 + len(skins) + hr))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for m in [mat(f"shirt{shirt}", shirt, 0.8), mat("skin", skins[0], 0.6), mat(f"pants{pants}", pants, 0.85),
              mat("hair0", hairs[0], 0.9), mat("eye", (0.02, 0.02, 0.03), 0.3)]:
        me.materials.append(m)
    for i, c in enumerate(skins):
        me.materials.append(mat(f"skin{i}", c, 0.6))
    for i, c in enumerate(hairs):
        me.materials.append(mat(f"hair{i}", c, 0.9))
    for poly, mi in zip(me.polygons, mids):
        poly.material_index = mi
    me.update()
    ob = bpy.data.objects.new(name, me)
    K.link(ob)
    return ob


MX = 400.0  # Das große Match liegt weit weg von den Städten


def build_match(n_side=1400):
    bx("m_ground", MX - 120, MX + 120, -120, 120, -0.3, -0.01, mat("grass_dark", (0.08, 0.25, 0.06), 0.9))
    # gestreifter Rasen
    for k in range(-6, 6):
        col = (0.12, 0.48, 0.12) if k % 2 else (0.09, 0.4, 0.1)
        bx(f"m_stripe{k}", MX + k * 10, MX + k * 10 + 10, -38, 38, 0, 0.02, mat(f"pitch{col}", col, 0.85))
    white = mat("paint", (0.95, 0.95, 0.9), 0.6)
    bx("m_mid", MX - 0.15, MX + 0.15, -38, 38, 0.02, 0.03, white)
    for side in (-1, 1):
        bx(f"m_side{side}", MX - 60, MX + 60, 38 * side - 0.15, 38 * side + 0.15, 0.02, 0.03, white)
        bx(f"m_end{side}", MX + 60 * side - 0.15, MX + 60 * side + 0.15, -38, 38, 0.02, 0.03, white)
        # Tore
        gx = MX + 60 * side
        for gy in (-3.7, 3.7):
            K.cyl(f"m_post{side}{gy}", gx, gy, 0, 2.44, 0.07, 0.07, "city", seg=10)
            put(OBJ(), white)
        bx(f"m_bar{side}", gx - 0.07, gx + 0.07, -3.7, 3.7, 2.37, 2.51, white)
    # Mittelkreis
    for i in range(64):
        a = 2 * math.pi * i / 64
        x, y = MX + 9.15 * math.cos(a), 9.15 * math.sin(a)
        bx(f"m_circ{i}", x - 0.15, x + 0.15, y - 0.15, y + 0.15, 0.02, 0.03, white)
    # Tribünen ringsum, halb rot / halb blau, mit Fans
    stands = []
    for i in range(80):
        a = 2 * math.pi * i / 80
        x, y = MX + 82 * math.cos(a), 58 * math.sin(a)
        col = R_RED if x < MX else M_BLUE
        for t in range(4):
            r0 = 1 + t * 0.09
            xx, yy = MX + (x - MX) * r0, y * r0
            bx(f"m_st{i}_{t}", xx - 3.6, xx + 3.6, yy - 3.6, yy + 3.6, 0, 3 + t * 3.2, mat(f"stad{col}", col, 0.6))
    # Fans auf den Tribünen
    for side, shirt in ((-1, R_RED), (1, M_BLUE)):
        spots = []
        for i in range(2600):
            a = rng.uniform(0, 2 * math.pi)
            x, y = 82 * math.cos(a), 58 * math.sin(a)
            if (x < 0) != (side < 0):
                continue
            t = rng.randrange(4)
            r0 = 1 + t * 0.09
            # Blick zur Spielfeldmitte
            ang = math.atan2(x, -y)
            spots.append((MX + x * r0, y * r0, ang, 0.9, 3 + t * 3.2))
        crowd(f"m_fans{side}", spots, shirt)
    # die zwei Fan-Armeen
    for side, shirt in ((-1, R_RED), (1, M_BLUE)):
        spots = []
        for i in range(n_side):
            col, row = i % 40, i // 40
            x = MX + side * (3.0 + row * 1.15 + rng.uniform(-0.25, 0.25))
            y = -23 + col * 1.15 + rng.uniform(-0.25, 0.25)
            spots.append((x, y, -side * math.pi / 2 + rng.uniform(-0.15, 0.15), rng.uniform(0.92, 1.05)))
        crowd(f"m_army{side}", spots, shirt, pants=(0.95, 0.95, 0.95) if side < 0 else (0.1, 0.12, 0.2))
    # Ball + Schiedsrichter (der Junge)
    bo = K.blob("m_ball", (MX, -0.6, 0.22), 0.22, "city", squash=1.0, lumpy=0.0)
    put(bo, mat("ball", (0.95, 0.95, 0.95), 0.4))
    person("m_ref", MX + 0.0, 1.2, 1.0, (0.08, 0.08, 0.08), (0.08, 0.08, 0.08))


def build_full_streets(n=420):
    """Vorschau: Städte voller Fans."""
    for side, shirt in ((-1, R_RED), (1, M_BLUE)):
        spots = []
        for i in range(n):
            x = side * rng.uniform(0.5, 6.2)
            y = rng.uniform(1.5, 60)
            spots.append((x, y, rng.uniform(-0.4, 0.4), rng.uniform(0.85, 1.0)))
        GROUPS["full"].append(crowd(f"full_{side}", spots, shirt))


def spectators(n):
    """Follower = Ticket: Zuschauer in der ersten Reihe der Südtribüne (zur Kamera arena_seats)."""
    if n <= 0:
        return
    rr = random.Random(7)
    spots = []
    rows = [(0, 3.0), (1, 6.2), (2, 9.4), (3, 12.6)]
    per_row = 40
    for i in range(n):
        row, z = rows[min(i // per_row, 3)]
        k = i % per_row
        cnt = min(n - row * per_row, per_row)
        a = -math.pi / 2 + (k - (cnt - 1) / 2) * 0.012 + rr.uniform(-0.002, 0.002)
        r0 = 1 + row * 0.09 - 0.02
        x, y = MX + 82 * r0 * math.cos(a), 58 * r0 * math.sin(a)
        spots.append((x, y, math.pi, 1.0, z))
    crowd("spec_tickets", spots, (0.98, 0.8, 0.1), pants=(0.1, 0.1, 0.12))


NEW = {-1: 0, 1: 0}          # neueste Einwohner je Stadt (marschieren in der Animation ein)
EXTRAS = {"statue_r": False, "statue_m": False, "paint": False, "paint_red": False}


def statue(side):
    """Meilenstein: goldene Rückennummer auf Sockel am Stadteingang."""
    x, y = 5.2 * side, 0.5
    num = "7" if side < 0 else "10"
    gold = mat("gold", (1.0, 0.72, 0.18), 0.22, 1.0)
    stone = mat("stone", (0.85, 0.83, 0.78), 0.7)
    parts = [bx(f"statue{side}_base", x - 1.1, x + 1.1, y - 0.8, y + 0.8, 0, 1.2, stone)]
    t = text(f"statue{side}_num", num, (x, y, 1.2 + 1.9), 3.8, gold, extrude=0.35,
             rot=(math.radians(90), 0, math.radians(-27 * side)))
    parts.append(t)
    return parts


def border_paint(name="border_paint", x0=-0.24, x1=0.0, z=0.036, col=None, matname="paint_blue"):
    """Farbe auf der Grenzlinie (Länge animierbar über scale.y). Standard: blaue Sabotage über Rot."""
    col = col or M_BLUE
    me = bpy.data.meshes.new(name)
    v = [(x0, 0, z), (x1, 0, z), (x1, 1, z), (x0, 1, z)]
    me.from_pydata(v, [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new(name, me)
    ob.location = (0, -2.0, 0)
    ob.scale = (1, 60, 1)
    me.materials.append(mat(matname, col, 0.5))
    K.link(ob)
    return ob


def build(ronaldo, messi, n_spec=0):
    # Boden: Straße + Rasen
    bx("ground", -80, 80, -40, 200, -0.2, 0, mat("grass", (0.16, 0.38, 0.1), 0.9))
    put(K.box("road", -4, 4, -40, 200, -0.2, 0.02, "city"), mat("asphalt", (0.07, 0.07, 0.08), 0.85))
    # Grenze: durchgehende Linie, links rot, rechts blau
    bx("border_red", -0.22, 0.0, -40, 118, 0.02, 0.035, mat("paint_red", R_RED, 0.5))
    bx("border_blue", 0.0, 0.22, -40, 118, 0.02, 0.035, mat("paint_blue", M_BLUE, 0.5))
    # Grenzbogen über der Straße
    for sx, col in ((-1, R_RED), (1, M_BLUE)):
        bx(f"arch_post{sx}", 3.6 * sx - 0.25, 3.6 * sx + 0.25, 15.75, 16.25, 0, 6.5, mat("pole", (0.8, 0.8, 0.82)))
        x0, x1 = (-4.0, 0.0) if sx < 0 else (0.0, 4.0)
        bx(f"arch_banner{sx}", x0, x1, 15.8, 16.2, 5.2, 6.6, mat(f"arch{col}", col, 0.6))
    text("arch_text_l", "RONALDO", (-2.0, 15.75, 5.9), 0.75, mat("title_white", (1, 1, 1), 0.4, emit=0.6))
    text("arch_text_r", "MESSI", (2.0, 15.75, 5.9), 0.75, mat("title_white", (1, 1, 1), 0.4, emit=0.6))
    # Bodenflächen der Städte (Plätze)
    bx("plazaL", -40, -6.4, -20, 90, 0, 0.05, mat("plazaL", (0.5, 0.42, 0.38), 0.9))
    bx("plazaR", 6.4, 40, -20, 90, 0, 0.05, mat("plazaR", (0.5, 0.52, 0.56), 0.9))

    city(-1, [(0.8, 0.12, 0.1), (0.9, 0.86, 0.8), (0.65, 0.08, 0.07)], (0.15, 0.2, 0.28), (0.45, 0.12, 0.1),
         [R_GREEN, R_RED], "7", "RONALDO CITY", (1, 1, 1), ronaldo, R_RED, (0.1, 0.1, 0.12), R_RED)
    city(1, [(0.3, 0.58, 0.92), (0.92, 0.94, 0.97), (0.42, 0.68, 0.95)], (0.15, 0.22, 0.32), (0.25, 0.35, 0.5),
         [M_BLUE, M_WHITE, M_BLUE], "10", "MESSI TOWN", (1, 1, 1), messi, M_BLUE, (0.1, 0.1, 0.12), M_BLUE)

    # Stadion am Ende der Straße
    for i in range(48):
        a = 2 * math.pi * i / 48
        x, y = 22 * math.cos(a), 125 + 14 * math.sin(a)
        col = R_RED if x < 0 else M_BLUE
        bx(f"stad{i}", x - 1.6, x + 1.6, y - 1.6, y + 1.6, 0, 9 + 1.5 * math.sin(a * 3) ** 2,
           mat(f"stad{col}", col, 0.6), rot=(0, 0, 0))
        xi, yi = 18.5 * math.cos(a), 125 + 11 * math.sin(a)  # innerer, niedriger Tribünenring
        bx(f"stadin{i}", xi - 1.3, xi + 1.3, yi - 1.3, yi + 1.3, 0, 4.5, mat("seats", (0.85, 0.85, 0.88), 0.6))
    bx("pitch", -15, 15, 117, 133, 0, 0.08, mat("pitch", (0.1, 0.5, 0.12), 0.8))
    bx("pitch_line", -0.08, 0.08, 117, 133, 0.08, 0.09, mat("paint", (0.95, 0.95, 0.9), 0.6))
    bx("pitch_line2", -15, 15, 124.92, 125.08, 0.08, 0.09, mat("paint", (0.95, 0.95, 0.9), 0.6))
    # Der Junge: halb rot / halb blau? -> neutral weiß, mit Ball
    person("boy", 0.0, 6.0, 1.0, (0.95, 0.95, 0.95), (0.12, 0.2, 0.45), ball=True)
    build_full_streets()
    build_match()
    spectators(n_spec)
    if EXTRAS["statue_r"]:
        statue(-1)
    if EXTRAS["statue_m"]:
        statue(1)
    if EXTRAS["paint"]:
        border_paint()
    if EXTRAS["paint_red"]:  # Rache: ganze Grenzlinie rot
        border_paint("border_paint_red", -0.26, 0.26, 0.042, R_RED, "paint_red2")


# --------------------------------------------------------------- kamera ----
SHOTS = {
    "wide":    dict(loc=(0, -9, 6.5), rot=(74, 0, 0), lens=24),
    "ronaldo": dict(loc=(2.5, -4, 3.0), rot=(84, 0, 28), lens=24),
    "messi":   dict(loc=(-2.5, -4, 3.0), rot=(84, 0, -28), lens=24),
    "boy":     dict(loc=(0.35, 3.3, 0.9), rot=(90, 0, 4), lens=35, dof=2.75),
    "high":    dict(loc=(0, -22, 26), rot=(50, 0, 0), lens=28),
    "top":     dict(loc=(0, 34, 72), rot=(0, 0, 0), lens=24),
    "ronaldo_sign":   dict(loc=(-3.0, -9, 2.5), rot=(100, 0, 24), lens=32),
    "messi_sign":     dict(loc=(3.0, -9, 2.5), rot=(100, 0, -24), lens=32),
    "border":  dict(loc=(0, -2, 0.45), rot=(88, 0, 0), lens=20),
    "boy_low": dict(loc=(0.1, 4.1, 0.35), rot=(104, 0, 2), lens=24, dof=1.95),
    "avatar":  dict(loc=(0.0, 3.2, 1.05), rot=(84, 0, 0), lens=50, square=True, isolate="boy"),
    "stadium": dict(loc=(0, 88, 26), rot=(58, 0, 0), lens=26),
    "ronaldo_full": dict(loc=(2.5, -4, 3.0), rot=(84, 0, 28), lens=24, full=True),
    "messi_full":   dict(loc=(-2.5, -4, 3.0), rot=(84, 0, -28), lens=24, full=True),
    "wide_full":    dict(loc=(0, -9, 6.5), rot=(74, 0, 0), lens=24, full=True),
    "match_faceoff": dict(loc=(MX, -33, 7.5), rot=(78, 0, 0), lens=24),
    "match_aerial":  dict(loc=(MX, -62, 105), rot=(30, 0, 0), lens=30),
    "match_ball":    dict(loc=(MX + 0.3, -4.2, 0.45), rot=(90, 0, 4), lens=30, dof=3.6),
    "arena_aerial_empty": dict(loc=(MX, -62, 105), rot=(30, 0, 0), lens=30, empty=True),
    "arena_low_empty":    dict(loc=(MX, -33, 7.5), rot=(78, 0, 0), lens=24, empty=True),
    "arena_ball_empty":   dict(loc=(MX + 0.3, -4.2, 0.45), rot=(90, 0, 4), lens=30, dof=3.6, empty=True),
    "arena_stands_empty": dict(loc=(MX - 30, -20, 4), rot=(84, 0, 120), lens=22, empty=True),
    "arena_seats":   dict(loc=(MX, -36, 5.0), rot=(88, 0, 180), lens=45, empty=True),
    "ronaldo_people": dict(loc=(-1.2, -2.5, 1.5), rot=(88, 0, 14), lens=28),
    "messi_people":   dict(loc=(1.2, -2.5, 1.5), rot=(88, 0, -14), lens=28),
    "statue_r":      dict(loc=(-1.0, -7.5, 1.4), rot=(100, 0, 26), lens=32),
    "statue_m":      dict(loc=(1.0, -7.5, 1.4), rot=(100, 0, -26), lens=32),
    "match_red":     dict(loc=(MX + 2.0, -8, 1.6), rot=(88, 0, 38), lens=24),
    "match_blue":    dict(loc=(MX - 2.0, -8, 1.6), rot=(88, 0, -38), lens=24),
}


# Animationen: Objekt, Eigenschaft, Start -> Ende (Endzustand gilt auch für Standbilder)
ANIMS = {
    "march_r": dict(shot="ronaldo_people", obj="res-1_new", prop="location", a=(0, 34, 0), b=(0, 0, 0), frames=84),
    "march_m": dict(shot="messi_people", obj="res1_new", prop="location", a=(0, 34, 0), b=(0, 0, 0), frames=84),
    "statue_r": dict(shot="statue_r", obj="statue-1_num", prop="location_z", a=-4.4, b=0.0, frames=60),
    "statue_m": dict(shot="statue_m", obj="statue1_num", prop="location_z", a=-4.4, b=0.0, frames=60),
    "paint": dict(shot="border", obj="border_paint", prop="scale", a=(1, 0.01, 1), b=(1, 60, 1), frames=72),
    "paint_red": dict(shot="border", obj="border_paint_red", prop="scale", a=(1, 0.01, 1), b=(1, 60, 1), frames=72),
}


def lights():
    K.add_light("sun", "SUN", (0, 0, 30), (math.radians(55), math.radians(-25), math.radians(25)), 4.5,
                (1.0, 0.88, 0.72), angle=math.radians(3))
    w = bpy.data.worlds.new("W")
    bpy.context.scene.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.bl_idname == "ShaderNodeBackground")
    # Himmel-Verlauf
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.95, 0.85, 0.75, 1)
    ramp.color_ramp.elements[1].position = 0.3
    ramp.color_ramp.elements[1].color = (0.25, 0.5, 0.95, 1)
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.3


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="renders")
    ap.add_argument("--scale", type=int, default=100)
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--ronaldo", type=int, default=0)
    ap.add_argument("--messi", type=int, default=0)
    ap.add_argument("--spectators", type=int, default=0, help="Follower = Zuschauer mit Ticket")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--new_ronaldo", type=int, default=0)
    ap.add_argument("--new_messi", type=int, default=0)
    ap.add_argument("--statue_r", action="store_true")
    ap.add_argument("--statue_m", action="store_true")
    ap.add_argument("--paint", action="store_true")
    ap.add_argument("--paint_red", action="store_true")
    ap.add_argument("--anim", nargs="*", default=[], help=f"Animationen: {', '.join(ANIMS)}")
    ap.add_argument("--anim_scale", type=int, default=50)
    ap.add_argument("--anim_samples", type=int, default=8)
    args = ap.parse_args(argv)
    NEW[-1], NEW[1] = args.new_ronaldo, args.new_messi
    EXTRAS.update(statue_r=args.statue_r, statue_m=args.statue_m, paint=args.paint, paint_red=args.paint_red)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = args.samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.resolution_x, sc.render.resolution_y = 1080, 1920
    sc.render.resolution_percentage = args.scale
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Punchy"
    except Exception:
        pass

    build(args.ronaldo, args.messi, args.spectators)
    lights()
    cd = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cd)
    K.link(cam)
    sc.camera = cam
    cd.sensor_fit = "VERTICAL"
    cd.sensor_height = 36
    def setup(name):
        s = SHOTS[name]
        cam.location = s["loc"]
        cam.rotation_euler = tuple(math.radians(a) for a in s["rot"])
        cd.lens = s["lens"]
        sq = s.get("square", False)
        sc.render.resolution_x, sc.render.resolution_y = (1080, 1080) if sq else (1080, 1920)
        iso = s.get("isolate")
        sc.render.film_transparent = bool(iso)
        for ob in bpy.data.objects:
            if ob.type in ("MESH", "FONT", "CURVE"):
                ob.hide_render = bool(iso) and not ob.name.startswith(iso)
        for ob in GROUPS["full"]:
            ob.hide_render = not s.get("full", False)
        for ob in bpy.data.objects:
            if ob.name.startswith(("m_army", "m_fans", "m_ref")):
                ob.hide_render = bool(s.get("empty")) or bool(iso)
        cd.sensor_fit = "AUTO" if sq else "VERTICAL"
        cd.dof.use_dof = "dof" in s
        if "dof" in s:
            cd.dof.focus_distance = s["dof"]
            cd.dof.aperture_fstop = 2.2

    stills = [n for n in SHOTS if (not args.only or n in args.only)] if (args.only or not args.anim) else []
    for name in stills:
        setup(name)
        sc.render.filepath = os.path.join(args.out, f"shot_{name}.png")
        print("[render]", name, flush=True)
        bpy.ops.render.render(write_still=True)

    # Animationen (kleiner + weniger Samples, als PNG-Folge)
    for an in args.anim:
        A = ANIMS[an]
        setup(A["shot"])
        objs = [o for o in bpy.data.objects if o.name.startswith(A["obj"])]
        if not objs:
            print("[anim] übersprungen, Objekt fehlt:", A["obj"], flush=True)
            continue
        sc.frame_start, sc.frame_end = 1, A["frames"]
        for o in objs:
            base_z = o.location.z
            for fr, val in ((1, A["a"]), (A["frames"] - 12, A["b"])):
                if A["prop"] == "location_z":
                    o.location.z = base_z + val
                    o.keyframe_insert("location", index=2, frame=fr)
                else:
                    setattr(o, A["prop"], val)
                    o.keyframe_insert(A["prop"], frame=fr)
            if o.animation_data and o.animation_data.action:
                try:
                    for fc in o.animation_data.action.fcurves:
                        for kp in fc.keyframe_points:
                            kp.interpolation = "BEZIER"
                except AttributeError:
                    pass
        sc.render.resolution_percentage = args.anim_scale
        sc.cycles.samples = args.anim_samples
        sc.render.image_settings.file_format = "PNG"
        sc.render.filepath = os.path.join(args.out, f"anim_{an}", "")
        print("[anim]", an, flush=True)
        bpy.ops.render.render(animation=True)
        sc.render.resolution_percentage = args.scale
        sc.cycles.samples = args.samples


if __name__ == "__main__":
    main()
