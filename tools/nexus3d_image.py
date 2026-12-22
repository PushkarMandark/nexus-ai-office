"""From pictures to 3D for the Nexus toolkit: solid shapes, reliefs, tiling materials, and a comparison with the reference."""
import os
import struct
import zlib

import bpy
import numpy as np

import nexus3d as n


# ── pictures ────────────────────────────────────────────────────────────────
def read(path, longest=None):
    """RGBA from 0 to 1, first row at the top."""
    if not os.path.isfile(path):
        n.fail(f"No such picture: {path}")
    try:
        img = bpy.data.images.load(os.path.abspath(path))
        w, h = img.size
    except RuntimeError as e:
        n.fail(f"{path} cannot be read as a picture: {e}")
    if not w or not h:
        n.fail(f"{path} cannot be read as a picture. Use PNG or JPEG.")
    if longest and max(w, h) > longest:
        k = longest / max(w, h)
        img.scale(max(1, round(w * k)), max(1, round(h * k)))
        w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)[::-1].copy()


def write(path, px):
    """PNG with 8 bits a channel, from 0 to 1, first row at the top; grey, RGB or RGBA."""
    a = (np.clip(px, 0, 1) * 255 + 0.5).astype(np.uint8)
    a = a[:, :, None] if a.ndim == 2 else a
    h, w, c = a.shape
    raw = np.concatenate([np.zeros((h, 1), np.uint8), a.reshape(h, w * c)], axis=1).tobytes()
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, {1: 0, 3: 2, 4: 6}[c], 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


def blur(a, sigma, wrap=False):
    if sigma <= 0:
        return a
    r = max(1, int(sigma * 3))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    for axis in range(min(a.ndim, 3) if a.ndim != 3 or a.shape[2] > 4 else 2):
        pad = [(r, r) if i == axis else (0, 0) for i in range(a.ndim)]
        p = np.pad(a, pad, mode="wrap" if wrap else "edge")
        size = a.shape[axis]
        a = sum(w * np.take(p, np.arange(i, i + size), axis=axis) for i, w in enumerate(k))
    return a


def resize(a, h, w):
    """Bilinear, on pixel centres."""
    y = np.clip((np.arange(h) + 0.5) * a.shape[0] / h - 0.5, 0, a.shape[0] - 1)
    x = np.clip((np.arange(w) + 0.5) * a.shape[1] / w - 0.5, 0, a.shape[1] - 1)
    y0, x0 = y.astype(int), x.astype(int)
    y1, x1 = np.minimum(y0 + 1, a.shape[0] - 1), np.minimum(x0 + 1, a.shape[1] - 1)
    fy = (y - y0).reshape(-1, 1, *[1] * (a.ndim - 2))
    fx = (x - x0).reshape(1, -1, *[1] * (a.ndim - 2))
    return (a[y0][:, x0] * (1 - fx) + a[y0][:, x1] * fx) * (1 - fy) + (a[y1][:, x0] * (1 - fx) + a[y1][:, x1] * fx) * fy


def cutout(px, tolerance):
    """What belongs to the subject: the opaque part, or everything the plain background cannot reach from the border."""
    if px[:, :, 3].min() < 0.5:
        mask = px[:, :, 3] > 0.5
    else:
        rgb = px[:, :, :3]
        edge = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
        plain = np.median(edge, axis=0)
        if (np.abs(edge - plain).max(axis=1) > tolerance).mean() > 0.35:
            n.fail("The background of the picture is not plain, so the subject cannot be cut out. Give a picture with a transparent or single-coloured background.")
        like = np.abs(rgb - plain).max(axis=2) <= tolerance
        reach = np.zeros_like(like)
        reach[0], reach[-1], reach[:, 0], reach[:, -1] = like[0], like[-1], like[:, 0], like[:, -1]
        while True:
            grown = reach.copy()
            grown[1:] |= reach[:-1]
            grown[:-1] |= reach[1:]
            grown[:, 1:] |= reach[:, :-1]
            grown[:, :-1] |= reach[:, 1:]
            grown &= like
            if (grown == reach).all():
                break
            reach = grown
        mask = ~reach
    if mask.mean() < 0.005 or mask.mean() > 0.97:
        n.fail("No subject was found in the picture. Give one on a transparent or plain background, with some space around it.")
    return mask


def subject(path, tolerance):
    """The picture cropped to its subject, with the subject's colours spread outward so no background shows at the edges."""
    px = read(path, 1024)
    mask = cutout(px, tolerance)
    ys, xs = np.where(mask)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb, mask = px[y0:y1, x0:x1, :3], mask[y0:y1, x0:x1]
    core = mask.copy()  # leave out the outermost pixels, which are mixed with the background
    core[1:] &= mask[:-1]
    core[:-1] &= mask[1:]
    core[:, 1:] &= mask[:, :-1]
    core[:, :-1] &= mask[:, 1:]
    core = core if core.any() else mask
    fill, known = rgb * core[..., None], core.astype(np.float32)
    colour, weight = fill, known
    out = np.where(core[..., None], rgb, 0)
    done = core.copy()
    while not done.all():
        colour, weight = blur(colour, 2), blur(weight, 2)
        new = ~done & (weight > 1e-4)
        if not new.any():
            colour, weight = blur(colour, 12), blur(weight, 12)
            new = ~done & (weight > 1e-12)
            if not new.any():
                break
        out[new] = (colour / np.maximum(weight, 1e-12)[..., None])[new]
        done |= new
    return out, mask


# ── solid shapes ────────────────────────────────────────────────────────────
def runs(line):
    d = np.diff(np.concatenate([[0], line.astype(np.int8), [0]]))
    return list(zip(np.where(d == 1)[0], np.where(d == -1)[0]))


def round_out(mask, thickness):
    """One picture says nothing about depth, so the shape is blown up like a balloon: thick where it is wide."""
    m = np.pad(mask, 2)
    h = np.zeros(m.shape, np.float32)
    for size in (8, 4, 2, 1):  # coarse to fine, so wide shapes fill out quickly
        small = m[::size, ::size]
        g = resize(h, *small.shape) * small
        for _ in range(260):
            p = np.pad(g, 1)
            g = np.where(small, (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4 + size * size, 0)
        h = resize(g, *m.shape) * m
    half = np.sqrt(h) * thickness
    deep = int(np.ceil(half.max())) + 3
    y = np.arange(-deep, deep + 1)[:, None, None]
    return np.where(m[None], half[None] - np.abs(y), -1.0 - 0.02 * np.abs(y))


def from_views(front, side):
    """Front and side outline together: each slice is made of ovals, not of the boxes the two outlines would cut."""
    h = front.shape[0]
    w, d = front.shape[1], side.shape[1]
    vol = np.zeros((d + 6, h + 6, w + 6), np.float32)
    ys, xs = np.mgrid[0:d, 0:w].astype(np.float32) + 0.5
    for z in range(h):
        for y0, y1 in runs(side[z]):
            for x0, x1 in runs(front[z]):
                rx, ry = (x1 - x0) / 2, (y1 - y0) / 2
                ry = min(ry, rx * 1.7)  # an arm is not as deep as the chest beside it
                inside = np.abs((xs - (x0 + x1) / 2) / rx) ** 2.4 + np.abs((ys - (y0 + y1) / 2) / ry) ** 2.4 <= 1
                vol[3:-3, z + 3, 3:-3][inside] = 1
    vol = blur(vol, 0.9)
    # Every slice was rounded off on its own; even out the small steps between them.
    k = np.array([1, 4, 7, 4, 1]) / 17
    p = np.pad(vol, ((0, 0), (2, 2), (0, 0)), mode="edge")
    return sum(w * p[:, i : i + vol.shape[1]] for i, w in enumerate(k)) - 0.42


def surface(field):
    import openvdb

    grid = openvdb.FloatGrid(1.0)
    grid.copyFromArray(np.ascontiguousarray(-field.astype(np.float32)))
    points, quads = grid.convertToQuads(0.0)
    if not len(quads):
        n.fail("The picture is too thin or too small to make a shape from.")
    return np.asarray(points, np.float64), np.asarray(quads)


def solid(a):
    """image: one picture gives a rounded shape, a front and a side picture together give real proportions."""
    front, fmask = subject(a.input, a.tolerance)
    cells = a.detail
    size = lambda m: (cells, max(2, round(cells * m.shape[1] / m.shape[0])))
    fm = resize(fmask.astype(np.float32), *size(fmask)) > 0.5
    pictures = [front]
    if a.side:
        side, smask = subject(a.side, a.tolerance)
        if a.side_faces == "right":
            side, smask = side[:, ::-1], smask[:, ::-1]
        field = from_views(fm, resize(smask.astype(np.float32), *size(smask)) > 0.5)
        pad = 3
        pictures += [side]
    else:
        field = blur(round_out(fm, a.thickness), 0.7)
        pad = 2
    back = subject(a.back, a.tolerance)[0] if a.back else None
    if back is not None:
        pictures.append(back)
    points, quads = surface(field)
    metre = a.height / cells
    depth = field.shape[0]
    # Volume axes are depth, height from the top, width; the model looks along -Y with its feet at zero.
    xyz = np.stack([points[:, 2] - pad - fm.shape[1] / 2 + 0.5, points[:, 0] - depth / 2 + 0.5, cells - (points[:, 1] - pad) - 0.5], axis=1) * metre
    bpy.ops.wm.read_factory_settings(use_empty=True)
    stem = os.path.splitext(os.path.basename(a.output))[0]
    mesh = bpy.data.meshes.new(stem)
    mesh.from_pydata(xyz.tolist(), [], quads.tolist())
    o = bpy.data.objects.new(stem, mesh)
    bpy.context.scene.collection.objects.link(o)
    n.select([o])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    m = o.modifiers.new("smooth", "SMOOTH")
    m.factor, m.iterations = 0.5, 6 if a.side else 3
    if n.triangles([o]) > a.max_tris:
        o.modifiers.new("reduce", "DECIMATE").ratio = a.max_tris / n.triangles([o])
    n.apply_modifiers(o)
    mesh = o.data
    mesh.shade_smooth()

    # Each surface takes its colour from the picture that looks at it.
    tall = max(p.shape[0] for p in pictures)
    sheets = [resize(p, tall, max(2, round(tall * p.shape[1] / p.shape[0]))) for p in pictures]
    gap = 4
    sheet = np.concatenate([np.pad(s, ((gap, gap), (gap, gap), (0, 0)), mode="edge") for s in sheets], axis=1)
    starts = np.cumsum([0] + [s.shape[1] + 2 * gap for s in sheets])
    texture = os.path.join(os.path.dirname(os.path.abspath(a.output)), "textures", f"{stem}_color.png")
    write(texture, sheet)
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    lo, hi = co.min(axis=0), co.max(axis=0)
    rel = (co - lo) / np.maximum(hi - lo, 1e-9)
    corner = np.empty(len(mesh.loops), np.int64)
    mesh.loops.foreach_get("vertex_index", corner)
    face = np.empty(len(mesh.loops), np.int64)
    normal = np.empty((len(mesh.polygons), 3))
    for p in mesh.polygons:
        face[p.loop_start : p.loop_start + p.loop_total] = p.index
        normal[p.index] = p.normal
    nx, ny = normal[face, 0], normal[face, 1]
    u, v = rel[corner, 0].copy(), rel[corner, 2]
    which = np.zeros(len(corner), np.int64)
    if a.side:
        beside = np.abs(nx) > 1.7 * np.abs(ny)
        which[beside] = 1
        u[beside] = rel[corner, 1][beside]
    if back is not None:
        behind = (ny > 0) & (which == 0)
        which[behind] = len(sheets) - 1
        u[behind] = 1 - u[behind]
    widths = np.array([s.shape[1] for s in sheets])
    uv = np.stack([(starts[which] + gap + 0.5 + u * (widths[which] - 1)) / sheet.shape[1], (gap + 0.5 + v * (tall - 1)) / sheet.shape[0]], axis=1)
    mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", uv.astype(np.float32).ravel())
    mesh.materials.append(picture_material(stem, {"color": texture}))
    n.report(ok=True, command="image", file=n.save(a.output), texture=texture, made_from=f"{len(pictures)} picture(s)", **n.describe())


def relief(a):
    """image --relief: bright is high. For coins, carvings, tiles and ornaments."""
    px = read(a.input, 1024)
    rgb = px[:, :, :3]
    grey = blur(rgb @ np.array([0.299, 0.587, 0.114], np.float32), 1.2)
    h, w = grey.shape
    cells = min(300, a.detail * 2)
    rows, cols = (cells, max(2, round(cells * w / h))) if h >= w else (max(2, round(cells * h / w)), cells)
    z = resize(grey, rows, cols)
    z = (z - z.min()) / max(1e-6, z.max() - z.min()) * a.relief + a.relief * 0.35
    high, wide = a.height, a.height * w / h
    x = np.linspace(-wide / 2, wide / 2, cols)
    y = np.linspace(high, 0, rows)
    front = [(x[c], -z[r, c], y[r]) for r in range(rows) for c in range(cols)]
    at = lambda r, c: r * cols + c
    faces = [(at(r, c), at(r + 1, c), at(r + 1, c + 1), at(r, c + 1)) for r in range(rows - 1) for c in range(cols - 1)]
    rim = [at(0, c) for c in range(cols)] + [at(r, cols - 1) for r in range(1, rows)] + [at(rows - 1, c) for c in range(cols - 2, -1, -1)] + [at(r, 0) for r in range(rows - 2, 0, -1)]
    base = len(front)
    verts = front + [(front[i][0], 0.0, front[i][2]) for i in rim]
    k = len(rim)
    faces += [(rim[i], rim[(i + 1) % k], base + (i + 1) % k, base + i) for i in range(k)] + [tuple(base + i for i in range(k))]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    stem = os.path.splitext(os.path.basename(a.output))[0]
    mesh = bpy.data.meshes.new(stem)
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new(stem, mesh)
    bpy.context.scene.collection.objects.link(o)
    uv = mesh.uv_layers.new(name="UVMap")
    for loop in mesh.loops:
        c = verts[loop.vertex_index]
        uv.data[loop.index].uv = (c[0] / wide + 0.5, c[2] / high)
    texture = os.path.join(os.path.dirname(os.path.abspath(a.output)), "textures", f"{stem}_color.png")
    write(texture, rgb)
    mesh.materials.append(picture_material(stem, {"color": texture}))
    n.select([o])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    if n.triangles([o]) > a.max_tris:
        o.modifiers.new("reduce", "DECIMATE").ratio = a.max_tris / n.triangles([o])
        n.apply_modifiers(o)
    n.report(ok=True, command="image", file=n.save(a.output), texture=texture, made_from="relief", **n.describe())


def image(a):
    (relief if a.relief else solid)(a)


# ── materials ───────────────────────────────────────────────────────────────
def picture_material(name, files):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = next(x for x in nodes if x.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = 0.75
    for key, path in files.items():
        t = nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(path)
        if key == "color":
            links.new(t.outputs[0], shader.inputs["Base Color"])
            continue
        t.image.colorspace_settings.name = "Non-Color"
        if key == "normal":
            bump = nodes.new("ShaderNodeNormalMap")
            links.new(t.outputs[0], bump.inputs["Color"])
            links.new(bump.outputs[0], shader.inputs["Normal"])
        else:
            links.new(t.outputs[0], shader.inputs["Roughness"])
    return m


def material(a):
    """A photo of a surface becomes a tile that repeats without a seam, with the maps an engine needs."""
    px = read(a.input)[:, :, :3]
    side = min(px.shape[:2])
    y, x = (px.shape[0] - side) // 2, (px.shape[1] - side) // 2
    px = resize(px[y : y + side, x : x + side], a.size, a.size)
    # Take out the light of the day the photo was taken: slow changes in brightness would show as a pattern.
    slow = blur(resize(px, 64, 64), 9)
    px = np.clip(px / np.maximum(resize(slow, a.size, a.size), 0.02) * px.mean(axis=(0, 1)), 0, 1)
    ramp = np.clip(np.minimum(np.arange(a.size), np.arange(a.size)[::-1]) / (a.size * 0.22), 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)
    keep = np.minimum.outer(ramp, ramp)[..., None]
    other = np.roll(px, (a.size // 2, a.size // 2), axis=(0, 1))
    # Along the other picture's own seams keep the first one entirely; blending with square roots holds the contrast.
    mean = px.mean(axis=(0, 1))
    k = np.sqrt(keep**2 + (1 - keep) ** 2)
    px = np.clip(mean + ((px - mean) * keep + (other - mean) * (1 - keep)) / k, 0, 1)
    grey = px @ np.array([0.299, 0.587, 0.114])
    height = blur(grey, a.size / 700, True) - blur(grey, a.size / 40, True)
    height /= max(1e-6, np.abs(height).max())
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * a.strength * a.size / 256
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * a.strength * a.size / 256
    normal = np.stack([-dx, dy, np.ones_like(dx)], axis=2)
    normal = normal / np.linalg.norm(normal, axis=2, keepdims=True) * 0.5 + 0.5
    rough = np.clip(a.roughness - 0.25 * height, 0.05, 1)
    # A joint between bricks is a hard line too, so the join is compared with the hardest lines inside the picture.
    lines = lambda v: np.abs(v - np.roll(v, 1, 0)).mean(axis=(1, 2))
    seam = float(max(lines(v)[0] / max(1e-6, np.percentile(lines(v)[1:], 99.5)) for v in (px, px.transpose(1, 0, 2))))
    out = os.path.abspath(a.output)
    name = os.path.basename(out)
    files = {}
    for key, img in (("color", px), ("normal", normal), ("roughness", rough), ("height", height * 0.5 + 0.5)):
        files[key] = os.path.join(out, f"{name}_{key}.png")
        write(files[key], img)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = picture_material(name, {k: v for k, v in files.items() if k != "height"})
    mat.use_fake_user = True
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=0.5, location=(0, 0, 0.5))
    ball = bpy.context.object
    ball.name = name
    ball.data.shade_smooth()
    for l in ball.data.uv_layers[0].data:
        l.uv = (l.uv[0] * 4, l.uv[1] * 2)
    ball.data.materials.append(mat)
    blend = n.save(os.path.join(out, f"{name}.blend"))
    problems = [f"The tile still shows a seam ({seam:.1f} times its hardest inner line). Use a photo taken straight on, without perspective."] if seam > 1.4 else []
    n.report(ok=True, command="material", files=list(files.values()), blend=blend, seam=round(seam, 2), note="Height and roughness are guessed from brightness: look at the preview and correct them with --strength and --roughness.", problems=problems)


# ── comparison ──────────────────────────────────────────────────────────────
def compare(a):
    """Reference, model from the same side, and where the outlines differ, next to each other in one picture."""
    import math

    ref = read(a.reference, 900)
    want = cutout(ref, a.tolerance)
    n.load(a.input)
    ms, scene = n.meshes(), bpy.context.scene
    if a.clip and n.armatures():
        first, last = n.play(n.armatures()[0], a.clip)
        scene.frame_set(int(first + a.time * scene.render.fps))
    pivot, cam, radius = n.studio(ms, 900, a.cpu)
    tilt = math.radians(a.elevation)
    direction = n.Vector((0, -math.cos(tilt), math.sin(tilt)))
    cam.data.type, cam.data.ortho_scale = "ORTHO", radius * 2.1
    cam.location, cam.rotation_euler = direction * radius * 4, (-direction).to_track_quat("-Z", "Y").to_euler()
    pivot.rotation_euler.z = math.radians(a.angle)
    scene.render.film_transparent = True
    scene.render.image_settings.color_mode = "RGBA"
    out = os.path.abspath(a.output)
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    got = read(out)

    def framed(px, mask):
        ys, xs = np.where(mask)
        crop, m = px[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1, :3], mask[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
        k = 600 / m.shape[0]
        w = min(1400, max(2, round(m.shape[1] * k)))
        return resize(crop, 600, w), resize(m.astype(np.float32), 600, w) > 0.5

    (rp, rm), (gp, gm) = framed(ref, want), framed(got, got[:, :, 3] > 0.5)
    width = max(rm.shape[1], gm.shape[1])
    centred = lambda x: np.pad(x, [(0, 0), ((width - x.shape[1]) // 2, width - x.shape[1] - (width - x.shape[1]) // 2)] + [(0, 0)] * (x.ndim - 2))
    rp, rm, gp, gm = centred(rp), centred(rm), centred(gp), centred(gm)
    ground = np.array([0.12, 0.14, 0.17])
    diff = np.full((600, width, 3), ground)
    diff[rm & gm], diff[rm & ~gm], diff[~rm & gm] = (0.55, 0.6, 0.65), (0.95, 0.25, 0.2), (0.2, 0.5, 0.95)
    strip = np.full((600, 16, 3), ground)
    write(out, np.concatenate([np.where(rm[..., None], rp, ground), strip, np.where(gm[..., None], gp, ground), strip, diff], axis=1))
    overlap = float((rm & gm).sum() / max(1, (rm | gm).sum()))
    colour = [np.round(p[m].mean(axis=0), 2).tolist() for p, m in ((rp, rm), (gp, gm))]
    n.report(ok=True, command="compare", picture=out, outline_overlap=round(overlap, 3), reference_width_to_height=round(float(np.ptp(np.where(rm)[1])) / 600, 2), model_width_to_height=round(float(np.ptp(np.where(gm)[1])) / 600, 2), reference_colour=colour[0], model_colour=colour[1], legend="left reference, middle model, right: red is missing from the model, blue is too much")
