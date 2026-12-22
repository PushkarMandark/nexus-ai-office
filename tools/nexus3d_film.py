"""Destruction and cutscenes for the Nexus 3D toolkit."""
import json
import math
import os
import random
import re
import shutil
import subprocess

import bpy
from mathutils import Vector

import nexus3d as n


# ── shatter ─────────────────────────────────────────────────────────────────
def shatter(a):
    """Break a mesh into solid pieces and let physics throw them. The result is one skinned mesh with a bone per
    piece and a normal clip, so it previews, exports and plays in Unity and Unreal like any other animation."""
    import bmesh

    n.load(a.input)
    scene = bpy.context.scene
    ms = n.meshes()
    n.select(ms)
    bpy.ops.object.convert(target="MESH")
    if len(ms) > 1:
        bpy.ops.object.join()
    whole = bpy.context.object
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for m in list(whole.modifiers):
        whole.modifiers.remove(m)
    whole.vertex_groups.clear()
    lo, hi = n.bounds([whole])
    size = hi - lo
    inside = bpy.data.materials.new("broken_inside")
    inside.use_nodes = True
    shader = next(x for x in inside.node_tree.nodes if x.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (0.32, 0.29, 0.26, 1)
    shader.inputs["Roughness"].default_value = 0.95
    whole.data.materials.append(inside)
    raw = len(whole.data.materials) - 1
    rng = random.Random(a.seed)
    hit = Vector(a.hit) if a.hit else (lo + hi) / 2
    seeds = []
    for i in range(a.pieces):
        p = Vector(rng.uniform(lo[k], hi[k]) for k in range(3))
        seeds.append(p.lerp(hit, rng.uniform(0, 0.55)))  # smaller pieces where it was hit
    source = bmesh.new()
    source.from_mesh(whole.data)
    pieces = []
    for i, p in enumerate(seeds):
        bm = source.copy()
        for q in sorted((q for q in seeds if q is not p), key=lambda q: (q - p).length):
            cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(p + q) / 2, plane_no=q - p, clear_outer=True)
            rim = [e for e in cut["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_valid]
            if rim:
                made = bmesh.ops.triangle_fill(bm, edges=rim, use_beauty=True)
                for f in made["geom"]:
                    if isinstance(f, bmesh.types.BMFace):
                        f.material_index, f.smooth = raw, False
            if not bm.faces:
                break
        if len(bm.verts) >= 4:
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=size.length * 1e-5)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            centre = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
            bmesh.ops.translate(bm, verts=bm.verts, vec=-centre)
            mesh = bpy.data.meshes.new(f"piece_{len(pieces):02d}")
            bm.to_mesh(mesh)
            for m in whole.data.materials:
                mesh.materials.append(m)
            o = bpy.data.objects.new(mesh.name, mesh)
            o.location = centre
            scene.collection.objects.link(o)
            pieces.append(o)
        bm.free()
    source.free()
    if len(pieces) < 2:
        n.fail("The mesh could not be broken into pieces. Use a closed, solid mesh.")
    bpy.data.objects.remove(whole)

    # A thick block: pieces slip through a flat plane when they are fast or start by touching it.
    deep = size.length * 4
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, lo.z - deep / 2), scale=(size.length * 60, size.length * 60, deep))
    floor = bpy.context.object
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.rigidbody.world_add()
    world = scene.rigidbody_world
    world.substeps_per_frame, world.solver_iterations = 20, 20
    world.point_cache.frame_end = a.frames + 1
    scene.render.fps = n.FPS
    n.select([floor])
    bpy.ops.rigidbody.object_add(type="PASSIVE")
    floor.rigid_body.collision_shape, floor.rigid_body.friction = "BOX", 0.8
    n.select(pieces)
    bpy.ops.rigidbody.objects_add(type="ACTIVE")
    for o in pieces:
        b = o.rigid_body
        b.collision_shape, b.friction, b.restitution, b.use_margin, b.collision_margin = "CONVEX_HULL", 0.7, 0.15, True, size.length * 1e-4
        b.mass = max(0.05, o.dimensions.x * o.dimensions.y * o.dimensions.z * 1500)
        # A piece that is moved by keys for two frames flies on with the speed it had.
        away = o.location - hit
        push = away.normalized() * a.force * rng.uniform(0.6, 1.2) / (1 + 2 * away.length / size.length) + Vector((0, 0, 0.35 * a.force * rng.random()))
        push.z = max(0, push.z)  # nothing is driven into the ground
        spin = Vector(rng.uniform(-1, 1) for _ in range(3)) * a.force * 0.6
        if a.force > 0:
            b.kinematic = True
            for f, k in ((1, 0), (3, 2)):
                o.location = o.location + push * (k / n.FPS)
                o.rotation_euler = spin * (k / n.FPS)
                o.keyframe_insert("location", frame=f), o.keyframe_insert("rotation_euler", frame=f)
            b.keyframe_insert("kinematic", frame=2)
            b.kinematic = False
            b.keyframe_insert("kinematic", frame=3)
            for curve in n.curves(o.animation_data.action):
                for key in curve.keyframe_points:
                    key.interpolation = "CONSTANT" if "kinematic" in curve.data_path else "LINEAR"
    track = []
    for f in range(1, a.frames + 2):
        scene.frame_set(f)
        graph = bpy.context.evaluated_depsgraph_get()
        track.append([o.evaluated_get(graph).matrix_world.copy() for o in pieces])
    bpy.ops.rigidbody.world_remove()
    for x in [x for x in bpy.data.actions if x.name.startswith("piece_")]:
        bpy.data.actions.remove(x)  # the pushes that started them
    bpy.data.objects.remove(floor)
    arm = bpy.data.objects.new("Shatter", bpy.data.armatures.new("Shatter"))
    scene.collection.objects.link(arm)
    n.select([arm], arm)
    bpy.ops.object.mode_set(mode="EDIT")
    root = arm.data.edit_bones.new("root")
    root.head, root.tail = (0, 0, lo.z), (0, 0, lo.z + size.z * 0.1)
    for o, m in zip(pieces, track[0]):
        b = arm.data.edit_bones.new(o.name)
        b.head, b.tail, b.parent = m.translation, m.translation + Vector((0, 0, size.z * 0.05)), root
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.data.bones["root"].use_deform = False
    for o in pieces:
        o.animation_data_clear()
        o.matrix_world = track[0][pieces.index(o)]
        o.vertex_groups.new(name=o.name).add(range(len(o.data.vertices)), 1, "REPLACE")
    names = [o.name for o in pieces]
    n.select(pieces)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    body = bpy.context.object
    body.name = body.data.name = "Pieces"
    body.parent = arm
    body.modifiers.new("Armature", "ARMATURE").object = arm
    rest = {b: arm.data.bones[b].matrix_local.copy() for b in names}
    root_rest = arm.data.bones["root"].matrix_local

    def pose(t):
        i = min(a.frames, round(t * a.frames))
        for k, b in enumerate(names):
            moved = track[i][k] @ track[0][k].inverted() @ rest[b]
            basis = (root_rest.inverted() @ rest[b]).inverted() @ root_rest.inverted() @ moved
            arm.pose.bones[b].location, arm.pose.bones[b].rotation_quaternion = basis.translation, basis.to_quaternion()
        return names

    n.clip(arm, a.clip, a.frames, pose, every=1, closed=False)
    far = max((track[-1][k].translation - track[0][k].translation).length for k in range(len(names)))
    late = max((track[-1][k].translation - track[-2][k].translation).length for k in range(len(names))) * n.FPS
    problems = []
    if far < size.length * 0.02:
        problems.append("Nothing moved. Raise --force.")
    sunk = lo.z - min(m.translation.z for m in track[-1])
    if sunk > size.length * 0.05:
        problems.append(f"A piece fell {sunk:.1f} m through the ground. Try another --seed or fewer --pieces.")
    elif late > 0.4:
        problems.append(f"Pieces still move at {late:.1f} m/s at the end. Raise --frames.")
    for b in arm.pose.bones:
        b.location, b.rotation_quaternion = (0, 0, 0), (1, 0, 0, 0)
    facts = n.describe()
    facts["problems"] = problems  # the open edges a check would list are the gaps between the pieces
    n.report(ok=True, command="shatter", pieces=len(names), clip=a.clip, seconds=round(a.frames / n.FPS, 2), flew_m=round(far, 2), file=n.save(a.output), **facts)


# ── cutscene ────────────────────────────────────────────────────────────────
def bring(path):
    """Add a file to the scene without clearing it. Returns its objects and its clips by name."""
    if not os.path.isfile(path):
        n.fail(f"File not found: {path}")
    objects, actions = set(bpy.data.objects), set(bpy.data.actions)
    if path.lower().endswith(".blend"):
        with bpy.data.libraries.load(path) as (there, here):
            here.objects, here.actions = there.objects, there.actions
        for o in here.objects:
            if o is not None:
                if o.type in ("CAMERA", "LIGHT") or o.name.startswith("UCX_"):
                    bpy.data.objects.remove(o)
                else:
                    bpy.context.scene.collection.objects.link(o)
    elif path.lower().endswith((".glb", ".gltf")):
        bpy.ops.import_scene.gltf(filepath=path)
    else:
        n.fail(f"{path}: use .glb or .blend files in a cutscene.")
    # The glTF importer adds a ball as the shape of the bones. It is no part of the actor.
    for ball in {b.custom_shape for o in bpy.data.objects if o not in objects and o.type == "ARMATURE" for b in o.pose.bones if b.custom_shape}:
        bpy.data.objects.remove(ball)
    new = [o for o in bpy.data.objects if o not in objects]
    clips = {re.sub(r"\.\d+$", "", x.name).split("|")[-1]: x for x in bpy.data.actions if x not in actions}
    return new, clips


def colour(text, usual):
    text = str(text or usual).lstrip("#")
    try:
        return tuple((int(text[i : i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))
    except ValueError:
        n.fail(f"{text} is not a colour like #8fb4d2.")


def cutscene(a):
    """Render a scripted scene to a film with sound, and keep the .blend with every camera and actor keyed.

    {"title": "The glade", "fps": 24, "size": [1280, 720], "sky": "#8fb4d2", "fog": 60,
     "sun": {"height": 35, "side": 40, "power": 3, "color": "#fff1dc"}, "set": "../worlds/Glade/Glade.glb",
     "cast": {"hero": "../export/Hero/Hero.glb"},
     "shots": [{"seconds": 3, "camera": [[4, -9, 2], [2, -6, 1.7]], "look": "hero", "lens": 35, "text": "The glade", "fade_in": 0.8,
                "acts": {"hero": {"clip": "walk", "at": [0, 0, 0], "to": [0, -3, 0], "turn": 0}}}],
     "music": "../../audio/theme.wav", "sounds": [{"at": 1.2, "file": "../../audio/sfx/step.wav", "volume": 0.8}]}

    Metres, Z up. An actor with turn 0 looks along -Y. An actor that no act names stays where it was in the shot before.
    """
    try:
        with open(a.input) as f:
            plan = json.load(f)
        shots = plan["shots"]
        total = sum(float(s["seconds"]) for s in shots)
    except (OSError, ValueError, KeyError, TypeError) as e:
        n.fail(f"The script cannot be read: {e!r}. It needs a list of shots with seconds.")
    if not shots or total <= 0 or total > 600:
        n.fail("A cutscene has at least one shot and lasts at most 10 minutes.")
    here, out = os.path.dirname(os.path.abspath(a.input)), os.path.abspath(a.output)
    name = "".join(c for c in (a.name or plan.get("title") or "Cutscene") if c.isalnum() or c in "_-") or "Cutscene"
    ffmpeg = os.environ.get("NEXUS_FFMPEG") or shutil.which("ffmpeg") or next((p for p in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg") if os.path.isfile(p)), None)
    if not ffmpeg:
        n.fail("FFmpeg is needed to make the film and is not installed.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    fps = int(plan.get("fps", 24))
    scene.render.fps = fps
    for item in ([plan["set"]] if isinstance(plan.get("set"), str) else plan.get("set") or []):
        bring(os.path.join(here, item))
    cast = {}
    for key, path in plan.get("cast", {}).items():
        new, clips = bring(os.path.join(here, path))
        arm = next((o for o in new if o.type == "ARMATURE"), None)
        mark = bpy.data.objects.new(key, None)
        scene.collection.objects.link(mark)
        for o in new:
            if o.parent is None:
                o.parent = mark
        if arm and arm.animation_data:
            arm.animation_data.action = None
            for t in list(arm.animation_data.nla_tracks):
                arm.animation_data.nla_tracks.remove(t)
        bpy.context.view_layer.update()
        lo, hi = n.bounds([o for o in new if o.type == "MESH"])
        cast[key] = {"mark": mark, "arm": arm, "clips": clips, "height": hi.z - lo.z, "place": ((0, 0, 0), 0)}

    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.clip_end, cam.data.clip_start = 2000, 0.05
    sun = plan.get("sun", {})
    lamp = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    lamp.data.energy, lamp.data.color, lamp.data.angle = float(sun.get("power", 3.2)), colour(sun.get("color"), "#fff1dc"), math.radians(2)
    lamp.rotation_euler = (math.radians(90 - float(sun.get("height", 38))), 0, math.radians(float(sun.get("side", 35))))
    scene.collection.objects.link(lamp)
    sky = colour(plan.get("sky"), "#8fb4d2")
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (*sky, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = float(plan.get("sky_power", 0.9))
    scene.world = world
    font = bpy.data.materials.new("Title")
    font.use_nodes = True
    glow = font.node_tree.nodes.new("ShaderNodeEmission")
    glow.inputs["Color"].default_value = (*colour(plan.get("text_color"), "#ffffff"), 1)
    font.node_tree.links.new(glow.outputs[0], next(x for x in font.node_tree.nodes if x.type == "OUTPUT_MATERIAL").inputs["Surface"])

    # Titles are a scene and a layer of their own, so focus, haze and film tone never touch them.
    stage = bpy.data.scenes.new("Titles")
    eye = bpy.data.objects.new("Title camera", bpy.data.cameras.new("Title camera"))
    eye.data.type, eye.data.ortho_scale, eye.location = "ORTHO", 2, (0, 0, 1)
    stage.collection.objects.link(eye)
    stage.camera, stage.render.film_transparent = eye, True
    stage.view_settings.view_transform = "Standard"
    titles = []

    def key(owner, path, frame, hold=False):
        owner.keyframe_insert(path, frame=frame)
        data = owner.animation_data.action
        for c in n.curves(data):
            if c.data_path == path:
                c.keyframe_points[-1].interpolation = "CONSTANT" if hold else "LINEAR"

    problems, spans, start = [], [], 1
    width, height = (plan.get("size") or [1280, 720])[:2]
    for i, s in enumerate(shots):
        frames = max(1, round(float(s["seconds"]) * fps))
        end = start + frames - 1
        spans.append((start, end))
        acts = s.get("acts", {})
        for who in [w for w in acts if w not in cast]:
            n.fail(f"Shot {i + 1}: {who} is not in the cast: {', '.join(cast)}.")
        for who, actor in cast.items():
            act = acts.get(who, {})
            at = act.get("at", actor["place"][0])
            to = act.get("to", at)
            turn = math.radians(act["turn"]) if "turn" in act else actor["place"][1]
            if "to" in act and "turn" not in act and Vector(to[:2]) != Vector(at[:2]):
                turn = math.atan2(to[1] - at[1], to[0] - at[0]) + math.pi / 2  # look where you walk
            mark = actor["mark"]
            mark.location, mark.rotation_euler = at, (0, 0, turn)
            key(mark, "location", start), key(mark, "rotation_euler", start, True)
            mark.location = to
            key(mark, "location", end, True)
            visible = not act.get("hidden", False)
            for o in [mark, *mark.children_recursive]:
                o.hide_render = not visible
                key(o, "hide_render", start, True)
            actor["place"] = (tuple(to), turn)
            clip = act.get("clip")
            if clip and actor["arm"]:
                if clip not in actor["clips"]:
                    n.fail(f"Shot {i + 1}: {who} has no clip called {clip}. Clips: {', '.join(actor['clips'])}.")
                action = actor["clips"][clip]
                first, last = action.frame_range
                actor["arm"].animation_data_create()
                track = actor["arm"].animation_data.nla_tracks.new()
                strip = track.strips.new(f"{i + 1} {clip}", start, action)
                strip.action_frame_start = first + float(act.get("from", 0)) * fps
                strip.scale = 1 / float(act.get("speed", 1))
                length = max(1, last - strip.action_frame_start) * strip.scale
                strip.repeat = max(0.01, min(1000, (frames + 1) / length)) if act.get("loop", clip in ("idle", "walk", "run", "sway")) else 1
                strip.extrapolation = "HOLD_FORWARD"
                strip.blend_type = "REPLACE"
        camera = s.get("camera") or [[4, -8, 2]]
        camera = [camera] if not isinstance(camera[0], list) else camera
        aims = []
        for f, spot in ((start, camera[0]), (end, camera[-1])):
            scene.frame_set(f)
            look = s.get("look", [0, 0, 1])
            if isinstance(look, str):
                if look not in cast:
                    n.fail(f"Shot {i + 1}: the camera looks at {look}, who is not in the cast.")
                look = cast[look]["mark"].matrix_world.translation + Vector((0, 0, cast[look]["height"] * float(s.get("look_height", 0.72))))
            d = Vector(look) - Vector(spot)
            if d.length < 0.05:
                n.fail(f"Shot {i + 1}: the camera stands on what it looks at.")
            turnq = d.to_track_quat("-Z", "Y").to_euler("XYZ", aims[-1]) if aims else d.to_track_quat("-Z", "Y").to_euler()
            aims.append(turnq)
            cam.location, cam.rotation_euler, cam.data.lens = spot, turnq, float(s.get("lens", 35))
            hold = f == end
            key(cam, "location", f, hold), key(cam, "rotation_euler", f, hold), key(cam.data, "lens", f, True)
            if s.get("blur"):
                cam.data.dof.use_dof, cam.data.dof.aperture_fstop = True, float(s["blur"])
            cam.data.dof.focus_distance = d.length
            key(cam.data, "dof.focus_distance", f, hold)
        blocked, spot, _, _, what, _ = scene.ray_cast(bpy.context.evaluated_depsgraph_get(), Vector(camera[0]), Vector(aims[0].to_matrix() @ Vector((0, 0, -1))), distance=0.5)
        if blocked:
            problems.append(f"Shot {i + 1}: {what.name} stands right in front of the camera.")
        if s.get("text"):
            words = bpy.data.curves.new(f"text {i + 1}", "FONT")
            words.body, words.align_x, words.align_y = str(s["text"]), "CENTER", "CENTER"
            o = bpy.data.objects.new(words.name, words)
            words.materials.append(font)
            stage.collection.objects.link(o)
            # The title camera sees 2 units across. Big titles stand in the upper third, captions at the bottom.
            words.size = 0.2 if s.get("big") else 0.085
            tall = height / width
            o.location = (0, tall * (0.36 if s.get("big") else -0.76), 0)
            stage.view_layers[0].update()
            if o.dimensions.x > 1.8:
                words.size *= 1.8 / o.dimensions.x
            titles.append((i, o))
        start = end + 1
    scene.frame_start, scene.frame_end = 1, start - 1
    r = scene.render
    k = 0.5 if a.draft else 1
    r.resolution_x, r.resolution_y, r.resolution_percentage = int(width * k) // 2 * 2, int(height * k) // 2 * 2, 100
    scene.view_settings.view_transform = "AgX"  # film-like: bright places roll off instead of burning out
    scene.view_settings.look = "AgX - Medium High Contrast"
    n.engine(scene, a.cpu)
    if plan.get("fog") and r.engine != "CYCLES":
        haze(scene, sky, float(plan["fog"]))
    r.image_settings.file_format = "PNG"
    os.makedirs(out, exist_ok=True)
    blend = n.save(os.path.join(out, f"{name}.blend"))
    pictures = os.path.join(out, ".pictures")
    shutil.rmtree(pictures, ignore_errors=True)
    r2 = stage.render
    r2.resolution_x, r2.resolution_y, r2.resolution_percentage = r.resolution_x, r.resolution_y, 100
    r2.image_settings.file_format, r2.image_settings.color_mode = "PNG", "RGBA"
    r2.engine = r.engine
    for i, o in titles:
        for _, other in titles:
            other.hide_render = other is not o
        r2.filepath = os.path.join(pictures, f"title-{i}.png")
        bpy.ops.render.render(write_still=True, scene=stage.name)
    step = 2 if a.draft else 1
    count = 0
    for f in range(1, start, step):
        scene.frame_set(f)
        r.filepath = os.path.join(pictures, f"{count:05d}.png")
        bpy.ops.render.render(write_still=True)
        count += 1

    film = os.path.join(out, f"{name}{'_draft' if a.draft else ''}.mp4")
    seconds = count * step / fps
    cmd = [ffmpeg, "-y", "-v", "error", "-framerate", str(fps / step), "-i", os.path.join(pictures, "%05d.png")]
    fades = []
    for s, (first, last) in zip(shots, spans):
        at, stop = (first - 1) / fps, last / fps
        # A fade is black outside its own span, so it is switched on only for its shot.
        if s.get("fade_in"):
            fades.append(f"fade=t=in:st={at:.3f}:d={float(s['fade_in']):.3f}:enable='between(t,{at:.3f},{stop:.3f})'")
        if s.get("fade_out"):
            d = float(s["fade_out"])
            fades.append(f"fade=t=out:st={stop - d:.3f}:d={d:.3f}:enable='between(t,{at:.3f},{stop:.3f})'")
    sounds = ([{"file": plan["music"], "at": 0, "volume": plan.get("music_volume", 0.7), "music": True}] if plan.get("music") else []) + plan.get("sounds", [])
    # Each title with a soft shadow, so it is readable on snow as well as at night.
    graph, layer = [], "0:v"
    for k, (i, _) in enumerate(titles):
        on, off = (spans[i][0] - 1) / fps + 0.15, spans[i][1] / fps - 0.1
        soft = min(0.35, max(0.05, (off - on) / 4))
        cmd += ["-loop", "1", "-framerate", str(fps / step), "-t", f"{seconds:.3f}", "-i", os.path.join(pictures, f"title-{i}.png")]
        graph += [
            f"[{k + 1}:v]format=rgba,fade=t=in:st={on:.3f}:d={soft:.3f}:alpha=1,fade=t=out:st={off - soft:.3f}:d={soft:.3f}:alpha=1,split[t{k}][u{k}]",
            f"[u{k}]colorchannelmixer=rr=0:gg=0:bb=0:aa=0.85,gblur=sigma={r.resolution_y / 130:.2f}[d{k}]",
            f"[{layer}][d{k}]overlay=format=auto:eof_action=pass[e{k}]",
            f"[e{k}][t{k}]overlay=format=auto:eof_action=pass[f{k}]",
        ]
        layer = f"f{k}"
    graph.append(f"[{layer}]{','.join(fades + ['format=yuv420p'])}[v]")
    for i, s in enumerate(sounds):
        path = os.path.join(here, s["file"])
        if not os.path.isfile(path):
            n.fail(f"Sound not found: {path}")
        cmd += (["-stream_loop", "-1"] if s.get("music") else []) + ["-i", path]
        ms = int(float(s.get("at", 0)) * 1000)
        graph.append(f"[{len(titles) + i + 1}:a]volume={float(s.get('volume', 1))},adelay={ms}|{ms}[s{i}]")
    if sounds:
        graph.append("".join(f"[s{i}]" for i in range(len(sounds))) + f"amix=inputs={len(sounds)}:normalize=0:duration=longest,apad,atrim=0:{seconds:.3f},afade=t=out:st={max(0, seconds - 1):.3f}:d=1,loudnorm=I=-15:TP=-1.5,aresample=48000[a]")
    cmd += ["-filter_complex", ";".join(graph), "-map", "[v]"] + (["-map", "[a]", "-c:a", "aac", "-b:a", "192k"] if sounds else [])
    done = subprocess.run(cmd + ["-c:v", "libx264", "-crf", "17", "-preset", "medium", "-movflags", "+faststart", "-t", f"{seconds:.3f}", film], capture_output=True, text=True)
    if done.returncode:
        n.fail(f"FFmpeg could not make the film: {done.stderr.strip()[-400:]}")
    shutil.rmtree(pictures, ignore_errors=True)
    if not sounds:
        problems.append("The film has no sound yet.")
    n.report(ok=True, command="cutscene", film=film, blend=blend, seconds=round(seconds, 2), shots=len(shots), frames=count, size=f"{r.resolution_x}x{r.resolution_y}", engine=r.engine, draft=bool(a.draft), problems=problems)


def haze(scene, sky, distance):
    """Air between the camera and the distance: everything fades to the colour of the sky."""
    done = set()
    for o in scene.objects:
        for slot in getattr(o, "material_slots", []):
            m = slot.material
            if not m or m in done or m.name.startswith("Title") or not m.use_nodes:
                continue
            done.add(m)
            nodes, links = m.node_tree.nodes, m.node_tree.links
            end = next((x for x in nodes if x.type == "OUTPUT_MATERIAL" and x.is_active_output), None)
            if not end or not end.inputs["Surface"].links:
                continue
            was = end.inputs["Surface"].links[0].from_socket
            view, power, mix, air = (nodes.new(f"ShaderNode{t}") for t in ("CameraData", "Math", "MixShader", "Emission"))
            square = nodes.new("ShaderNodeMath")
            square.operation = power.operation = "MULTIPLY"  # by the square: clear near the camera, thick far away
            power.inputs[1].default_value = -1 / distance**2
            exp = nodes.new("ShaderNodeMath")
            exp.operation = "EXPONENT"
            back = nodes.new("ShaderNodeMath")
            back.operation, back.use_clamp = "SUBTRACT", True
            back.inputs[0].default_value = 1
            air.inputs["Color"].default_value = (*sky, 1)
            links.new(view.outputs["View Distance"], square.inputs[0]), links.new(view.outputs["View Distance"], square.inputs[1])
            links.new(square.outputs[0], power.inputs[0])
            links.new(power.outputs[0], exp.inputs[0])
            links.new(exp.outputs[0], back.inputs[1])
            links.new(back.outputs[0], mix.inputs[0])
            links.new(was, mix.inputs[1]), links.new(air.outputs[0], mix.inputs[2])
            links.new(mix.outputs[0], end.inputs["Surface"])
