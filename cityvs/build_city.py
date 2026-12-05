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
    for i in range(residents):
        x = sx * rng.uniform(4.3, 6.2) if rng.random() < 0.6 else sx * rng.uniform(1.0, 3.2)
        y = rng.uniform(3, 40)
        person(f"res{sx}_{i}", x, y, rng.uniform(0.85, 1.0), shirt, pants)


def build(ronaldo, messi):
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
         [M_BLUE, M_WHITE, M_BLUE], "10", "MESSI CITY", (1, 1, 1), messi, M_BLUE, (0.1, 0.1, 0.12), M_BLUE)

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
    ramp.color_ramp.elements[0].position = 0.5
    ramp.color_ramp.elements[0].color = (0.95, 0.82, 0.7, 1)
    ramp.color_ramp.elements[1].position = 0.52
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
    ap.add_argument("--only", nargs="*")
    args = ap.parse_args(argv)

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

    build(args.ronaldo, args.messi)
    lights()
    cd = bpy.data.cameras.new("cam")
    cam = bpy.data.objects.new("cam", cd)
    K.link(cam)
    sc.camera = cam
    cd.sensor_fit = "VERTICAL"
    cd.sensor_height = 36
    for name, s in SHOTS.items():
        if args.only and name not in args.only:
            continue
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
        cd.sensor_fit = "AUTO" if sq else "VERTICAL"
        cd.dof.use_dof = "dof" in s
        if "dof" in s:
            cd.dof.focus_distance = s["dof"]
            cd.dof.aperture_fstop = 2.2
        sc.render.filepath = os.path.join(args.out, f"shot_{name}.png")
        print("[render]", name, flush=True)
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
