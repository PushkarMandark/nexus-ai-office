"""Worlds and textures for the Nexus 3D toolkit."""
import json
import math
import os
import random
import shutil

import bpy
from mathutils import Vector, noise

import nexus3d as n


# ── texture ─────────────────────────────────────────────────────────────────
def texture(a):
    """Procedural Blender materials do not leave Blender. Bake them to images that any engine reads."""
    n.load(a.input)
    ms, scene = n.meshes(), bpy.context.scene
    for o in ms:
        if o.data.users > 1:
            o.data = o.data.copy()
        if not [m for m in o.data.materials if m]:
            n.fail(f"{o.name} has no material to bake.")
    n.select(ms)
    if len(ms) > 1:
        bpy.ops.object.join()
    body = bpy.context.object
    arm = body.find_armature()
    n.select([body])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006)
    bpy.ops.object.mode_set(mode="OBJECT")
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.render.bake.margin = max(4, a.size // 128)
    out = os.path.dirname(os.path.abspath(a.output))
    stem = os.path.splitext(os.path.basename(a.output))[0]
    folder = os.path.join(out, "textures")
    os.makedirs(folder, exist_ok=True)
    slots = [m for m in {s.material for s in body.material_slots if s.material}]
    for m in slots:
        m.use_nodes = True
        if not principled(m):
            n.fail(f"Material {m.name} has no Principled BSDF node; bake it with your own script.")
    images = {}
    for key, socket, colour in (("color", "Base Color", True), ("roughness", "Roughness", False), ("metallic", "Metallic", False), ("normal", None, False)):
        img = bpy.data.images.new(f"{stem}_{key}", a.size, a.size, is_data=not colour)
        undo = []
        for m in slots:
            nodes, links = m.node_tree.nodes, m.node_tree.links
            target = nodes.new("ShaderNodeTexImage")
            target.image = img
            nodes.active = target
            undo.append((m, target, None, None))
            if socket:
                # Send the value itself to the surface; a metal's colour bakes black through the usual colour pass.
                surface = next(x for x in nodes if x.type == "OUTPUT_MATERIAL" and x.is_active_output).inputs["Surface"]
                was = surface.links[0].from_socket
                glow = nodes.new("ShaderNodeEmission")
                source = principled(m).inputs[socket]
                if source.links:
                    links.new(source.links[0].from_socket, glow.inputs["Color"])
                else:
                    v = source.default_value
                    glow.inputs["Color"].default_value = tuple(v) if colour else (v, v, v, 1)
                links.new(glow.outputs[0], surface)
                undo[-1] = (m, target, glow, was)
        n.select([body])
        bpy.ops.object.bake(type="EMIT" if socket else "NORMAL")
        for m, target, glow, was in undo:
            nodes, links = m.node_tree.nodes, m.node_tree.links
            nodes.remove(target)
            if glow:
                nodes.remove(glow)
                links.new(was, next(x for x in nodes if x.type == "OUTPUT_MATERIAL" and x.is_active_output).inputs["Surface"])
        img.filepath_raw = os.path.join(folder, f"{img.name}.png")
        img.file_format = "PNG"
        img.save()
        images[key] = img
    pbr = bpy.data.materials.new(f"{stem}_PBR")
    pbr.use_nodes = True
    nodes, links = pbr.node_tree.nodes, pbr.node_tree.links
    shader = principled(pbr)
    for key, img in images.items():
        t = nodes.new("ShaderNodeTexImage")
        t.image = img
        if key == "normal":
            bump = nodes.new("ShaderNodeNormalMap")
            links.new(t.outputs[0], bump.inputs["Color"])
            links.new(bump.outputs[0], shader.inputs["Normal"])
        else:
            links.new(t.outputs[0], shader.inputs[{"color": "Base Color", "roughness": "Roughness", "metallic": "Metallic"}[key]])
    body.data.materials.clear()
    body.data.materials.append(pbr)
    for p in body.data.polygons:
        p.material_index = 0
    if arm:
        n.select([body], body)
    n.report(ok=True, command="texture", file=n.save(a.output), images=[os.path.relpath(i.filepath_raw, out) for i in images.values()], **n.describe())


def principled(m):
    return next((x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED"), None)


# ── world ───────────────────────────────────────────────────────────────────
def sample(picture, x, y, size):
    """Brightness of a map picture at a place in the world, between its pixels."""
    h, w = picture.shape
    u = min(w - 1.001, max(0, (x / size[0] + 0.5) * (w - 1)))
    v = min(h - 1.001, max(0, (0.5 - y / size[1]) * (h - 1)))
    i, j = int(v), int(u)
    fu, fv = u - j, v - i
    return float((picture[i, j] * (1 - fu) + picture[i, j + 1] * fu) * (1 - fv) + (picture[i + 1, j] * (1 - fu) + picture[i + 1, j + 1] * fu) * fv)


class Terrain:
    """Rolling ground with flat places for buildings, and a height that pieces can be stood on."""

    def __init__(self, spec):
        self.size = spec.get("size", 60)
        self.size = self.size if isinstance(self.size, list) else [self.size, self.size]
        self.height, self.scale = spec.get("height", 4), spec.get("feature", 25)
        self.flat = spec.get("flat", [])  # [x, y, radius, height?]
        self.seed = Vector((spec.get("seed", 1) * 37.7, spec.get("seed", 1) * 11.3, 0))
        self.cells = min(400, spec.get("detail", 96))
        self.map = None
        if spec.get("image"):  # a height map drawn or painted by somebody: bright is high, north is up
            import nexus3d_image as pictures

            px = pictures.read(os.path.join(spec["here"], spec["image"]), 512)[:, :, :3]
            self.map = pictures.blur(px.mean(axis=2), 1.0)

    def at(self, x, y):
        if self.map is not None:
            z = sample(self.map, x, y, self.size) * self.height
        else:
            z = noise.fractal(Vector((x, y, 0)) / self.scale + self.seed, 1.0, 2.0, 4) * self.height / 2
        for fx, fy, radius, *level in self.flat:
            d = math.hypot(x - fx, y - fy)
            if d < radius * 1.8:
                t = min(1, max(0, (d - radius) / (radius * 0.8)))
                z = (level[0] if level else 0) * (1 - t * t * (3 - 2 * t)) + z * t * t * (3 - 2 * t)
        return z

    def build(self, material):
        w, h = self.size
        c = self.cells
        verts = [(x, y, self.at(x, y)) for j in range(c + 1) for i in range(c + 1) for x, y in [((i / c - 0.5) * w, (j / c - 0.5) * h)]]
        faces = [(k, k + 1, k + c + 2, k + c + 1) for j in range(c) for i in range(c) for k in [j * (c + 1) + i]]
        mesh = bpy.data.meshes.new("Terrain")
        mesh.from_pydata(verts, [], faces)
        uv = mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            x, y, _ = verts[loop.vertex_index]
            uv.data[loop.index].uv = (x / 4, y / 4)
        mesh.shade_smooth()
        mesh.materials.append(material)
        o = bpy.data.objects.new("Terrain", mesh)
        bpy.context.scene.collection.objects.link(o)
        return o


def flat_material(name, colour, rough=0.9):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = principled(m)
    shader.inputs["Base Color"].default_value = (*colour[:3], 1)
    shader.inputs["Roughness"].default_value = rough
    return m


def world(a):
    """A level is a list of pieces and where they stand, so moving a wall is one number and not a new model.

    {"terrain": {"size": 80, "height": 5, "seed": 3, "flat": [[0, 0, 12]], "color": [0.16, 0.24, 0.09]},
     "pieces": {"wall": "../export/wall/Wall.glb", "tree": "../export/tree/Tree.glb"},
     "place": [{"piece": "wall", "at": [0, 4, 0], "turn": 90}, {"piece": "wall", "row": 5, "step": [4, 0, 0], "at": [-8, 8, 0]}],
     "scatter": [{"piece": "tree", "count": 120, "area": [-38, -38, 38, 38], "avoid": [[0, 0, 14]], "gap": 2, "scale": [0.8, 1.3], "seed": 7}],
     "start": [0, -10, 0]}

    To rebuild a place from a map: "terrain": {"image": "height.png"} takes the ground from a height map, and
    "mask": "forest.png" in a scatter covers only the bright parts of that picture. North (+Y) is up in both.
    Metres, Z up, turns in degrees seen from above. With a terrain, heights are measured from the ground.
    """
    try:
        with open(a.input) as f:
            plan = json.load(f)
    except (OSError, ValueError) as e:
        n.fail(f"The layout cannot be read: {e}")
    here, out = os.path.dirname(os.path.abspath(a.input)), os.path.abspath(a.output)
    name = "".join(c for c in a.name if c.isalnum() or c in "_-") or "World"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene, problems = bpy.context.scene, []
    kit = {}
    for key, path in plan.get("pieces", {}).items():
        path = os.path.join(here, path)
        if not os.path.isfile(path) or not path.lower().endswith(".glb"):
            n.fail(f"Piece {key}: {path} is not an existing .glb file. Export it first.")
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new = [o for o in bpy.data.objects if o not in before]
        parts = [o for o in new if o.type == "MESH"]
        if any(o.type == "ARMATURE" for o in new):
            n.fail(f"Piece {key} has a skeleton. Characters are placed in the engine, not baked into the level.")
        n.select(parts)
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        if len(parts) > 1:
            bpy.ops.object.join()
        o = bpy.context.object
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        lo, hi = n.bounds([o])
        kit[key] = {"mesh": o.data, "lo": lo, "hi": hi, "file": os.path.relpath(path, out), "tris": n.triangles([o]), "count": 0}
        o.data.name = key
        for x in new:
            if x.name in bpy.data.objects:
                bpy.data.objects.remove(x)
    ground = Terrain({**plan["terrain"], "here": here}) if plan.get("terrain") else None
    if ground:
        ground.build(flat_material("ground", plan["terrain"].get("color", [0.16, 0.24, 0.09])))
    placed = []

    def put(key, at, turn=0, scale=1):
        if key not in kit:
            n.fail(f"The layout places {key}, which is not in pieces: {', '.join(kit)}.")
        x, y, z = (list(at) + [0, 0, 0])[:3]
        z += ground.at(x, y) if ground else 0
        if ground and (abs(x) > ground.size[0] / 2 or abs(y) > ground.size[1] / 2):
            problems.append(f"{key} at {x:g}, {y:g} stands outside the terrain.")
        k = kit[key]
        k["count"] += 1
        o = bpy.data.objects.new(f"{key}_{k['count']:03d}", k["mesh"])  # every copy shares one mesh
        o.location, o.rotation_euler, o.scale = (x, y, z), (0, 0, math.radians(turn)), (scale,) * 3
        scene.collection.objects.link(o)
        placed.append({"name": o.name, "piece": key, "at": [round(v, 4) for v in (x, y, z)], "turn": turn, "scale": round(scale, 4)})

    for p in plan.get("place", []):
        step = p.get("step", [0, 0, 0])
        for i in range(p.get("row", 1)):
            put(p["piece"], [v + s * i for v, s in zip((list(p.get("at", [])) + [0, 0, 0])[:3], step)], p.get("turn", 0), p.get("scale", 1))
    for s in plan.get("scatter", []):
        rng, spots, (x0, y0, x1, y1) = random.Random(s.get("seed", 1)), [], s["area"]
        gap = s.get("gap", 1)
        small, large = s.get("scale", [1, 1])
        allowed = None
        if s.get("mask"):  # bright places in this map picture may be covered
            import nexus3d_image as pictures

            allowed = pictures.read(os.path.join(here, s["mask"]), 1024)[:, :, :3].mean(axis=2)
        extent = ground.size if ground else [x1 - x0, y1 - y0]
        for _ in range(s["count"] * 20):
            if len(spots) >= s["count"]:
                break
            x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
            if allowed is not None and sample(allowed, x, y, extent) < rng.random():
                continue
            if any(math.hypot(x - ax, y - ay) < r for ax, ay, r in s.get("avoid", [])) or any(math.hypot(x - q[0], y - q[1]) < gap for q in spots):
                continue
            spots.append((x, y))
            put(s["piece"], [x, y, -s.get("sink", 0)], rng.uniform(0, 360), rng.uniform(small, large))
        if len(spots) < s["count"]:
            problems.append(f"Only {len(spots)} of {s['count']} {s['piece']} fit the area with a gap of {gap} m.")
    if not placed and not ground:
        n.fail("The layout is empty.")
    seen = {}
    for p in placed:
        spot = (p["piece"], *[round(v, 2) for v in p["at"]], p["turn"] % 360)
        if spot in seen:
            problems.append(f"{p['name']} lies exactly on {seen[spot]}; the two will flicker.")
        seen[spot] = p["name"]
        low = p["at"][2] + kit[p["piece"]]["lo"].z * p["scale"]
        base = ground.at(p["at"][0], p["at"][1]) if ground else 0
        if low - base > 0.25 and not any(q is not p and abs(q["at"][0] - p["at"][0]) < 3 and abs(q["at"][1] - p["at"][1]) < 3 and q["at"][2] < p["at"][2] for q in placed):
            problems.append(f"{p['name']} floats {low - base:.2f} m above the ground.")
    for key, k in kit.items():
        tall = k["hi"].z - k["lo"].z
        if k["count"] and k["lo"].z < -0.1 * tall and any(p["piece"] == key and abs(p["at"][2] - (ground.at(*p["at"][:2]) if ground else 0)) < 0.01 for p in placed):
            problems.append(f"{key} stands {-k['lo'].z:.2f} m deep in the ground, because its origin is not at its base. Move the origin or raise its height in the layout.")
        if not k["count"]:
            problems.append(f"Piece {key} is loaded but never placed.")

    os.makedirs(out, exist_ok=True)
    start = plan.get("start", [0, 0, 0])
    start = [start[0], start[1], (start[2] if len(start) > 2 else 0) + (ground.at(start[0], start[1]) if ground else 0)]
    scene["nexus_start"] = start  # the preview window begins its walk here
    n.save(os.path.join(out, f"{name}.blend"))
    glb = os.path.join(out, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_yup=True, export_extras=True, export_animations=False)
    files = [f"{name}.blend", f"{name}.glb"]
    if ground:
        n.select([bpy.data.objects["Terrain"]])
        bpy.ops.export_scene.gltf(filepath=os.path.join(out, f"{name}_Terrain.glb"), export_format="GLB", use_selection=True, export_yup=True, export_animations=False)
        files.append(f"{name}_Terrain.glb")
    layout = {
        "name": name, "units": "metres, Z up, turn in degrees counter-clockwise from above", "start": [round(v, 4) for v in start],
        "pieces": {k: {"file": v["file"], "triangles": v["tris"], "count": v["count"]} for k, v in kit.items()}, "placed": placed,
    }
    with open(os.path.join(out, f"{name}.layout.json"), "w") as f:
        json.dump(layout, f, indent=1)
    engines = os.path.join(os.path.dirname(os.path.abspath(__file__)), "engines")
    for script in os.listdir(engines):
        shutil.copy(os.path.join(engines, script), out)
        files.append(script)
    total = sum(k["tris"] * k["count"] for k in kit.values()) + (2 * ground.cells**2 if ground else 0)
    if total > 3_000_000:
        problems.append(f"{total:,} triangles are drawn; reduce the pieces that are placed most often.")
    n.report(ok=True, command="world", folder=out, files=files + [f"{name}.layout.json"], pieces=len(kit), placed=len(placed), triangles=total, problems=problems[:40])
