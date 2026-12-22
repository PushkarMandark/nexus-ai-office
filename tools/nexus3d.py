"""Nexus 3D toolkit: the repetitive half of a game-asset pipeline, run by agents through Blender.

    Blender -b --factory-startup --python-exit-code 1 --python nexus3d.py -- <command> ...

    inspect  in                      what is in the file and what is wrong with it
    polish   in out.blend            weld, normals, bevel, smooth shading, UVs, triangle budget
    rig      in out.blend            skeleton + skin weights (humanoid | chain | custom) and basic clips
    preview  in outdir               turntable stills + frames.json for Nexus Frame Studio
    texture  in out.blend            bake materials to colour, roughness, metal and normal images
    animate  in out.blend            add a clip from a short pose list          (nexus3d_motion.py)
    retarget in moves.bvh out.blend  put motion capture or another skeleton's clip on this skeleton
    image    picture out.blend       a solid shape from one picture, or from a front and a side picture; --relief for carvings
    material photo outdir            a tiling material from a photo             (nexus3d_image.py)
    compare  in reference out.png    model and reference picture side by side, with the outlines laid over each other
    vfx      outdir --kind fire      fire, smoke, explosion, magic and sparks as sprite sheets (nexus_fx.py)
    music    out.wav                 a piece of music from a mood or from a written score      (nexus_sound.py)
    sfx      out.wav --kind jump     sound effects
    shatter  in out.blend            break a mesh with physics, as a skinned mesh with a clip   (nexus3d_film.py)
    cutscene script.json outdir      actors, cameras, titles and sound rendered to a film
    motion   in                      find broken animation: tearing, sinking, snapping
    world    layout.json outdir      assemble a level from exported pieces      (nexus3d_world.py)
    export   in outdir --name X      preview GLB, Unity FBX (LODs), Unreal FBX (cm, UCX_ collision), all read back

Modelling itself is the agent's own bpy script; this file covers the steps that are easy to get subtly
wrong: scale, axes, weights nobody checked, clips that never reached the file. Every command prints one
line starting with NEXUS3D and a JSON report. Conventions: metres, Z up, the model faces -Y.
"""
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector

FPS = 30


# ── scene helpers ───────────────────────────────────────────────────────────
def report(**data):
    print("NEXUS3D " + json.dumps(data, ensure_ascii=False))


def fail(message):
    report(ok=False, error=message)
    sys.exit(1)


def load(path):
    """Open or import a model into an otherwise empty scene."""
    path = os.path.abspath(path)
    if not os.path.isfile(path):
        fail(f"File not found: {path}")
    ext = os.path.splitext(path)[1].lower()
    if ext == ".blend":
        bpy.ops.wm.open_mainfile(filepath=path, load_ui=False)
        return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    elif ext == ".stl":
        bpy.ops.wm.stl_import(filepath=path)
    else:
        fail(f"Unsupported file type {ext}. Use .blend, .glb, .gltf, .fbx, .obj or .stl.")


def save(path):
    path = os.path.abspath(path)
    if not path.endswith(".blend"):
        fail("The output must be a .blend file; use export for GLB and FBX.")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)
    return path


def meshes():
    # The glTF importer adds a small sphere to draw bones with; it is not part of the model.
    shapes = {b.custom_shape for a in armatures() for b in a.pose.bones if b.custom_shape}
    return [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in shapes and not o.name.startswith("UCX_")]


def armatures():
    return [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]


def select(objects, active=None):
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objects[0] if objects else None)


def world_points(objects):
    return [o.matrix_world @ v.co for o in objects for v in o.data.vertices]


def bounds(objects):
    pts = world_points(objects)
    if not pts:
        fail("The file has no mesh.")
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


def triangles(objects):
    return sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons)


def curves(action):
    """Every F-curve of an action; layered actions (Blender 4.4+) keep them in channel bags."""
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    yield from bag.fcurves
    else:
        yield from action.fcurves


# ── inspect ─────────────────────────────────────────────────────────────────
def describe():
    import bmesh

    ms, arms = meshes(), armatures()
    lo, hi = bounds(ms)
    open_edges = unweighted = over_four = 0
    problems = []
    for o in ms:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        # File formats split vertices at UV and normal seams; those are not holes.
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        open_edges += sum(1 for e in bm.edges if not e.is_manifold)
        bm.free()
        if any(abs(s - 1) > 1e-3 for s in o.scale) and not o.parent:
            problems.append(f"{o.name}: scale is not applied ({', '.join(f'{s:.3g}' for s in o.scale)}).")
        if not o.data.uv_layers:
            problems.append(f"{o.name}: no UV map.")
        if not [m for m in o.data.materials if m]:
            problems.append(f"{o.name}: no material.")
        arm = o.find_armature()
        if arm:
            deform = {g.index for g in o.vertex_groups if g.name in arm.data.bones}
            for v in o.data.vertices:
                n = sum(1 for g in v.groups if g.group in deform and g.weight > 1e-4)
                unweighted += n == 0
                over_four += n > 4
    if unweighted:
        problems.append(f"{unweighted} vertices follow no bone and will stay behind when the model moves.")
    if over_four:
        problems.append(f"{over_four} vertices follow more than 4 bones; game engines cut that to 4.")
    size = hi - lo
    if max(size) > 100 or max(size) < 0.01:
        problems.append(f"The model is {max(size):.4g} m across; check the unit scale.")
    return {
        "meshes": len(ms),
        "triangles": triangles(ms),
        "size_m": [round(v, 3) for v in size],
        "materials": len({m.name for o in ms for m in o.data.materials if m}),
        "open_or_shared_edges": open_edges,
        "bones": sum(len(a.data.bones) for a in arms),
        "clips": sorted(a.name for a in bpy.data.actions if any(True for _ in curves(a))),
        "problems": problems,
    }


# ── polish ──────────────────────────────────────────────────────────────────
def apply_modifiers(o):
    select([o])
    for m in list(o.modifiers):
        if m.type != "ARMATURE":
            bpy.ops.object.modifier_apply(modifier=m.name)


def polish(a):
    import bmesh

    load(a.input)
    ms = meshes()
    if armatures():
        fail("Polish the mesh before rigging it: this file already has a skeleton.")
    before = triangles(ms)
    for o in ms:
        if o.data.users > 1:
            o.data = o.data.copy()
        apply_modifiers(o)
    select(ms)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if a.fuse:
        # One watertight skin out of overlapping parts: what automatic weights need on a character.
        bpy.ops.object.join()
        ms = [bpy.context.object]
        lo, hi = bounds(ms)
        m = ms[0].modifiers.new("fuse", "REMESH")
        m.mode, m.voxel_size, m.use_smooth_shade = "VOXEL", max(hi - lo) / a.fuse, True
        apply_modifiers(ms[0])
    for o in ms:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        size = max(o.dimensions) or 1
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=size * 1e-5)
        loose = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
        if a.bevel:
            m = o.modifiers.new("bevel", "BEVEL")
            m.width, m.segments, m.limit_method, m.angle_limit = a.bevel, 2, "ANGLE", math.radians(40)
        if a.subdivide:
            m = o.modifiers.new("subdivide", "SUBSURF")
            m.levels = a.subdivide
        apply_modifiers(o)
    total = triangles(ms)
    if a.max_tris and total > a.max_tris:
        for o in ms:
            o.modifiers.new("budget", "DECIMATE").ratio = a.max_tris / total
            apply_modifiers(o)
    for o in ms:
        select([o])
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(a.smooth))
        if not o.data.uv_layers or a.unwrap or a.fuse or a.bevel:
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="SELECT")
            bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.01)
            bpy.ops.object.mode_set(mode="OBJECT")
    report(ok=True, command="polish", file=save(a.output), triangles_before=before, **describe())


# ── rig ─────────────────────────────────────────────────────────────────────
def humanoid_joints(ms, given):
    """Joint positions guessed from the silhouette of a T- or A-posed body; `given` overrides any of them."""
    pts = world_points(ms)
    lo, hi = bounds(ms)
    h = hi.z - lo.z
    mid = (lo.x + hi.x) / 2
    # Arms out and legs narrower than the reach of the hands; a crate or a car fails this.
    knee = lo.z + 0.28 * h
    cut = [
        p.x + (q.x - p.x) * (knee - p.z) / (q.z - p.z)
        for o in ms for e in o.data.edges
        for p, q in [[o.matrix_world @ o.data.vertices[i].co for i in e.vertices]] if (p.z - knee) * (q.z - knee) < 0
    ]
    if hi.x - lo.x < 0.45 * h or not cut or max(cut) - min(cut) > 0.7 * (hi.x - lo.x):
        fail("This does not look like a body in a T- or A-pose. Pose the arms away from the body, or use --type chain or custom.")

    def mean(test, fallback):
        found = [p for p in pts if test(p)]
        return sum(found, Vector()) / len(found) if found else Vector(fallback)

    z = lambda f: lo.z + f * h
    body = mean(lambda p: z(0.5) < p.z < z(0.62) and abs(p.x - mid) < 0.12 * h, (mid, (lo.y + hi.y) / 2, z(0.55)))
    y = body.y
    j = {
        "pelvis": (mid, y, z(0.53)), "spine_01": (mid, y, z(0.58)), "spine_02": (mid, y, z(0.66)),
        "spine_03": (mid, y, z(0.74)), "neck_01": (mid, y, z(0.83)), "head": (mid, y, z(0.875)), "head_end": (mid, y, hi.z),
    }
    for side, sign in (("l", 1), ("r", -1)):
        reach = max((p.x - mid) * sign for p in pts)
        tip = mean(lambda p: (p.x - mid) * sign > reach * 0.96, (mid + sign * reach, y, z(0.8)))
        shoulder = Vector((mid + sign * 0.105 * h, y, min(max(tip.z, z(0.76)), z(0.815))))
        arm = tip - shoulder

        def on_arm(f):
            c = shoulder + arm * f
            return mean(lambda p: abs((p - c).dot(arm.normalized())) < 0.03 * h and (p - c).length < 0.09 * h, c)

        j[f"clavicle_{side}"] = (mid + sign * 0.02 * h, y, z(0.8))
        j[f"upperarm_{side}"], j[f"lowerarm_{side}"] = shoulder, on_arm(0.42)
        j[f"hand_{side}"], j[f"hand_end_{side}"] = on_arm(0.8), tip

        def in_leg(f, width):
            return mean(
                lambda p: abs(p.z - z(f)) < 0.03 * h and 0.005 * h < (p.x - mid) * sign < width * h,
                (mid + sign * 0.06 * h, y, z(f)),
            )

        knee, ankle = in_leg(0.28, 0.16), in_leg(0.07, 0.2)
        j[f"thigh_{side}"] = (knee.x, y, z(0.5))
        j[f"calf_{side}"], j[f"foot_{side}"] = (knee.x, knee.y, z(0.28)), (ankle.x, ankle.y, z(0.05))
        foot = [p for p in pts if p.z < z(0.06) and (p.x - mid) * sign > 0]
        front = min((p.y for p in foot), default=ankle.y - 0.1 * h)
        front = min(front, ankle.y - 0.04 * h)
        j[f"ball_{side}"] = (ankle.x, front + (ankle.y - front) * 0.35, z(0.015))
        j[f"ball_end_{side}"] = (ankle.x, front, z(0.015))
    unknown = set(given) - set(j)
    if unknown:
        fail(f"Unknown joints: {', '.join(sorted(unknown))}. Valid names: {', '.join(j)}.")
    j.update(given)
    j = {k: Vector(v) for k, v in j.items()}
    for side in "lr":
        # A dead-straight knee gives an engine's IK no hint which way to bend.
        k, t, f = j[f"calf_{side}"], j[f"thigh_{side}"], j[f"foot_{side}"]
        if f"calf_{side}" not in given and k.y > min(t.y, f.y) - 0.004 * h:
            k.y = min(t.y, f.y) - 0.004 * h
    return j


def humanoid_bones(j):
    # Names follow Unreal's mannequin; Unity's Humanoid avatar maps the same words.
    base = Vector((j["pelvis"].x, j["pelvis"].y, min(j["ball_l"].z, j["ball_r"].z)))
    bones = [("root", base, base + Vector((0, 0, 0.1)), None), ("pelvis", j["pelvis"], j["spine_01"], "root")]
    chain = ["spine_01", "spine_02", "spine_03", "neck_01", "head", "head_end"]
    parent = "pelvis"
    for a, b in zip(chain, chain[1:]):
        bones.append((a, j[a], j[b], parent))
        parent = a
    for s in "lr":
        for names, parent in (
            (["clavicle", "upperarm", "lowerarm", "hand", "hand_end"], "spine_03"),
            (["thigh", "calf", "foot", "ball", "ball_end"], "pelvis"),
        ):
            for a, b in zip(names, names[1:]):
                bones.append((f"{a}_{s}", j[f"{a}_{s}"], j[f"{b}_{s}"], parent))
                parent = f"{a}_{s}"
    return bones


def chain_bones(ms, count):
    """A row of bones through the longest side: tails, snakes, tentacles, ropes, trees."""
    lo, hi = bounds(ms)
    axis = max(range(3), key=lambda i: hi[i] - lo[i])
    pts, stops = world_points(ms), []
    for i in range(count + 1):
        at = lo[axis] + (hi[axis] - lo[axis]) * i / count
        near = [p for p in pts if abs(p[axis] - at) <= (hi[axis] - lo[axis]) / count / 2]
        c = sum(near, Vector()) / len(near) if near else (lo + hi) / 2
        c[axis] = at
        stops.append(c)
    names = [f"bone_{i + 1:02d}" for i in range(count)]
    return [(n, stops[i], stops[i + 1], names[i - 1] if i else None) for i, n in enumerate(names)]


def build_armature(bones):
    data = bpy.data.armatures.new("Armature")
    # Unreal drops a node with exactly this name instead of turning it into an extra root bone.
    arm = bpy.data.objects.new("Armature", data)
    bpy.context.scene.collection.objects.link(arm)
    select([arm])
    bpy.ops.object.mode_set(mode="EDIT")
    for name, head, tail, parent in bones:
        head, tail = Vector(head), Vector(tail)
        if (tail - head).length < 1e-4:
            fail(f"Bone {name} has no length.")
        b = data.edit_bones.new(name)
        b.head, b.tail = head, tail
        if parent:
            if parent not in data.edit_bones:
                fail(f"Bone {name} names the parent {parent}, which must come before it.")
            b.parent = data.edit_bones[parent]
            b.use_connect = (b.parent.tail - b.head).length < 1e-5
        b.use_deform = name != "root"
    bpy.ops.armature.select_all(action="SELECT")
    bpy.ops.armature.calculate_roll(type="GLOBAL_POS_Y")
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def nearest_weights(o, arm, only):
    """Weights by distance, for vertices the automatic solver left out (thin, open or detached parts)."""
    segs = [(b.name, arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local) for b in arm.data.bones if b.use_deform]
    for i in only:
        p = o.matrix_world @ o.data.vertices[i].co
        near = []
        for name, a, b in segs:
            t = max(0, min(1, (p - a).dot(b - a) / (b - a).length_squared))
            near.append(((p - (a + (b - a) * t)).length + 1e-6, name))
        near.sort()
        best = [(d, n) for d, n in near[:3] if d < near[0][0] * 1.6]
        total = sum(1 / d**3 for d, _ in best)
        for d, n in best:
            group = o.vertex_groups.get(n) or o.vertex_groups.new(name=n)
            group.add([i], (1 / d**3) / total, "REPLACE")


def skin(ms, arm):
    repaired = 0
    for o in ms:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = world
        o.vertex_groups.clear()
        select([o, arm], arm)
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        names = {b.name for b in arm.data.bones if b.use_deform}
        index = {g.index for g in o.vertex_groups if g.name in names}
        missing = [v.index for v in o.data.vertices if sum(g.weight for g in v.groups if g.group in index) < 1e-3]
        nearest_weights(o, arm, missing)
        repaired += len(missing)
        select([o])
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    return repaired


def turn(arm, bone, *steps):
    """Pose a bone by (axis, degrees) turns given in the model's own axes, whatever the bone's roll is."""
    q = Quaternion()
    for axis, degrees in steps:
        q = Quaternion(axis, math.radians(degrees)) @ q
    rest = arm.data.bones[bone].matrix_local.to_quaternion()
    arm.pose.bones[bone].rotation_quaternion = rest.inverted() @ q @ rest


X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def clip(arm, name, frames, pose, every=2, closed=True):
    """Bake pose(phase 0..1) into an action of its own; a closed one ends exactly where it began."""
    arm.animation_data_create()
    arm.animation_data.action = None
    for b in arm.pose.bones:
        b.rotation_mode, b.rotation_quaternion, b.location = "QUATERNION", Quaternion(), (0, 0, 0)
    for f in list(range(0, frames, every)) + [frames]:
        moved = pose((f % frames if closed else f) / frames)
        for b in arm.pose.bones:
            b.keyframe_insert("rotation_quaternion", frame=f + 1)
        for b in moved or []:
            arm.pose.bones[b].keyframe_insert("location", frame=f + 1)
    action = arm.animation_data.action
    action.name, action.use_fake_user = name, True
    # An action on an NLA track survives saving and is what the exporters call a clip.
    track = arm.animation_data.nla_tracks.new()
    track.name, track.mute = name, True
    track.strips.new(name, 1, action)
    arm.animation_data.action = None


def humanoid_clips(arm, h):
    bones = arm.data.bones
    down = {}
    for s in "lr":
        v = bones[f"lowerarm_{s}"].head_local - bones[f"upperarm_{s}"].head_local
        down[s] = math.degrees(math.atan2(v.x if s == "l" else -v.x, -v.z)) - 10  # rest angle from hanging, less a gap
    up = arm.data.bones["pelvis"].matrix_local.to_3x3().inverted() @ Z

    def arms(swing, bend):
        for s, sign in (("l", 1), ("r", -1)):
            turn(arm, f"upperarm_{s}", (Y, sign * down[s]), (X, swing * sign))
            turn(arm, f"lowerarm_{s}", (Z, -sign * bend))

    def gait(stride, lift, swing, bend, bob, lean):
        def pose(t):
            a = t * math.tau
            for s, shift in (("l", 0), ("r", math.pi)):
                p = a + shift
                thigh = -stride * math.sin(p) - lift * 0.25 * max(0, math.cos(p))
                knee = lift * max(0, math.cos(p)) ** 1.5 + 6
                turn(arm, f"thigh_{s}", (X, thigh))
                turn(arm, f"calf_{s}", (X, knee))
                turn(arm, f"foot_{s}", (X, -(thigh + knee) * 0.6))
            arms(swing * math.sin(a), bend)
            turn(arm, "spine_01", (X, lean), (Z, 4 * math.sin(a)))
            turn(arm, "spine_03", (Z, -7 * math.sin(a)))
            turn(arm, "head", (X, -lean))
            arm.pose.bones["pelvis"].location = up * (bob * h * (math.cos(2 * a) - 1))
            return ["pelvis"]

        return pose

    def idle(t):
        breath = math.sin(t * math.tau)
        arms(breath, 12)
        turn(arm, "spine_02", (X, 1.2 * breath))
        turn(arm, "spine_03", (X, -1.5 * breath))
        turn(arm, "head", (X, 0.8 * breath), (Z, 3 * math.sin(t * math.tau)))

    clip(arm, "idle", 90, idle, every=6)
    clip(arm, "walk", 32, gait(24, 45, 20, 18, 0.006, 2))
    clip(arm, "run", 20, gait(38, 85, 38, 75, 0.014, 9))


def chain_clips(arm):
    names = [b.name for b in arm.data.bones]
    d = arm.data.bones[-1].tail_local - arm.data.bones[0].head_local
    axis = Z if abs(d.z) < 0.7 * d.length else X
    clip(arm, "sway", 60, lambda t: [turn(arm, n, (axis, 12 * math.sin(t * math.tau - i * 0.8))) for i, n in enumerate(names)] and None, every=3)


def rig(a):
    load(a.input)
    ms = meshes()
    if armatures():
        fail("This file already has a skeleton. Rig the polished mesh instead.")
    for o in ms:
        if o.data.users > 1:
            o.data = o.data.copy()
        apply_modifiers(o)
    select(ms)
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    given = {}
    if a.joints:
        with open(a.joints) as f:
            given = json.load(f)
    if a.type == "humanoid":
        joints = humanoid_joints(ms, given)
        bones = humanoid_bones(joints)
    elif a.type == "chain":
        bones = chain_bones(ms, a.bones)
    else:
        if not isinstance(given, list) or not given:
            fail('A custom rig needs --joints with [{"name","head":[x,y,z],"tail":[x,y,z],"parent"}], parents first.')
        bones = [(b["name"], b["head"], b["tail"], b.get("parent")) for b in given]
    arm = build_armature(bones)
    repaired = skin(ms, arm)
    if not a.no_clips:
        bpy.context.scene.render.fps = FPS
        lo, hi = bounds(ms)
        if a.type == "humanoid":
            humanoid_clips(arm, hi.z - lo.z)
        elif a.type == "chain":
            chain_clips(arm)
    for b in arm.pose.bones:
        b.rotation_quaternion, b.location = Quaternion(), (0, 0, 0)
    extra = {}
    if a.type == "humanoid":
        extra["joints"] = {k: [round(x, 3) for x in v] for k, v in joints.items()}
    report(ok=True, command="rig", file=save(a.output), weights_filled_by_distance=repaired, **describe(), **extra)


# ── preview ─────────────────────────────────────────────────────────────────
def play(arm, name):
    arm.animation_data_create()
    action = bpy.data.actions.get(name)
    if not action:
        fail(f"No clip called {name}. Clips: {', '.join(x.name for x in bpy.data.actions) or 'none'}.")
    for t in arm.animation_data.nla_tracks:
        t.mute = True
    arm.animation_data.action = action
    if hasattr(action, "slots") and action.slots:
        arm.animation_data.action_slot = action.slots[0]
    return action.frame_range


def engine(scene, cpu):
    """The fast renderer where there is a GPU, the slow one elsewhere."""
    r = scene.render
    engines = [e.identifier for e in r.bl_rna.properties["engine"].enum_items]
    # Codex runs its commands in a sandbox without the GPU, where Eevee ends the whole program.
    if cpu or os.environ.get("CODEX_SANDBOX"):
        r.engine, scene.cycles.samples, scene.cycles.use_denoising = "CYCLES", 24, True
    else:
        r.engine = next((e for e in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT") if e in engines), "CYCLES")


def studio(ms, pixels, cpu):
    """Camera and lights around the meshes. Turning the pivot walks around them."""
    scene = bpy.context.scene
    for o in list(scene.objects):
        if o.type in ("CAMERA", "LIGHT") or o.name.startswith("UCX_"):
            bpy.data.objects.remove(o)
    lo, hi = bounds(ms)
    centre, radius = (lo + hi) / 2, (hi - lo).length / 2
    pivot = bpy.data.objects.new("pivot", None)
    pivot.location = centre
    scene.collection.objects.link(pivot)
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(cam)
    cam.parent, scene.camera = pivot, cam
    cam.data.lens, cam.data.clip_end = 60, radius * 50
    d = Vector((0, -1, 0.28)).normalized() * radius / math.sin(cam.data.angle / 2) * 1.05
    cam.location, cam.rotation_euler = d, (-d).to_track_quat("-Z", "Y").to_euler()
    for where, energy, size in (((-1.6, -1.8, 2), 55, 1.5), ((2, -0.8, 0.8), 20, 2.5), ((0.5, 2, 1.6), 45, 1)):
        light = bpy.data.objects.new("light", bpy.data.lights.new("light", "AREA"))
        light.data.energy, light.data.size = energy * radius * radius * 2.4, size * radius
        light.location = Vector(where) * radius * 1.4
        light.rotation_euler = (-light.location).to_track_quat("-Z", "Y").to_euler()
        light.parent = pivot
        scene.collection.objects.link(light)
    world = bpy.data.worlds.new("studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.03, 0.04, 0.055, 1)
    scene.world = world
    r = scene.render
    r.resolution_x = r.resolution_y = pixels
    r.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"  # colours as the material says, like the 3D window
    r.image_settings.file_format = "PNG"
    engine(scene, cpu)
    return pivot, cam, radius


def preview(a):
    load(a.input)
    ms, scene = meshes(), bpy.context.scene
    span = play(armatures()[0], a.clip) if a.clip and armatures() else None
    pivot, cam, radius = studio(ms, a.size, a.cpu)
    if span:
        # Step back until every moment of the clip fits: pieces fly off, arms reach out, people walk away.
        from nexus3d_motion import snapshot

        far = 0
        for i in range(7):
            scene.frame_set(int(span[0] + (span[1] - span[0]) * i / 6))
            at = snapshot(ms)
            far = max(far, float(((at - tuple(pivot.location)) ** 2).sum(axis=1).max() ** 0.5))
        cam.location *= min(4, max(1, far / radius))
    r = scene.render
    out = os.path.abspath(a.output)
    os.makedirs(out, exist_ok=True)
    title = a.title or os.path.splitext(os.path.basename(a.input))[0].replace("_", " ")
    frames = []
    for i in range(a.frames):
        t = i / a.frames
        if span:
            scene.frame_set(int(span[0] + (span[1] - span[0]) * t))
            pivot.rotation_euler.z = math.radians(50)
        else:
            pivot.rotation_euler.z = math.tau * t
        name = f"frame-{i + 1:03d}.png"
        r.filepath = os.path.join(out, name)
        bpy.ops.render.render(write_still=True)
        frames.append({"src": name, "caption": f"{a.clip}, {round(t * 100)}%" if span else f"Turned {round(360 * t)}°"})
    slug = os.path.basename(out.rstrip("/"))
    with open(os.path.join(out, "frames.json"), "w") as f:
        kind = f"{a.clip} clip" if span else "turntable"
        json.dump({"sequences": [{"id": slug, "title": f"{title}: {kind}", "fps": max(4, a.frames // 2), "frames": frames}]}, f, indent=1)
    report(ok=True, command="preview", frames=len(frames), engine=r.engine, folder=out)


# ── export ──────────────────────────────────────────────────────────────────
def duplicate(o, name):
    c = o.copy()
    c.data = o.data.copy()
    c.name = c.data.name = name
    bpy.context.scene.collection.objects.link(c)
    return c


def decimated(o, name, ratio):
    c = duplicate(o, name)
    m = c.modifiers.new("lod", "DECIMATE")
    m.ratio = ratio
    select([c])
    # Before the armature, so the reduced mesh keeps its weights in the rest pose.
    bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
    bpy.ops.object.modifier_apply(modifier=m.name)
    if c.vertex_groups:
        # Merging vertices also merges their bone lists, past the four an engine keeps.
        bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    return c


def hulls(o, name, parts):
    """Convex shapes for the physics engine: one round everything, or one per connected part so doorways stay open."""
    import bmesh

    whole = bmesh.new()
    whole.from_mesh(o.data)
    bmesh.ops.remove_doubles(whole, verts=whole.verts, dist=1e-5)
    groups, seen = [], set()
    for start in whole.verts:
        if start in seen:
            continue
        stack, found = [start], []
        seen.add(start)
        while stack:
            v = stack.pop()
            found.append(v.co.copy())
            for e in v.link_edges:
                w = e.other_vert(v)
                if w not in seen:
                    seen.add(w)
                    stack.append(w)
        groups.append(found)
    whole.free()
    if not parts:
        groups = [[p for g in groups for p in g]]
    if len(groups) > 32:
        fail(f"{len(groups)} separate parts are too many collision shapes. Use --collision convex or model simpler shapes yourself.")
    made = []
    for i, points in enumerate(groups):
        c = bpy.data.objects.new(f"{name}_{i:02d}", bpy.data.meshes.new(f"{name}_{i:02d}"))
        bpy.context.scene.collection.objects.link(c)
        c.matrix_world = o.matrix_world
        for _ in range(2):
            bm = bmesh.new()
            for p in points:
                bm.verts.new(p)
            hull = bmesh.ops.convex_hull(bm, input=bm.verts)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
            bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-4)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            bm.to_mesh(c.data)
            bm.free()
            if len(c.data.polygons) <= 60:
                break
            # Fewer faces can dent a hull, so the reduced points are wrapped once more.
            c.modifiers.new("simple", "DECIMATE").ratio = 50 / len(c.data.polygons)
            apply_modifiers(c)
            points = [v.co.copy() for v in c.data.vertices]
        made.append(c)
    return made


def to_centimetres(arm):
    """Unreal's unit is 1 cm. Real centimetres avoid the scale of 100 on the root bone."""
    scene = bpy.context.scene
    scene.unit_settings.system, scene.unit_settings.scale_length = "METRIC", 0.01
    for o in [o for o in scene.objects if o.type in ("MESH", "ARMATURE")]:
        o.data.transform(Matrix.Scale(100, 4))
        o.location *= 100
        o.matrix_parent_inverse.translation *= 100
    if arm:
        for action in bpy.data.actions:
            for c in curves(action):
                if c.data_path.endswith("location"):
                    for k in c.keyframe_points:
                        k.co.y, k.handle_left.y, k.handle_right.y = k.co.y * 100, k.handle_left.y * 100, k.handle_right.y * 100
                    c.update()


def write_fbx(path, objects, arm, scale):
    select(objects + ([arm] if arm else []), arm or objects[0])
    bpy.ops.export_scene.fbx(
        filepath=path, use_selection=True, object_types={"MESH", "ARMATURE"}, use_mesh_modifiers=not arm,
        apply_scale_options=scale, axis_forward="-Z", axis_up="Y", bake_space_transform=not arm,
        mesh_smooth_type="FACE", use_triangles=True, use_tspace=False, add_leaf_bones=False, use_armature_deform_only=False,
        bake_anim=bool(arm), bake_anim_use_nla_strips=False, bake_anim_use_all_actions=True,
        bake_anim_force_startend_keying=True, bake_anim_simplify_factor=0, path_mode="COPY", embed_textures=True,
    )


def export(a):
    load(a.input)
    ms, scene = meshes(), bpy.context.scene
    arm = armatures()[0] if armatures() else None
    if any(o.type == "MESH" and o.data.shape_keys for o in ms):
        fail("Shape keys are not supported by the LOD step. Export this file with your own script.")
    for o in ms:
        if o.data.users > 1:
            o.data = o.data.copy()
        apply_modifiers(o)
    for x in armatures():
        x.data.pose_position = "POSE"
        if x.animation_data:
            x.animation_data.action = None
        for b in x.pose.bones:
            b.matrix_basis = Matrix()
    if len(ms) > 1:
        select(ms)
        bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active if len(ms) > 1 else ms[0]
    if not arm:
        select([body])
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        body.location = (0, 0, 0)
    for o in list(scene.objects):
        if o not in (body, arm):
            bpy.data.objects.remove(o)
    source = describe()
    name = "".join(c for c in a.name if c.isalnum() or c in "_-") or "Model"
    out = os.path.abspath(a.output)
    for d in ("unity", "unreal"):
        os.makedirs(os.path.join(out, d), exist_ok=True)
    body.name = body.data.name = name
    written = []

    glb = os.path.join(out, f"{name}.glb")
    select([body] + ([arm] if arm else []), arm or body)
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format="GLB", use_selection=True, export_apply=not arm, export_animations=bool(arm),
        export_animation_mode="ACTIONS", export_force_sampling=True, export_yup=True,
    )
    written.append((glb, source["triangles"]))

    lods = [body] + [decimated(body, f"{name}_LOD{i}", 0.5**i) for i in range(1, a.lods + 1)]
    counts = [triangles([o]) for o in lods]
    # Unity builds a LOD group by itself from children named _LOD0, _LOD1, ...
    if a.lods:
        body.name = f"{name}_LOD0"
    unity = os.path.join(out, "unity", f"{name}.fbx")
    write_fbx(unity, lods, arm, "FBX_SCALE_ALL")
    written.append((unity, sum(counts)))
    shapes = [] if arm or a.collision == "none" else hulls(body, f"UCX_{name}", a.collision == "parts")
    if shapes:
        path = os.path.join(out, "unity", f"{name}_Collision.fbx")
        write_fbx(path, shapes, None, "FBX_SCALE_ALL")
        written.append((path, triangles(shapes)))

    prefix = "SK" if arm else "SM"
    to_centimetres(arm)
    for i, o in enumerate(lods):
        o.name = o.data.name = f"{prefix}_{name}" + (f"_LOD{i}" if i else "")
        # Unreal pairs a collision shape with the mesh whose name follows UCX_.
        extra = [] if i else shapes
        for k, shape in enumerate(extra):
            shape.name = f"UCX_{o.name}_{k:02d}"
        path = os.path.join(out, "unreal", f"{o.name}.fbx")
        write_fbx(path, [o] + extra, arm, "FBX_SCALE_NONE")
        written.append((path, counts[i] + triangles(extra)))

    # A file is only delivered once it has been read back with the right size, skeleton and clips.
    files, problems = [], list(source["problems"])
    for path, tris in written:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        load(path)
        every = scene_meshes_all()
        lo, hi = bounds(every)
        got = {
            "file": os.path.relpath(path, out), "triangles": triangles(every), "size_m": [round(v, 3) for v in hi - lo],
            "bones": sum(len(x.data.bones) for x in armatures()), "clips": len(bpy.data.actions), "kb": os.path.getsize(path) // 1024,
        }
        files.append(got)
        if got["triangles"] != tris:
            problems.append(f"{got['file']}: {got['triangles']} triangles came back, {tris} were written.")
        if "Collision" not in path:
            if any(abs(x - y) > 0.03 * max(source["size_m"]) for x, y in zip(got["size_m"], source["size_m"])):
                problems.append(f"{got['file']}: size came back as {got['size_m']} m, expected {source['size_m']} m.")
            if got["bones"] != source["bones"]:
                problems.append(f"{got['file']}: {got['bones']} bones, expected {source['bones']}.")
            if got["clips"] < len(source["clips"]):
                problems.append(f"{got['file']}: {got['clips']} clips, expected {len(source['clips'])}.")
    result = {"name": name, "source": source, "lod_triangles": counts, "files": files, "problems": problems}
    with open(os.path.join(out, f"{name}.report.json"), "w") as f:
        json.dump(result, f, indent=1)
    report(ok=not problems, command="export", folder=out, **result)


def scene_meshes_all():
    shapes = {b.custom_shape for a in armatures() for b in a.pose.bones if b.custom_shape}
    return [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in shapes]


# ── command line ────────────────────────────────────────────────────────────
def main():
    p = argparse.ArgumentParser(prog="nexus3d")
    sub = p.add_subparsers(dest="command", required=True)
    c = sub.add_parser("inspect")
    c.add_argument("input")
    c = sub.add_parser("polish")
    c.add_argument("input"), c.add_argument("output")
    c.add_argument("--smooth", type=float, default=35, help="edges sharper than this angle stay hard")
    c.add_argument("--bevel", type=float, default=0, help="round hard edges by this many metres")
    c.add_argument("--subdivide", type=int, default=0, choices=[0, 1, 2, 3])
    c.add_argument("--fuse", type=int, default=0, metavar="DETAIL", help="melt all parts into one watertight skin; 80 coarse, 200 fine")
    c.add_argument("--max-tris", type=int, default=0)
    c.add_argument("--unwrap", action="store_true", help="replace existing UVs")
    c = sub.add_parser("texture")
    c.add_argument("input"), c.add_argument("output")
    c.add_argument("--size", type=int, default=1024, choices=[256, 512, 1024, 2048, 4096])
    c = sub.add_parser("animate")
    c.add_argument("input"), c.add_argument("output")
    c.add_argument("--clip", required=True, help="name of the new clip; an old one with this name is replaced")
    c.add_argument("--poses", required=True, help="JSON pose list")
    c = sub.add_parser("retarget")
    c.add_argument("input"), c.add_argument("moves", help=".bvh, .fbx, .glb or .blend with a moving skeleton"), c.add_argument("output")
    c.add_argument("--clip", required=True, help="name of the new clip")
    c.add_argument("--take", help="which clip of the moves file, if it has several")
    c.add_argument("--in-place", action="store_true", help="take out the way travelled; the game moves the body")
    c.add_argument("--loop", action="store_true", help="blend the end into the start")
    c = sub.add_parser("image")
    c.add_argument("input", help="front picture, on a transparent or plain background"), c.add_argument("output")
    c.add_argument("--side", help="picture from the side, same pose and distance")
    c.add_argument("--side-faces", choices=["left", "right"], default="left", help="where the subject looks in the side picture")
    c.add_argument("--back", help="picture from behind")
    c.add_argument("--height", type=float, default=1.0, help="real height in metres")
    c.add_argument("--thickness", type=float, default=1.0, help="single picture only: 1 is as deep as wide, less is flatter")
    c.add_argument("--relief", type=float, help="make a carving this many metres deep instead of a solid; bright is high")
    c.add_argument("--detail", type=int, default=150, choices=range(40, 401), metavar="40-400")
    c.add_argument("--max-tris", type=int, default=20000)
    c.add_argument("--tolerance", type=float, default=0.1, help="how much the background may vary")
    c = sub.add_parser("material")
    c.add_argument("input", help="photo of a surface, taken straight on"), c.add_argument("output")
    c.add_argument("--size", type=int, default=1024, choices=[256, 512, 1024, 2048])
    c.add_argument("--strength", type=float, default=3.0, help="depth of the bumps")
    c.add_argument("--roughness", type=float, default=0.75)
    c = sub.add_parser("compare")
    c.add_argument("input"), c.add_argument("reference"), c.add_argument("output")
    c.add_argument("--angle", type=float, default=0, help="0 front, 90 its left side, 180 back")
    c.add_argument("--elevation", type=float, default=0)
    c.add_argument("--clip"), c.add_argument("--time", type=float, default=0)
    c.add_argument("--tolerance", type=float, default=0.1)
    c.add_argument("--cpu", action="store_true")
    c = sub.add_parser("shatter")
    c.add_argument("input"), c.add_argument("output")
    c.add_argument("--pieces", type=int, default=24, choices=range(3, 81), metavar="3-80")
    c.add_argument("--force", type=float, default=4, help="speed of the pieces in m/s; 0 lets the object only collapse")
    c.add_argument("--hit", type=float, nargs=3, help="x y z where it is struck")
    c.add_argument("--frames", type=int, default=60, choices=range(10, 301), metavar="10-300")
    c.add_argument("--clip", default="shatter"), c.add_argument("--seed", type=int, default=1)
    c = sub.add_parser("cutscene")
    c.add_argument("input", help="scene script, JSON"), c.add_argument("output", help="folder")
    c.add_argument("--name"), c.add_argument("--draft", action="store_true", help="half the size and every second picture")
    c.add_argument("--cpu", action="store_true")
    c = sub.add_parser("vfx")
    c.add_argument("output", help="folder")
    c.add_argument("--kind", required=True, choices=["fire", "smoke", "explosion", "magic", "sparks"])
    c.add_argument("--color", help="main colour as #rrggbb")
    c.add_argument("--frames", type=int, default=36, choices=[16, 25, 36, 49, 64])
    c.add_argument("--size", type=int, default=192, choices=[128, 192, 256])
    c.add_argument("--seed", type=int, default=1)
    c = sub.add_parser("music")
    c.add_argument("output", help=".wav")
    c.add_argument("--score", help="JSON score; without it one is composed and saved beside the music")
    c.add_argument("--mood", default="calm", choices=["calm", "happy", "epic", "battle", "tense", "mystery", "sad"])
    c.add_argument("--bars", type=int, default=16, choices=range(4, 65), metavar="4-64")
    c.add_argument("--key", default="C"), c.add_argument("--bpm", type=int), c.add_argument("--seed", type=int, default=1)
    c.add_argument("--stems", action="store_true", help="one file per track as well")
    c = sub.add_parser("sfx")
    c.add_argument("output", help=".wav")
    c.add_argument("--kind", required=True, choices=["jump", "coin", "laser", "hit", "explosion", "footstep", "whoosh", "click", "powerup", "wind", "rain"])
    c.add_argument("--seed", type=int, default=1)
    c = sub.add_parser("motion")
    c.add_argument("input")
    c.add_argument("--clip", help="only this clip")
    c = sub.add_parser("world")
    c.add_argument("input", help="layout JSON"), c.add_argument("output")
    c.add_argument("--name", required=True)
    c = sub.add_parser("rig")
    c.add_argument("input"), c.add_argument("output")
    c.add_argument("--type", choices=["humanoid", "chain", "custom"], default="humanoid")
    c.add_argument("--bones", type=int, default=6, help="bones in a chain")
    c.add_argument("--joints", help="JSON: joint positions to correct (humanoid) or the bone list (custom)")
    c.add_argument("--no-clips", action="store_true")
    c = sub.add_parser("preview")
    c.add_argument("input"), c.add_argument("output")
    c.add_argument("--frames", type=int, default=12)
    c.add_argument("--size", type=int, default=640)
    c.add_argument("--clip", help="show this animation instead of a turntable")
    c.add_argument("--title")
    c.add_argument("--cpu", action="store_true", help="render without the GPU")
    c = sub.add_parser("export")
    c.add_argument("input"), c.add_argument("output")
    c.add_argument("--name", required=True)
    c.add_argument("--lods", type=int, default=2, choices=[0, 1, 2, 3])
    c.add_argument("--collision", choices=["convex", "parts", "none"], default="convex")
    a = p.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    if a.command == "inspect":
        load(a.input)
        report(ok=True, command="inspect", **describe())
    elif a.command in ("image", "material", "compare"):
        import nexus3d_image

        getattr(nexus3d_image, a.command)(a)
    elif a.command in ("shatter", "cutscene"):
        import nexus3d_film

        getattr(nexus3d_film, a.command)(a)
    elif a.command == "vfx":
        import nexus_fx

        nexus_fx.vfx(a)
    elif a.command in ("music", "sfx"):
        import nexus_sound

        getattr(nexus_sound, a.command)(a)
    elif a.command in ("animate", "motion", "retarget"):
        import nexus3d_motion

        getattr(nexus3d_motion, a.command)(a)
    elif a.command in ("world", "texture"):
        import nexus3d_world

        getattr(nexus3d_world, a.command)(a)
    else:
        {"polish": polish, "rig": rig, "preview": preview, "export": export}[a.command](a)


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    main()
