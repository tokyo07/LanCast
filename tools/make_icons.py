# Genera el ícono y el banner de LanCast (sin fuentes propietarias: la
# tipografía es la Aileron que trae Pillow, de dominio público).
import sys, os
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]
TOP = (14, 165, 233)     # celeste
BOT = (79, 70, 229)      # índigo
WHITE = (255, 255, 255, 255)

def gradient(w, h):
    img = Image.new("RGBA", (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            t = (x / w * 0.4 + y / h * 0.6)
            px[x, y] = tuple(int(TOP[i] + (BOT[i] - TOP[i]) * t) for i in range(3)) + (255,)
    return img

def glyph(d, cx, cy, s):
    """Pantalla de TV con ondas de transmisión (cast) en la esquina inferior izquierda."""
    lw = max(2, int(s * 0.07))
    # marco de la pantalla
    x0, y0, x1, y1 = cx - s*0.5, cy - s*0.36, cx + s*0.5, cy + s*0.30
    d.rounded_rectangle([x0, y0, x1, y1], radius=s*0.08, outline=WHITE, width=lw)
    # pie
    d.line([cx, y1, cx, y1 + s*0.10], fill=WHITE, width=lw)
    d.line([cx - s*0.20, y1 + s*0.11, cx + s*0.20, y1 + s*0.11], fill=WHITE, width=lw)
    # ondas: arcos centrados en la esquina inferior izquierda de la pantalla
    ox, oy = x0 + s*0.17, y1 - s*0.15
    d.ellipse([ox - lw*0.9, oy - lw*0.9, ox + lw*0.9, oy + lw*0.9], fill=WHITE)
    for r in (0.15, 0.27, 0.39):
        R = s * r
        d.arc([ox - R, oy - R, ox + R, oy + R], start=270, end=360, fill=WHITE, width=lw)

def icon(size, round_=False):
    S = size * 4  # supermuestreo para bordes suaves
    bg = gradient(S, S)
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    if round_:
        md.ellipse([0, 0, S-1, S-1], fill=255)
    else:
        md.rounded_rectangle([0, 0, S-1, S-1], radius=S*0.22, fill=255)
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    img.paste(bg, (0, 0), mask)
    glyph(ImageDraw.Draw(img), S/2, S/2, S*0.56)
    return img.resize((size, size), Image.LANCZOS)

def banner(w, h):
    S = 4
    img = gradient(w*S, h*S)
    d = ImageDraw.Draw(img)
    gs = h*S*0.46
    glyph(d, w*S*0.20, h*S*0.48, gs)
    text = "LanCast"
    size = int(h*S*0.30)
    while True:  # achica la letra hasta que entre con margen
        font = ImageFont.load_default(size=size)
        bbox = d.textbbox((0, 0), text, font=font)
        tw, th = bbox[2]-bbox[0], bbox[3]-bbox[1]
        if w*S*0.38 + tw <= w*S*0.94: break
        size -= 4
    tx = w*S*0.38
    ty = h*S*0.5 - th/2 - bbox[1]
    d.text((tx, ty), text, font=font, fill=WHITE)
    return img.convert("RGB").resize((w, h), Image.LANCZOS)

dens = {"mdpi":1, "hdpi":1.5, "xhdpi":2, "xxhdpi":3, "xxxhdpi":4}
for name, f in dens.items():
    d = os.path.join(out, f"mipmap-{name}")
    os.makedirs(d, exist_ok=True)
    icon(int(48*f)).save(os.path.join(d, "ic_launcher.png"))
    icon(int(48*f), round_=True).save(os.path.join(d, "ic_launcher_round.png"))
    # Banner de TV: 160x90 dp (xhdpi = 320x180, lo que pide Fire TV / Android TV)
    banner(int(160*f), int(90*f)).save(os.path.join(d, "ic_banner.png"))
# Recursos para la ficha de la Appstore
icon(512).save(os.path.join(out, "store_icon_512.png"))
icon(114).save(os.path.join(out, "store_icon_114.png"))
banner(1280, 720).save(os.path.join(out, "store_banner_1280x720.png"))
print("ok")
