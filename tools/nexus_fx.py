"""Effects for the Nexus toolkit: a small fluid simulation and particles, delivered as a sprite sheet with transparency."""
import json
import os

import numpy as np

import nexus3d as n
from nexus3d_image import blur, resize, write

FPS = 24


def advect(field, u, v, grid):
    """Carry the field along with the flow, the way smoke is carried by air."""
    y, x = grid
    h, w = field.shape
    py, px = np.clip(y - v, 0, h - 1.001), np.clip(x - u, 0, w - 1.001)
    i, j = py.astype(int), px.astype(int)
    fy, fx = py - i, px - j
    return (field[i, j] * (1 - fx) + field[i, j + 1] * fx) * (1 - fy) + (field[i + 1, j] * (1 - fx) + field[i + 1, j + 1] * fx) * fy


def settle(u, v):
    """Take out everything that squeezes the air, which leaves the swirls."""
    h, w = u.shape
    ky, kx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None]
    k2 = kx**2 + ky**2
    k2[0, 0] = 1
    fu, fv = np.fft.rfft2(u), np.fft.rfft2(v)
    div = (kx * fu + ky * fv) / k2
    return np.fft.irfft2(fu - kx * div, (h, w)), np.fft.irfft2(fv - ky * div, (h, w))


def swirl(u, v, force):
    """Small eddies die out on a coarse grid; push them a little."""
    c = (np.roll(v, -1, 1) - np.roll(v, 1, 1) - np.roll(u, -1, 0) + np.roll(u, 1, 0)) / 2
    m = np.abs(c)
    gx, gy = (np.roll(m, -1, 1) - np.roll(m, 1, 1)) / 2, (np.roll(m, -1, 0) - np.roll(m, 1, 0)) / 2
    s = np.hypot(gx, gy) + 1e-5
    return u + force * gy / s * c, v - force * gx / s * c


def clouds(size, detail, rng, slope=1.7):
    """Soft random texture from -1 to 1 without a seam at its edges. `detail` is how many lumps fit across."""
    ky, kx = np.fft.fftfreq(size)[:, None] * size, np.fft.rfftfreq(size)[None] * size
    k = np.hypot(kx, ky)
    power = np.where(k < detail, (k / detail) ** 2, (detail / np.maximum(k, 1)) ** slope)
    x = np.fft.irfft2(np.fft.rfft2(rng.normal(size=(size, size))) * power, (size, size))
    return (x / np.abs(x).max()).astype(np.float32)


def pick(tex, y, x):
    """Read a repeating texture between its pixels."""
    n_ = tex.shape[0]
    y, x = y % n_, x % n_
    i, j = y.astype(int) % n_, x.astype(int) % n_
    fy, fx = y - np.floor(y), x - np.floor(x)
    a, b = (i + 1) % n_, (j + 1) % n_
    return (tex[i, j] * (1 - fx) + tex[i, b] * fx) * (1 - fy) + (tex[a, j] * (1 - fx) + tex[a, b] * fx) * fy


def fire(frames, rng):
    """Flames as rising, warped noise. Every layer rises by whole rounds in one loop, so the end meets the start exactly."""
    size = 160
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    lumps, fine, warp = clouds(size, 5, rng), clouds(size, 12, rng), clouds(size, 4, rng)
    up = np.clip((size * 0.93 - y) / (size * 0.85), 0, 1.2)  # 0 at the ground, 1 at the tip
    out = []
    for f in range(frames):
        t = f / frames * size
        sway = pick(warp, y * 0.8 + t, x) * 26 * up**0.8 + pick(fine, y + 2 * t, x) * 7 * up
        side = (x + sway - size / 2) / size
        width = 0.2 * (1 - up**1.4 * 0.75) + 0.02
        body = 1 - (np.abs(side) / width) ** 1.7
        tear = 0.62 * pick(lumps, y * 0.75 + 2 * t, x + sway * 0.6) + 0.42 * pick(fine, y * 0.8 + 3 * t, x + sway * 0.4)
        heat = body * 0.95 + tear * (0.35 + 1.35 * up) - up * 0.72 + 0.1
        heat *= np.clip((size * 0.95 - y) / (size * 0.07), 0, 1)
        heat = np.clip(heat, 0, 1.15)
        out.append((heat.astype(np.float32), np.zeros_like(heat)))
    return out


def fluid(kind, frames, rng):
    size = 144
    grid = np.mgrid[0:size, 0:size].astype(np.float32)
    y, x = grid
    c = size / 2
    u, v, heat, smoke = (np.zeros((size, size), np.float32) for _ in range(4))
    # The simulation repeats at its edges. Still air there keeps the flow from coming back in on the other side.
    edge = np.clip(np.minimum(np.minimum(x, size - 1 - x), np.minimum(y, size - 1 - y)) / (size * 0.12), 0, 1)
    calm = 0.8 + 0.2 * edge
    out = []
    warm, extra = (150, max(8, frames // 3)) if kind == "smoke" else (0, 0)
    steps = 2 if kind == "smoke" else 3
    gusts = [clouds(size, d, rng) for d in (4, 7, 11)]
    for f in range(-warm, frames + extra):
        for sub in range(steps):
            if kind == "smoke":
                sway = 4 * np.sin(f * 0.21) + 2.5 * np.sin(f * 0.37 + 1)
                bed = np.exp(-(((x - c - sway) / 9) ** 2) - ((y - size * 0.86) / 6) ** 2)
                smoke = np.minimum(1, smoke + bed * 0.11) * 0.991
                heat = np.minimum(1, heat + bed * 0.12) * 0.975
                v -= heat * 0.075
                u += pick(gusts[1], y * 0.7 + f * 1.3, x) * 0.05 * smoke
            elif kind == "explosion":
                cy = size * 0.6
                r = np.hypot(x - c, y - cy) + 1
                if f == 0 and sub == 0:
                    ball = np.zeros((size, size), np.float32)
                    for _ in range(14):
                        a, d = rng.uniform(0, 6.28), rng.uniform(0, 15)
                        ball += np.exp(-((x - c - d * np.cos(a)) ** 2 + (y - cy - d * np.sin(a)) ** 2) / rng.uniform(14, 46))
                    lump = 0.62 + 0.75 * gusts[2] + 0.35 * gusts[1]
                    heat = np.clip(ball * lump * 1.3, 0, 1.6)
                    smoke = np.clip(ball * (0.75 + 0.5 * gusts[1]), 0, 1.15)
                if f < 9:
                    # The blast pushes outward, unevenly, which the settling below would take out of the flow again.
                    push = np.exp(-((r / (16 + 5 * f)) ** 2)) * (1 - f / 9) ** 1.4 * (2.9 + 1.7 * pick(gusts[2], y + 5 * f, x) + 0.8 * gusts[0])
                    heat, smoke = (advect(q, (x - c) / r * push, (y - cy) / r * push, grid) for q in (heat, smoke))
                    psi = gusts[1] * 9 * (1 - f / 9) * np.exp(-((r / 42) ** 2))
                    u += (np.roll(psi, -1, 0) - np.roll(psi, 1, 0)) * 0.12
                    v -= (np.roll(psi, -1, 1) - np.roll(psi, 1, 1)) * 0.12
                v -= (heat * 0.075 + smoke * 0.012)
                heat = np.maximum(0, heat * (0.98 - 0.02 * (gusts[2] + 1) * 0.5) - 0.0035)
                smoke = np.maximum(smoke * 0.988, np.minimum(0.9, heat))
            else:  # magic
                r = np.hypot(x - c, y - c) + 1
                if f < frames * 0.55:
                    a = f * 0.42 + sub * 0.14
                    ringsize = size * 0.2
                    for k in range(3):
                        cx, cy = c + ringsize * np.cos(a + k * 2.094), c + ringsize * np.sin(a + k * 2.094)
                        heat = np.minimum(1.3, heat + 0.3 * np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / 16))
                    ring = np.exp(-((r - ringsize) ** 2) / 260) * 0.2
                    u, v = u - (y - c) / r * ring, v + (x - c) / r * ring
                    u += pick(gusts[2], y, x + f * 2) * 0.13
                    v += pick(gusts[2], y + 50, x - f * 2) * 0.13
                heat = np.maximum(0, heat * 0.955 - 0.003)
                smoke = np.maximum(smoke * 0.9, heat * 0.6)
            u, v = swirl(u, v, 0.3)
            u, v = settle(u, v)
            u, v = advect(u, u, v, grid) * 0.99 * calm, advect(v, u, v, grid) * 0.99 * calm
            heat, smoke = advect(heat, u, v, grid) * (0.9 + 0.1 * edge), advect(smoke, u, v, grid) * (0.9 + 0.1 * edge)
        if f >= 0:
            out.append((heat.copy(), smoke.copy()))
    if extra:  # fade the frames after the end into the first ones, so the loop closes
        for i in range(extra):
            t = (i + 1) / (extra + 1)
            out[i] = tuple(out[i][k] * t + out[frames + i][k] * (1 - t) for k in range(2))
        out = out[:frames]
    return out


def sparks(frames, rng):
    size, count = 192, 150
    speed, a = 0.4 + 4.4 * rng.random(count) ** 0.8, rng.uniform(0, 6.28, count)
    pos = np.stack([np.full(count, 96.0), np.full(count, 104.0)])
    vel = np.stack([np.cos(a) * speed, np.sin(a) * speed - 1.3])
    life = rng.uniform(0.35, 0.95, count) * frames
    grid_y, grid_x = np.mgrid[0:size, 0:size]
    out = []
    for f in range(frames):
        img = np.zeros((size, size))
        for sub in range(6):  # several exposures a frame draw the streak
            pos = pos + vel / 6
            vel[1] += 0.09 / 6
            vel *= 0.997
            for i in np.where(life > f)[0]:
                cx, cy = pos[:, i]
                if not (4 < cx < size - 5 and 4 < cy < size - 5):
                    continue
                x0, y0 = int(cx), int(cy)
                part = (slice(y0 - 3, y0 + 4), slice(x0 - 3, x0 + 4))
                img[part] += 0.3 * (1 - f / life[i]) ** 0.7 * np.exp(-((grid_x[part] - cx) ** 2 + (grid_y[part] - cy) ** 2) / 1.1)
        flash = max(0, 1 - f / 3) * np.exp(-((grid_x - 96) ** 2 + (grid_y - 104) ** 2) / 160)
        out.append((np.minimum(1.4, img + flash), np.zeros((size, size))))
    return out


def colours(kind, heat, smoke, main):
    """Colour and transparency from temperature and smoke."""
    if kind in ("magic", "sparks"):
        core = np.clip(heat, 0, 1)[..., None]
        rgb = main * (1 - core**2) + (0.65 + 0.35 * main) * core**2
        glow = blur(heat, 3) * 0.5
        return rgb, np.clip(heat * 1.25 + glow, 0, 1)
    ramp = np.array([[0.1, 0.02, 0.01], [0.55, 0.07, 0.02], [0.95, 0.32, 0.04], [1, 0.72, 0.18], [1, 0.97, 0.78]])
    if main is not None:
        ramp = np.array([main * 0.12, main * 0.5, main * 0.95, main * 0.6 + 0.4, main * 0.15 + 0.85])
    t = np.clip(heat, 0, 0.999) * 4
    i = t.astype(int)
    flame = ramp[i] * (1 - (t - i))[..., None] + ramp[np.minimum(i + 1, 4)] * (t - i)[..., None]
    light = np.clip(0.5 + 1.4 * (np.roll(smoke, 2, 0) - smoke) + 0.25 * smoke, 0.15, 0.85)[..., None]
    grey = light * (np.array([0.62, 0.63, 0.66]) if kind == "smoke" else np.array([0.56, 0.53, 0.5]))
    if kind == "smoke":
        if main is not None:
            grey = light * main * 1.4
        return grey, np.clip(smoke * 1.5, 0, 0.95) ** 1.1
    fire = np.clip(heat * (2.2 if kind == "fire" else 3.2) - 0.12, 0, 1)
    alpha = np.clip(fire + smoke * (1.5 if kind == "explosion" else 0.12), 0, 1)
    share = (fire / np.maximum(fire + smoke * 0.5, 1e-5))[..., None]
    return flame * share + grey * (1 - share), alpha


def vfx(a):
    rng = np.random.default_rng(a.seed)
    main = None
    if a.color:
        try:
            main = np.array([int(a.color.lstrip("#")[i : i + 2], 16) / 255 for i in (0, 2, 4)])
        except ValueError:
            n.fail("--color is written like #35c8ff.")
    if main is None and a.kind in ("magic", "sparks"):
        main = np.array([0.32, 0.55, 1.0]) if a.kind == "magic" else np.array([1.0, 0.62, 0.18])
    data = sparks(a.frames, rng) if a.kind == "sparks" else fire(a.frames, rng) if a.kind == "fire" else fluid(a.kind, a.frames, rng)
    # Nothing may touch the edge of its cell, or a hard line shows in the game.
    s = a.size
    ramp = np.clip(np.minimum(np.arange(s), np.arange(s)[::-1]) / (s * 0.07), 0, 1)
    vignette = np.minimum.outer(ramp, ramp)
    tiles = []
    for heat, smoke in data:
        rgb, alpha = colours(a.kind, heat, smoke, main)
        px = resize(np.concatenate([rgb, alpha[..., None]], axis=2), s, s)
        px[..., 3] *= vignette
        if a.kind in ("explosion", "magic", "sparks"):
            px[..., 3] *= min(1, (a.frames - len(tiles) - 1) / (a.frames * 0.2))  # ends in nothing
        tiles.append(px)
    cols = int(round(a.frames**0.5))
    sheet = np.concatenate([np.concatenate(tiles[r * cols : (r + 1) * cols], axis=1) for r in range(cols)], axis=0)
    out = os.path.abspath(a.output)
    name = os.path.basename(out)
    write(os.path.join(out, f"{name}_sheet.png"), sheet)
    looping = a.kind in ("fire", "smoke")
    additive = a.kind in ("fire", "magic", "sparks")
    use = {
        "file": f"{name}_sheet.png", "columns": cols, "rows": cols, "frames": a.frames, "fps": FPS, "loop": looping, "blend": "additive" if additive else "alpha", "alpha": "straight",
        "unity": f"Particle System: Texture Sheet Animation {cols} x {cols}, lifetime {a.frames / FPS:.2f} s; URP Particles/Unlit, {'Additive' if additive else 'Alpha'} blending.",
        "unreal": f"Niagara: Sub UV {cols} x {cols}, SubUVAnimation, lifetime {a.frames / FPS:.2f} s; {'Additive' if additive else 'Translucent'} material with a ParticleSubUV node.",
    }
    back = np.array([0.055, 0.07, 0.095])
    frames = []
    for i, px in enumerate(tiles):
        write(os.path.join(out, "frames", f"frame-{i + 1:03d}.png"), px[..., :3] * px[..., 3:] + back * (1 - px[..., 3:]))
        frames.append({"src": f"frame-{i + 1:03d}.png", "caption": f"{i / FPS:.2f} s"})
    with open(os.path.join(out, "frames", "frames.json"), "w") as f:
        json.dump({"sequences": [{"id": f"vfx-{name}", "title": f"{name.replace('_', ' ')}: {a.kind} effect", "fps": FPS, "frames": frames}]}, f, indent=1)
    cover = [float((t[..., 3] > 0.05).mean()) for t in tiles]
    gap = float(np.abs(tiles[0] - tiles[-1]).mean() / max(1e-6, np.mean([np.abs(p - q).mean() for p, q in zip(tiles, tiles[1:])])))
    problems = []
    solid = [float((t[..., 3] > 0.35).mean()) for t in tiles]
    if max(solid) < (0.004 if a.kind == "sparks" else 0.03):
        problems.append("The effect is almost invisible.")
    if looping and min(solid) < 0.5 * max(solid):
        problems.append("The effect comes and goes within the loop.")
    if looping and gap > 2.5:
        problems.append(f"The loop jumps ({gap:.1f} times a usual step). Try another --seed.")
    use["nexus"], use["problems"] = "vfx", problems  # Nexus reads these when the task is finished
    with open(os.path.join(out, f"{name}.json"), "w") as f:
        json.dump(use, f, indent=1)
    n.report(ok=True, command="vfx", folder=out, sheet=use["file"], grid=f"{cols}x{cols}", seconds=round(a.frames / FPS, 2), loop=looping, largest_cover=round(max(cover), 2), problems=problems)
