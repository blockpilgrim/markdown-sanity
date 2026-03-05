"""
Generate the Markdown Sanity app icon.
Deep gradient background + geometric Markdown "M" glyph + sparkle accent.
"""

from PIL import Image, ImageDraw, ImageFilter, ImageFont
import math
import os

CANVAS = 1024
# Apple's macOS icon grid: artwork is ~824x824 centered in 1024 canvas
INSET = 100  # transparent margin on each side
SIZE = CANVAS - INSET * 2  # 824 — the actual icon shape size


def lerp(a, b, t):
    return a + (b - a) * t


def color_lerp(c1, c2, t):
    return tuple(int(lerp(c1[i], c2[i], t)) for i in range(3))


def draw_rounded_rect(draw, xy, radius, fill):
    x0, y0, x1, y1 = xy
    draw.rounded_rectangle(xy, radius=radius, fill=fill)


def make_gradient(size):
    """Create a rich diagonal gradient: deep indigo → teal-blue."""
    img = Image.new("RGBA", (size, size))
    pixels = img.load()

    # Four corner colors for a bilinear gradient
    top_left = (30, 25, 80)       # deep indigo
    top_right = (20, 60, 120)     # dark blue
    bottom_left = (25, 70, 130)   # medium blue
    bottom_right = (15, 120, 140) # teal

    for y in range(size):
        ty = y / (size - 1)
        for x in range(size):
            tx = x / (size - 1)
            top = color_lerp(top_left, top_right, tx)
            bot = color_lerp(bottom_left, bottom_right, tx)
            c = color_lerp(top, bot, ty)
            pixels[x, y] = (*c, 255)

    return img


def draw_markdown_m(draw, cx, cy, scale):
    """
    Draw the classic Markdown "M" logo as filled geometry.
    The M has two downward-pointing chevrons in the counters.
    All coordinates are relative to center (cx, cy) and scaled.
    """
    s = scale

    # The M shape - defined as a polygon
    # Classic markdown M: two pillars with pointed inner valleys
    #
    # Shape: thick M with pointed inner counters
    # We'll draw it as one continuous polygon

    stroke_w = s * 0.16   # pillar width
    half_w = s * 0.5      # total half-width
    half_h = s * 0.42     # total half-height
    peak_drop = s * 0.22  # how far down the inner chevrons go

    # Outer contour (clockwise)
    points = [
        # Left pillar, bottom-left
        (cx - half_w, cy + half_h),
        # Left pillar, top-left
        (cx - half_w, cy - half_h),
        # Top-left shoulder to center peak
        (cx, cy - half_h + peak_drop * 1.8),
        # Top-right shoulder
        (cx + half_w, cy - half_h),
        # Right pillar, bottom-right
        (cx + half_w, cy + half_h),
        # Right pillar inner, bottom
        (cx + half_w - stroke_w, cy + half_h),
        # Right pillar inner, top
        (cx + half_w - stroke_w, cy - half_h + stroke_w * 1.1),
        # Inner right chevron to center
        (cx, cy - half_h + peak_drop * 1.8 + stroke_w * 1.3),
        # Inner left chevron
        (cx - half_w + stroke_w, cy - half_h + stroke_w * 1.1),
        # Left pillar inner, bottom
        (cx - half_w + stroke_w, cy + half_h),
    ]

    draw.polygon(points, fill=(255, 255, 255, 240))


def draw_sparkle(draw, cx, cy, size, color=(255, 255, 255)):
    """Draw a 4-pointed star sparkle."""
    s = size
    points_main = [
        (cx, cy - s),         # top
        (cx + s * 0.12, cy - s * 0.12),
        (cx + s, cy),         # right
        (cx + s * 0.12, cy + s * 0.12),
        (cx, cy + s),         # bottom
        (cx - s * 0.12, cy + s * 0.12),
        (cx - s, cy),         # left
        (cx - s * 0.12, cy - s * 0.12),
    ]
    draw.polygon(points_main, fill=(*color, 230))


def draw_small_sparkle(draw, cx, cy, size, color=(255, 255, 255)):
    """Draw a tiny sparkle."""
    s = size
    points = [
        (cx, cy - s),
        (cx + s * 0.15, cy - s * 0.15),
        (cx + s, cy),
        (cx + s * 0.15, cy + s * 0.15),
        (cx, cy + s),
        (cx - s * 0.15, cy + s * 0.15),
        (cx - s, cy),
        (cx - s * 0.15, cy - s * 0.15),
    ]
    draw.polygon(points, fill=(*color, 200))


def add_inner_glow(img, radius=180):
    """Add a subtle bright edge glow at the top for depth."""
    glow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)

    # Soft white gradient at top
    for y in range(img.size[1] // 3):
        alpha = int(25 * (1 - y / (img.size[1] / 3)))
        gd.line([(0, y), (img.size[0], y)], fill=(255, 255, 255, alpha))

    return Image.alpha_composite(img, glow)


def add_subtle_vignette(img):
    """Darken corners slightly for depth."""
    vignette = Image.new("RGBA", img.size, (0, 0, 0, 0))
    vd = ImageDraw.Draw(vignette)
    cx, cy = img.size[0] // 2, img.size[1] // 2
    max_dist = math.sqrt(cx ** 2 + cy ** 2)

    for y in range(img.size[1]):
        for x in range(img.size[0]):
            dist = math.sqrt((x - cx) ** 2 + (y - cy) ** 2)
            t = dist / max_dist
            # Only darken outer 40%
            if t > 0.6:
                alpha = int(40 * ((t - 0.6) / 0.4) ** 2)
                vignette.putpixel((x, y), (0, 0, 0, alpha))

    return Image.alpha_composite(img, vignette)


def generate():
    # 1. Gradient at the icon shape size (824x824)
    img = make_gradient(SIZE)

    # 2. Apply rounded rect mask (macOS icon shape)
    corner_r = int(SIZE * 0.22)  # ~22% corner radius like macOS
    mask = Image.new("L", (SIZE, SIZE), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.rounded_rectangle(
        [0, 0, SIZE - 1, SIZE - 1],
        radius=corner_r,
        fill=255,
    )
    img.putalpha(mask)

    # 3. Add vignette for depth
    img = add_subtle_vignette(img)

    # 4. Add inner glow at top
    img = add_inner_glow(img)

    # 5. Draw the Markdown M glyph (centered, slightly below center)
    draw = ImageDraw.Draw(img)
    glyph_cy = SIZE * 0.52
    draw_markdown_m(draw, SIZE // 2, glyph_cy, scale=SIZE * 0.55)

    # 6. Draw sparkle accents (top-right cluster — the "sanity" motif)
    draw_sparkle(draw, SIZE * 0.78, SIZE * 0.19, size=32, color=(200, 240, 255))
    draw_small_sparkle(draw, SIZE * 0.86, SIZE * 0.28, size=15, color=(180, 220, 255))
    draw_small_sparkle(draw, SIZE * 0.70, SIZE * 0.13, size=12, color=(220, 240, 255))

    # 7. Apply the mask again to clip any overflow
    img.putalpha(mask)

    # 8. Place centered on a full 1024x1024 transparent canvas (Apple icon grid)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.paste(img, (INSET, INSET), img)

    canvas.save(os.path.join(os.path.dirname(__file__), "app-icon.png"))
    print(f"Icon saved: {CANVAS}x{CANVAS} (artwork {SIZE}x{SIZE})")
    return canvas


if __name__ == "__main__":
    generate()
