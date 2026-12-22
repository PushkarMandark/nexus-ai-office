"""Animation for the Nexus 3D toolkit: new clips from pose lists, and a check for the faults players notice."""
import json
import math
import os
import re

import bpy
import numpy as np
from mathutils import Quaternion, Vector

import nexus3d as n


def skeleton():
    found = n.armatures()
    if not found:
        n.fail("This file has no skeleton. Rig it first.")
    return found[0]


def animate(a):
    """Poses are turns in the model's own axes, so nobody has to know how a bone is rolled.

    {"frames": 36, "loop": false, "base": "idle",
     "keys": [{"at": 0},
              {"at": 0.4, "turn": {"upperarm_r": [["X", -110]], "lowerarm_r": [["X", -40]]}, "move": {"pelvis": [0, -0.05, -0.04]}},
              {"at": 1}]}

    `at` runs from 0 to 1. X turns forward and back (negative swings a hanging limb forward), Y sideways, Z twists.
    A bone a key does not name keeps the pose of the first frame of `base`.
    """
    n.load(a.input)
    arm = skeleton()
    try:
        with open(a.poses) as f:
            plan = json.load(f)
        frames, keys = int(plan["frames"]), sorted(plan["keys"], key=lambda k: k["at"])
    except (OSError, ValueError, KeyError, TypeError) as e:
        n.fail(f"The pose list cannot be used: {e!r}.")
    if len(keys) < 2 or keys[0]["at"] != 0 or keys[-1]["at"] != 1 or frames < 2:
        n.fail("A clip needs 2 frames or more, a first key at 0 and a last key at 1.")
    axes = {"X": n.X, "Y": n.Y, "Z": n.Z}
    for k in keys:
        for bone, steps in k.get("turn", {}).items():
            if bone not in arm.pose.bones:
                n.fail(f"No bone called {bone}. Bones: {', '.join(b.name for b in arm.data.bones)}.")
            if not all(len(s) == 2 and s[0] in axes for s in steps):
                n.fail(f'{bone}: a turn is a list of ["X"|"Y"|"Z", degrees].')
        for bone in k.get("move", {}):
            if bone not in arm.pose.bones:
                n.fail(f"No bone called {bone}.")
    base = {b.name: Quaternion() for b in arm.pose.bones}
    start = plan.get("base", "idle" if "idle" in bpy.data.actions else None)
    if start:
        bpy.context.scene.frame_set(int(n.play(arm, start)[0]))
        base = {b.name: b.matrix_basis.to_quaternion() for b in arm.pose.bones}
        arm.animation_data.action = None

    poses = []
    for k in keys:
        turns = dict(base)
        for bone, steps in k.get("turn", {}).items():
            n.turn(arm, bone, *[(axes[x], d) for x, d in steps])
            turns[bone] = arm.pose.bones[bone].rotation_quaternion.copy()
        moves = {b: arm.data.bones[b].matrix_local.to_3x3().inverted() @ Vector(v) for b, v in k.get("move", {}).items()}
        poses.append((k["at"], turns, moves))
    moved = sorted({b for _, _, m in poses for b in m})
    loop = bool(plan.get("loop"))

    def pose(t):
        i = max(0, max(i for i, p in enumerate(poses[:-1]) if p[0] <= t))
        (t0, q0, m0), (t1, q1, m1) = poses[i], poses[i + 1]
        f = (t - t0) / max(1e-6, t1 - t0)
        f = f * f * (3 - 2 * f)
        for b in arm.pose.bones:
            b.rotation_quaternion = q0[b.name].slerp(q1[b.name], f)
        for b in moved:
            arm.pose.bones[b].location = m0.get(b, Vector()).lerp(m1.get(b, Vector()), f)
        return moved

    old = bpy.data.actions.get(a.clip)
    if old:
        for track in [t for t in arm.animation_data.nla_tracks if any(s.action == old for s in t.strips)]:
            arm.animation_data.nla_tracks.remove(track)
        bpy.data.actions.remove(old)
    # clip() bakes a cycle whose end is its start; a one-off action must reach its own last key.
    n.clip(arm, a.clip, frames, pose, every=1) if loop else n.clip(arm, a.clip, frames, pose, every=1, closed=False)
    for b in arm.pose.bones:
        b.rotation_quaternion, b.location = Quaternion(), (0, 0, 0)
    n.report(ok=True, command="animate", clip=a.clip, seconds=round(frames / n.FPS, 2), file=n.save(a.output), clips=[x.name for x in bpy.data.actions])


NAMES = {
    "pelvis": "hips hip pelvis", "spine_01": "spine spine01 lowerback abdomen spine0", "spine_02": "spine1 spine02 chest", "spine_03": "spine2 spine03 upperchest chest torso thorax",
    "neck_01": "neck neck1 neck01", "head": "head",
}
SIDED = {
    "clavicle": "shoulder clavicle collar", "upperarm": "arm upperarm uparm shldr", "lowerarm": "forearm lowerarm lowarm", "hand": "hand wrist",
    "thigh": "upleg thigh upperleg hip", "calf": "leg calf shin knee lowerleg lowleg", "foot": "foot ankle", "ball": "toebase toe ball toes",
}
# Limbs are straightened to the other skeleton's resting pose first, so a T-pose and an A-pose can be mixed.
LIMBS = {"upperarm": "lowerarm", "lowerarm": "hand", "thigh": "calf", "calf": "foot"}


def match(target, source):
    """Which bone of the other skeleton does the work of ours; names from Mixamo, CMU, Rokoko, Unreal and Unity."""
    plain = {}
    for b in source.data.bones:
        key = re.sub(r"[^a-z0-9]", "", re.sub(r"^.*:", "", b.name).lower())
        plain.setdefault(key, b.name)
    found = {}
    for b in target.data.bones:
        core, _, side = b.name.rpartition("_")
        if core in SIDED and side in ("l", "r"):
            word = {"l": "left", "r": "right"}[side]
            options = [f"{x}" for w in SIDED[core].split() for x in (word + w, side + w, w + side, w + word)]
        else:
            options = NAMES.get(b.name, re.sub(r"[^a-z0-9]", "", b.name.lower())).split()
        taken = set(found.values())
        hit = next((plain[o] for o in options if o in plain and plain[o] not in taken), None)
        if hit:
            found[b.name] = hit
    return found


def retarget(a):
    n.load(a.input)
    arm, scene = skeleton(), bpy.context.scene
    ours = set(bpy.data.objects)
    clips = set(bpy.data.actions)
    ext = os.path.splitext(a.moves)[1].lower()
    if not os.path.isfile(a.moves):
        n.fail(f"No such file: {a.moves}")
    if ext == ".bvh":
        bpy.ops.import_anim.bvh(filepath=os.path.abspath(a.moves), update_scene_fps=False, use_fps_scale=True)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=os.path.abspath(a.moves), automatic_bone_orientation=False)
    elif ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=os.path.abspath(a.moves))
    elif ext == ".blend":
        with bpy.data.libraries.load(os.path.abspath(a.moves)) as (there, here):
            here.objects = there.objects
            here.actions = there.actions
        for o in here.objects:
            if o and o.type == "ARMATURE":
                scene.collection.objects.link(o)
    else:
        n.fail("Motion comes as .bvh, .fbx, .glb or .blend.")
    others = [o for o in bpy.data.objects if o not in ours and o.type == "ARMATURE"]
    if not others:
        n.fail("The motion file has no skeleton.")
    src = others[0]
    takes = [x for x in bpy.data.actions if x not in clips and any(True for _ in n.curves(x))]
    if a.take:
        takes = [x for x in takes if a.take in (x.name, x.name.split("|")[-1])] or n.fail(f"No clip called {a.take}. Clips: {', '.join(x.name for x in takes)}.")
    if not takes:
        n.fail("The motion file does not move.")
    pairs = match(arm, src)
    if "pelvis" not in pairs or len(pairs) < 8:
        n.fail(f"The two skeletons do not fit: only {len(pairs)} bones have matching names. Theirs: {', '.join(b.name for b in src.data.bones)[:600]}.")
    first, last = (int(round(v)) for v in n.play(src, takes[0].name))
    turned = src.matrix_world.to_quaternion()
    theirs = {b.name: turned @ b.matrix_local.to_quaternion() for b in src.data.bones}
    place = lambda b: src.matrix_world @ src.data.bones[b].head_local
    mine = {b.name: b.matrix_local.to_quaternion() for b in arm.data.bones}
    # Files disagree about which axis is up, so stand the other skeleton on its feet first.
    tall = pairs.get("head") or pairs.get("neck_01") or pairs.get("spine_03") or pairs["pelvis"]
    feet = [place(pairs[f]) for f in ("foot_l", "foot_r", "calf_l", "calf_r") if f in pairs]
    up = place(tall) - (sum(feet, n.Vector()) / len(feet) if feet else place(pairs["pelvis"]))
    k = max(range(3), key=lambda i: abs(up[i]))
    axis = n.Vector([math.copysign(1, up[i]) if i == k else 0 for i in range(3)])
    stand = axis.rotation_difference(n.Z)
    # Let both face the same way, judged by where their left thigh is.
    yaw = stand
    if "thigh_l" in pairs and "thigh_r" in pairs:
        v = stand @ (place(pairs["thigh_l"]) - place(pairs["thigh_r"]))
        w = arm.data.bones["thigh_l"].head_local - arm.data.bones["thigh_r"].head_local
        yaw = Quaternion(n.Z, math.atan2(w.y, w.x) - math.atan2(v.y, v.x)) @ stand
    straight = {}
    for core, end in LIMBS.items():
        for side in "lr":
            b, e = f"{core}_{side}", f"{end}_{side}"
            if b in pairs and e in pairs:
                u = arm.data.bones[e].head_local - arm.data.bones[b].head_local
                v = yaw @ (place(pairs[e]) - place(pairs[b]))
                straight[b] = u.rotation_difference(v)
    foot = next((pairs[f] for f in ("foot_l", "foot_r") if f in pairs), None)
    leg = (stand @ (place(pairs["pelvis"]) - place(foot))).z if foot else 1
    size = (arm.data.bones["pelvis"].head_local.z - arm.data.bones["foot_l"].head_local.z) / leg if foot and leg > 1e-6 else 1
    order = sorted(arm.data.bones, key=lambda b: len(b.parent_recursive))
    hips, moves = [], []
    for f in range(first, last + 1):
        scene.frame_set(f)
        world, basis = {}, {}
        for b in order:
            up = world[b.parent.name] if b.parent else Quaternion()
            rel = (mine[b.parent.name].inverted() @ mine[b.name]) if b.parent else mine[b.name]
            if b.name in pairs:
                p = src.pose.bones[pairs[b.name]]
                delta = yaw @ (turned @ p.matrix.to_quaternion() @ theirs[p.name].inverted()) @ yaw.inverted()
                world[b.name] = delta @ straight.get(b.name, Quaternion()) @ mine[b.name]
            else:
                world[b.name] = up @ rel
            basis[b.name] = (up @ rel).inverted() @ world[b.name]
        moves.append(basis)
        hips.append(yaw @ (src.matrix_world @ src.pose.bones[pairs["pelvis"]].head - place(pairs["pelvis"])) * size)
    count = len(moves)
    way = hips[-1] - hips[0]
    start = hips[0].copy()
    for i, h in enumerate(hips):
        h.x, h.y = h.x - start.x, h.y - start.y
        if a.in_place:
            h.x, h.y = h.x - way.x * i / max(1, count - 1), h.y - way.y * i / max(1, count - 1)
    if a.loop:
        blend = max(2, min(count // 4, 8))
        for i in range(blend):
            t = (i + 1) / blend / 1.0
            k = count - blend + i
            moves[k] = {b: q.slerp(moves[0][b], t) for b, q in moves[k].items()}
            hips[k] = hips[k].lerp(n.Vector((hips[k].x, hips[k].y, hips[0].z)) if not a.in_place else hips[0], t)
    for o in [o for o in bpy.data.objects if o not in ours]:
        bpy.data.objects.remove(o)
    for x in [x for x in bpy.data.actions if x not in clips]:
        bpy.data.actions.remove(x)
    old = bpy.data.actions.get(a.clip)
    if old:
        for track in [t for t in arm.animation_data.nla_tracks if any(s.action == old for s in t.strips)]:
            arm.animation_data.nla_tracks.remove(track)
        bpy.data.actions.remove(old)
    to_bone = arm.data.bones["pelvis"].matrix_local.to_3x3().inverted()

    def pose(t):
        i = min(count - 1, round(t * (count - 1)))
        for name, q in moves[i].items():
            arm.pose.bones[name].rotation_quaternion = q
        arm.pose.bones["pelvis"].location = to_bone @ hips[i]
        return ["pelvis"]

    frames = max(1, round((count - 1) * n.FPS / scene.render.fps))
    n.clip(arm, a.clip, frames, pose, every=1, closed=False)
    for b in arm.pose.bones:
        b.rotation_quaternion, b.location = Quaternion(), (0, 0, 0)
    missing = [b.name for b in arm.data.bones if b.name not in pairs and b.name != "root"]
    n.report(ok=True, command="retarget", clip=a.clip, seconds=round(frames / n.FPS, 2), bones_matched=len(pairs), bones_without_motion=missing, travelled_m=round(float(way.xy.length), 2), file=n.save(a.output), next="Run motion on this clip and look at its preview.")


def snapshot(ms):
    """World positions of every vertex as the renderer sees them now."""
    graph = bpy.context.evaluated_depsgraph_get()
    out = []
    for o in ms:
        shown = o.evaluated_get(graph)
        mesh = shown.to_mesh()
        co = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", co)
        m = np.array(shown.matrix_world, np.float32)
        out.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])
        shown.to_mesh_clear()
    return np.concatenate(out)


def motion(a):
    n.load(a.input)
    arm, scene = skeleton(), bpy.context.scene
    ms = [o for o in n.meshes() if o.find_armature()]
    if not ms:
        n.fail("No mesh follows this skeleton.")
    names = [x.name for x in bpy.data.actions if any(True for _ in n.curves(x))]
    if a.clip:
        names = [x for x in names if x == a.clip] or n.fail(f"No clip called {a.clip}. Clips: {', '.join(names)}.")
    if not names:
        n.fail("This file has no animation.")
    # Which bone moves each vertex most: a fault is easier to repair when it has a bone's name.
    owner, edges, offset = [], [], 0
    for o in ms:
        groups = {g.index: g.name for g in o.vertex_groups if g.name in arm.data.bones}
        for v in o.data.vertices:
            best = max((g for g in v.groups if g.group in groups), key=lambda g: g.weight, default=None)
            owner.append(groups[best.group] if best else "no bone")
        e = np.empty(len(o.data.edges) * 2, np.int32)
        o.data.edges.foreach_get("vertices", e)
        edges.append(e.reshape(-1, 2) + offset)
        offset += len(o.data.vertices)
    edges = np.concatenate(edges)
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rest = snapshot(ms)
    arm.data.pose_position = "POSE"
    height = float(np.ptp(rest, axis=0).max())
    floor = float(rest[:, 2].min())
    length = np.linalg.norm(rest[edges[:, 0]] - rest[edges[:, 1]], axis=1)
    feet = [b.name for b in arm.data.bones if b.name.startswith(("ball", "foot", "toe"))]
    cm = lambda v: round(float(v) * 100, 1)
    clips, problems = [], []
    for name in names:
        first, last = (int(round(v)) for v in n.play(arm, name))
        step = max(1, (last - first) // 90)
        shown = list(range(first, last + 1, step))
        track, stretch, low, snap, before = [], (1, 0, 0), (0, first), (0, first), None
        for f in shown:
            scene.frame_set(f)
            now = snapshot(ms)
            ratio = np.linalg.norm(now[edges[:, 0]] - now[edges[:, 1]], axis=1)
            # Tiny edges stretch by large factors without anybody seeing it.
            ratio = np.where(ratio - length > 0.012 * height, ratio / np.maximum(length, 1e-6), 1)
            i = int(ratio.argmax())
            stretch = max(stretch, (float(ratio[i]), f, int(edges[i, 0])))
            low = min(low, (float(now[:, 2].min()) - floor, f))
            if before is not None:
                snap = max(snap, (float(np.linalg.norm(now - before, axis=1).max()) / step, f))
            before = now
            start = now if f == first else start
            track.append([np.array(arm.matrix_world @ arm.pose.bones[b].head) for b in feet])
        gap = float(np.linalg.norm(before - start, axis=1).max())
        info = {"clip": name, "seconds": round((last - first) / scene.render.fps, 2), "stretch": round(stretch[0], 2), "below_floor_cm": cm(-low[0]), "fastest_cm_per_frame": cm(snap[0]), "start_to_end_gap_cm": cm(gap)}
        if feet and len(track) > 2:
            # On a walk cycle that stays in place the planted foot slides back at the speed the game must move the body.
            p = np.array(track)
            planted = p[1:, :, 2] < p[:, :, 2].min(axis=0) + 0.012 * height
            speed = np.linalg.norm(np.diff(p[:, :, :2], axis=0), axis=2) * scene.render.fps / step
            info["ground_speed_m_per_s"] = round(float(np.median(speed[planted])), 2) if planted.any() else 0
        clips.append(info)
        if stretch[0] > 2.5:
            problems.append(f"{name}: the skin tears near {owner[stretch[2]]} at frame {stretch[1]} (an edge is {stretch[0]:.1f} times its length). Repaint the weights there or turn the joint less.")
        if -low[0] > 0.02 * height:
            problems.append(f"{name}: the model sinks {cm(-low[0])} cm through the floor at frame {low[1]}.")
        if snap[0] > 0.3 * height:
            problems.append(f"{name}: something jumps {cm(snap[0])} cm in one frame at frame {snap[1]}.")
        if gap > 0.02 * height and any(w in name.lower() for w in ("idle", "walk", "run", "loop", "sway", "fly", "swim")):
            problems.append(f"{name}: the end is {cm(gap)} cm away from the start, so the loop jumps.")
    n.report(ok=True, command="motion", clips=clips, problems=problems)
