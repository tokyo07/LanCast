# Genera el video de muestra del modo demostración de la app de TV
# (app/src/main/res/raw/demo.mp4): tres escenas de cartelería -- menú de
# cafetería, promoción de tienda y LanCast -- con animaciones simples.
#
# Todo es propio: sin fotos ni música de terceros. La tipografía es Roboto
# (licencia Apache 2.0), la misma de Android: la Aileron que trae Pillow no
# tiene tildes. Se saca de cualquier Android o del emulador:
#   adb pull /system/fonts/Roboto-Regular.ttf
#
# Uso:  python3 tools/make_demo_video.py app/src/main/res/raw/demo.mp4 Roboto-Regular.ttf
# Requiere Pillow y ffmpeg.
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
ROBOTO = sys.argv[2]
W, H, FPS = 1280, 720, 24
SCENE_SECONDS = 8
ICON = "store-assets/store_icon_512.png"


_fonts = {}


def font(size, bold=False):
    key = (size, bold)
    if key not in _fonts:
        f = ImageFont.truetype(ROBOTO, size)
        try:  # Roboto de Android es variable: elegir el grosor
            f.set_variation_by_name(b"Bold" if bold else b"Regular")
        except (OSError, ValueError):
            pass
        _fonts[key] = f
    return _fonts[key]


def ease(t):
    """0..1 -> 0..1 con salida suave (cubic ease-out)."""
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3


def gradient(c1, c2):
    """Degradado diagonal barato: se dibuja chico y se agranda."""
    small = Image.new("RGB", (2, 2))
    small.putpixel((0, 0), c1)
    small.putpixel((1, 0), tuple((a + b) // 2 for a, b in zip(c1, c2)))
    small.putpixel((0, 1), tuple((a + b) // 2 for a, b in zip(c1, c2)))
    small.putpixel((1, 1), c2)
    return small.resize((W, H), Image.BILINEAR)


def text(d, xy, s, size, fill, alpha=1.0, anchor="la", bold=False):
    r, g, b = fill
    d.text(xy, s, font=font(size, bold), fill=(r, g, b, int(255 * alpha)), anchor=anchor)


def fade_in(t, start, dur=0.6):
    return ease((t - start) / dur)


# --- Escena 1: menú de cafetería -------------------------------------------
CAFE_BG = gradient((61, 33, 18), (22, 12, 8))
CAFE_ITEMS = [
    ("Café americano", "$1.50"),
    ("Capuchino", "$2.25"),
    ("Chocolate caliente", "$2.00"),
    ("Sánduche de pollo", "$3.75"),
]


def cafe(t):
    img = CAFE_BG.copy().convert("RGBA")
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    a = fade_in(t, 0.0)
    text(d, (100, 90 - 20 * (1 - a)), "CAFÉ DEL BARRIO", 26, (251, 191, 36), a, bold=True)
    a = fade_in(t, 0.3)
    text(d, (100, 130 - 20 * (1 - a)), "Menú del día", 76, (255, 248, 235), a, bold=True)
    d.line([(100, 238), (100 + int(1080 * fade_in(t, 0.6, 1.0)), 238)], fill=(251, 191, 36, 200), width=3)
    for i, (name, price) in enumerate(CAFE_ITEMS):
        a = fade_in(t, 1.0 + i * 0.45)
        y = 280 + i * 92
        x = 100 + 60 * (1 - a)
        text(d, (x, y), name, 46, (255, 248, 235), a)
        text(d, (1180 - 60 * (1 - a), y), price, 46, (251, 191, 36), a, anchor="ra")
    return Image.alpha_composite(img, layer)


# --- Escena 2: promoción de tienda -----------------------------------------
PROMO_BG = gradient((225, 29, 72), (124, 45, 18))


def promo(t):
    img = PROMO_BG.copy().convert("RGBA")
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    a = fade_in(t, 0.0)
    pill_w = 300
    x0 = (W - pill_w) // 2
    d.rounded_rectangle([x0, 150, x0 + pill_w, 206], radius=28, fill=(255, 255, 255, int(235 * a)))
    text(d, (W // 2, 178), "PROMOCIÓN", 28, (225, 29, 72), a, anchor="mm", bold=True)
    # "2x1" entra con un pequeño rebote (escala)
    s = fade_in(t, 0.4, 0.8)
    pulse = 1 + 0.03 * (1 if int(t * 2) % 2 == 0 else -1) * (t > 2.5)
    size = max(1, int(220 * (0.6 + 0.4 * s) * pulse))
    text(d, (W // 2, 360), "2x1", size, (255, 255, 255), s, anchor="mm", bold=True)
    a = fade_in(t, 1.2)
    text(d, (W // 2, 500 + 20 * (1 - a)), "en toda la tienda", 54, (255, 255, 255), a, anchor="mm")
    a = fade_in(t, 1.8)
    text(d, (W // 2, 580), "Solo este fin de semana", 32, (254, 205, 211), a, anchor="mm")
    return Image.alpha_composite(img, layer)


# --- Escena 3: LanCast -------------------------------------------------------
BRAND_BG = gradient((21, 26, 61), (11, 18, 32))
ICON_IMG = Image.open(ICON).convert("RGBA").resize((180, 180), Image.LANCZOS)


def brand(t):
    img = BRAND_BG.copy().convert("RGBA")
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    a = fade_in(t, 0.0, 0.8)
    icon = ICON_IMG.copy()
    icon.putalpha(icon.getchannel("A").point(lambda v: int(v * a)))
    layer.alpha_composite(icon, ((W - 180) // 2, int(130 - 30 * (1 - a))))
    a = fade_in(t, 0.5)
    text(d, (W // 2, 370), "Así se ven tus videos con LanCast", 50, (248, 250, 252), a, anchor="mm", bold=True)
    a = fade_in(t, 1.0)
    text(d, (W // 2, 440), "Súbelos desde tu computadora con LanCast Hub", 32, (203, 213, 225), a, anchor="mm")
    text(d, (W // 2, 488), "y se reproducen solos en todas tus TVs.", 32, (203, 213, 225), a, anchor="mm")
    a = fade_in(t, 1.6)
    text(d, (W // 2, 580), "github.com/tokyo07/LanCast", 34, (56, 189, 248), a, anchor="mm")
    return Image.alpha_composite(img, layer)


SCENES = [cafe, promo, brand]
FADE = 0.5  # fundido a negro entre escenas, en segundos


def main():
    ffmpeg = subprocess.Popen(
        [
            "ffmpeg", "-loglevel", "error", "-y",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
            "-c:v", "libx264", "-profile:v", "main", "-pix_fmt", "yuv420p",
            "-preset", "slow", "-crf", "26", "-movflags", "+faststart", "-an", OUT,
        ],
        stdin=subprocess.PIPE,
    )
    black = Image.new("RGB", (W, H))
    for scene in SCENES:
        for f in range(SCENE_SECONDS * FPS):
            t = f / FPS
            frame = scene(t).convert("RGB")
            edge = min(t, SCENE_SECONDS - t)
            if edge < FADE:
                frame = Image.blend(black, frame, edge / FADE)
            ffmpeg.stdin.write(frame.tobytes())
    ffmpeg.stdin.close()
    sys.exit(ffmpeg.wait())


if __name__ == "__main__":
    main()
