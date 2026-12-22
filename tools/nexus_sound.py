"""Music and sound effects for the Nexus toolkit: a small synthesiser that plays written scores."""
import json
import os
import random
import struct
import wave

import numpy as np

import nexus3d as n
from nexus3d_image import write

RATE = 44100
STEPS = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def pitch(name):
    """C4, F#3, Bb2 → MIDI number."""
    try:
        letter, rest = name[0].upper(), name[1:]
        shift = 0
        while rest and rest[0] in "#b":
            shift += 1 if rest[0] == "#" else -1
            rest = rest[1:]
        return 12 * (int(rest) + 1) + STEPS[letter] + shift
    except (KeyError, ValueError, IndexError):
        n.fail(f"{name!r} is not a note. Write notes like C4, F#3 or Bb2.")


# ── instruments ─────────────────────────────────────────────────────────────
def smooth(x, hz):
    """Low-pass filter without delay, done on the spectrum."""
    f = np.fft.rfftfreq(len(x), 1 / RATE)
    return np.fft.irfft(np.fft.rfft(x) / np.sqrt(1 + (f / hz) ** 4), len(x))


def rough(x, hz):
    return x - smooth(x, hz)


def envelope(length, hold, attack, decay, sustain, release):
    t = np.arange(length) / RATE
    e = np.minimum(1, t / max(attack, 1e-4)) * (sustain + (1 - sustain) * np.exp(-np.maximum(0, t - attack) / max(decay, 1e-4)))
    return e * np.exp(-np.maximum(0, t - hold) / max(release, 1e-4) * 3)


def partials(f, t, levels, wobble=0):
    """A tone from its overtones; everything above hearing is left out, so nothing whistles."""
    phase = 2 * np.pi * f * t + wobble
    return sum(a * np.sin((k + 1) * phase + k * 0.7) for k, a in enumerate(levels) if a and (k + 1) * f < 16000)


SAW = [1 / k for k in range(1, 19)]
ODD = [1 / k if k % 2 else 0 for k in range(1, 16)]
#            attack decay sustain release
TONES = {
    "piano": (0.004, 0.9, 0.0, 0.25), "pluck": (0.003, 0.35, 0.0, 0.2), "bell": (0.002, 1.6, 0.0, 1.2), "bass": (0.008, 0.5, 0.55, 0.12), "strings": (0.16, 1, 0.85, 0.4),
    "pad": (0.5, 1, 0.9, 0.9), "flute": (0.06, 1, 0.9, 0.15), "brass": (0.06, 0.5, 0.75, 0.18), "choir": (0.22, 1, 0.9, 0.5), "lead": (0.01, 0.6, 0.7, 0.12),
}
LEVEL = {"piano": 0.5, "pluck": 0.45, "bell": 0.3, "bass": 0.55, "strings": 0.22, "pad": 0.2, "flute": 0.34, "brass": 0.3, "choir": 0.26, "lead": 0.26}


def tone(kind, midi, seconds, velocity, rng):
    f = 440 * 2 ** ((midi - 69) / 12)
    env = TONES[kind]
    size = int((seconds + env[3] * 1.6) * RATE) + 1
    t = np.arange(size) / RATE
    vib = lambda depth, hz=5.2: depth * np.sin(2 * np.pi * hz * t) * np.minimum(1, t / 0.5)
    if kind == "piano":
        x = sum(np.sin(2 * np.pi * f * k * np.sqrt(1 + 0.0004 * k * k) * t) * np.exp(-t * (1.1 + 0.6 * k) * (f / 262) ** 0.35) / k**1.35 for k in range(1, 12) if f * k < 15000)
        x += 0.12 * smooth(rng.normal(size=size), 1800) * np.exp(-t * 90)
    elif kind == "pluck":
        x = partials(f, t, SAW[:10]) * np.exp(-t * 3) * 0.6 + partials(f, t, [1, 0.3])
    elif kind == "bell":
        x = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d) for r, a, d in ((1, 1, 1.2), (2.0, 0.6, 1.7), (2.76, 0.5, 2.4), (5.4, 0.25, 4.5), (8.9, 0.1, 8)) if f * r < 16000)
    elif kind == "bass":
        x = smooth(partials(f, t, SAW[:12]), 420 + 5 * f) + 0.5 * np.sin(2 * np.pi * f * t)
    elif kind in ("strings", "pad"):
        # Several players who are never exactly together.
        x = sum(partials(f * 2 ** (d / 1200), t, SAW[:14], vib(0.18 if kind == "strings" else 0.05, 4.6 + d * 0.05) + rng.uniform(0, 6)) for d in (-9, -4, 0, 5, 10)) / 2.4
        x = smooth(x, 2600 if kind == "strings" else 1100)
    elif kind == "flute":
        x = partials(f, t, [1, 0.28, 0.12, 0.04], vib(0.3)) + 0.05 * rough(smooth(rng.normal(size=size), 5000), 1500)
    elif kind == "brass":
        x = smooth(partials(f, t, SAW, vib(0.12)), 900 + 2200 * velocity)
    elif kind == "choir":
        x = sum(partials(f * 2 ** (d / 1200), t, SAW[:16], vib(0.25, 4.9) + rng.uniform(0, 6)) for d in (-7, 0, 8)) / 2
        x = smooth(x, 700) + 0.35 * smooth(rough(x, 900), 1300)
    else:  # lead
        x = smooth(partials(f, t, ODD, vib(0.2)) + 0.5 * partials(f * 1.004, t, SAW[:12]), 3200)
    return x * envelope(size, seconds, *env) * velocity * LEVEL[kind]


def drum(kind, velocity, rng):
    length = {"kick": 0.45, "snare": 0.3, "hat": 0.09, "openhat": 0.4, "clap": 0.28, "tom": 0.5, "cymbal": 1.8, "taiko": 1.1, "shaker": 0.12}
    if kind not in length:
        n.fail(f"{kind!r} is not a drum. Drums: {', '.join(length)}.")
    t = np.arange(int(length[kind] * RATE)) / RATE
    noise = rng.normal(size=len(t))
    if kind in ("kick", "tom", "taiko"):
        low, high, slow = {"kick": (46, 130, 30), "tom": (95, 90, 14), "taiko": (52, 70, 16)}[kind]
        x = np.sin(2 * np.pi * (low * t + high / slow * (1 - np.exp(-slow * t)))) * np.exp(-t * {"kick": 9, "tom": 8, "taiko": 4}[kind]) + 0.12 * smooth(noise, 2500) * np.exp(-t * 70)
        x *= 0.95
    elif kind == "snare":
        x = 0.45 * np.sin(2 * np.pi * 186 * t) * np.exp(-t * 26) + 0.32 * rough(noise, 1400) * np.exp(-t * 17)
    elif kind == "clap":
        x = 0.4 * smooth(rough(noise, 900), 4500) * sum(np.exp(-np.maximum(0, t - d) * (60 if d < 0.02 else 18)) * (t >= d) for d in (0, 0.011, 0.024))
    else:
        x = rough(noise, 6500) * np.exp(-t * {"hat": 60, "openhat": 10, "cymbal": 2.6, "shaker": 32}[kind]) * (0.16 if kind != "cymbal" else 0.22)
        if kind == "shaker":
            x *= np.minimum(1, t / 0.03)
    return x * velocity


# ── playing a score ─────────────────────────────────────────────────────────
def echo_room(x, amount, rng, seconds=1.9):
    """Reverberation of a hall, different on both sides."""
    if amount <= 0:
        return x
    size = int(seconds * RATE)
    t = np.arange(size) / RATE
    total = len(x) + size
    out = np.zeros((total, 2))
    spectrum = np.fft.rfft(x.sum(axis=1) / 2, total)
    for side in range(2):
        hall = smooth(rng.normal(size=size), 5200) * np.exp(-t * 3.4) * np.minimum(1, t / 0.012)
        hall /= np.sqrt((hall**2).sum())
        out[:, side] = np.fft.irfft(spectrum * np.fft.rfft(hall, total), total)
    out *= amount
    out[: len(x)] += x
    return out


def play(score, stems=None):
    try:
        beat = 60 / float(score["bpm"])
        tracks = score["tracks"]
        whole = float(score["beats"]) if score.get("beats") else max(float(note[1]) + float(note[2]) for tr in tracks for note in tr["notes"])
    except (KeyError, TypeError, ValueError, IndexError, ZeroDivisionError) as e:
        n.fail(f"The score cannot be played ({e!r}). It needs bpm and tracks with notes ['C4', start beat, beats, loudness].")
    if whole * beat > 600:
        n.fail("The music would be longer than 10 minutes.")
    size = int(round(whole * beat * RATE))
    mix = np.zeros((size + 4 * RATE, 2))
    rng = np.random.default_rng(int(score.get("seed", 1)))
    cache = {}
    for tr in tracks:
        kind = tr.get("instrument", "piano")
        if kind != "drums" and kind not in TONES:
            n.fail(f"No instrument called {kind}. Instruments: {', '.join(TONES)}, drums.")
        line = np.zeros(len(mix))
        for note in tr["notes"]:
            names, start, length = note[0], float(note[1]), float(note[2]) if len(note) > 2 else 1
            loud = float(note[3]) if len(note) > 3 else 0.8
            for name in str(names).split():
                # The same note twice sounds the same, so it is worked out once.
                key = (kind, name, round(length, 3), round(loud, 2))
                if key not in cache:
                    cache[key] = drum(name, loud, rng) if kind == "drums" else tone(kind, pitch(name), length * beat, loud, rng)
                x = cache[key]
                at = int(round(start * beat * RATE))
                x = x[: max(0, len(line) - at)]
                line[at : at + len(x)] += x
        pan = max(-1, min(1, float(tr.get("pan", 0))))
        volume = float(tr.get("volume", 0.8))
        part = np.stack([line * np.cos((pan + 1) * np.pi / 4), line * np.sin((pan + 1) * np.pi / 4)], axis=1) * volume * 1.2
        part = echo_room(part, float(tr.get("reverb", score.get("reverb", 0.3))) * (0.35 if kind in ("bass", "drums") else 1), rng)[: len(mix)]
        if stems is not None:
            stems.append((tr.get("name", kind), part))
        mix[: len(part)] += part
    fold = lambda x: finish(x, size, score.get("loop", True))
    return fold(mix), [(name, fold(x)) for name, x in stems or []]


def finish(x, size, loop):
    """A loop plays its own echo from the end at the beginning, so the join cannot be heard. Otherwise the music fades out."""
    if loop:
        out = x[:size].copy()
        tail = x[size:]
        out[: len(tail)] += tail[: len(out)]
        return out
    out = x.copy()
    k = int(1.5 * RATE)
    out[-k:] *= np.linspace(1, 0, k)[:, None]
    return out


def master(x, target=-16.0):
    """Even loudness with soft peaks. The value is close to LUFS, without its ear-weighting."""
    x = x - x.mean(axis=0)
    level = lambda y: 20 * np.log10(max(1e-9, np.sqrt((y**2).mean())))
    gain = 1.0
    for _ in range(4):
        y = np.tanh(x * gain)
        gain *= 10 ** ((target - level(y)) / 20)
    y = np.tanh(x * gain)
    return y * min(1, 0.89 / max(1e-9, np.abs(y).max()))


def save(path, x):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    x = np.stack([x, x], axis=1) if x.ndim == 1 else x
    with wave.open(path, "wb") as f:
        f.setnchannels(2), f.setsampwidth(2), f.setframerate(RATE)
        f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def picture(path, x):
    """The waveform, so there is something to look at while it plays."""
    w, h = 1280, 480
    mono = np.abs(x if x.ndim == 1 else x.mean(axis=1))
    peaks = np.array([c.max() if len(c) else 0 for c in np.array_split(mono, w // 6)])
    peaks = peaks / max(1e-6, peaks.max())
    img = np.empty((h, w, 3))
    img[:] = np.linspace(0.1, 0.045, h)[:, None, None] * np.array([0.55, 0.85, 1.2])
    for i, p in enumerate(peaks):
        half = int(4 + p * h * 0.36)
        t = i / len(peaks)
        img[h // 2 - half : h // 2 + half, i * 6 + 1 : i * 6 + 5] = np.array([1, 0.69, 0.4]) * (1 - t) + np.array([0.37, 0.92, 0.83]) * t
    write(path, img)


def publish(path, x, title, notes):
    """Lists the sound in frames.json beside it, which is what the Frames window plays."""
    folder, name = os.path.split(os.path.abspath(path))
    stem = os.path.splitext(name)[0]
    picture(os.path.join(folder, f"{stem}.png"), x)
    listing = os.path.join(folder, "frames.json")
    data = {"sequences": []}
    if os.path.isfile(listing):
        try:
            with open(listing) as f:
                old = json.load(f)
            data = old if isinstance(old.get("sequences"), list) else data
        except (ValueError, AttributeError):
            pass
    data["sequences"] = [s for s in data["sequences"] if s.get("id") != f"sound-{stem}"] + [{"id": f"sound-{stem}", "title": title, "notes": notes, "fps": 10, "video": name, "poster": f"{stem}.png"}]
    with open(listing, "w") as f:
        json.dump(data, f, indent=1)


def midi(path, score):
    """The same notes for a music program."""
    def number(v):
        out = [v & 127]
        while v > 127:
            v >>= 7
            out.insert(0, v & 127 | 128)
        return bytes(out)

    programs = {"piano": 0, "pluck": 45, "bell": 14, "bass": 33, "strings": 48, "pad": 89, "flute": 73, "brass": 61, "choir": 52, "lead": 80}
    kit = {"kick": 36, "snare": 38, "hat": 42, "openhat": 46, "clap": 39, "tom": 45, "cymbal": 49, "taiko": 41, "shaker": 70}
    chunks = [b"\x00\xff\x51\x03" + int(60e6 / float(score["bpm"])).to_bytes(3, "big") + b"\x00\xff\x2f\x00"]
    channels = [c for c in range(16) if c != 9]
    for i, tr in enumerate(score["tracks"]):
        kind = tr.get("instrument", "piano")
        ch = 9 if kind == "drums" else channels[i % 15]
        events = []
        for note in tr["notes"]:
            for name in str(note[0]).split():
                key = kit[name] if kind == "drums" else pitch(name)
                loud = max(1, min(127, int((note[3] if len(note) > 3 else 0.8) * 127)))
                events += [(round(note[1] * 480), 1, bytes([0x90 | ch, key, loud])), (round((note[1] + (note[2] if len(note) > 2 else 1)) * 480), 0, bytes([0x80 | ch, key, 0]))]
        data, now = b"" if kind == "drums" else b"\x00" + bytes([0xC0 | ch, programs[kind]]), 0
        for at, _, event in sorted(events):
            data += number(at - now) + event
            now = at
        chunks.append(data + b"\x00\xff\x2f\x00")
    with open(path, "wb") as f:
        f.write(b"MThd" + struct.pack(">IHHH", 6, 1, len(chunks), 480) + b"".join(b"MTrk" + struct.pack(">I", len(c)) + c for c in chunks))


# ── composing ───────────────────────────────────────────────────────────────
MAJOR, MINOR = [0, 2, 4, 5, 7, 9, 11], [0, 2, 3, 5, 7, 8, 10]
MOODS = {
    #           scale  bpm  chord steps by section                         tune      chords     drums
    "calm": (MAJOR, 76, ([0, 4, 5, 3], [3, 0, 3, 4]), "piano", "pad", None),
    "happy": (MAJOR, 118, ([0, 4, 5, 3], [3, 4, 0, 5]), "flute", "pluck", "pop"),
    "epic": (MINOR, 92, ([0, 5, 2, 6], [3, 0, 5, 6]), "brass", "strings", "taiko"),
    "battle": (MINOR, 144, ([0, 0, 5, 6], [0, 3, 5, 4]), "brass", "strings", "battle"),
    "tense": (MINOR, 84, ([0, 0, 1, 0], [5, 4, 1, 0]), "bell", "strings", "pulse"),
    "mystery": (MINOR, 72, ([0, 3, 0, 5], [5, 1, 3, 4]), "bell", "choir", None),
    "sad": (MINOR, 66, ([0, 5, 2, 6], [3, 0, 1, 4]), "strings", "piano", None),
}


def compose(mood, bars, key, bpm, seed):
    """A tune with a motif that returns, over a chord progression, in two sections. A starting point to edit, not a hit."""
    rng = random.Random(f"{mood}-{seed}")
    scale, usual, sections, tune, chords, beat = MOODS[mood]
    root = pitch(f"{key}4") if key[-1:] not in "0123456789" else pitch(key)
    names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    name = lambda m: f"{names[m % 12]}{m // 12 - 1}"
    step = lambda s: root + 12 * (s // 7) + scale[s % 7]
    # The motif: a rhythm and a contour. Sections vary it, so the ear recognises it.
    rhythms = {"battle": [[0.5, 0.5, 1, 0.5, 0.5, 1], [1, 0.5, 0.5, 1, 1]], "happy": [[1, 0.5, 0.5, 1, 1], [0.5, 0.5, 0.5, 0.5, 2]], "epic": [[1.5, 0.5, 2], [1, 1, 2], [3, 1]]}.get(mood, [[2, 1, 1], [3, 1], [1, 1, 2]])
    motif = [(rng.choice(rhythms), [rng.choice([-1, 1, 1, 2, -2, 0]) for _ in range(8)]) for _ in range(2)]
    melody, harmony, low, arp, drums = [], [], [], [], []
    at = rng.choice([0, 2, 4])
    for bar in range(bars):
        section = sections[(bar // 4 // 2) % 2]
        degree = section[bar % 4]
        t = bar * 4
        tones = [degree, degree + 2, degree + 4]
        near = [step(d) - 12 if step(d) > root + 7 else step(d) for d in tones]  # keep the hands close together
        last = bar == bars - 1
        if chords in ("pluck", "piano"):
            for i in range(8):
                harmony.append([name(near[(0, 1, 2, 1)[i % 4]]), t + i * 0.5, 0.5 if chords == "pluck" else 1.5, 0.5 if i % 2 else 0.62])
        else:
            harmony.append([" ".join(map(name, near)), t, 4, 0.55 + 0.1 * (bar % 4 == 0)])
        deep = step(degree) - 24
        if beat in ("battle", "pop"):
            low += [[name(deep), t + i * 0.5, 0.45, 0.85 if i % 4 == 0 else 0.62] for i in range(8)]
        elif beat:
            low += [[name(deep), t, 2, 0.8], [name(deep), t + 2.5, 1.4, 0.65]]
        else:
            low.append([name(deep), t, 3.8, 0.55])
        # Rest now and then: a tune has to breathe.
        if not (bars >= 8 and bar < 2) and bar % 8 != 7 or last:
            rhythm, contour = motif[(bar // 2) % 2]
            pos = 0
            for i, length in enumerate(rhythm):
                if pos in (0, 2):  # strong beats land on a chord tone, the nearest one
                    at = min((d + 7 * o for d in tones for o in (-1, 0, 1)), key=lambda d: (abs(d - at), d))
                else:
                    at += contour[i]
                at = max(-1, min(9, at))
                if last and i == len(rhythm) - 1:
                    at = 0 if at < 4 else 7
                melody.append([name(step(at) + (12 if tune in ("flute", "bell", "piano") else 0)), t + pos, round(length * 0.95, 3), 0.78 if pos == 0 else 0.66])
                pos += length
        if bar >= bars // 2 and mood in ("epic", "battle", "calm", "mystery"):
            arp += [[name(step(tones[i % 3]) + 12 * (1 + (i // 3) % 2)), t + i * 0.5, 0.5, 0.42] for i in range(8)]
        hits = {
            "pop": [("kick", 0), ("kick", 2), ("kick", 2.5), ("snare", 1), ("snare", 3)] + [("hat", i / 2) for i in range(8)],
            "taiko": [("taiko", 0), ("taiko", 1.5), ("taiko", 2), ("tom", 3), ("tom", 3.5)],
            "battle": [("kick", 0), ("kick", 0.75), ("kick", 2), ("snare", 1), ("snare", 3), ("taiko", 0)] + [("hat", i / 2) for i in range(8)],
            "pulse": [("kick", 0), ("kick", 0.5)] + [("shaker", i) for i in range(4)],
        }.get(beat, [])
        drums += [[d, t + b, 0.5, 0.85 if b == 0 else 0.6] for d, b in hits]
        if beat and bar % 8 == 0:
            drums.append(["cymbal", t, 2, 0.6])
        if beat and bar % 4 == 3:
            drums += [["tom", t + 3 + i * 0.25, 0.25, 0.5 + i * 0.1] for i in range(4)]
    tracks = [
        {"name": "melody", "instrument": tune, "volume": 0.95, "pan": 0.1, "notes": melody},
        {"name": "harmony", "instrument": chords, "volume": 0.7, "pan": -0.15, "notes": harmony},
        {"name": "bass", "instrument": "bass", "volume": 0.7, "pan": 0, "notes": low},
    ]
    if arp:
        tracks.append({"name": "sparkle", "instrument": "pluck" if mood in ("epic", "battle") else "bell", "volume": 0.4, "pan": 0.35, "notes": arp})
    if drums:
        tracks.append({"name": "drums", "instrument": "drums", "volume": 0.75, "pan": 0, "notes": drums})
    return {"title": f"{mood} theme", "mood": mood, "key": key, "bpm": bpm or usual, "beats": bars * 4, "loop": True, "reverb": {"calm": 0.4, "mystery": 0.55, "sad": 0.45, "tense": 0.45}.get(mood, 0.28), "seed": seed, "tracks": tracks}


def music(a):
    out = os.path.abspath(a.output)
    stem = os.path.splitext(out)[0]
    if not out.lower().endswith(".wav"):
        n.fail("The music is written as .wav.")
    if a.score:
        try:
            with open(a.score) as f:
                score = json.load(f)
        except (OSError, ValueError) as e:
            n.fail(f"The score cannot be read: {e}")
    else:
        score = compose(a.mood, a.bars, a.key, a.bpm, a.seed)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(f"{stem}.score.json", "w") as f:
            f.write(json.dumps(score, indent=1).replace("[\n     ", "[").replace("\n     ", " ").replace("\n    ]", "]"))
    parts = [] if a.stems else None
    x, stems = play(score, parts)
    raw = float(np.abs(x).max())
    if raw < 1e-4:
        n.fail("The score is silent.")
    x = master(x)
    save(out, x)
    midi(f"{stem}.mid", score)
    for name, part in stems:
        safe = "".join(c for c in name if c.isalnum() or c in "_-") or "track"
        save(os.path.join(f"{stem}_stems", f"{safe}.wav"), part / max(raw, 1e-6) * 0.89)
    title = str(score.get("title") or os.path.basename(stem))
    seconds = len(x) / RATE
    publish(out, x, title, f"{score['bpm']} bpm, {', '.join(sorted({t.get('instrument', 'piano') for t in score['tracks']}))}")
    windows = [np.sqrt((c**2).mean()) for c in np.array_split(x, max(1, int(seconds)))]
    problems = []
    quiet = [i for i, v in enumerate(windows) if v < 0.004]
    if quiet:
        problems.append(f"Silence at second {quiet[0]}.")
    join = float(np.abs(x[0] - x[-1]).max())
    if score.get("loop", True) and join > 0.12:
        problems.append(f"The loop clicks where it joins ({join:.2f}).")
    n.report(ok=True, command="music", file=out, score=a.score or f"{stem}.score.json", midi=f"{stem}.mid", seconds=round(seconds, 2), loop=bool(score.get("loop", True)), rms_db=round(float(20 * np.log10(np.sqrt((x**2).mean()))), 1), peak_db=round(float(20 * np.log10(np.abs(x).max())), 1), tracks=[f"{t.get('name', '?')} ({t.get('instrument', 'piano')}, {len(t['notes'])} notes)" for t in score["tracks"]], stems=[s[0] for s in stems], problems=problems)


# ── sound effects ───────────────────────────────────────────────────────────
def sfx(a):
    rng = np.random.default_rng(a.seed)
    vary = float(rng.uniform(0.88, 1.14))  # another seed is another take
    time = lambda s: np.arange(int(s * RATE)) / RATE
    sweep = lambda hz: np.sin(2 * np.pi * np.cumsum(hz) / RATE)
    square = lambda hz: np.tanh(4 * sweep(hz))
    k = a.kind
    if k == "jump":
        t = time(0.28)
        x = square((260 + 900 * t) * vary) * np.exp(-t * 9) * 0.5
    elif k == "coin":
        t = time(0.5)
        x = sweep(np.where(t < 0.08, 988, 1319) * vary) * np.exp(-np.maximum(0, t - 0.08) * 9) + 0.3 * sweep(np.where(t < 0.08, 1976, 2638) * vary) * np.exp(-t * 12)
    elif k == "laser":
        t = time(0.35)
        x = square((180 + 1700 * np.exp(-t * 14)) * vary) * np.exp(-t * 11)
    elif k == "hit":
        t = time(0.3)
        x = np.sin(2 * np.pi * (70 * vary * t + 6 * (1 - np.exp(-30 * t)))) * np.exp(-t * 16) + 0.5 * smooth(rng.normal(size=len(t)), 2600) * np.exp(-t * 34)
    elif k == "explosion":
        t = time(2.4)
        noise = rng.normal(size=len(t))
        x = smooth(noise, 420 * vary) * np.exp(-t * 2) * 3 + smooth(noise, 3000) * np.exp(-t * 9) + np.sin(2 * np.pi * (34 * t + 5 * (1 - np.exp(-9 * t)))) * np.exp(-t * 3)
        x = np.tanh(x * 1.5)
    elif k == "footstep":
        t = time(0.22)
        x = smooth(rng.normal(size=len(t)), 900 * vary) * (np.exp(-t * 45) + 0.5 * np.exp(-((t - 0.07) ** 2) * 2500))
    elif k == "whoosh":
        t = time(0.55)
        noise = rng.normal(size=len(t))
        w = np.exp(-(((t - 0.24) / 0.11) ** 2))
        x = (smooth(noise, 700 * vary) * (1 - w) * 2 + rough(smooth(noise, 3200), 500) * w) * w
    elif k == "click":
        t = time(0.06)
        x = sweep(np.full(len(t), 1500 * vary)) * np.exp(-t * 110)
    elif k == "powerup":
        t = time(0.9)
        notes = np.array([523, 659, 784, 1047, 1319, 1568]) * vary
        i = np.minimum((t / 0.09).astype(int), 5)
        x = square(notes[i]) * 0.4 * np.exp(-(t - i * 0.09) * 5) + 0.4 * sweep(notes[i]) * np.exp(-(t - i * 0.09) * 4)
    else:  # wind and rain loop, so the end is laid over the start
        t = time(7)
        noise = rng.normal(size=len(t))
        if k == "wind":
            gust = 0.55 + 0.45 * np.sin(2 * np.pi * t / 6 * 1) * np.sin(2 * np.pi * t / 3 + 1)
            x = smooth(noise, 380 * vary) * gust * 3 + rough(smooth(noise, 900), 420) * gust**3
        else:
            x = 0.6 * rough(smooth(noise, 7500), 1200)
            for at in rng.integers(0, len(t) - 900, 900):
                d = np.arange(700) / RATE
                x[at : at + 700] += rng.uniform(0.3, 1.4) * np.sin(2 * np.pi * rng.uniform(1500, 5200) * d) * np.exp(-d * 380)
        fade = np.linspace(0, 1, RATE)
        x[:RATE] = x[:RATE] * np.sqrt(fade) + x[-RATE:] * np.sqrt(1 - fade)
        x = x[:-RATE]
    if k not in ("wind", "rain"):
        x = echo_room(np.stack([x, x], axis=1), 0.12, rng, 0.6)
        x[-2000:] *= np.linspace(1, 0, 2000)[:, None]
    x = x / np.abs(x).max() * 0.89
    out = os.path.abspath(a.output)
    if not out.lower().endswith(".wav"):
        n.fail("Sounds are written as .wav.")
    save(out, x)
    publish(out, x, f"{os.path.splitext(os.path.basename(out))[0].replace('_', ' ')} ({k})", "Sound effect" + (", loops" if k in ("wind", "rain") else ""))
    n.report(ok=True, command="sfx", file=out, seconds=round(len(x) / RATE, 2), loop=k in ("wind", "rain"))
