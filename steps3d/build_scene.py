"""
"How? 8 steps" 3D-Gasse – rendert jeden Arbeitsschritt als eigenes Bild.

Aufruf (mit Blender als Python-Modul, `pip install bpy`):
    python build_scene.py --out renders --scale 100
    python build_scene.py --out renders --scale 40 --only 1 5   # schnelle Tests

Schritte (Stage-Nummern):
    0  blockout   – Hook-Bild ("How? 8 steps")
    1  model      – the real shapes        (graues Clay + Raster)
    2  base colour– one flat colour each
    3  texture    – dirt, cracks and stains
    4  shading    – wet, shiny or dull
    5  lighting   – street lamp + blue window
    6  fog        – now you can see the light
    7  rain       – every drop catches the lamp
    8  camera     – lens, focus and colour grade
"""
import argparse
import math
import random
import sys

import bpy

# ---------------------------------------------------------------- helpers ---
rng = random.Random(7)
OBJECTS = []  # (obj, role)


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_obj(name, verts, faces, role, loc=(0, 0, 0), rot=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.rotation_euler = rot
    link(ob)
    OBJECTS.append((ob, role))
    return ob


def box(name, x0, x1, y0, y1, z0, z1, role, loc=(0, 0, 0), rot=(0, 0, 0)):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
         (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return mesh_obj(name, v, f, role, loc, rot)


def cyl(name, cx, cy, z0, z1, r0, r1, role, seg=24, axis="Z", cap=True):
    """Zylinder/Kegel. axis Z: vertikal, X: entlang x (cx=y, cy=z in dem Fall)."""
    verts, faces = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        for z, r in ((z0, r0), (z1, r1)):
            p = (r * math.cos(a), r * math.sin(a), z)
            if axis == "Z":
                verts.append((cx + p[0], cy + p[1], p[2]))
            else:  # entlang X
                verts.append((p[2], cx + p[0], cy + p[1]))
    for i in range(seg):
        j = (i + 1) % seg
        faces.append((2 * i, 2 * j, 2 * j + 1, 2 * i + 1))
    if cap:
        faces.append(tuple(2 * i for i in reversed(range(seg))))
        faces.append(tuple(2 * i + 1 for i in range(seg)))
    return mesh_obj(name, verts, faces, role)


def blob(name, c, r, role, squash=0.75, seg=16, rings=10, lumpy=0.18):
    """Klumpige Kugel (Müllsack)."""
    verts, faces = [], []
    for k in range(rings + 1):
        t = math.pi * k / rings
        for i in range(seg):
            a = 2 * math.pi * i / seg
            n = 1 + lumpy * (math.sin(3 * a + k) * 0.5 + rng.uniform(-0.5, 0.5))
            x = r * n * math.sin(t) * math.cos(a)
            y = r * n * math.sin(t) * math.sin(a)
            z = r * squash * math.cos(t)
            verts.append((c[0] + x, c[1] + y, max(c[2] + z, 0.0)))
    for k in range(rings):
        for i in range(seg):
            j = (i + 1) % seg
            faces.append((k * seg + i, k * seg + j, (k + 1) * seg + j, (k + 1) * seg + i))
    return mesh_obj(name, verts, faces, role)


def wire(name, p0, p1, sag, role="metal", r=0.012):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    sp = cu.splines.new("POLY")
    n = 16
    sp.points.add(n)
    for i in range(n + 1):
        t = i / n
        x = p0[0] + (p1[0] - p0[0]) * t
        y = p0[1] + (p1[1] - p0[1]) * t
        z = p0[2] + (p1[2] - p0[2]) * t - sag * 4 * t * (1 - t)
        sp.points[i].co = (x, y, z, 1)
    ob = bpy.data.objects.new(name, cu)
    link(ob)
    OBJECTS.append((ob, role))
    return ob


# ------------------------------------------------------------- geometry ----
ALLEY_W = 2.0      # halbe Breite der Gasse
ALLEY_END = 18.0   # dort enden die Gassenwände
FAR_Y = 26.0       # Fassade gegenüber


def build_geometry():
    # Boden
    box("ground", -12, 12, -3, 40, -0.2, 0.0, "ground")
    # Bordstein der Straße am Ende
    box("curb", -12, 12, ALLEY_END + 0.3, ALLEY_END + 0.6, 0, 0.12, "concrete")
    box("sidewalk", -12, 12, FAR_Y - 2.2, FAR_Y, 0, 0.12, "concrete")

    # Gassenwände
    box("wall_L", -ALLEY_W - 0.5, -ALLEY_W, -3, ALLEY_END, 0, 17, "brick_l")
    box("wall_R", ALLEY_W, ALLEY_W + 0.5, -3, ALLEY_END, 0, 16, "brick_r")
    # Gebäude am Ende
    box("far_building", -14, 14, FAR_Y, FAR_Y + 4, 0, 13.5, "building")
    box("far_cornice", -14, 14, FAR_Y - 0.25, FAR_Y, 13.2, 13.6, "concrete")

    # Fenster der Fassade
    lit = {(0, 1), (2, 2), (1, 3), (3, 1)}
    cols = [-4.8, -3.2, -1.6, 0.0, 1.6, 3.2, 4.8]
    for ci, x in enumerate(cols):
        for ri, z in enumerate([1.4, 4.0, 6.6, 9.2, 11.6]):
            box(f"fw_frame_{ci}_{ri}", x - 0.55, x + 0.55, FAR_Y - 0.08, FAR_Y, z, z + 1.7, "frame_light")
            role = "glass_lit" if (ci % 4, ri) in lit else "glass"
            box(f"fw_glass_{ci}_{ri}", x - 0.45, x + 0.45, FAR_Y - 0.1, FAR_Y - 0.02, z + 0.1, z + 1.6, role)
            box(f"fw_sill_{ci}_{ri}", x - 0.62, x + 0.62, FAR_Y - 0.18, FAR_Y, z - 0.08, z, "concrete")

    # Fenster an den Gassenwänden (vergittert/dunkel)
    for y, z, side in [(4, 9.5, -1), (11, 9.5, -1), (14.5, 6.0, -1), (3, 12.5, 1), (12.5, 12.5, 1)]:
        x = side * ALLEY_W
        box(f"sw_frame_{y}_{z}", x - 0.06 if side > 0 else x, x if side > 0 else x + 0.06, y - 0.6, y + 0.6, z, z + 1.6, "frame")
        box(f"sw_glass_{y}_{z}", x - 0.08 if side > 0 else x, x - 0.02 if side > 0 else x + 0.08, y - 0.5, y + 0.5, z + 0.1, z + 1.5, "glass")
    # das blaue Fenster (rechts)
    box("blue_frame", ALLEY_W - 0.07, ALLEY_W, 14.2, 15.6, 5.2, 7.0, "frame")
    box("blue_glass", ALLEY_W - 0.09, ALLEY_W - 0.02, 14.3, 15.5, 5.3, 6.9, "glass_blue")

    # Tür links + Stufe
    box("door", -ALLEY_W, -ALLEY_W + 0.06, 6.6, 7.7, 0.15, 2.4, "metal_door")
    box("door_step", -ALLEY_W, -ALLEY_W + 0.45, 6.4, 7.9, 0, 0.15, "concrete")

    # Feuertreppe rechts
    fx0, fx1, fy0, fy1 = ALLEY_W - 1.0, ALLEY_W, 5.5, 10.5
    for lvl, z in enumerate([4.2, 7.4, 10.6, 13.8]):
        box(f"fe_plat_{lvl}", fx0, fx1, fy0, fy1, z - 0.05, z, "metal")
        box(f"fe_rail_{lvl}", fx0, fx0 + 0.04, fy0, fy1, z + 0.95, z + 1.0, "metal")
        box(f"fe_rail2_{lvl}", fx0, fx0 + 0.03, fy0, fy1, z + 0.5, z + 0.53, "metal")
        for k in range(11):
            y = fy0 + (fy1 - fy0) * k / 10
            box(f"fe_post_{lvl}_{k}", fx0, fx0 + 0.035, y - 0.017, y + 0.017, z, z + 1.0, "metal")
        for k in range(2):
            y = fy0 if k == 0 else fy1 - 0.04
            box(f"fe_end_{lvl}_{k}", fx0, fx1, y, y + 0.04, z + 0.95, z + 1.0, "metal")
        if lvl < 3:  # schräge Treppe zum nächsten Level
            L = math.hypot(3.2, 3.0)
            ang = math.atan2(3.2, 3.0)
            st = box(f"fe_stair_{lvl}", -0.35, 0.35, 0, L, -0.04, 0.0, "metal",
                     loc=((fx0 + fx1) / 2, fy0 + 0.6, z), rot=(ang, 0, 0))
            box(f"fe_stair_rail_{lvl}", -0.38, -0.34, 0, L, 0.8, 0.84, "metal",
                loc=((fx0 + fx1) / 2, fy0 + 0.6, z), rot=(ang, 0, 0))
    # Leiter nach unten
    for sx in (-0.22, 0.22):
        box(f"fe_ladder_{sx}", fx0 + 0.5 + sx - 0.02, fx0 + 0.5 + sx + 0.02, fy1 - 0.6, fy1 - 0.56, 1.6, 4.2, "metal")
    for k in range(9):
        z = 1.7 + k * 0.3
        box(f"fe_rung_{k}", fx0 + 0.28, fx0 + 0.72, fy1 - 0.6, fy1 - 0.56, z, z + 0.03, "metal")

    # Rohre / Kästen / Klimageräte
    cyl("pipe_L", -ALLEY_W + 0.14, 2.2, 0, 17, 0.07, 0.07, "metal", seg=12)
    cyl("pipe_R", ALLEY_W - 0.12, 16.5, 0, 16, 0.06, 0.06, "metal", seg=12)
    box("ebox_L", -ALLEY_W, -ALLEY_W + 0.25, 1.2, 1.9, 2.6, 3.5, "metal_box")
    box("ebox_R", ALLEY_W - 0.3, ALLEY_W, 1.4, 2.1, 3.2, 4.1, "metal_box")
    box("ac_L", -ALLEY_W, -ALLEY_W + 0.6, 12.2, 13.0, 7.8, 8.4, "metal_box")
    box("ac_R", ALLEY_W - 0.6, ALLEY_W, 3.0, 3.8, 9.0, 9.6, "metal_box")
    box("ac_R2", ALLEY_W - 0.55, ALLEY_W, 16.0, 16.7, 2.2, 2.8, "metal_box")

    # Straßenlampe links (Wandarm)
    lx, ly, lz = -ALLEY_W, 9.0, 4.6
    cyl("lamp_arm", ly, lz + 0.35, lx, lx + 1.0, 0.035, 0.035, "metal", seg=10, axis="X")
    box("lamp_plate", lx, lx + 0.06, ly - 0.12, ly + 0.12, lz + 0.15, lz + 0.55, "metal")
    cyl("lamp_drop", lx + 1.0, ly, lz + 0.2, lz + 0.37, 0.02, 0.02, "metal", seg=8)
    cyl("lamp_shade", lx + 1.0, ly, lz, lz + 0.22, 0.38, 0.08, "lamp_shade", seg=32, cap=False)
    cyl("lamp_bulb", lx + 1.0, ly, lz + 0.03, lz + 0.12, 0.11, 0.11, "bulb", seg=16)

    # Mülltonnen
    for i, (x, y) in enumerate([(-1.45, 4.3), (-1.5, 5.15)]):
        cyl(f"can_{i}", x, y, 0, 0.85, 0.3, 0.33, "can", seg=28)
        cyl(f"can_lid_{i}", x, y, 0.85, 0.92, 0.36, 0.3, "can", seg=28)
        cyl(f"can_handle_{i}", x, y, 0.92, 0.97, 0.06, 0.06, "can", seg=8)
    # Müllsäcke
    for i, (x, y, r) in enumerate([(-1.0, 3.7, 0.35), (-1.2, 6.0, 0.4), (-0.95, 5.7, 0.3),
                                    (1.45, 7.2, 0.42), (1.1, 7.8, 0.33), (1.5, 8.3, 0.36)]):
        blob(f"bag_{i}", (x, y, r * 0.7), r, "bag")
    # Paletten + Kisten rechts
    for k in range(5):
        box(f"pallet_{k}", 0, 0.1, k * 0.25, k * 0.25 + 0.15, 0, 1.2, "wood",
            loc=(ALLEY_W - 0.35, 10.6, 0), rot=(0, -0.25, 0))
    box("crate_0", 1.1, 1.8, 3.6, 4.3, 0, 0.6, "wood")
    box("crate_1", 1.2, 1.75, 3.8, 4.25, 0.6, 1.05, "wood")
    box("crate_2", -1.8, -1.2, 12.0, 12.6, 0, 0.55, "wood")

    # Gullydeckel
    box("drain", -0.35, 0.35, 8.0, 8.4, 0, 0.01, "metal_grate")

    # Kabel über der Gasse
    wire("wire_0", (-ALLEY_W, 3, 14.5), (ALLEY_W, 6, 13.5), 0.6)
    wire("wire_1", (-ALLEY_W, 12, 12.8), (ALLEY_W, 13, 14.0), 0.5)
    wire("wire_2", (-ALLEY_W, 16, 15.0), (ALLEY_W, 15, 13.2), 0.4)
    wire("wire_3", (-6, FAR_Y - 0.5, 12.0), (6, FAR_Y - 0.5, 11.6), 0.5)


def build_grid():
    """Türkises Bodenraster für Schritt 1."""
    objs = []
    for i in range(-2, 3):
        objs.append(box(f"grid_x_{i}", i - 0.012, i + 0.012, -2, ALLEY_END + 6, 0.001, 0.004, "grid"))
    for j in range(0, int(ALLEY_END) + 7):
        objs.append(box(f"grid_y_{j}", -ALLEY_W, ALLEY_W, j - 0.012, j + 0.012, 0.001, 0.004, "grid"))
    return objs


RAIN_BOUNDS = None  # (x0, x1, y0, y1, z0, z1) – Szene kann das überschreiben
FOG_BOUNDS = None   # (x0, x1, y0, y1, z0, z1)
FOG_DENSITY = 0.045


def build_rain(n=1700):
    x0, x1, y0, y1, z0, z1 = RAIN_BOUNDS or (-ALLEY_W + 0.1, ALLEY_W - 0.1, 1.5, ALLEY_END + 4, 0.0, 15)
    verts, faces = [], []
    for i in range(n):
        x = rng.uniform(x0, x1)
        y = rng.uniform(y0, y1)
        z = rng.uniform(z0, z1)
        L = rng.uniform(0.25, 0.55)
        w = 0.0025 + 0.002 * rng.random()
        dx = 0.06  # leichte Schräge
        b = len(verts)
        verts += [(x - w, y, z), (x + w, y, z), (x + w + dx, y, z + L), (x - w + dx, y, z + L)]
        faces.append((b, b + 1, b + 2, b + 3))
    return mesh_obj("rain", verts, faces, "rain")


def build_blockout():
    """Bunte Klötze (Bounding-Boxes) für das Hook-Bild."""
    palette = {
        "brick_l": (0.85, 0.22, 0.05), "brick_r": (0.12, 0.22, 0.55), "building": (0.75, 0.55, 0.08),
        "ground": (0.35, 0.36, 0.40), "metal": (0.05, 0.05, 0.06), "can": (0.9, 0.45, 0.05),
        "bag": (0.02, 0.02, 0.02), "wood": (0.95, 0.6, 0.1), "metal_box": (0.45, 0.45, 0.48),
        "glass": (0.05, 0.08, 0.25), "glass_lit": (0.05, 0.08, 0.25), "glass_blue": (0.05, 0.08, 0.25),
        "frame_light": (0.8, 0.75, 0.3), "concrete": (0.5, 0.5, 0.5), "lamp_shade": (0.05, 0.05, 0.06),
    }
    bpy.context.view_layer.update()  # damit matrix_world der gedrehten Objekte stimmt
    mats = {}
    out = []
    for ob, role in list(OBJECTS):
        if role in ("grid", "rain", "bulb", "metal_grate", "frame") or ob.type != "MESH":
            continue
        if ob.name.startswith(("fe_post", "fe_rail", "fe_end", "fe_rung", "fe_ladder", "fe_stair_rail", "fw_sill")):
            continue
        col = palette.get(role, (0.5, 0.5, 0.5))
        ob_bb = [ob.matrix_world @ v.co for v in ob.data.vertices]
        xs = [p.x for p in ob_bb]; ys = [p.y for p in ob_bb]; zs = [p.z for p in ob_bb]
        key = col
        if key not in mats:
            mats[key] = make_flat_mat(f"block_{len(mats)}", col, 0.9)
        b = box("blk_" + ob.name, min(xs), max(xs), min(ys), max(ys), min(zs), max(zs), "blockout")
        b.data.materials.append(mats[key])
        out.append(b)
    # ein paar bunte Extra-Klötze an den Wänden (wie Platzhalter)
    for i in range(14):
        side = rng.choice((-1, 1))
        y = rng.uniform(1, 17); z = rng.uniform(2, 15)
        w = rng.uniform(0.4, 1.4); h = rng.uniform(0.4, 1.8)
        col = rng.choice([(0.05, 0.05, 0.06), (0.4, 0.4, 0.42), (0.75, 0.55, 0.08), (0.1, 0.3, 0.8)])
        if col not in mats:
            mats[col] = make_flat_mat(f"block_{len(mats)}", col, 0.9)
        x = side * ALLEY_W
        b = box(f"blk_extra_{i}", x - 0.4 if side > 0 else x, x if side > 0 else x + 0.4, y, y + w, z, z + h, "blockout")
        b.data.materials.append(mats[col])
        out.append(b)
    for i in range(6):  # blaue/grüne Bodenplatten wie im Original-Hook
        x = rng.uniform(-1.6, 0.8); y = rng.uniform(1, 12)
        col = rng.choice([(0.1, 0.4, 0.95), (0.1, 0.8, 0.15), (0.12, 0.12, 0.14)])
        if col not in mats:
            mats[col] = make_flat_mat(f"block_{len(mats)}", col, 0.9)
        b = box(f"blk_floor_{i}", x, x + rng.uniform(0.6, 1.6), y, y + rng.uniform(0.4, 1.2), 0, 0.03, "blockout")
        b.data.materials.append(mats[col])
        out.append(b)
    return out


# ------------------------------------------------------------ materials ----
class NT:
    def __init__(self, mat):
        self.nt = mat.node_tree
        self.n = self.nt.nodes
        self.l = self.nt.links

    def new(self, kind, **props):
        node = self.n.new(kind)
        for k, v in props.items():
            setattr(node, k, v)
        return node

    def link(self, a, b):
        self.l.new(a, b)

    @staticmethod
    def sock(node, name, typ=None, out=False):
        coll = node.outputs if out else node.inputs
        for s in coll:
            if s.name == name and (typ is None or s.type == typ) and s.enabled:
                return s
        for s in coll:
            if s.name == name and (typ is None or s.type == typ):
                return s
        raise KeyError(f"{node.bl_idname}: {name}/{typ}")

    def mix(self, a, b, fac, blend="MIX"):
        m = self.new("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        self._set(self.sock(m, "Factor", "VALUE"), fac)
        self._set(self.sock(m, "A", "RGBA"), a)
        self._set(self.sock(m, "B", "RGBA"), b)
        return self.sock(m, "Result", "RGBA", out=True)

    def math(self, op, a, b=0.0):
        m = self.new("ShaderNodeMath", operation=op)
        self._set(m.inputs[0], a)
        self._set(m.inputs[1], b)
        return m.outputs[0]

    def ramp(self, fac, stops):
        r = self.new("ShaderNodeValToRGB")
        cr = r.color_ramp
        while len(cr.elements) > len(stops):
            cr.elements.remove(cr.elements[-1])
        while len(cr.elements) < len(stops):
            cr.elements.new(0.5)
        for el, (pos, col) in zip(cr.elements, stops):
            el.position = pos
            el.color = col if len(col) == 4 else (*col, 1)
        self._set(r.inputs["Fac"], fac)
        return r.outputs["Color"]

    def _set(self, sock, val):
        if hasattr(val, "is_output") or (hasattr(val, "node") and hasattr(val, "links")):
            self.link(val, sock)
        else:
            if sock.type == "RGBA" and isinstance(val, (int, float)):
                val = (val, val, val, 1)
            elif sock.type == "RGBA" and len(val) == 3:
                val = (*val, 1)
            sock.default_value = val


def new_mat(name):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    return m


def bsdf_of(m):
    for n in m.node_tree.nodes:
        if n.bl_idname == "ShaderNodeBsdfPrincipled":
            return n
    raise RuntimeError("no principled")


def make_flat_mat(name, col, rough=0.8, metal=0.0):
    m = new_mat(name)
    b = bsdf_of(m)
    b.inputs["Base Color"].default_value = (*col, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    return m


def make_emit_mat(name, col, strength):
    m = new_mat(name)
    b = bsdf_of(m)
    b.inputs["Base Color"].default_value = (*col, 1)
    b.inputs["Emission Color"].default_value = (*col, 1)
    b.inputs["Emission Strength"].default_value = strength
    return m


FLAT = {
    "brick_l": (0.3, 0.1, 0.06), "brick_r": (0.27, 0.09, 0.055), "building": (0.45, 0.2, 0.15),
    "ground": (0.11, 0.11, 0.115), "concrete": (0.28, 0.27, 0.25), "metal": (0.035, 0.035, 0.04),
    "metal_box": (0.3, 0.3, 0.3), "metal_door": (0.08, 0.12, 0.1), "metal_grate": (0.02, 0.02, 0.02),
    "can": (0.32, 0.33, 0.33), "bag": (0.015, 0.015, 0.018), "wood": (0.33, 0.21, 0.11),
    "frame": (0.12, 0.12, 0.12), "frame_light": (0.55, 0.52, 0.46), "glass": (0.02, 0.025, 0.03),
    "glass_lit": (0.02, 0.025, 0.03), "glass_blue": (0.02, 0.025, 0.03), "lamp_shade": (0.06, 0.07, 0.06),
    "bulb": (0.8, 0.8, 0.75), "rain": (0.8, 0.85, 0.9),
}


def vec_for(nt, axes):
    tc = nt.new("ShaderNodeTexCoord")
    sep = nt.new("ShaderNodeSeparateXYZ")
    nt.link(tc.outputs["Object"], sep.inputs[0])
    comb = nt.new("ShaderNodeCombineXYZ")
    a, b = axes
    nt.link(sep.outputs[a], comb.inputs[0])
    nt.link(sep.outputs[b], comb.inputs[1])
    other = ({"X", "Y", "Z"} - {a, b}).pop()
    nt.link(sep.outputs[other], comb.inputs[2])
    return comb.outputs[0], sep


def textured_mat(role, shade):
    """Stufe 3 (texture) und 4+ (shading)."""
    m = new_mat(f"{role}_{'shade' if shade else 'tex'}")
    nt = NT(m)
    b = bsdf_of(m)
    base = FLAT[role]
    rough_default = 0.85

    if role in ("brick_l", "brick_r", "building"):
        axes = ("Y", "Z") if role != "building" else ("X", "Z")
        v, sep = vec_for(nt, axes)
        br = nt.new("ShaderNodeTexBrick")
        nt.link(v, br.inputs["Vector"])
        light = role == "building"
        c1 = (0.5, 0.22, 0.16) if light else (0.24, 0.075, 0.045)
        c2 = (0.38, 0.15, 0.11) if light else (0.15, 0.05, 0.035)
        br.inputs["Color1"].default_value = (*c1, 1)
        br.inputs["Color2"].default_value = (*c2, 1)
        br.inputs["Mortar"].default_value = (0.25, 0.23, 0.21, 1) if light else (0.12, 0.11, 0.1, 1)
        br.inputs["Scale"].default_value = 2.3
        br.inputs["Mortar Size"].default_value = 0.012
        br.inputs["Row Height"].default_value = 0.17
        br.inputs["Brick Width"].default_value = 0.5
        br.offset = 0.5
        # Schmutz
        nz = nt.new("ShaderNodeTexNoise")
        nz.inputs["Scale"].default_value = 0.7
        nz.inputs["Detail"].default_value = 10
        nt.link(v, nz.inputs["Vector"])
        dirt = nt.ramp(nz.outputs["Fac"], [(0.35, (0.45, 0.45, 0.45)), (0.7, (1, 1, 1))])
        col = nt.mix(br.outputs["Color"], dirt, 1.0, "MULTIPLY")
        # Laufspuren (vertikal gestreckt)
        mp = nt.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (6.0, 0.35, 1.0)
        nt.link(v, mp.inputs["Vector"])
        st = nt.new("ShaderNodeTexNoise")
        st.inputs["Scale"].default_value = 1.5
        st.inputs["Detail"].default_value = 4
        nt.link(mp.outputs[0], st.inputs["Vector"])
        streak = nt.ramp(st.outputs["Fac"], [(0.45, (1, 1, 1)), (0.75, (0.55, 0.5, 0.45))])
        col = nt.mix(col, streak, 1.0, "MULTIPLY")
        # unten dunkler (Feuchtigkeit / Dreck)
        mr = nt.new("ShaderNodeMapRange")
        nt.link(sep.outputs["Z"], mr.inputs["Value"])
        mr.inputs["From Min"].default_value = 0.0
        mr.inputs["From Max"].default_value = 1.6
        mr.inputs["To Min"].default_value = 0.4
        mr.inputs["To Max"].default_value = 1.0
        col = nt.mix(col, mr.outputs["Result"], 1.0, "MULTIPLY")
        nt.link(col, b.inputs["Base Color"])
        bump = nt.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.45
        nt.link(br.outputs["Fac"], bump.inputs["Height"])
        nt.link(bump.outputs["Normal"], b.inputs["Normal"])
        if shade:
            r = nt.ramp(st.outputs["Fac"], [(0.4, (0.9, 0.9, 0.9)), (0.8, (0.45, 0.45, 0.45))])
            nt.link(r, b.inputs["Roughness"])
        else:
            b.inputs["Roughness"].default_value = rough_default
        return m

    if role == "ground":
        v, sep = vec_for(nt, ("X", "Y"))
        nz = nt.new("ShaderNodeTexNoise")
        nz.inputs["Scale"].default_value = 3.0
        nz.inputs["Detail"].default_value = 12
        nt.link(v, nz.inputs["Vector"])
        asphalt = nt.ramp(nz.outputs["Fac"], [(0.3, (0.035, 0.035, 0.038)), (0.7, (0.11, 0.105, 0.1))])
        vo = nt.new("ShaderNodeTexVoronoi", feature="DISTANCE_TO_EDGE")
        vo.inputs["Scale"].default_value = 0.7
        nt.link(v, vo.inputs["Vector"])
        cracks = nt.ramp(vo.outputs["Distance"], [(0.0, (0.25, 0.25, 0.25)), (0.012, (1, 1, 1))])
        cm = nt.new("ShaderNodeTexNoise")
        cm.inputs["Scale"].default_value = 1.1
        nt.link(v, cm.inputs["Vector"])
        cmask = nt.ramp(cm.outputs["Fac"], [(0.48, (0, 0, 0)), (0.58, (1, 1, 1))])
        cracks = nt.mix((1, 1, 1), cracks, cmask)
        col = nt.mix(asphalt, cracks, 1.0, "MULTIPLY")
        sn = nt.new("ShaderNodeTexNoise")
        sn.inputs["Scale"].default_value = 0.6
        sn.inputs["Detail"].default_value = 3
        nt.link(v, sn.inputs["Vector"])
        stains = nt.ramp(sn.outputs["Fac"], [(0.55, (1, 1, 1)), (0.7, (0.55, 0.5, 0.45))])
        col = nt.mix(col, stains, 1.0, "MULTIPLY")
        h = nt.math("ADD", nz.outputs["Fac"], nt.math("MULTIPLY", vo.outputs["Distance"], 0.3))
        bump = nt.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.35
        nt.link(h, bump.inputs["Height"])
        if shade:
            # Pfützen
            pn = nt.new("ShaderNodeTexNoise")
            pn.inputs["Scale"].default_value = 0.42
            pn.inputs["Detail"].default_value = 5
            nt.link(v, pn.inputs["Vector"])
            pm = nt.ramp(pn.outputs["Fac"], [(0.47, (0, 0, 0)), (0.52, (1, 1, 1))])
            col = nt.mix(col, nt.mix(col, (0.35, 0.35, 0.35), 1.0, "MULTIPLY"), pm)
            rough = nt.mix((0.55, 0.55, 0.55), (0.02, 0.02, 0.02), pm)
            nt.link(rough, b.inputs["Roughness"])
            bs = nt.math("MULTIPLY", nt.math("SUBTRACT", 1.0, pm), 0.35)
            nt.link(bs, bump.inputs["Strength"])
        else:
            b.inputs["Roughness"].default_value = 0.9
        nt.link(col, b.inputs["Base Color"])
        nt.link(bump.outputs["Normal"], b.inputs["Normal"])
        return m

    # generische Objekte: Farbe * Schmutz-Noise
    tc = nt.new("ShaderNodeTexCoord")
    nz = nt.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 4.0 if role != "wood" else 2.0
    nz.inputs["Detail"].default_value = 8
    if role == "wood":
        mp = nt.new("ShaderNodeMapping")
        mp.inputs["Scale"].default_value = (1, 1, 14)
        nt.link(tc.outputs["Object"], mp.inputs["Vector"])
        nt.link(mp.outputs[0], nz.inputs["Vector"])
    else:
        nt.link(tc.outputs["Object"], nz.inputs["Vector"])
    dirt = nt.ramp(nz.outputs["Fac"], [(0.3, (0.5, 0.48, 0.45)), (0.7, (1, 1, 1))])
    col = nt.mix(base, dirt, 1.0, "MULTIPLY")
    nt.link(col, b.inputs["Base Color"])
    bump = nt.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.2
    nt.link(nz.outputs["Fac"], bump.inputs["Height"])
    nt.link(bump.outputs["Normal"], b.inputs["Normal"])
    if not shade:
        b.inputs["Roughness"].default_value = rough_default
        return m
    props = {  # (roughness, metallic)
        "metal": (0.45, 1.0), "metal_box": (0.5, 0.6), "metal_door": (0.4, 0.5), "metal_grate": (0.5, 1.0),
        "can": (0.32, 1.0), "bag": (0.12, 0.0), "wood": (0.85, 0.0), "frame": (0.5, 0.2),
        "frame_light": (0.6, 0.0), "glass": (0.04, 0.4), "glass_lit": (0.04, 0.4), "glass_blue": (0.04, 0.4),
        "concrete": (0.8, 0.0), "lamp_shade": (0.35, 0.9),
    }
    r, mt = props.get(role, (0.7, 0.0))
    rr = nt.ramp(nz.outputs["Fac"], [(0.3, (min(r + 0.25, 1),) * 3), (0.7, (r,) * 3)])
    nt.link(rr, b.inputs["Roughness"])
    b.inputs["Metallic"].default_value = mt
    return m


def materials_for(stage):
    mats = {}
    clay = make_flat_mat("clay", (0.55, 0.55, 0.55), 0.65)
    clay_dark = make_flat_mat("clay_dark", (0.42, 0.42, 0.42), 0.65)
    for role in FLAT:
        if stage == 1:
            mats[role] = clay_dark if role in ("glass", "glass_lit", "glass_blue", "ground") else clay
        elif stage == 2:
            mats[role] = make_flat_mat(f"{role}_flat", FLAT[role], 0.8)
        elif stage == 3:
            mats[role] = textured_mat(role, False) if role not in ("bulb", "rain") else make_flat_mat(role, FLAT[role])
        else:
            mats[role] = textured_mat(role, True) if role not in ("bulb", "rain") else make_flat_mat(role, FLAT[role])
    night = stage >= 5
    if night:
        mats["bulb"] = make_emit_mat("bulb_on", (1.0, 0.72, 0.42), 60)
        mats["glass_lit"] = make_emit_mat("window_warm", (1.0, 0.6, 0.3), 3.0)
        mats["glass_blue"] = make_emit_mat("window_blue", (0.15, 0.4, 1.0), 12.0)
    mats["grid"] = make_emit_mat("grid", (0.2, 0.75, 0.8), 1.5)
    # Regen: halbtransparent, fängt das Licht
    rain = new_mat("rain")
    nt = NT(rain)
    b = bsdf_of(rain)
    b.inputs["Base Color"].default_value = (0.8, 0.85, 0.9, 1)
    b.inputs["Roughness"].default_value = 0.1
    b.inputs["Emission Color"].default_value = (0.85, 0.85, 0.9, 1)
    b.inputs["Emission Strength"].default_value = 0.3 if night else 1.0
    b.inputs["Alpha"].default_value = 0.4
    mats["rain"] = rain
    return mats


# --------------------------------------------------------------- lights ----
def setup_world(stage):
    w = bpy.data.worlds.get("W") or bpy.data.worlds.new("W")
    bpy.context.scene.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.bl_idname == "ShaderNodeBackground")
    if stage <= 4:
        bg.inputs["Color"].default_value = (0.78, 0.84, 0.95, 1)
        bg.inputs["Strength"].default_value = 2.2
    else:
        bg.inputs["Color"].default_value = (0.03, 0.05, 0.11, 1)
        bg.inputs["Strength"].default_value = 0.35
    # Welt-Volume entfernen; Nebel kommt über eine Box
    out = next(n for n in nt.nodes if n.bl_idname == "ShaderNodeOutputWorld")
    for l in list(out.inputs["Volume"].links):
        nt.links.remove(l)


def add_light(name, kind, loc, rot, energy, color, **kw):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    for k, v in kw.items():
        setattr(ld, k, v)
    ob = bpy.data.objects.new(name, ld)
    ob.location = loc
    ob.rotation_euler = rot
    link(ob)
    return ob


def setup_lights(stage):
    for ob in [o for o in bpy.data.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(ob, do_unlink=True)
    if stage <= 4:
        add_light("sun", "SUN", (0, 0, 20), (math.radians(22), math.radians(12), math.radians(15)),
                  4.0 if stage != 1 else 3.0, (1.0, 0.97, 0.92), angle=math.radians(8))
    else:
        # Straßenlampe (Kegel nach unten) + weicher Punkt im Schirm
        add_light("lamp_spot", "SPOT", (-ALLEY_W + 1.0, 9.0, 4.55), (0, 0, 0), 2200, (1.0, 0.68, 0.38),
                  spot_size=math.radians(120), spot_blend=0.6, shadow_soft_size=0.12)
        add_light("lamp_point", "POINT", (-ALLEY_W + 1.0, 9.0, 4.45), (0, 0, 0), 120, (1.0, 0.7, 0.4),
                  shadow_soft_size=0.1)
        # blaues Fenster wirft Licht in die Gasse
        add_light("blue_area", "AREA", (ALLEY_W - 0.25, 14.9, 6.1), (0, math.radians(-90), 0), 900,
                  (0.2, 0.45, 1.0), size=1.2)
        # kühles Mondlicht + Gegenlicht von der Straße
        add_light("moon", "SUN", (0, 0, 20), (math.radians(20), 0, math.radians(160)), 0.08,
                  (0.55, 0.65, 1.0), angle=math.radians(3))
        add_light("street_back", "AREA", (0, ALLEY_END + 3, 5), (math.radians(-70), 0, 0), 700,
                  (1.0, 0.75, 0.5), size=6)


FOG_OBJ = None


def set_fog(on):
    global FOG_OBJ
    if on and FOG_OBJ is None:
        x0, x1, y0, y1, z0, z1 = FOG_BOUNDS or (-ALLEY_W - 0.1, ALLEY_W + 0.1, -1.2, FAR_Y - 0.3, 0, 16)
        v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]
        v += [(x, y, z1) for x, y, _ in v]
        f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        me = bpy.data.meshes.new("fog")
        me.from_pydata(v, [], f)
        FOG_OBJ = bpy.data.objects.new("fog", me)
        link(FOG_OBJ)
        m = new_mat("fog")
        nt = m.node_tree
        for n in list(nt.nodes):
            if n.bl_idname == "ShaderNodeBsdfPrincipled":
                nt.nodes.remove(n)
        out = next(n for n in nt.nodes if n.bl_idname == "ShaderNodeOutputMaterial")
        vol = nt.nodes.new("ShaderNodeVolumePrincipled")
        vol.inputs["Density"].default_value = FOG_DENSITY
        vol.inputs["Anisotropy"].default_value = 0.45
        vol.inputs["Color"].default_value = (0.9, 0.92, 1.0, 1)
        nt.links.new(vol.outputs[0], out.inputs["Volume"])
        FOG_OBJ.data.materials.append(m)
    if FOG_OBJ is not None:
        FOG_OBJ.hide_render = not on


# --------------------------------------------------------------- camera ----
def setup_camera(stage, w, h):
    cam = bpy.data.objects.get("cam")
    if cam is None:
        cd = bpy.data.cameras.new("cam")
        cam = bpy.data.objects.new("cam", cd)
        link(cam)
    cam.location = (0.15, -2.6, 1.6)
    cam.rotation_euler = (math.radians(94.5), 0, 0)
    cam.data.lens = 23
    cam.data.sensor_fit = "VERTICAL"
    cam.data.sensor_height = 36
    cam.data.dof.use_dof = stage >= 8
    cam.data.dof.focus_distance = 10.5
    cam.data.dof.aperture_fstop = 2.0
    bpy.context.scene.camera = cam


# --------------------------------------------------------------- render ----
STAGES = {
    0: dict(name="blockout"), 1: dict(name="model"), 2: dict(name="base_colour"),
    3: dict(name="texture"), 4: dict(name="shading"), 5: dict(name="lighting"),
    6: dict(name="fog"), 7: dict(name="rain"), 8: dict(name="camera"),
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="renders")
    ap.add_argument("--scale", type=int, default=100, help="Prozent von 1080x1920")
    ap.add_argument("--samples", type=int, default=0, help="0 = Standard je Schritt")
    ap.add_argument("--only", type=int, nargs="*", default=None)
    ap.add_argument("--scene", help="Szenen-Datei (z. B. scenes/city.py); Standard: die Gasse")
    args = ap.parse_args(argv)
    if args.scene:
        # Die Szenen-Datei läuft im Namensraum dieses Moduls und kann
        # build_geometry, setup_lights, setup_world, setup_camera, FLAT, RAIN_BOUNDS,
        # FOG_BOUNDS, FOG_DENSITY usw. überschreiben und alle Helfer (box, cyl, blob, wire) nutzen.
        exec(compile(open(args.scene, encoding="utf-8").read(), args.scene, "exec"), globals())

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.render.resolution_x = 1080
    sc.render.resolution_y = 1920
    sc.render.resolution_percentage = args.scale
    sc.render.image_settings.file_format = "PNG"
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.cycles.volume_bounces = 1
    sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = False
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass

    build_geometry()
    grid = build_grid()
    rain = build_rain()
    blocks = build_blockout()

    stages = args.only if args.only else list(STAGES)
    for st in stages:
        mats = materials_for(st)
        for ob, role in OBJECTS:
            if role == "blockout":
                ob.hide_render = st != 0
                continue
            ob.hide_render = (st == 0)
            if role in mats:
                if ob.data.materials:
                    ob.data.materials[0] = mats[role]
                else:
                    ob.data.materials.append(mats[role])
        for g in grid:
            g.hide_render = st != 1
        rain.hide_render = st not in (0, 7, 8)
        setup_world(st)
        setup_lights(st if st != 0 else 2)
        set_fog(st >= 6)
        setup_camera(st, 1080, 1920)
        default_samples = {0: 16, 1: 24, 2: 24, 3: 32, 4: 48, 5: 64, 6: 96, 7: 96, 8: 128}[st]
        sc.cycles.samples = args.samples or default_samples
        sc.view_settings.exposure = 0.0 if st <= 4 else 0.6
        sc.render.filepath = f"{args.out}/step_{st}_{STAGES[st]['name']}.png"
        print(f"[render] stage {st} ({STAGES[st]['name']}) -> {sc.render.filepath}", flush=True)
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
