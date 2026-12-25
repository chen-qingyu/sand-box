"""Build the illustrative LC-9 launch complex used by the local pad stage.

Run from Blender's Python console or via the official Blender MCP:
    exec(open(".../build_launch_complex.py", encoding="utf-8").read(), globals())

Axes while modelling: +X east, +Y north, +Z up, metres. The glTF exporter
turns Blender's +Z into three.js +Y and +Y into -Z, which is exactly the
east/up/south frame consumed by src/scene/launchFrame.ts.

This is an original, reference-led visual reconstruction. It is not an
official site survey and it deliberately contains no non-public drawings,
unit numbers or operational markings.
"""

from collections import defaultdict
from pathlib import Path
import math

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUT_GLB = ROOT / "public" / "models" / "lc9" / "launch_complex.glb"
OUT_BLEND = ROOT / "tools" / "blender" / "launch_complex.blend"

PAD_TOP = 2.4
APRON_TOP = 0.18
ROAD_TOP = 0.12

STATIC = []
EXPORT_OBJECTS = []
MAT = {}


def reset_scene():
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for collection in (
        bpy.data.meshes,
        bpy.data.curves,
        bpy.data.cameras,
        bpy.data.lights,
        bpy.data.materials,
    ):
        for block in list(collection):
            if block.users == 0:
                collection.remove(block)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.cursor.location = (0, 0, 0)


def srgb_channel(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def linear(hex_color):
    value = hex_color.lstrip("#")
    return tuple(srgb_channel(int(value[i : i + 2], 16) / 255.0) for i in (0, 2, 4))


def make_material(name, color, metallic=0.0, roughness=0.55, emission=None, emission_strength=0.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.diffuse_color = (*linear(color), 1.0)
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*linear(color), 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*linear(emission), 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return material


def setup_materials():
    MAT["concrete"] = make_material("Concrete", "#92918a", 0.0, 0.93)
    MAT["concrete_dark"] = make_material("ConcreteDark", "#5f615f", 0.0, 0.95)
    MAT["asphalt"] = make_material("Asphalt", "#292d30", 0.0, 0.94)
    MAT["road_line"] = make_material("RoadLine", "#c8c8bb", 0.0, 0.8)
    MAT["blue"] = make_material("SteelBlue", "#1c365f", 0.48, 0.42)
    MAT["blue_light"] = make_material("SteelBlueLight", "#2e5588", 0.36, 0.46)
    MAT["steel"] = make_material("SteelPale", "#aab1b4", 0.52, 0.43)
    MAT["steel_dark"] = make_material("SteelDark", "#2a3038", 0.72, 0.44)
    MAT["steel_gray"] = make_material("SteelGray", "#6c737a", 0.82, 0.37)
    MAT["white"] = make_material("WhitePaint", "#d3d4ce", 0.12, 0.58)
    MAT["roof"] = make_material("RoofDark", "#3d464e", 0.28, 0.68)
    MAT["red"] = make_material("CraneRed", "#b63127", 0.2, 0.48)
    MAT["yellow"] = make_material("SafetyYellow", "#d8a323", 0.25, 0.5)
    MAT["orange"] = make_material("HazardOrange", "#de7629", 0.12, 0.6)
    MAT["tire"] = make_material("TruckTire", "#131416", 0.0, 0.9)
    MAT["glass"] = make_material("VehicleGlass", "#101d2b", 0.46, 0.12)
    MAT["tank"] = make_material("TankSilver", "#b9c1c5", 0.68, 0.31)
    MAT["tank_band"] = make_material("TankBand", "#c9472d", 0.22, 0.5)
    MAT["fire"] = make_material("FireRed", "#b21f1c", 0.22, 0.45)
    MAT["ladder"] = make_material("LadderMetal", "#c9cccd", 0.72, 0.36)

    MAT["warm"] = make_material("WarmLight", "#ffd093", 0.0, 0.38, "#ffab61", 4.0)
    MAT["window"] = make_material("WindowLight", "#ffd7a4", 0.0, 0.42, "#ffd1a0", 1.25)
    MAT["cool"] = make_material("CoolLight", "#e8f2ff", 0.0, 0.3, "#dbe9ff", 2.25)
    MAT["amber"] = make_material("AmberBeacon", "#ffb13d", 0.0, 0.44, "#ffae38", 2.6)
    MAT["red_light"] = make_material("RedBeacon", "#ff5348", 0.0, 0.42, "#ff4238", 4.2)


# ---------------------------------------------------------------------------
# Small geometry helpers
# ---------------------------------------------------------------------------


def _group(parts):
    return STATIC if parts is None else parts


def box(name, size, location, material, rotation=None, parts=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    if rotation is not None:
        obj.rotation_euler = rotation
    obj.data.materials.append(material)
    _group(parts).append(obj)
    return obj


def cylinder(name, radius, depth, location, material, rotation=None, vertices=16, parts=None):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices,
        radius=radius,
        depth=depth,
        location=location,
        rotation=rotation or (0, 0, 0),
    )
    obj = bpy.context.object
    obj.name = name
    obj.data.materials.append(material)
    _group(parts).append(obj)
    return obj


def sphere(name, radius, location, material, scale=None, rotation=None, segments=20, rings=12, parts=None):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments,
        ring_count=rings,
        radius=radius,
        location=location,
        rotation=rotation or (0, 0, 0),
    )
    obj = bpy.context.object
    obj.name = name
    if scale is not None:
        obj.scale = scale
    obj.data.materials.append(material)
    _group(parts).append(obj)
    return obj


def beam(p1, p2, thickness, material, parts=None, depth=None):
    start = Vector(p1)
    end = Vector(p2)
    direction = end - start
    length = direction.length
    if length < 1e-4:
        return None
    bpy.ops.mesh.primitive_cube_add(size=1, location=(start + end) * 0.5)
    obj = bpy.context.object
    obj.name = "Beam"
    obj.scale = (thickness, depth if depth is not None else thickness, length)
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
    obj.data.materials.append(material)
    _group(parts).append(obj)
    return obj


def pipe(p1, p2, radius, material, vertices=8, parts=None):
    start = Vector(p1)
    end = Vector(p2)
    direction = end - start
    length = direction.length
    if length < 1e-4:
        return None
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices,
        radius=radius,
        depth=length,
        location=(start + end) * 0.5,
    )
    obj = bpy.context.object
    obj.name = "Pipe"
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
    obj.data.materials.append(material)
    _group(parts).append(obj)
    return obj


def join_parts(parts, name, pivot=(0, 0, 0)):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = f"{name}Mesh"
    saved_cursor = bpy.context.scene.cursor.location.copy()
    bpy.context.scene.cursor.location = pivot
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    bpy.context.scene.cursor.location = saved_cursor
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return obj


def apply_bevel(obj, width=0.04):
    mod = obj.modifiers.new("SoftEdges", "BEVEL")
    mod.width = width
    mod.segments = 1
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(28)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)


# ---------------------------------------------------------------------------
# Pad, roads and hardstand
# ---------------------------------------------------------------------------


def build_pad():
    # The 12 x 12 m flame opening is left open in the middle of the slab.
    box("PadSlab_L", (29.0, 66.0, PAD_TOP), (-20.5, 0, PAD_TOP / 2), MAT["concrete"])
    box("PadSlab_R", (29.0, 66.0, PAD_TOP), (20.5, 0, PAD_TOP / 2), MAT["concrete"])
    box("PadSlab_N", (12.0, 27.0, PAD_TOP), (0, 19.5, PAD_TOP / 2), MAT["concrete"])
    box("PadSlab_S", (12.0, 27.0, PAD_TOP), (0, -19.5, PAD_TOP / 2), MAT["concrete"])
    box("FlamePitFloor", (12.0, 12.0, 0.2), (0, 0, -0.1), MAT["steel_dark"])
    box("BlueLaunchFrame_l", (1.25, 13.6, 0.55), (-6.25, 0, PAD_TOP + 0.31), MAT["blue"])
    box("BlueLaunchFrame_r", (1.25, 13.6, 0.55), (6.25, 0, PAD_TOP + 0.31), MAT["blue_light"])
    box("BlueLaunchFrame_n", (11.3, 1.25, 0.55), (0, 6.25, PAD_TOP + 0.31), MAT["blue_light"])
    box("BlueLaunchFrame_s", (11.3, 1.25, 0.55), (0, -6.25, PAD_TOP + 0.31), MAT["blue"])

    # Expansion joints and edge markings.
    for x in (-31.0, -23.0, -15.0, 15.0, 23.0, 31.0):
        box("PadJoint", (0.055, 64.0, 0.012), (x, 0, PAD_TOP + 0.006), MAT["concrete_dark"])
    for y in (-31.0, -23.0, -15.0, 15.0, 23.0, 31.0):
        box("PadJoint", (68.0, 0.055, 0.012), (0, y, PAD_TOP + 0.006), MAT["concrete_dark"])
    for y in (-7.5, 7.5):
        box("PadHazard", (0.16, 1.5, 0.018), (0, y, PAD_TOP + 0.52), MAT["yellow"])
    for x in (-7.5, 7.5):
        box("PadHazard", (1.5, 0.16, 0.018), (x, 0, PAD_TOP + 0.52), MAT["yellow"])

    # Access roads and the vehicle apron. The apron top is ~2.2 m below the
    # launch deck, so the two scales read as a real raised pad.
    box("Apron", (42.0, 38.0, APRON_TOP), (55.0, -27.0, APRON_TOP / 2), MAT["asphalt"])
    box("Road_South", (190.0, 14.0, ROAD_TOP), (5.0, -68.0, ROAD_TOP / 2), MAT["asphalt"])
    box("Road_East", (11.0, 168.0, ROAD_TOP), (82.0, -12.0, ROAD_TOP / 2), MAT["asphalt"])
    box("ApronLink", (20.0, 10.0, ROAD_TOP + 0.02), (62.0, -52.0, (ROAD_TOP + 0.02) / 2), MAT["asphalt"])
    for i in range(15):
        box("RoadDash", (4.2, 0.16, 0.012), (-82.0 + i * 12.0, -68.0, ROAD_TOP + 0.01), MAT["road_line"])
    for i in range(6):
        box("ParkingBay", (0.1, 30.0, 0.012), (42.0 + i * 6.6, -28.0, APRON_TOP + 0.006), MAT["road_line"])
    for x in (40.0, 69.0):
        box("ParkingEdge", (0.12, 34.0, 0.012), (x, -27.0, APRON_TOP + 0.008), MAT["road_line"])

    # Modest perimeter fence along the road side.
    for i in range(19):
        x = -64.0 + i * 7.5
        box("FencePost", (0.08, 0.08, 1.25), (x, -58.4, 0.625), MAT["steel_gray"])
    box("FenceRailTop", (138.0, 0.045, 0.045), (3.0, -58.4, 1.2), MAT["steel_gray"])
    box("FenceRailMid", (138.0, 0.035, 0.035), (3.0, -58.4, 0.62), MAT["steel_gray"])


# ---------------------------------------------------------------------------
# Service tower, arms and crane
# ---------------------------------------------------------------------------


TOWER_X = -14.2
TOWER_Y = 0.0
TOWER_W = 11.0
TOWER_D = 10.0
TOWER_TOP = 84.0
TOWER_LEVELS = [PAD_TOP + (TOWER_TOP - PAD_TOP) * i / 12.0 for i in range(13)]


def build_tower():
    x0, y0 = TOWER_X, TOWER_Y
    xw, xe = x0 - TOWER_W / 2, x0 + TOWER_W / 2
    ys, yn = y0 - TOWER_D / 2, y0 + TOWER_D / 2
    zmid = (PAD_TOP + TOWER_TOP) / 2
    height = TOWER_TOP - PAD_TOP

    for cx in (xw, xe):
        for cy in (ys, yn):
            box("TowerColumn", (0.72, 0.72, height), (cx, cy, zmid), MAT["blue"])

    for index, z in enumerate(TOWER_LEVELS[1:], start=1):
        for yy in (ys, yn):
            beam((xw, yy, z), (xe, yy, z), 0.34, MAT["steel"], depth=0.3)
        for xx in (xw, xe):
            beam((xx, ys, z), (xx, yn, z), 0.34, MAT["steel"], depth=0.3)
        # Slab over the dark core, and a slim pale railing around the two
        # camera-facing sides.
        box("TowerDeck", (TOWER_W + 0.7, TOWER_D + 0.7, 0.22), (x0, y0, z), MAT["steel"])
        rail_y = ys - 0.31
        rail_x = xe + 0.31
        box("TowerRail", (TOWER_W + 0.7, 0.055, 0.055), (x0, rail_y, z + 1.08), MAT["steel_gray"])
        box("TowerRail", (0.055, TOWER_D + 0.7, 0.055), (rail_x, y0, z + 1.08), MAT["steel_gray"])
        for k in range(6):
            rx = xw - 0.31 + (TOWER_W + 0.62) * k / 5.0
            box("TowerRailPost", (0.055, 0.055, 1.05), (rx, rail_y, z + 0.55), MAT["steel_gray"])
        for k in range(5):
            ry = ys - 0.31 + (TOWER_D + 0.62) * k / 4.0
            box("TowerRailPost", (0.055, 0.055, 1.05), (rail_x, ry, z + 0.55), MAT["steel_gray"])

    # Lattice diagonals on three visible faces.
    for bay in range(12):
        z0, z1 = TOWER_LEVELS[bay], TOWER_LEVELS[bay + 1]
        if bay % 2 == 0:
            beam((xw, ys, z0), (xe, ys, z1), 0.17, MAT["steel_gray"])
            beam((xe, ys, z0), (xe, yn, z1), 0.17, MAT["steel_gray"])
            beam((xw, ys, z0), (xw, yn, z1), 0.17, MAT["steel_gray"])
        else:
            beam((xe, ys, z0), (xw, ys, z1), 0.17, MAT["steel_gray"])
            beam((xe, yn, z0), (xe, ys, z1), 0.17, MAT["steel_gray"])
            beam((xw, yn, z0), (xw, ys, z1), 0.17, MAT["steel_gray"])

    core_w = TOWER_W - 1.8
    core_d = TOWER_D - 1.8
    box(
        "TowerCore",
        (core_w, core_d, height - 1.4),
        (x0, y0, PAD_TOP + (height - 1.4) / 2),
        MAT["steel_dark"],
    )

    # Warm equipment-room windows; a few dark panes keep the pattern irregular.
    front_y = y0 - core_d / 2 - 0.03
    east_x = x0 + core_w / 2 + 0.03
    for level in range(1, 12):
        zz = TOWER_LEVELS[level] + 2.15
        for j, dx in enumerate((-3.35, -1.68, 0.0, 1.68, 3.35)):
            on = (level * 3 + j) % 4 != 0
            box(
                "TowerWindow",
                (0.76, 0.065, 0.34),
                (x0 + dx, front_y, zz),
                MAT["warm" if on else "glass"],
            )
        for j, dy in enumerate((-2.7, -0.9, 0.9, 2.7)):
            on = (level + j * 2) % 3 != 0
            box(
                "TowerWindow",
                (0.065, 0.78, 0.34),
                (east_x, y0 + dy, zz),
                MAT["warm" if on else "glass"],
            )
        # Cable trays / gas lines along the east face.
    for dy in (-3.9, 3.9):
        pipe((xe + 0.08, y0 + dy, PAD_TOP + 0.4), (xe + 0.08, y0 + dy, TOWER_TOP - 2.0), 0.075, MAT["steel"], parts=STATIC)

    # Ground hardstand supports under the service tower's corners.
    for cx in (xw, xe):
        for cy in (ys, yn):
            box("TowerFoot", (1.5, 1.5, 0.35), (cx, cy, PAD_TOP + 0.175), MAT["steel_dark"])

    build_tower_crane()


def build_tower_crane():
    x0, y0 = TOWER_X, TOWER_Y
    box("CraneMast", (0.8, 0.8, 8.6), (x0, y0, TOWER_TOP + 4.3), MAT["red"])
    box("CraneSlew", (2.6, 2.3, 0.38), (x0, y0, TOWER_TOP + 0.42), MAT["red"])
    box("CraneCab", (2.1, 1.5, 1.7), (x0 + 1.3, y0 - 0.25, TOWER_TOP + 2.0), MAT["red"])
    box("CraneCabWindow", (0.05, 1.1, 0.58), (x0 + 2.36, y0 - 0.25, TOWER_TOP + 2.25), MAT["glass"])
    box("CraneJib", (20.5, 0.48, 0.58), (x0 + 2.5, y0, TOWER_TOP + 8.4), MAT["red"])
    box("CraneJibTip", (3.0, 0.25, 0.34), (x0 + 14.1, y0, TOWER_TOP + 8.4), MAT["red"])
    box("CraneCounterJib", (9.5, 0.62, 0.55), (x0 - 7.6, y0, TOWER_TOP + 8.2), MAT["red"])
    box("CraneCounterweight", (1.5, 1.25, 1.35), (x0 - 10.2, y0, TOWER_TOP + 7.45), MAT["steel_dark"])
    pipe((x0, y0, TOWER_TOP + 11.2), (x0 + 12.0, y0, TOWER_TOP + 8.6), 0.035, MAT["steel_dark"], parts=STATIC)
    pipe((x0, y0, TOWER_TOP + 11.2), (x0 - 11.5, y0, TOWER_TOP + 8.45), 0.035, MAT["steel_dark"], parts=STATIC)
    pipe((x0 + 12.4, y0, TOWER_TOP + 8.05), (x0 + 12.4, y0, TOWER_TOP - 8.5), 0.052, MAT["steel_dark"], parts=STATIC)
    box("CraneHook", (0.55, 0.45, 0.7), (x0 + 12.4, y0, TOWER_TOP - 8.9), MAT["yellow"])
    box("CraneBlock", (0.36, 0.34, 0.22), (x0 + 12.4, y0, TOWER_TOP - 8.1), MAT["steel_dark"])
    box("CraneCableTie", (1.5, 0.06, 0.06), (x0 + 0.2, y0, TOWER_TOP + 11.15), MAT["steel_dark"])
    sphere("CraneBeacon", 0.25, (x0, y0, TOWER_TOP + 12.15), MAT["red_light"], segments=12, rings=6)


def build_arm(name, height, reach, material):
    parts = []
    # Built at local origin, then parented to the pivot at the tower's east face.
    for side in (-0.42, 0.42):
        beam((0.0, side, 0.31), (reach, side, 0.31), 0.18, material, parts=parts)
        beam((0.0, side, -0.31), (reach, side, -0.31), 0.18, material, parts=parts)
    for i in range(2, max(3, int(reach / 1.1))):
        xx = i * 1.1
        beam((xx, -0.42, 0.31), (xx, 0.42, 0.31), 0.11, MAT["steel"], parts=parts)
        beam((xx, -0.42, -0.31), (xx, 0.42, -0.31), 0.11, MAT["steel"], parts=parts)
        beam((xx, -0.42, -0.31), (xx, -0.42, 0.31), 0.1, MAT["steel"], parts=parts)
        if i % 2 == 0:
            beam((xx - 1.1, -0.42, -0.31), (xx, -0.42, 0.31), 0.075, MAT["steel_gray"], parts=parts)
            beam((xx - 1.1, 0.42, 0.31), (xx, 0.42, -0.31), 0.075, MAT["steel_gray"], parts=parts)
    # The clamp at the rocket end.
    box("ArmClamp", (0.55, 1.25, 0.92), (reach - 0.15, 0, 0), MAT["yellow"], parts=parts)
    box("ArmPivot", (0.7, 1.1, 1.05), (0, 0, 0), MAT["blue_light"], parts=parts)
    obj = join_parts(parts, name, pivot=(0, 0, 0))
    obj.location = (TOWER_X + TOWER_W / 2 + 0.28, TOWER_Y, height)
    return obj


def build_arms():
    EXPORT_OBJECTS.append(build_arm("ArmLower", PAD_TOP + 16.4, 7.35, MAT["blue_light"]))
    EXPORT_OBJECTS.append(build_arm("ArmAux", PAD_TOP + 28.5, 6.95, MAT["steel"]))
    EXPORT_OBJECTS.append(build_arm("ArmUpper", PAD_TOP + 37.8, 6.95, MAT["blue"]))


# ---------------------------------------------------------------------------
# Support buildings and the surrounding site
# ---------------------------------------------------------------------------


def build_hall(name, x, y, width, depth, height, wall, roof, glowing_windows=True):
    box(f"{name}_Body", (width, depth, height), (x, y, height / 2), wall)
    box(f"{name}_Roof", (width + 1.0, depth + 1.0, 0.45), (x, y, height + 0.22), roof)
    front_y = y - depth / 2 - 0.035
    count = max(4, int(width / 3.2))
    for i in range(count):
        xx = x - width / 2 + (i + 0.5) * width / count
        on = glowing_windows and (i * 5 + len(name)) % 4 != 0
        box(
            f"{name}_Window",
            (1.25, 0.07, 0.72),
            (xx, front_y, height * 0.61),
            MAT["window" if on else "glass"],
        )
    box(f"{name}_Band", (width + 0.03, 0.06, 0.34), (x, front_y - 0.02, height * 0.83), MAT["blue"])
    # Two small roof plant units and a door for scale.
    box(f"{name}_RoofUnitA", (3.2, 2.2, 1.15), (x - width * 0.25, y + 1.0, height + 1.03), MAT["steel_gray"])
    box(f"{name}_RoofUnitB", (1.8, 1.5, 0.85), (x + width * 0.22, y - 0.5, height + 0.88), MAT["steel_gray"])
    box(f"{name}_Door", (1.7, 0.09, 2.55), (x + width * 0.32, front_y - 0.03, 1.28), MAT["steel_dark"])


def build_buildings():
    build_hall("HallNorth", 25.0, 63.0, 35.0, 16.0, 11.0, MAT["white"], MAT["roof"])
    build_hall("HallWest", -56.0, 55.0, 27.0, 13.0, 8.3, MAT["steel"], MAT["roof"])
    build_hall("BunkerEast", 56.5, 45.0, 17.0, 10.0, 6.4, MAT["concrete_dark"], MAT["roof"], False)
    build_hall("HallFar", -2.0, 112.0, 51.0, 18.0, 9.8, MAT["white"], MAT["roof"], False)

    # Water tower.
    wx, wy = -78.0, 10.0
    for dx in (-2.8, 2.8):
        for dy in (-2.8, 2.8):
            beam((wx + dx, wy + dy, 0), (wx + dx * 0.48, wy + dy * 0.48, 28.0), 0.28, MAT["steel_gray"])
    for zz in (9.0, 19.0, 27.5):
        half = 2.8 - 2.8 * 0.52 * zz / 28.0
        for s in (-1, 1):
            box("WaterTowerBrace", (half * 2, 0.12, 0.12), (wx, wy + s * half, zz), MAT["steel_gray"])
            box("WaterTowerBrace", (0.12, half * 2, 0.12), (wx + s * half, wy, zz), MAT["steel_gray"])
    cylinder("WaterTowerTank", 4.7, 8.4, (wx, wy, 32.7), MAT["white"], vertices=32)
    cylinder("WaterTowerBand", 4.74, 0.35, (wx, wy, 32.2), MAT["blue"], vertices=32)
    bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=4.95, radius2=0.3, depth=2.0, location=(wx, wy, 37.9))
    cap = bpy.context.object
    cap.name = "WaterTowerRoof"
    cap.data.materials.append(MAT["roof"])
    STATIC.append(cap)
    pipe((wx, wy, 36.8), (wx, wy, 39.0), 0.11, MAT["steel_gray"])

    # Spherical propellant tanks on simple supports.
    for index, (tx, ty) in enumerate(((-52.0, 17.0), (-63.0, 21.0))):
        sphere(f"TankSphere{index}", 4.3, (tx, ty, 7.3), MAT["tank"], segments=28, rings=16)
        cylinder(f"TankSkirt{index}", 3.4, 3.3, (tx, ty, 1.65), MAT["steel_gray"], vertices=24)
        for dx, dy in ((-2.8, 0), (2.8, 0), (0, 2.8), (0, -2.8)):
            box("TankFoot", (0.5, 0.5, 0.35), (tx + dx, ty + dy, 0.175), MAT["steel_dark"])
    # Pipe runs from the tank farm towards the service tower.
    for i, offset in enumerate((-0.6, 0.0, 0.6)):
        pipe((-49.0 + i, 17.0 + offset, 0.5), (-22.0 + i, 34.5 + offset, 0.5), 0.13, MAT["steel"], vertices=8)
        pipe((-49.0 + i, 17.0 + offset, 0.5), (-49.0 + i, 17.0 + offset, 1.8), 0.13, MAT["steel"], vertices=8)


def build_lightning_masts():
    for index, (mx, my, top) in enumerate(((46.0, -2.0, 110.0), (-47.0, -8.0, 106.0), (19.0, 43.0, 108.0))):
        base_half = 1.35
        top_half = 0.25
        bays = 13
        def half_at(zz):
            return base_half + (top_half - base_half) * zz / top
        def corners(zz, half=None):
            h = half_at(zz) if half is None else half
            return [
                Vector((mx - h, my - h, zz)),
                Vector((mx + h, my - h, zz)),
                Vector((mx + h, my + h, zz)),
                Vector((mx - h, my + h, zz)),
            ]
        for k in range(bays):
            z0 = top * k / bays
            z1 = top * (k + 1) / bays
            c0, c1 = corners(z0), corners(z1)
            for i in range(4):
                beam(c0[i], c1[i], 0.15, MAT["steel_gray"])
            for i in range(4):
                j = (i + 1) % 4
                beam(c1[i], c1[j], 0.09, MAT["steel_gray"])
                if (k + i) % 2 == 0:
                    beam(c0[i], c1[j], 0.065, MAT["steel_gray"])
                else:
                    beam(c0[j], c1[i], 0.065, MAT["steel_gray"])
        box("MastHead", (1.1, 1.1, 0.16), (mx, my, top + 0.1), MAT["steel_gray"])
        sphere(f"MastBeacon{index}", 0.28, (mx, my, top + 0.48), MAT["red_light"], segments=12, rings=6)


def flood_mast(x, y, height=19.0):
    cylinder("FloodPole", 0.19, height, (x, y, height / 2), MAT["steel_gray"], vertices=12)
    box("FloodHeadBar", (0.22, 2.6, 0.18), (x + 0.1, y, height + 0.16), MAT["steel_dark"])
    for dy in (-0.9, 0.0, 0.9):
        box("FloodLamp", (0.32, 0.4, 0.44), (x + 0.24, y + dy, height + 0.15), MAT["cool"])
    box("FloodFoot", (0.8, 0.8, 0.25), (x, y, 0.125), MAT["steel_dark"])


def build_floodlights():
    for x, y, h in ((31.0, 37.0, 21.0), (-38.0, 35.0, 19.0), (33.0, -36.0, 19.0), (-35.0, -35.0, 21.0)):
        flood_mast(x, y, h)


# ---------------------------------------------------------------------------
# Locally modelled ground vehicles
# ---------------------------------------------------------------------------


def wheel_set(parts, xs, half_track=1.23, radius=0.53, width=0.36):
    for x in xs:
        for side in (-1, 1):
            cylinder(
                "Wheel",
                radius,
                width,
                (x, side * half_track, radius),
                MAT["tire"],
                rotation=(math.pi / 2, 0, 0),
                vertices=16,
                parts=parts,
            )
            cylinder(
                "WheelHub",
                radius * 0.44,
                width + 0.02,
                (x, side * (half_track + 0.01), radius),
                MAT["steel_gray"],
                rotation=(math.pi / 2, 0, 0),
                vertices=12,
                parts=parts,
            )


def finish_vehicle(name, parts, x, y, heading, z=APRON_TOP, bevel=0.035):
    obj = join_parts(parts, name, pivot=(0, 0, 0))
    if bevel:
        apply_bevel(obj, bevel)
    obj.location = (x, y, z)
    obj.rotation_euler[2] = math.radians(heading)
    EXPORT_OBJECTS.append(obj)
    return obj


def build_telemetry_van(name, x, y, heading, dish=True):
    parts = []
    wheel_set(parts, (2.95, -1.4, -3.15), half_track=1.22, radius=0.52)
    box("VanChassis", (8.4, 2.15, 0.48), (0, 0, 1.0), MAT["steel_dark"], parts=parts)
    box("VanCab", (2.15, 2.42, 2.15), (3.15, 0, 2.0), MAT["white"], parts=parts)
    box("VanCargo", (6.0, 2.48, 2.72), (-1.3, 0, 2.39), MAT["white"], parts=parts)
    for sy in (-1, 1):
        box("VanStripe", (5.94, 0.05, 0.42), (-1.3, sy * 1.245, 1.96), MAT["blue"], parts=parts)
        box("VanStripe", (5.94, 0.05, 0.08), (-1.3, sy * 1.245, 1.66), MAT["orange"], parts=parts)
        box("VanCabWindow", (0.9, 0.045, 0.64), (3.2, sy * 1.225, 2.47), MAT["glass"], parts=parts)
        box("VanCabStripe", (2.1, 0.045, 0.26), (3.15, sy * 1.225, 1.55), MAT["blue"], parts=parts)
        box("VanTailLight", (0.05, 0.32, 0.22), (-4.315, sy * 0.86, 1.22), MAT["red_light"], parts=parts)
    box("VanWindshield", (0.045, 2.02, 0.64), (4.245, 0, 2.48), MAT["glass"], parts=parts)
    box("VanGrille", (0.05, 1.35, 0.32), (4.25, 0, 1.55), MAT["steel_dark"], parts=parts)
    box("VanBumper", (0.18, 2.38, 0.28), (4.34, 0, 0.92), MAT["steel_dark"], parts=parts)
    for sy in (-0.86, 0.86):
        box("VanHeadlight", (0.045, 0.38, 0.21), (4.255, sy, 1.55), MAT["cool"], parts=parts)
    box("VanRearBumper", (0.15, 2.35, 0.25), (-4.34, 0, 0.9), MAT["steel_dark"], parts=parts)
    box("VanRoofUnit", (1.2, 1.3, 0.22), (-3.3, 0, 3.86), MAT["steel_gray"], parts=parts)
    box("VanBeacon", (0.28, 1.0, 0.12), (3.28, 0, 3.11), MAT["amber"], parts=parts)
    pipe((-3.9, 0.78, 3.76), (-3.9, 0.78, 5.8), 0.027, MAT["steel_dark"], vertices=6, parts=parts)
    pipe((-3.7, -0.76, 3.76), (-3.7, -0.76, 5.35), 0.026, MAT["steel_dark"], vertices=6, parts=parts)
    if dish:
        cylinder("DishPost", 0.17, 0.58, (-0.4, 0, 4.1), MAT["steel_gray"], vertices=12, parts=parts)
        sphere(
            "TelemetryDish",
            1.06,
            (-0.4, 0, 4.62),
            MAT["white"],
            scale=(1.0, 1.0, 0.25),
            rotation=(0, math.radians(-28), 0),
            segments=24,
            rings=12,
            parts=parts,
        )
        pipe((-0.4, 0.0, 4.7), (-0.05, 0.0, 5.25), 0.035, MAT["steel_gray"], vertices=6, parts=parts)
        sphere("DishFeed", 0.15, (-0.05, 0, 5.27), MAT["steel_dark"], segments=10, rings=6, parts=parts)
    return finish_vehicle(name, parts, x, y, heading)


def build_fire_engine(name, x, y, heading):
    parts = []
    wheel_set(parts, (3.15, -0.8, -3.05), half_track=1.24, radius=0.56, width=0.38)
    box("FireChassis", (9.3, 2.3, 0.48), (0, 0, 1.02), MAT["steel_dark"], parts=parts)
    box("FireCab", (2.3, 2.45, 2.4), (3.25, 0, 2.0), MAT["fire"], parts=parts)
    box("FireBody", (6.25, 2.45, 2.62), (-1.3, 0, 2.14), MAT["fire"], parts=parts)
    box("FireRoof", (5.95, 2.35, 0.12), (-1.3, 0, 3.51), MAT["steel_gray"], parts=parts)
    box("FireWindshield", (0.045, 2.05, 0.68), (4.42, 0, 2.48), MAT["glass"], parts=parts)
    box("FireGrille", (0.055, 1.5, 0.46), (4.43, 0, 1.56), MAT["steel_dark"], parts=parts)
    box("FireBumper", (0.22, 2.42, 0.33), (4.51, 0, 0.95), MAT["steel_gray"], parts=parts)
    box("FireLightbar", (0.35, 1.25, 0.15), (3.38, 0, 3.27), MAT["cool"], parts=parts)
    for sy in (-1, 1):
        box("FireWindow", (0.8, 0.045, 0.65), (3.2, sy * 1.23, 2.48), MAT["glass"], parts=parts)
        box("FireYellowStripe", (6.2, 0.045, 0.23), (-1.3, sy * 1.235, 3.05), MAT["yellow"], parts=parts)
        for xx in (-3.1, -1.3, 0.5):
            box("FireShutter", (1.48, 0.045, 1.45), (xx, sy * 1.24, 2.12), MAT["steel"], parts=parts)
            box("FireShutterHandle", (0.75, 0.06, 0.06), (xx, sy * 1.27, 1.57), MAT["steel_dark"], parts=parts)
        box("FireHeadlight", (0.045, 0.35, 0.24), (4.43, sy * 0.87, 1.55), MAT["cool"], parts=parts)
        box("FireTailLight", (0.05, 0.3, 0.22), (-4.445, sy * 0.87, 1.35), MAT["red_light"], parts=parts)
    # Roof ladder.
    for sy in (-0.42, 0.42):
        box("FireLadderRail", (7.1, 0.07, 0.075), (-0.85, sy, 3.86), MAT["ladder"], parts=parts)
    for i in range(12):
        box("FireLadderRung", (0.06, 0.95, 0.055), (-4.28 + i * 0.617, 0, 3.86), MAT["ladder"], parts=parts)
    box("FireRoofLamp", (0.22, 0.3, 0.16), (1.7, 0.82, 3.65), MAT["amber"], parts=parts)
    return finish_vehicle(name, parts, x, y, heading)


def build_tanker(name, x, y, heading):
    parts = []
    wheel_set(parts, (4.1, -2.7, -3.9), half_track=1.24, radius=0.55, width=0.38)
    box("TankerChassis", (11.0, 2.25, 0.46), (0, 0, 1.0), MAT["steel_dark"], parts=parts)
    box("TankerCab", (2.3, 2.45, 2.28), (4.08, 0, 2.02), MAT["white"], parts=parts)
    box("TankerCabStripe", (2.25, 0.05, 0.32), (4.08, -1.23, 1.78), MAT["yellow"], parts=parts)
    box("TankerCabStripe", (2.25, 0.05, 0.32), (4.08, 1.23, 1.78), MAT["yellow"], parts=parts)
    box("TankerWindshield", (0.045, 2.05, 0.65), (5.25, 0, 2.5), MAT["glass"], parts=parts)
    box("TankerBumper", (0.2, 2.4, 0.3), (5.34, 0, 0.94), MAT["steel_dark"], parts=parts)
    for sy in (-1, 1):
        box("TankerSideWindow", (0.8, 0.045, 0.62), (4.02, sy * 1.23, 2.48), MAT["glass"], parts=parts)
        box("TankerHeadlight", (0.045, 0.35, 0.24), (5.26, sy * 0.86, 1.56), MAT["cool"], parts=parts)
    cylinder(
        "TankerTank",
        1.25,
        7.5,
        (-1.35, 0, 2.64),
        MAT["tank"],
        rotation=(0, math.pi / 2, 0),
        vertices=28,
        parts=parts,
    )
    for bx in (-4.25, -1.35, 1.55):
        cylinder(
            "TankerBand",
            1.268,
            0.2,
            (bx, 0, 2.64),
            MAT["tank_band"],
            rotation=(0, math.pi / 2, 0),
            vertices=28,
            parts=parts,
        )
    for sy in (-1.23, 1.23):
        box("TankerHazard", (0.95, 0.035, 0.6), (-1.1, sy, 2.72), MAT["orange"], parts=parts)
        box("TankerSidePipe", (6.1, 0.07, 0.07), (-1.35, sy * 0.94, 1.35), MAT["steel"], parts=parts)
    box("TankerRearLadderA", (0.055, 0.06, 2.25), (-5.13, 0.35, 2.35), MAT["ladder"], parts=parts)
    box("TankerRearLadderB", (0.055, 0.06, 2.25), (-5.13, -0.35, 2.35), MAT["ladder"], parts=parts)
    for i in range(6):
        box("TankerRearRung", (0.05, 0.72, 0.045), (-5.13, 0, 1.38 + i * 0.36), MAT["ladder"], parts=parts)
    return finish_vehicle(name, parts, x, y, heading)


def build_bus(name, x, y, heading):
    parts = []
    wheel_set(parts, (4.15, 3.2, -3.3), half_track=1.27, radius=0.54, width=0.36)
    box("BusBody", (11.2, 2.5, 3.15), (0, 0, 2.02), MAT["white"], parts=parts)
    box("BusRoof", (10.9, 2.36, 0.18), (0, 0, 3.67), MAT["steel_gray"], parts=parts)
    box("BusLowerStripe", (11.15, 0.05, 0.32), (0, -1.26, 1.27), MAT["blue"], parts=parts)
    box("BusLowerStripe", (11.15, 0.05, 0.32), (0, 1.26, 1.27), MAT["blue"], parts=parts)
    box("BusWindshield", (0.05, 2.15, 1.25), (5.58, 0, 2.58), MAT["glass"], parts=parts)
    box("BusBumper", (0.2, 2.45, 0.3), (5.67, 0, 0.96), MAT["steel_dark"], parts=parts)
    for sy in (-1.265, 1.265):
        box("BusWindowBand", (9.45, 0.05, 1.18), (-0.25, sy, 2.68), MAT["glass"], parts=parts)
        for i in range(9):
            box("BusWindowPillar", (0.075, 0.06, 1.23), (-4.85 + i * 1.15, sy * 1.005, 2.68), MAT["white"], parts=parts)
        box("BusHeadlight", (0.045, 0.35, 0.22), (5.59, sy * 0.86, 1.46), MAT["cool"], parts=parts)
        box("BusMiddleLight", (0.33, 0.045, 0.22), (4.3, sy, 1.62), MAT["cool"], parts=parts)
    box("BusRoofAC", (3.8, 1.55, 0.3), (0.6, 0, 3.93), MAT["steel_gray"], parts=parts)
    box("BusRoofAC", (1.6, 1.3, 0.22), (-3.5, 0, 3.88), MAT["steel_gray"], parts=parts)
    return finish_vehicle(name, parts, x, y, heading)


def build_crane(name, x, y, heading):
    parts = []
    wheel_set(parts, (4.0, 2.8, -2.4, -3.8), half_track=1.25, radius=0.57, width=0.4)
    box("CraneChassis", (11.3, 2.45, 0.6), (0, 0, 1.08), MAT["yellow"], parts=parts)
    box("CraneCab", (2.35, 2.45, 2.35), (4.1, 0, 2.14), MAT["yellow"], parts=parts)
    box("CraneCabWhite", (2.32, 2.49, 0.34), (4.1, 0, 1.35), MAT["white"], parts=parts)
    box("CraneWindshield", (0.045, 2.05, 0.62), (5.29, 0, 2.62), MAT["glass"], parts=parts)
    for sy in (-1, 1):
        box("CraneCabWindow", (0.85, 0.045, 0.6), (4.05, sy * 1.23, 2.6), MAT["glass"], parts=parts)
        box("CraneHeadlight", (0.045, 0.35, 0.22), (5.29, sy * 0.85, 1.58), MAT["cool"], parts=parts)
    box("CraneDeck", (7.4, 2.45, 0.23), (-1.3, 0, 1.42), MAT["yellow"], parts=parts)
    box("CraneTurntable", (2.6, 2.2, 0.5), (-1.8, 0, 2.25), MAT["steel_dark"], parts=parts)
    box("CraneHouse", (2.8, 2.25, 1.8), (-1.9, 0, 3.2), MAT["yellow"], parts=parts)
    box("CraneHouseWindow", (1.1, 0.05, 0.7), (-1.9, -1.14, 3.45), MAT["glass"], parts=parts)
    boom_start = Vector((-2.2, 0, 3.9))
    boom_tip = Vector((1.7, 0, 15.1))
    beam(boom_start, boom_tip, 0.62, MAT["yellow"], depth=0.55, parts=parts)
    beam(boom_start + Vector((-0.9, 0, 0.1)), boom_tip + Vector((-0.5, 0, 2.3)), 0.17, MAT["steel_dark"], depth=0.17, parts=parts)
    pipe(boom_tip + Vector((0.15, 0, -0.25)), boom_tip + Vector((0.15, 0, -7.0)), 0.045, MAT["steel_dark"], vertices=6, parts=parts)
    box("CraneHookBlock", (0.52, 0.42, 0.68), (boom_tip.x + 0.15, 0, boom_tip.z - 7.25), MAT["steel_dark"], parts=parts)
    for xx in (-1.8, 2.2):
        for sy in (-1, 1):
            beam((xx, sy * 1.05, 0.9), (xx, sy * 2.55, 0.55), 0.22, MAT["steel_gray"], parts=parts)
            box("CraneOutriggerPad", (0.75, 0.75, 0.12), (xx, sy * 2.55, 0.24), MAT["steel_dark"], parts=parts)
    return finish_vehicle(name, parts, x, y, heading)


def build_vehicles():
    build_telemetry_van("Vehicle_Telemetry_A", 41.5, -16.0, 4.0, True)
    build_telemetry_van("Vehicle_Telemetry_B", 52.0, -15.5, 184.0, True)
    build_telemetry_van("Vehicle_ServiceVan", 62.0, -16.0, 172.0, False)
    build_fire_engine("Vehicle_Fire_A", 43.0, -26.2, 0.0)
    build_fire_engine("Vehicle_Fire_B", 55.2, -26.2, 0.0)
    build_tanker("Vehicle_Tanker_A", 45.8, -36.8, 180.0)
    build_tanker("Vehicle_Tanker_B", 58.4, -37.0, 180.0)
    build_bus("Vehicle_Bus", 67.0, -27.0, 0.0)
    build_crane("Vehicle_Crane", 68.0, -41.4, 0.0)


# ---------------------------------------------------------------------------
# Preview scene and export
# ---------------------------------------------------------------------------


def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def combine_static():
    grouped = defaultdict(list)
    for obj in STATIC:
        material = obj.data.materials[0] if obj.data and obj.data.materials else None
        grouped["Unassigned" if material is None else material.name].append(obj)
    for material_name, parts in grouped.items():
        obj = join_parts(parts, f"Site_{material_name}", pivot=(0, 0, 0))
        EXPORT_OBJECTS.append(obj)


def setup_preview():
    scene = bpy.context.scene
    preview_material = bpy.data.materials.new("LookDevGround")
    preview_material.use_nodes = True
    preview_material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*linear("#5c5b4d"), 1.0)
    preview_material.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.95
    bpy.ops.mesh.primitive_plane_add(size=2000, location=(0, 0, -0.02))
    ground = bpy.context.object
    ground.name = "LookDevGround"
    ground.data.materials.append(preview_material)

    cam_data = bpy.data.cameras.new("LookDevCamera")
    cam = bpy.data.objects.new("LookDevCamera", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (112.0, -190.0, 58.0)
    cam.data.lens = 32.0
    look_at(cam, (2.0, 0.0, 34.0))
    scene.camera = cam

    sun_data = bpy.data.lights.new("LookDevSun", "SUN")
    sun = bpy.data.objects.new("LookDevSun", sun_data)
    scene.collection.objects.link(sun)
    sun.location = (200, -300, 300)
    sun.data.energy = 2.8
    sun.rotation_euler = Vector((-0.35, 0.7, -0.8)).to_track_quat("-Z", "Y").to_euler()
    fill_data = bpy.data.lights.new("LookDevFill", "AREA")
    fill = bpy.data.objects.new("LookDevFill", fill_data)
    scene.collection.objects.link(fill)
    fill.location = (120, -80, 65)
    fill.data.energy = 1800
    fill.data.shape = "DISK"
    fill.data.size = 60
    look_at(fill, (0, 0, 30))

    world = bpy.data.worlds.new("LookDevWorld")
    world.use_nodes = True
    background = world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (0.025, 0.045, 0.085, 1)
    background.inputs["Strength"].default_value = 0.45
    scene.world = world

    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "BLENDER_WORKBENCH"):
        try:
            scene.render.engine = engine
            break
        except Exception:
            continue
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(ROOT / "test-results" / "lc9-blender-preview.png")


def bounds_of(objects):
    xs, ys, zs = [], [], []
    for obj in objects:
        for corner in obj.bound_box:
            world = obj.matrix_world @ Vector(corner)
            xs.append(world.x)
            ys.append(world.y)
            zs.append(world.z)
    return {
        "min": [round(min(xs), 2), round(min(ys), 2), round(min(zs), 2)],
        "max": [round(max(xs), 2), round(max(ys), 2), round(max(zs), 2)],
    }


def main():
    reset_scene()
    setup_materials()
    build_pad()
    build_tower()
    build_arms()
    build_buildings()
    build_lightning_masts()
    build_floodlights()
    build_vehicles()
    combine_static()

    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for obj in EXPORT_OBJECTS:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = EXPORT_OBJECTS[0]
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )

    setup_preview()
    BLEND_DIR = OUT_BLEND.parent
    BLEND_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))

    vertices = sum(len(obj.data.vertices) for obj in EXPORT_OBJECTS)
    polygons = sum(len(obj.data.polygons) for obj in EXPORT_OBJECTS)
    triangles = sum(max(0, len(poly.vertices) - 2) for obj in EXPORT_OBJECTS for poly in obj.data.polygons)
    result = {
        "ok": True,
        "blender": bpy.app.version_string,
        "object_count": len(EXPORT_OBJECTS),
        "vertices": vertices,
        "triangles": triangles,
        "bounds": bounds_of(EXPORT_OBJECTS),
        "glb_bytes": OUT_GLB.stat().st_size,
        "glb": str(OUT_GLB),
        "blend": str(OUT_BLEND),
        "objects": [obj.name for obj in EXPORT_OBJECTS],
    }
    return result


if __name__ == "__main__":
    result = main()
