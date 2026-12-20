"""Build rigged matte-clay character models for Teach a Person to Fish (fish.proteastar.com).

Adapted from the matte-clay diorama characters built for Evaluating New Information.

Run headless:
    blender -b --factory-startup --python tools/blender/build_models.py

Optional preview render (does not touch assets/models):
    blender -b --factory-startup --python tools/blender/build_models.py -- --preview /path/to/preview.png

Exports sam.glb, alex.glb, mia.glb and noah.glb to assets/models/ and strips metadata.
"""
import json
import math
import struct
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "models"
OUT.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------------------
# Color & material helpers (matte-clay diorama palette)
# ---------------------------------------------------------------------------
def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hexstr, alpha=1.0):
    h = hexstr.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, hexstr, roughness=0.68, metallic=0.02, emission=None, emission_strength=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hexstr)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat > 0:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = hex_rgba(emission)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


# ---------------------------------------------------------------------------
# Mesh builders
# ---------------------------------------------------------------------------
def add_mesh_obj(name, bm, mat, smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def make_lathe(name, profile_rz, segments, mat, smooth=True, scale_xy=(1.0, 1.0), offset=(0.0, 0.0, 0.0)):
    """Revolve a list of (radius, z) points around the Z axis, with optional elliptical XY scaling."""
    bm = bmesh.new()
    sx, sy = scale_xy
    ox, oy, oz = offset
    rings = []
    for r, z in profile_rz:
        if r <= 1e-5:
            v = bm.verts.new((ox, oy, z + oz))
            rings.append([v])
        else:
            ring = []
            for i in range(segments):
                a = 2.0 * math.pi * i / segments
                ring.append(bm.verts.new((ox + r * sx * math.cos(a), oy + r * sy * math.sin(a), z + oz)))
            rings.append(ring)

    for idx in range(len(rings) - 1):
        r0, r1 = rings[idx], rings[idx + 1]
        if len(r0) == 1 and len(r1) > 1:
            for i in range(segments):
                bm.faces.new((r0[0], r1[(i + 1) % segments], r1[i]))
        elif len(r0) > 1 and len(r1) == 1:
            for i in range(segments):
                bm.faces.new((r0[i], r0[(i + 1) % segments], r1[0]))
        elif len(r0) > 1 and len(r1) > 1:
            for i in range(segments):
                ni = (i + 1) % segments
                bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh_obj(name, bm, mat, smooth=smooth)


def make_box(name, size_xyz, center_xyz, bevel=0.02, segments=2, mat=None, smooth=True, rot_euler=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size_xyz), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segments, affect='EDGES', clamp_overlap=True)
    if rot_euler != (0, 0, 0):
        bmesh.ops.rotate(bm, matrix=Euler(rot_euler, 'XYZ').to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center_xyz), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh_obj(name, bm, mat, smooth=smooth)


def make_sphere(name, radius, center_xyz, mat, segs=22, rings=14, scale_xyz=(1, 1, 1), rot_euler=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    bmesh.ops.scale(bm, vec=Vector(scale_xyz), verts=bm.verts)
    if rot_euler != (0, 0, 0):
        bmesh.ops.rotate(bm, matrix=Euler(rot_euler, 'XYZ').to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center_xyz), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh_obj(name, bm, mat, smooth=True)


def make_capsule(name, p0, p1, r0, r1, mat, segs=16, cap_rings=6):
    """Smooth tapered capsule between 3D points p0 and p1."""
    v0 = Vector(p0)
    v1 = Vector(p1)
    axis = v1 - v0
    length = axis.length
    if length < 1e-6:
        return make_sphere(name, r0, p0, mat, segs=segs, rings=cap_rings * 2)

    profile = []
    for i in range(cap_rings + 1):
        ang = -math.pi * 0.5 + (math.pi * 0.5) * (i / cap_rings)
        profile.append((r0 * math.cos(ang), r0 * math.sin(ang)))
    for i in range(cap_rings + 1):
        ang = (math.pi * 0.5) * (i / cap_rings)
        profile.append((r1 * math.cos(ang), length + r1 * math.sin(ang)))

    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-5:
            rings.append([bm.verts.new((0.0, 0.0, z))])
        else:
            ring = []
            for i in range(segs):
                a = 2.0 * math.pi * i / segs
                ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
            rings.append(ring)

    for idx in range(len(rings) - 1):
        ra, rb = rings[idx], rings[idx + 1]
        if len(ra) == 1 and len(rb) > 1:
            for i in range(segs):
                bm.faces.new((ra[0], rb[(i + 1) % segs], rb[i]))
        elif len(ra) > 1 and len(rb) == 1:
            for i in range(segs):
                bm.faces.new((ra[i], ra[(i + 1) % segs], rb[0]))
        elif len(ra) > 1 and len(rb) > 1:
            for i in range(segs):
                ni = (i + 1) % segs
                bm.faces.new((ra[i], ra[ni], rb[ni], rb[i]))

    quat = Vector((0, 0, 1)).rotation_difference(axis.normalized())
    bmesh.ops.rotate(bm, matrix=quat.to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=v0, verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh_obj(name, bm, mat, smooth=True)


def make_torus(name, major_r, minor_r, center_xyz, mat, major_seg=32, minor_seg=12, rot_euler=(0, 0, 0), scale_xyz=(1, 1, 1)):
    bm = bmesh.new()
    rings = []
    for i in range(major_seg):
        theta = 2.0 * math.pi * i / major_seg
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(minor_seg):
            phi = 2.0 * math.pi * j / minor_seg
            r = major_r + minor_r * math.cos(phi)
            x = r * ct
            y = r * st
            z = minor_r * math.sin(phi)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(major_seg):
        ni = (i + 1) % major_seg
        for j in range(minor_seg):
            nj = (j + 1) % minor_seg
            bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
    bmesh.ops.scale(bm, vec=Vector(scale_xyz), verts=bm.verts)
    if rot_euler != (0, 0, 0):
        bmesh.ops.rotate(bm, matrix=Euler(rot_euler, 'XYZ').to_matrix(), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center_xyz), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add_mesh_obj(name, bm, mat, smooth=True)
# ---------------------------------------------------------------------------
# Metadata stripping & export
# ---------------------------------------------------------------------------
def strip_glb_metadata(glb_path: Path):
    """Strip Blender generator string, copyright, and extras from a GLB binary cleanly."""
    raw = glb_path.read_bytes()
    magic, version, total_len = struct.unpack_from("<4sII", raw, 0)
    assert magic == b"glTF", f"Not a GLB: {glb_path}"

    offset = 12
    chunks = []
    while offset < len(raw):
        chunk_len, chunk_type = struct.unpack_from("<II", raw, offset)
        chunk_data = raw[offset + 8: offset + 8 + chunk_len]
        chunks.append((chunk_type, chunk_data))
        offset += 8 + chunk_len

    new_chunks = []
    for chunk_type, chunk_data in chunks:
        if chunk_type == 0x4E4F534A:  # JSON
            doc = json.loads(chunk_data.decode("utf-8"))
            doc["asset"] = {"version": "2.0"}
            doc.pop("extras", None)
            encoded = json.dumps(doc, separators=(",", ":")).encode("utf-8")
            pad = (4 - (len(encoded) % 4)) % 4
            encoded += b" " * pad
            new_chunks.append((chunk_type, encoded))
        else:
            pad = (4 - (len(chunk_data) % 4)) % 4
            new_chunks.append((chunk_type, chunk_data + b"\x00" * pad))

    body = b"".join(struct.pack("<II", len(d), t) + d for t, d in new_chunks)
    header = struct.pack("<4sII", b"glTF", version, 12 + len(body))
    glb_path.write_bytes(header + body)


def count_scene_tris():
    total = 0
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            for p in obj.data.polygons:
                total += max(1, len(p.vertices) - 2)
    return total


def export_glb(filename):
    path = OUT / filename
    tris = count_scene_tris()
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_materials="EXPORT",
        export_copyright="",
        export_extras=False,
    )
    strip_glb_metadata(path)
    print(f"Exported {path.name:28s} | {path.stat().st_size:7d} bytes | {tris:5d} tris")



# ---------------------------------------------------------------------------
# Rigged matte-clay pier characters for Teach a Person to Fish
# ---------------------------------------------------------------------------
# Coordinate conventions (chosen to match the procedural characters in src/scene3d.js):
#   Authored in glTF axes: +Y up, front faces +X, character's LEFT is -Z, RIGHT is +Z.
#   Blender axes used below: X = glTF X, Y = -glTF Z, Z = glTF Y.
#   Feet at Y = 0. Leg pivots (0, 0.48, -/+0.11), shoulders (0.02, 1.05, -/+0.25),
#   neck/head pivot (0, 1.30, 0) - identical to the procedural rig, so the existing
#   pose code (rotation about local Z swings limbs forward/back) drives them unchanged.
#   Right hand centred near (0.05, 0.71, 0.25) where the procedural rod grip attaches.


def G(x, y, z):
    """glTF-space point -> Blender-space point."""
    return (x, -z, y)


def GS(sx, sy, sz):
    """glTF-space scale -> Blender-space scale."""
    return (sx, sz, sy)


def empty(name, gltf_pos, parent=None):
    e = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(e)
    e.empty_display_size = 0.05
    e.location = G(*gltf_pos)
    if parent is not None:
        e.parent = parent
        px, py, pz = parent.location
        e.location = (G(*gltf_pos)[0] - px, G(*gltf_pos)[1] - py, G(*gltf_pos)[2] - pz)
    return e


def attach(obj, pivot_gltf, parent):
    """Parent a world-placed mesh to a rig empty, keeping its world placement."""
    obj.parent = parent
    p = G(*pivot_gltf)
    obj.location = (obj.location[0] - p[0], obj.location[1] - p[1], obj.location[2] - p[2])
    return obj


def gsphere(name, r, gpos, mat, segs=20, rings=12, gscale=(1, 1, 1)):
    return make_sphere(name, r, G(*gpos), mat, segs=segs, rings=rings, scale_xyz=GS(*gscale))


def gcapsule(name, a, b, r0, r1, mat, segs=14, cap_rings=4):
    return make_capsule(name, G(*a), G(*b), r0, r1, mat, segs=segs, cap_rings=cap_rings)


def gbox(name, gsize, gpos, bevel, mat, segments=2):
    return make_box(name, GS(*gsize), G(*gpos), bevel=bevel, segments=segments, mat=mat, smooth=True)


def glathe_y(name, profile_ry, segments, mat, gscale_xz=(1.0, 1.0), goffset=(0.0, 0.0, 0.0)):
    """Lathe around the vertical (glTF Y) axis; profile is (radius, y)."""
    return make_lathe(name, profile_ry, segments, mat, smooth=True, scale_xy=(gscale_xz[0], gscale_xz[1]), offset=G(*goffset))


def smile(name, center, width, mat):
    """Friendly curved smile on the +X face: a shallow upward arc in the Y/Z plane."""
    cx, cy, cz = center
    pts = []
    n = 9
    for i in range(n):
        t = -1.0 + 2.0 * i / (n - 1)
        pts.append((cx, cy - 0.012 * (1 - t * t) + 0.0, cz + t * width))
    objs = []
    for i in range(n - 1):
        objs.append(gcapsule(f"{name}{i}", pts[i], pts[i + 1], 0.0075, 0.0075, mat, segs=6, cap_rings=2))
    return objs


def build_character(key, shirt, shirt_accent, trousers, skin, hair, headwear, scarf=None, vest=None, shoes="#232A36"):
    reset_scene()
    p = key.capitalize()
    m_shirt = make_mat(f"{p}_Shirt", shirt, roughness=0.74, metallic=0.02)
    m_acc = make_mat(f"{p}_ShirtAccent", shirt_accent, roughness=0.68, metallic=0.03)
    m_pants = make_mat(f"{p}_Trousers", trousers, roughness=0.78, metallic=0.02)
    m_shoe = make_mat(f"{p}_Shoe", shoes, roughness=0.5, metallic=0.05)
    m_skin = make_mat(f"{p}_Skin", skin, roughness=0.64, metallic=0.0)
    m_hair = make_mat(f"{p}_Hair", hair, roughness=0.64, metallic=0.03)
    m_eye = make_mat(f"{p}_Eye", "#151C28", roughness=0.22, metallic=0.05)
    m_mouth = make_mat(f"{p}_Mouth", "#5A2E2A", roughness=0.5, metallic=0.0)

    root = empty("character", (0, 0, 0))
    LEG_Y, SH_Y, HEAD_Y = 0.48, 1.05, 1.30
    legs = {}
    for side, s in (("left", -1.0), ("right", 1.0)):
        piv = (0.0, LEG_Y, s * 0.11)
        e = empty(f"{side}Leg", piv, root)
        legs[side] = (e, piv)
        z = s * 0.11
        attach(gcapsule(f"{p}_{side}LegMesh", (0.0, 0.09, z), (0.0, 0.47, z * 0.95), 0.058, 0.072, m_pants, segs=14), piv, e)
        attach(gsphere(f"{p}_{side}Shoe", 0.066, (0.035, 0.042, z), m_shoe, segs=16, rings=10, gscale=(1.55, 0.62, 0.86)), piv, e)
        attach(gbox(f"{p}_{side}Sole", (0.20, 0.022, 0.112), (0.035, 0.011, z), 0.008, m_shoe), piv, e)

    torso_p = (0.0, 0.52, 0.0)
    torso = empty("torso", torso_p, root)

    def T(obj):
        return attach(obj, torso_p, torso)

    # Tailored shirt / light jacket torso (world Y 0.47 .. 1.17)
    shirt_profile = [
        (0.0, 0.47), (0.19, 0.47), (0.20, 0.50), (0.19, 0.66), (0.178, 0.86),
        (0.19, 1.02), (0.192, 1.10), (0.15, 1.15), (0.085, 1.17), (0.0, 1.17),
    ]
    T(glathe_y(f"{p}_Shirt", shirt_profile, 26, m_shirt, gscale_xz=(1.0, 1.12)))
    # Collar
    T(glathe_y(f"{p}_Collar", [(0.07, 1.145), (0.10, 1.155), (0.104, 1.205), (0.086, 1.215), (0.066, 1.20)], 22, m_acc, gscale_xz=(1.0, 1.1)))
    # Front placket / zip line (non-colour detail on the chest, facing +X)
    T(gbox(f"{p}_Placket", (0.014, 0.50, 0.022), (0.19, 0.86, 0.0), 0.006, m_acc))
    if vest:
        m_vest = make_mat(f"{p}_Vest", vest, roughness=0.8, metallic=0.0)
        T(glathe_y(f"{p}_Vest", [(0.196, 0.56), (0.206, 0.60), (0.204, 0.86), (0.206, 1.0), (0.19, 1.08), (0.17, 1.10)], 26, m_vest, gscale_xz=(1.0, 1.12)))
    if scarf:
        m_scarf = make_mat(f"{p}_Scarf", scarf, roughness=0.8, metallic=0.0)
        sc = make_torus(f"{p}_ScarfWrap", 0.108, 0.04, G(0.0, 1.18, 0.0), m_scarf, major_seg=24, minor_seg=10, scale_xyz=(1.0, 1.08, 0.95))
        T(sc)
        T(gbox(f"{p}_ScarfTail", (0.03, 0.26, 0.075), (0.20, 1.02, -0.06), 0.014, m_scarf))

    # Head group (pivot at neck, world Y 1.30)
    head_p = (0.0, HEAD_Y, 0.0)
    head = empty("headGroup", head_p, torso)
    # torso empty sits at world 0.52, head empty is child of torso: set local offset
    head.location = (0.0, 0.0, HEAD_Y - 0.52)

    def H(obj):
        return attach(obj, head_p, head)

    H(gcapsule(f"{p}_Neck", (0.0, 1.15, 0.0), (0.0, 1.24, 0.0), 0.055, 0.05, m_skin, segs=14))
    hc = 1.415
    H(gsphere(f"{p}_Head", 0.142, (0.0, hc, 0.0), m_skin, segs=24, rings=16, gscale=(1.0, 1.06, 0.96)))
    H(gsphere(f"{p}_Nose", 0.024, (0.140, hc - 0.012, 0.0), m_skin, segs=12, rings=8, gscale=(1.05, 1.1, 0.78)))
    for side, s in (("L", -1.0), ("R", 1.0)):
        H(gsphere(f"{p}_Ear{side}", 0.03, (-0.004, hc - 0.004, s * 0.132), m_skin, segs=12, rings=8, gscale=(0.75, 1.1, 0.45)))
        H(gsphere(f"{p}_Eye{side}", 0.016, (0.128, hc + 0.014, s * 0.05), m_eye, segs=12, rings=8, gscale=(0.7, 1.05, 0.95)))
        H(gbox(f"{p}_Brow{side}", (0.012, 0.01, 0.04), (0.132, hc + 0.046, s * 0.05), 0.004, m_hair))
    for o in smile(f"{p}_Smile", (0.132, hc - 0.058, 0.0), 0.04, m_mouth):
        H(o)
    # cheeks
    m_cheek = make_mat(f"{p}_Cheek", "#E58C7A", roughness=0.7, metallic=0.0)
    for s in (-1.0, 1.0):
        H(gsphere(f"{p}_Cheek{s}", 0.02, (0.112, hc - 0.03, s * 0.088), m_cheek, segs=10, rings=6, gscale=(0.4, 0.7, 1.0)))

    # Headwear / hair silhouettes (colour-blind cues)
    if headwear == "beanie":
        m_hat = make_mat(f"{p}_Beanie", "#F2C14E", roughness=0.82, metallic=0.0)
        H(gsphere(f"{p}_BeanieDome", 0.152, (-0.004, hc + 0.03, 0.0), m_hat, segs=22, rings=12, gscale=(1.0, 0.86, 1.0)))
        H(make_torus(f"{p}_BeanieCuff", 0.146, 0.026, G(-0.004, hc + 0.045, 0.0), m_hat, major_seg=24, minor_seg=8, scale_xyz=(1.0, 1.0, 1.0)))
        H(gsphere(f"{p}_Pom", 0.044, (-0.03, hc + 0.175, 0.0), m_hat, segs=12, rings=8))
        # hair fringe at the back/sides under the beanie
        H(gsphere(f"{p}_HairBack", 0.12, (-0.05, hc - 0.02, 0.0), m_hair, segs=16, rings=10, gscale=(0.85, 0.95, 1.08)))
    elif headwear == "sunhat":
        m_hat = make_mat(f"{p}_Sunhat", "#F3E3B8", roughness=0.8, metallic=0.0)
        m_band = make_mat(f"{p}_SunhatBand", "#8A5A2B", roughness=0.7, metallic=0.0)
        H(glathe_y(f"{p}_Brim", [(0.0, hc + 0.07), (0.25, hc + 0.07), (0.265, hc + 0.078), (0.25, hc + 0.092), (0.0, hc + 0.092)], 30, m_hat, gscale_xz=(1.05, 1.0)))
        H(glathe_y(f"{p}_Crown", [(0.15, hc + 0.085), (0.15, hc + 0.19), (0.13, hc + 0.215), (0.0, hc + 0.222)], 24, m_hat))
        H(glathe_y(f"{p}_Band", [(0.152, hc + 0.09), (0.154, hc + 0.12), (0.15, hc + 0.12)], 24, m_band))
        H(gsphere(f"{p}_HairBack", 0.118, (-0.05, hc - 0.03, 0.0), m_hair, segs=16, rings=10, gscale=(0.85, 0.9, 1.08)))
    elif headwear == "bob":
        H(gsphere(f"{p}_HairCrown", 0.152, (-0.006, hc + 0.028, 0.0), m_hair, segs=22, rings=14, gscale=(1.0, 0.92, 1.02)))
        for s in (-1.0, 1.0):
            H(gsphere(f"{p}_HairBob{s}", 0.088, (-0.02, hc - 0.04, s * 0.108), m_hair, segs=16, rings=10, gscale=(0.95, 1.45, 0.7)))
        H(gsphere(f"{p}_HairBack", 0.125, (-0.07, hc - 0.04, 0.0), m_hair, segs=18, rings=12, gscale=(0.75, 1.35, 1.05)))
        H(gsphere(f"{p}_Fringe", 0.07, (0.085, hc + 0.095, 0.0), m_hair, segs=14, rings=8, gscale=(0.7, 0.5, 1.5)))
    elif headwear == "cap":
        m_hat = make_mat(f"{p}_Cap", "#FACC15", roughness=0.78, metallic=0.0)
        H(gsphere(f"{p}_CapDome", 0.152, (-0.006, hc + 0.035, 0.0), m_hat, segs=22, rings=12, gscale=(1.0, 0.8, 1.0)))
        H(gbox(f"{p}_CapPeak", (0.15, 0.022, 0.19), (0.17, hc + 0.06, 0.0), 0.01, m_hat))
        H(gsphere(f"{p}_CapButton", 0.018, (-0.006, hc + 0.158, 0.0), m_hat, segs=10, rings=6))
        H(gsphere(f"{p}_HairBack", 0.118, (-0.055, hc - 0.03, 0.0), m_hair, segs=16, rings=10, gscale=(0.85, 0.9, 1.08)))

    # Arms: hang straight down from shoulders so pose rotations swing them naturally
    for side, s in (("left", -1.0), ("right", 1.0)):
        piv = (0.02, SH_Y, s * 0.25)
        a = empty(f"{side}Arm", piv, torso)
        z = s * 0.25
        attach(gsphere(f"{p}_{side}Shoulder", 0.064, (0.02, SH_Y - 0.005, z), m_shirt, segs=14, rings=10), piv, a)
        attach(gcapsule(f"{p}_{side}Sleeve", (0.02, SH_Y - 0.01, z), (0.03, 0.84, z * 1.02), 0.058, 0.05, m_shirt, segs=14), piv, a)
        attach(gcapsule(f"{p}_{side}Cuff", (0.03, 0.84, z * 1.02), (0.035, 0.765, z * 1.02), 0.05, 0.047, m_acc, segs=14), piv, a)
        attach(gsphere(f"{p}_{side}Hand", 0.056, (0.045, 0.715, z * 1.02), m_skin, segs=14, rings=10, gscale=(1.05, 1.0, 0.9)), piv, a)

    export_glb(f"{key}.glb")


CHARACTERS = {
    # key: shirt, accent, trousers, skin, hair, headwear, scarf, vest
    "sam": dict(shirt="#E0705A", shirt_accent="#F4A58F", trousers="#263548", skin="#C6865C", hair="#2B211C", headwear="beanie"),
    "alex": dict(shirt="#E0A030", shirt_accent="#F6CF7A", trousers="#2C3E50", skin="#8D5524", hair="#1E1A18", headwear="sunhat", vest="#3E5C50"),
    "mia": dict(shirt="#149E92", shirt_accent="#7FE0D3", trousers="#1E293B", skin="#E8B896", hair="#3A2630", headwear="bob", scarf="#F6E7C1"),
    "noah": dict(shirt="#6A5ACD", shirt_accent="#A79BEF", trousers="#1F2937", skin="#6F4329", hair="#17130F", headwear="cap"),
}


def render_preview(out_path):
    reset_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 40
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 700
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = hex_rgba("#1B2C45")
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    mat_floor = make_mat("Floor", "#22344F", roughness=0.8)
    make_box("Floor", (20, 20, 0.1), (0, 0, -0.05), bevel=0, mat=mat_floor)
    for i, key in enumerate(CHARACTERS):
        before = set(scene.objects)
        bpy.ops.import_scene.gltf(filepath=str(OUT / f"{key}.glb"))
        added = [o for o in scene.objects if o not in before]
        for o in added:
            if o.parent is None:
                o.location.y += (i - 1.5) * 0.8
    for name, loc, energy, col in (("Key", (4, -5, 6), 900, "#FFF4E6"), ("Fill", (5, 4, 3), 400, "#CFE4FF")):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.size = 5
        ld.color = hex_rgba(col)[:3]
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0.9)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cd = bpy.data.cameras.new("C")
    cd.lens = 50
    co = bpy.data.objects.new("C", cd)
    bpy.context.collection.objects.link(co)
    co.location = (5.2, 0.0, 1.25)
    co.rotation_euler = (Vector((0, 0, 0.85)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = co
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


def main():
    for key, cfg in CHARACTERS.items():
        build_character(key, **cfg)
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if "--preview" in argv:
        render_preview(Path(argv[argv.index("--preview") + 1]))


main()
