"""Generate the Nexus app icon (PNG + ICO) with Pillow."""
from PIL import Image, ImageDraw, ImageFilter
import math
import os

S = 1024
OUT = os.path.join(os.path.dirname(__file__), "..", "build")
os.makedirs(OUT, exist_ok=True)

# Vertical gradient background
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
grad = Image.new("RGBA", (S, S))
gd = ImageDraw.Draw(grad)
top = (18, 34, 52)
bot = (5, 11, 19)
for y in range(S):
    t = y / (S - 1)
    r = int(top[0] + (bot[0] - top[0]) * t)
    g = int(top[1] + (bot[1] - top[1]) * t)
    b = int(top[2] + (bot[2] - top[2]) * t)
    gd.line([(0, y), (S, y)], fill=(r, g, b, 255))

# Rounded mask
mask = Image.new("L", (S, S), 0)
md = ImageDraw.Draw(mask)
md.rounded_rectangle([0, 0, S - 1, S - 1], radius=230, fill=255)
img.paste(grad, (0, 0), mask)

# Soft warm glow behind logo
glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
gl = ImageDraw.Draw(glow)
gl.ellipse([210, 170, 814, 820], fill=(255, 150, 86, 105))
glow = glow.filter(ImageFilter.GaussianBlur(120))
glow.putalpha(Image.composite(glow.getchannel("A"), Image.new("L", (S, S), 0), mask))
img = Image.alpha_composite(img, glow)

# Mint secondary glow
glow2 = Image.new("RGBA", (S, S), (0, 0, 0, 0))
g2 = ImageDraw.Draw(glow2)
g2.ellipse([420, 470, 760, 800], fill=(94, 234, 212, 90))
glow2 = glow2.filter(ImageFilter.GaussianBlur(100))
glow2.putalpha(Image.composite(glow2.getchannel("A"), Image.new("L", (S, S), 0), mask))
img = Image.alpha_composite(img, glow2)

d = ImageDraw.Draw(img)
cx, cy = 512, 512
R = 300

def pt(angle_deg, radius):
    a = math.radians(angle_deg - 90)
    return (cx + radius * math.cos(a), cy + radius * math.sin(a))

outer = [pt(0 + i * 60, R) for i in range(6)]
inner = [(cx, cy)]

# Outer hexagon
def thick_poly(points, color, width, joint="curve"):
    d.line(points + [points[0]], fill=color, width=width, joint=joint)
    for p in points:
        d.ellipse([p[0] - width / 2, p[1] - width / 2, p[0] + width / 2, p[1] + width / 2], fill=color)

# Shadow layer
shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
sd = ImageDraw.Draw(shadow)
sd.line(outer + [outer[0]], fill=(0, 0, 0, 150), width=58, joint="curve")
shadow = shadow.filter(ImageFilter.GaussianBlur(22))
img = Image.alpha_composite(img, shadow)
d = ImageDraw.Draw(img)

# Hexagon edges in warm gradient-ish tones
thick_poly(outer, (255, 168, 98, 255), 46)
# Inner cube spokes
for i in (1, 3, 5):
    p = pt(0 + (i - 1) * 60, R)
    d.line([p, (cx, cy)], fill=(255, 196, 142, 255), width=38)
    d.ellipse([p[0] - 19, p[1] - 19, p[0] + 19, p[1] + 19], fill=(255, 196, 142, 255))

# Center node
core_glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
cg = ImageDraw.Draw(core_glow)
cg.ellipse([cx - 100, cy - 100, cx + 100, cy + 100], fill=(94, 234, 212, 160))
core_glow = core_glow.filter(ImageFilter.GaussianBlur(34))
img = Image.alpha_composite(img, core_glow)
d = ImageDraw.Draw(img)
d.ellipse([cx - 58, cy - 58, cx + 58, cy + 58], fill=(10, 24, 34, 255))
d.ellipse([cx - 40, cy - 40, cx + 40, cy + 40], fill=(110, 244, 224, 255))
d.ellipse([cx - 16, cy - 22, cx + 10, cy - 6], fill=(235, 255, 251, 255))

# Small vertex nodes
for p in outer:
    d.ellipse([p[0] - 30, p[1] - 30, p[0] + 30, p[1] + 30], fill=(255, 232, 210, 255))
    d.ellipse([p[0] - 11, p[1] - 11, p[0] + 11, p[1] + 11], fill=(255, 150, 86, 255))

# Subtle inner border highlight
d.rounded_rectangle([18, 18, S - 19, S - 19], radius=216, outline=(255, 255, 255, 26), width=5)

final = img.resize((512, 512), Image.LANCZOS)
png_path = os.path.join(OUT, "icon.png")
final.save(png_path)

ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
final.save(os.path.join(OUT, "icon.ico"), format="ICO", sizes=ico_sizes)
final.save(os.path.join(os.path.dirname(__file__), "..", "public", "icon.png"))

print("Wrote", png_path)
