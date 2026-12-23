"""Felix's record shop: a small corner shop on a wet evening, warm inside and blue out in the street."""

import math

import bmesh
import bpy
import numpy as np
from kit import linear

CREAM, MUSTARD, OCHRE, CORAL = '#f0e2c4', '#d9a036', '#b0741f', '#dd5f3c'
BURGUNDY, WINE, ROSE = '#74202c', '#48131f', '#dfa097'
TEAL, PETROL, SKY, NAVY = '#1f6f70', '#123f46', '#86b7c4', '#1d2b4a'
OLIVE, INK = '#7c7a35', '#17171b'

# --- pictures, painted with numbers ---------------------------------------------------------------------------------


def ink(color):
    return np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)])


class Print:
    """Flat inks laid one over another, three times too large and then shrunk, so that every edge is smooth.

    `x` runs from 0 to 1 across it, and `y` up from 0 in the same unit.
    """

    def __init__(self, w, h, ground):
        self.w, self.h = w, h
        self.x, self.y = np.meshgrid((np.arange(w * 3) + 0.5) / (w * 3), (np.arange(h * 3) + 0.5) / (w * 3))
        self.inks = np.tile(ink(ground), (h * 3, w * 3, 1))

    def lay(self, where, color):
        self.inks[where] = ink(color)

    def disc(self, x, y, r):
        return np.hypot(self.x - x, self.y - y) < r

    def done(self):
        return self.inks.reshape(self.h, 3, self.w, 3, 3).mean((1, 3))


def rings(p, a, b, c, n):
    r = np.hypot(p.x - n(0.3, 0.7), p.y - n(0.3, 0.7))
    width = n(0.05, 0.08)
    for i, color in enumerate((a, b, c, a, b, c)):
        p.lay((r > width * 2 * i) & (r < width * (2 * i + 1)), color)


def sunset(p, a, b, c, n):
    sun = p.disc(0.5, 0.52, 0.34)
    slit = (0.62 - p.y) * 0.1
    p.lay(sun & ((p.y > 0.6) | ((p.y % 0.075) > slit)), a)
    p.lay(p.y < 0.2, b)
    p.lay((p.y < 0.2) & ((p.y * 100 % 5) < 1.2), c)


def waves(p, a, b, c, n):
    phase, tall = n(0, 1), n(0.03, 0.06)
    for i, color in enumerate((a, b, c, a, b, c, a)):
        top = 0.86 - i * 0.135 + tall * np.sin(2 * np.pi * (p.x * (1.4 + 0.1 * i) + phase + 0.13 * i))
        p.lay(p.y < top, color)


def rays(p, a, b, c, n):
    x, y = n(0.25, 0.75), n(0.05, 0.3)
    p.lay((np.arctan2(p.y - y, p.x - x) / np.pi * 11 + 40) % 2 < 1, a)
    p.lay(p.disc(x, y, 0.27), b)
    p.lay(p.disc(x, y, 0.19), c)


def quarters(p, a, b, c, n):
    for i in range(3):
        for j in range(3):
            x, y = p.x * 3 - i, p.y * 3 - j
            cell = (x > 0) & (x < 1) & (y > 0) & (y < 1)
            corner = int(n(0, 4))
            u, v = x - corner % 2, y - corner // 2
            ground, top = [(a, b), (b, c), (c, a), (a, c)][int(n(0, 4))]
            p.lay(cell, ground)
            p.lay(cell & (np.hypot(u, v) < 1), top)
            p.lay(cell & (np.hypot(u, v) < 0.5), ground)


def dots(p, a, b, c, n):
    x, y = (p.x * 8) % 1 - 0.5, (p.y * 8) % 1 - 0.5
    row, column = np.floor(p.y * 8), np.floor(p.x * 8)
    size = 0.09 + 0.055 * (row if n(0, 1) < 0.5 else (row + column) / 2)
    p.lay(np.hypot(x, y) < size, a)
    p.lay((np.hypot(x, y) < size) & (row == int(n(2, 6))), b)


def bars(p, a, b, c, n):
    edge, x, y = 0.0, n(0.4, 0.6), n(0.4, 0.6)
    round_ = p.disc(x, y, 0.31)
    for i in range(9):
        width = n(0.05, 0.16)
        strip = (p.x > edge) & (p.x < edge + width)
        p.lay(strip & ~round_, (a, b, c)[i % 3])
        p.lay(strip & round_, (b, c, a)[i % 3])
        edge += width + 0.02


def arches(p, a, b, c, n):
    for x, y, r in ((0.5, 0.0, 0.62), (n(0.2, 0.8), 0.0, 0.34)):
        far = np.hypot(p.x - x, p.y - y)
        for i, color in enumerate((a, b, c, a, b)):
            p.lay(far < r * (1 - i / 5), color)


def hills(p, a, b, c, n):
    p.lay(p.disc(n(0.25, 0.75), 0.72, 0.13), a)
    for i, color in enumerate((b, c, a, b)):
        roll = 0.04 * np.sin(p.x * (7 + 2 * i) + n(0, 6)) + 0.03 * np.sin(p.x * 13 + n(0, 6))
        p.lay(p.y < 0.55 - 0.14 * i + roll, color)


def spiral(p, a, b, c, n):
    x, y = p.x - 0.5, p.y - 0.5
    r = np.hypot(x, y)
    p.lay((r * 6.5 - np.arctan2(y, x) / (2 * np.pi)) % 1 < 0.45, a)
    p.lay(r > 0.46, b)
    p.lay(r < 0.07, c)


def overprint(p, a, b, c, n):
    turn = n(0, 2)
    for i, color in enumerate((a, b, c)):
        angle = turn + i * 2.094
        round_ = p.disc(0.5 + 0.17 * math.cos(angle), 0.5 + 0.17 * math.sin(angle), 0.27)
        p.inks[round_] = np.minimum(p.inks[round_], ink(color)) if i else ink(color)


def petals(p, a, b, c, n):
    x, y = p.x - 0.5, p.y - 0.5
    r, angle, count = np.hypot(x, y), np.arctan2(y, x), int(n(3, 6))
    p.lay(r < 0.45 * np.abs(np.cos(angle * count)) ** 0.5, a)
    p.lay(r < 0.3 * np.abs(np.cos(angle * count)) ** 0.5, b)
    p.lay(r < 0.08, c)


def ripple(p, a, b, c, n):
    x = p.x + 0.05 * np.sin(p.y * 2 * np.pi * 1.5)
    y = p.y + 0.05 * np.sin(p.x * 2 * np.pi * 1.5)
    p.lay((np.floor(x * 7 + 9) + np.floor(y * 7 + 9)) % 2 < 1, a)
    p.lay(p.disc(0.5, 0.5, 0.2), b)
    p.lay(p.disc(0.5, 0.5, 0.12), c)


def slopes(p, a, b, c, n):
    lean = 1 if n(0, 1) < 0.5 else -1
    along = p.x * lean + p.y + 1
    for i, color in enumerate((a, b, c, a)):
        start = 1.0 + 0.34 * i - (0.5 if lean < 0 else 0)
        p.lay((along > start) & (along < start + 0.2 - 0.035 * i), color)


DESIGNS = (rings, waves, sunset, quarters, rays, dots, spiral, hills, bars, overprint, arches, petals, slopes, ripple)
# A ground and the three inks on it.
SETS = (
    (CREAM, CORAL, MUSTARD, NAVY),
    (PETROL, CREAM, MUSTARD, CORAL),
    (MUSTARD, BURGUNDY, CREAM, PETROL),
    (NAVY, SKY, CREAM, CORAL),
    (BURGUNDY, ROSE, MUSTARD, CREAM),
    (SKY, NAVY, CREAM, BURGUNDY),
    (INK, CORAL, MUSTARD, CREAM),
    (CORAL, CREAM, WINE, MUSTARD),
    (CREAM, TEAL, INK, MUSTARD),
    (OLIVE, CREAM, INK, MUSTARD),
    (TEAL, ROSE, CREAM, WINE),
)


def sleeve(number, w=120, h=120):
    """Record sleeve number so-and-so: one of the designs in one of the sets of inks, and worn by the record in it."""
    dice = np.random.default_rng(number + 40)
    ground, *inks = SETS[(number * 4 + number // len(DESIGNS)) % len(SETS)]
    p = Print(w, h, ground)
    DESIGNS[number % len(DESIGNS)](p, *inks, dice.uniform)
    if number % 3 == 0:
        # Two lines of print, too small to read.
        for line, long in enumerate((0.26, 0.17)):
            from_top = h / w - p.y - 0.06 - 0.035 * line
            p.lay((from_top > 0) & (from_top < 0.018) & (p.x > 0.06) & (p.x < 0.06 + long), inks[1])
    art = p.done()
    x, y = np.meshgrid(np.linspace(0, 1, w), np.linspace(0, h / w, h))
    worn = 0.05 * np.exp(-(((np.hypot(x - 0.5, y - h / w / 2) - 0.46) / 0.012) ** 2))
    edge = 0.09 * np.exp(-np.minimum(np.minimum(x, 1 - x), np.minimum(y, h / w - y)) / 0.008)
    return np.clip(art + (worn + edge)[..., None] + dice.normal(0, 0.012, (h, w, 1)), 0, 1)


def poster(number, w=180, h=252):
    """A tall print: one of the designs over a plain foot, where the word goes."""
    ground, *inks = SETS[(number * 4 + number // len(DESIGNS)) % len(SETS)]
    p = Print(w, h, ground)
    foot = h / w - 0.94
    p.x, p.y = (p.x - 0.06) / 0.88, (p.y - foot) / 0.88
    DESIGNS[number % len(DESIGNS)](p, *inks, np.random.default_rng(number + 40).uniform)
    p.lay((p.x < 0) | (p.x > 1) | (p.y < 0) | (p.y > 1), ground)
    paper_ = np.random.default_rng(number).normal(0, 0.01, (h, w, 1))
    return np.clip(p.done() + paper_, 0, 1)


def spines(number, w=360, h=60):
    """A shelf of records seen edge on."""
    dice = np.random.default_rng(number)
    colors = np.array(
        [ink(color) for color in (CREAM, MUSTARD, CORAL, BURGUNDY, TEAL, PETROL, SKY, NAVY, OLIVE, INK, ROSE)]
    )
    row, at = np.zeros((h, w, 3)), 0
    while at < w - 4:
        thick = int(dice.integers(2, 5))
        color = colors[dice.integers(len(colors))] * dice.uniform(0.6, 1)
        top = int(h * dice.uniform(0.93, 1))
        row[:top, at : at + thick - 1] = color
        if dice.random() < 0.6 and thick > 2:
            low = int(h * dice.uniform(0.2, 0.5))
            row[low : low + int(h * dice.uniform(0.12, 0.4)), at + 1] = color * 0.4 + 0.45
        at += thick
    return row


def rug(w=560, h=392):
    """A flat-woven rug: three stepped lozenges in a border of teeth."""
    p = Print(w, h, CREAM)
    tall = h / w
    edge = np.minimum(np.minimum(p.x - 0.022, 0.978 - p.x), np.minimum(p.y - 0.012, tall - 0.012 - p.y))
    p.lay(edge > 0, WINE)
    along = np.where(np.minimum(p.x - 0.022, 0.978 - p.x) < np.minimum(p.y - 0.012, tall - 0.012 - p.y), p.y, p.x)
    teeth = np.abs((along / 0.044 + 0.25) % 1 - 0.5) * 2
    for low, color in ((0.018, MUSTARD), (0.03, CREAM)):
        p.lay((edge > low) & (edge < 0.066) & ((edge - low) / 0.036 < teeth), color)
    for low, high, color in ((0.066, 0.074, CREAM), (0.074, 0.084, INK), (0.084, 1, BURGUNDY)):
        p.lay((edge > low) & (edge < high), color)
    step = lambda v, size: np.floor(v / size) * size
    inside = edge > 0.092
    # Small lozenges all over the field, and the three great ones on top.
    u, v = (p.x + 0.0375) % 0.075 - 0.0375, (p.y - tall / 2 + 0.0375) % 0.075 - 0.0375
    small = step(np.abs(u), 0.006) + step(np.abs(v), 0.006)
    p.lay(inside & (small < 0.024), WINE)
    p.lay(inside & (small < 0.009), MUSTARD)
    for i, x in enumerate((0.246, 0.5, 0.754)):
        far = step(np.abs(p.x - x) * 1.72, 0.0125) + step(np.abs(p.y - tall / 2), 0.0125)
        for size, color in zip(
            (0.215, 0.197, 0.178, 0.135, 0.12, 0.078, 0.06, 0.026),
            (INK, CREAM, TEAL, MUSTARD, PETROL, CREAM, CORAL if i == 1 else MUSTARD, WINE),
        ):
            p.lay(inside & (far < size), color)
        hook = (np.abs(far - 0.157) < 0.0095) & (np.floor(p.y / 0.0125) % 2 < 1)
        p.lay(inside & hook, ROSE)
    fringe = edge < 0
    p.lay(fringe & (np.minimum(p.x, 1 - p.x) < 0.022) & ((p.y / 0.0075) % 1 < 0.4), INK)
    p.lay(fringe & (np.minimum(p.x, 1 - p.x) >= 0.022), WINE)
    dice = np.random.default_rng(3)
    wool = dice.normal(0, 0.02, (h, w, 1)) + 0.035 * np.sin(np.arange(h) * 2.1)[:, None, None]
    # Dyed by hand, a hank at a time, so the colour wanders from row to row.
    hanks = np.repeat(dice.uniform(0.9, 1.06, h // 7 + 1), 7)[:h, None, None]
    return np.clip(p.done() * hanks + wool, 0, 1)


def label(ground, top, middle, n=96):
    """The paper label of a record, on a square whose corners are off the disc."""
    p = Print(n, n, ground)
    p.lay(p.y > 0.5, top)
    r = np.hypot(p.x - 0.5, p.y - 0.5)
    p.lay((np.arctan2(p.y - 0.5, p.x - 0.5) / np.pi * 6 + 12) % 2 < 1, middle)
    p.lay(r < 0.36, ground)
    p.lay((r < 0.36) & (p.y > 0.5), top)
    p.lay((p.y > 0.6) & (p.y < 0.64) & (np.abs(p.x - 0.5) < 0.17), INK)
    p.lay((p.y > 0.68) & (p.y < 0.7) & (np.abs(p.x - 0.5) < 0.1), INK)
    p.lay(r < 0.04, INK)
    return p.done()


def soften(picture, across, up):
    """Blurs a picture by so many pixels across and up."""
    h, w = picture.shape[:2]
    u, v = np.fft.rfftfreq(w)[None, :], np.fft.fftfreq(h)[:, None]
    lens = np.exp(-2 * np.pi**2 * ((u * across) ** 2 + (v * up) ** 2))
    return np.fft.irfft2(np.fft.rfft2(picture, axes=(0, 1)) * lens[..., None], s=(h, w), axes=(0, 1))


# The street outside is painted on a drum round the outside of the window: its radius, and the heights it spans.
DRUM, BELOW, ABOVE = 2.6, -0.5, 4.1


def street(w=1200, h=676):
    """A wet street running away from the window at dusk, out of focus, with the rain on the glass. In linear light."""
    dice = np.random.default_rng(11)
    eye, near, side = 1.5, 8.3, 8.0
    x, y = np.meshgrid((np.linspace(0, 1, w) - 0.5) * math.pi * DRUM + 1e-4, np.linspace(BELOW, ABOVE, h))
    # Two rows of houses stand `side` metres to the left and right, so how far off one is follows from where it is.
    far = side * near / np.abs(x)
    high = (y - eye) * far / near + eye
    wet = high < 0
    high = np.abs(high)
    row = (x > 0).astype(int)
    house = np.clip((far / 13).astype(int), 0, 30)
    roofs, walls = dice.uniform(8, 13.5, (2, 31)), dice.uniform(0.5, 1.25, (2, 31, 1))
    tint = np.array([0.022, 0.05, 0.115]) * walls
    picture = tint[row, house]
    column, storey = np.floor(far / 2.6).astype(int), np.floor((high - 3.7) / 2.9).astype(int)
    u, v = (far / 2.6) % 1, ((high - 3.7) / 2.9) % 1
    frame = (np.abs(u - 0.5) < 0.24) & (np.abs(v - 0.45) < 0.3) & (high > 3.7)
    lit = dice.random((2, 400, 12))
    warm = np.array([(1.0, 0.5, 0.15), (1.0, 0.66, 0.3), (0.95, 0.42, 0.12), (0.45, 0.6, 0.8)])
    which = np.clip(column, 0, 399), np.clip(storey, 0, 11)
    glow = lit[row, which[0], which[1]]
    picture = np.where(frame[..., None], np.array([0.03, 0.075, 0.16]), picture)
    shade = warm[(glow * 997).astype(int) % 4] * (0.35 + glow * 2.2)[..., None]
    picture = np.where((frame & (glow < 0.34))[..., None], shade, picture)
    shops = np.array([(1.5, 0.75, 0.25), (0.25, 0.9, 0.85), (1.6, 0.95, 0.4), (1.3, 0.35, 0.3), (0.1, 0.16, 0.25)])
    front = (high > 0.5) & (high < 2.9) & ((far / 13) % 1 > 0.12) & ((far / 13) % 1 < 0.9)
    kinds = dice.integers(0, 5, (2, 31))
    picture = np.where(front[..., None], shops[kinds[row, house]], picture)
    awning = (high > 2.9) & (high < 3.4)
    picture = np.where(awning[..., None], np.array([0.05, 0.06, 0.09]), picture)
    # Above the roofs and at the far end there is only the last light, and the mist takes its colour.
    dusk = np.array([0.105, 0.24, 0.51]) * np.exp(-(((y - 1.9) / 2.6) ** 2))[..., None] + np.array([0.01, 0.03, 0.08])
    open_sky = (high > roofs[row, house]) | (far > 150)
    picture = np.where(open_sky[..., None], dusk, picture)
    mist = 1 - np.exp(-np.maximum(far - 14, 0) / 62)[..., None]
    picture = picture * (1 - mist) + dusk * mist
    mirror = soften(np.where(wet[..., None], picture, 0.03), 3, 13) * np.array([0.62, 0.68, 0.75])
    ripple = soften(dice.normal(0, 1, (h, w, 1)), 26, 1.6)
    picture = np.where(wet[..., None], mirror * (1 + 5 * ripple), picture)

    # Someone on each pavement, under an umbrella.
    for px, off, cloth in (
        (-4.9, 19, (0.9, 0.16, 0.09)),
        (4.5, 24, (0.75, 0.42, 0.05)),
        (5.4, 22.5, (0.05, 0.2, 0.22)),
    ):
        size, foot = near / off, eye - eye * near / off
        ox, oy = (x - px * size) / size, (y - foot) / size
        body = (np.abs(ox) < 0.2 + 0.05 * (1.2 - oy)) & (oy > 0) & (oy < 1.5) | (np.hypot(ox, oy - 1.62) < 0.13)
        picture[body] = (0.012, 0.018, 0.035)
        picture[(np.hypot(ox / 1.15, oy - 1.72) < 0.52) & (oy > 1.78)] = np.array(cloth) * 0.55
    picture = soften(picture, 4.2, 4.2)

    # What shines out there turns into a round spot, as it does in a lens that looks at something nearer.
    lamps = [(way * 5.4, 5.3, off, (1.0, 0.72, 0.4), 1.0) for off in (19, 28, 41, 60) for way in (-1, 1)]
    lamps += [
        (way * 7.4, dice.uniform(1, 9), dice.uniform(18, 60), warm[dice.integers(4)], 0.35) for way in (-1, 1) * 13
    ]
    lamps += [(2.4 + d, 0.7, 26, (1.0, 0.06, 0.03), 0.8) for d in (0, 1.5)]
    lamps += [(-2.2 - d, 0.7, 33, (1.0, 0.95, 0.85), 0.8) for d in (0, 1.4)]
    for px, up, off, color, power in lamps:
        size = near / off
        cx, cy, r = px * size, eye + (up - eye) * size, 0.05 + 0.24 * size
        gap = np.hypot(x - cx, y - cy)
        spot = np.clip((r - gap) / 0.012, 0, 1) * (0.72 + 0.28 * np.clip(gap / r, 0, 1) ** 4)
        halo = 0.16 * np.exp(-gap / (r * 2.2))
        streak = (
            0.5
            * np.exp(-(((x - cx) / (r * 0.75)) ** 2))
            * np.exp(-np.abs(y - (eye - (up + eye) * size)) / (0.9 * size))
        )
        picture += ((spot + halo + streak * (y < eye - 0.1)) * power)[..., None] * np.array(color)

    # Rain on the glass. A drop shows the street upside down: the sky along its lower edge.
    behind = soften(picture, 14, 14)
    drops = [(dice.uniform(0.12, 0.88) * w, dice.uniform(0.2, 0.86) * h, dice.uniform(1.0, 3.4), 1) for _ in range(620)]
    for _ in range(46):
        cx, cy, r, long = (
            dice.uniform(0.12, 0.88) * w,
            dice.uniform(0.45, 0.85) * h,
            dice.uniform(1.0, 1.9),
            dice.uniform(30, 150),
        )
        drops += [(cx, cy - long, r * 1.7, 1.35)]
        for i in range(int(long)):
            column = int(cx + 2.2 * math.sin(i / 17 + r * 9) + 1.2 * math.sin(i / 7.3))
            line = int(cy - i)
            picture[line, column - 1 : column + 1] = behind[line, column] * 1.35 + 0.01
            picture[line, column + 1] *= 0.72
    for cx, cy, r, tall in drops:
        reach = int(r * tall + 2)
        i, j = int(cx), int(cy)
        gy, gx = np.mgrid[-reach : reach + 1, -reach : reach + 1]
        inside = np.clip(r + 0.5 - np.hypot(gx, gy / tall), 0, 1)[..., None]
        lens = behind[j, i] * np.clip(1.15 - 1.15 * gy / (r * tall), 0.25, 2.4)[..., None]
        patch = picture[j - reach : j + reach + 1, i - reach : i + reach + 1]
        patch += (lens - patch) * inside
    return np.maximum(picture, 0)


# --- surfaces -------------------------------------------------------------------------------------------------------


def image(key, picture, light=False):
    """A picture as Blender keeps it: in the colours of a screen, or in linear light."""
    h, w = picture.shape[:2]
    kept = bpy.data.images.new(str(key), w, h, alpha=False, float_buffer=light)
    if light:
        kept.colorspace_settings.name = 'Linear Rec.709'
    flat = np.ones((h, w, 4), np.float32)
    flat[..., :3] = picture
    kept.pixels.foreach_set(flat.ravel())
    return kept


def printed(room, key, paint, size=None, lying=False, rough=0.5, coat=0.0):
    """A picture as a surface: spread over the part it is on, or `size` metres wide about the part's own middle.

    `lying` is for what lies flat, with the foot of the picture towards the part's front.
    """

    def build(n):
        look = n.add('ShaderNodeTexImage', image=image(key, paint()), extension='EXTEND')
        spot = n.where('Generated')
        if size:
            shift = n.add('ShaderNodeVectorMath', operation='MULTIPLY_ADD')
            n.link(n.where('Object'), shift, 0)
            shift.inputs[1].default_value = (1 / size, 1 / size, 0)
            shift.inputs[2].default_value = (0.5, 0, 0)
            spot = shift.outputs[0]
        if lying:
            apart, flat = n.add('ShaderNodeSeparateXYZ'), n.add('ShaderNodeCombineXYZ')
            n.link(spot, apart, 0)
            n.link(apart.outputs[0], flat, 0)
            n.link(n.math('SUBTRACT', 1, apart.outputs[2]), flat, 1)
            spot = flat.outputs[0]
        n.link(spot, look, 'Vector')
        n.color(look.outputs['Color'])
        n.shader.inputs['Coat Weight'].default_value = coat

    return room.nodes(key, build, rough=rough)


def seen_only(n):
    """The surface is there for the eye alone, so it neither lights the room nor shades what is behind it."""
    ray, clear, both = (
        n.add(kind) for kind in ('ShaderNodeLightPath', 'ShaderNodeBsdfTransparent', 'ShaderNodeMixShader')
    )
    n.link(ray.outputs['Is Camera Ray'], both, 0)
    n.link(clear, both, 1)
    n.link(n.shader, both, 2)
    n.link(both, n.tree.nodes['Material Output'], 'Surface')


def lit(room, color, strength):
    """Something that glows, whose light comes from a lamp beside it: a bulb, a shade, a dial."""

    def build(n):
        n.shader.inputs['Emission Color'].default_value = linear(color)
        n.shader.inputs['Emission Strength'].default_value = strength
        seen_only(n)

    return room.nodes(('lit', color, strength), build, color='#000000')


def plaster(n):
    """The walls: burgundy limewash, cloudy, with the brush still to be seen in it."""
    cloud = n.add('ShaderNodeTexNoise', Scale=1.7, Detail=6, Roughness=0.62)
    n.link(n.where(), cloud, 'Vector')
    n.color(n.blend('#5f1a27', '#8c2f3b', n.range(cloud.outputs[0], 0.3, 0.7)))


def walls(room):
    return room.nodes('plaster', plaster, rough=0.85)


def grain(n, spot, along, jump=None):
    """What wood looks like from near, from 0 to 1: broad bands with fine pores, drawn out `along` one axis."""
    both = []
    for across, down in ((13, 1.1), (95, 3.2)):
        stretch = n.add('ShaderNodeVectorMath', operation='MULTIPLY_ADD')
        n.link(spot, stretch, 0)
        stretch.inputs[1].default_value = [down if axis == along else across for axis in 'xyz']
        if jump is not None:
            n.link(jump, stretch, 2)
        noise = n.add('ShaderNodeTexNoise', Scale=1, Detail=4, Roughness=0.6, Distortion=1.1)
        n.link(stretch, noise, 'Vector')
        both.append(n.range(noise.outputs[0], 0.28, 0.72))
    return n.math('ADD', n.math('MULTIPLY', both[0], 0.62), n.math('MULTIPLY', both[1], 0.38))


def boards(n):
    """The floor: old oak in uneven lengths, no two pieces of one colour, with dirt in the joints."""
    apart = n.add('ShaderNodeSeparateXYZ')
    n.link(n.where(), apart, 0)
    x, _, z = apart.outputs
    wide, long = 0.118, 1.25
    row = n.math('FLOOR', n.math('DIVIDE', x, wide))
    start = n.add('ShaderNodeTexWhiteNoise', noise_dimensions='1D')
    n.link(row, start, 'W')
    along = n.math('ADD', n.math('DIVIDE', z, long), n.math('MULTIPLY', start.outputs['Value'], 7))
    pair, piece = n.add('ShaderNodeCombineXYZ'), n.add('ShaderNodeTexWhiteNoise', noise_dimensions='2D')
    n.link(row, pair, 0)
    n.link(n.math('FLOOR', along), pair, 1)
    n.link(pair, piece, 'Vector')
    jump = n.add('ShaderNodeVectorMath', operation='SCALE', Scale=40)
    n.link(piece.outputs['Color'], jump, 0)
    streaks = grain(n, n.where(), 'z', jump)
    worn = n.add('ShaderNodeTexNoise', Scale=1.1, Detail=3)
    n.link(n.where(), worn, 'Vector')
    oak = n.scale(n.blend('#69401f', '#b88049', streaks), n.range(piece.outputs['Value'], 0, 1, 0.62, 1.16))
    joint = n.math(
        'MINIMUM',
        n.range(n.math('PINGPONG', x, wide / 2), 0.0008, 0.0032, 0.3),
        n.range(n.math('PINGPONG', along, 0.5), 0.0006, 0.0024, 0.3),
    )
    n.color(n.scale(oak, n.math('MULTIPLY', joint, n.range(worn.outputs[0], 0.3, 0.7, 0.85, 1.12))))
    n.link(n.range(streaks, 0.1, 0.9, 0.4, 0.24), n.shader, 'Roughness')


def walnut(room, along='x', shade=0):
    """The wood of all the furniture. Each part has its own piece of it, since each has its own middle."""
    dark, light = (('#4b2917', '#93603a'), ('#331b0f', '#6f452a'))[shade]
    return room.nodes(
        ('walnut', along, shade), lambda n: n.color(n.blend(dark, light, grain(n, n.where(), along))), rough=0.4
    )


def brass(room):
    return room.metal('#c89b55', 0.3)


def teal(room):
    return room.mottled('#1f686b', '#195558', 3, 0.7, 0.5)


def velvet(room, color, deep):
    """Cloth that is paler where it is seen aslant."""

    def build(n):
        edge = n.add('ShaderNodeLayerWeight', Blend=0.42)
        cloud = n.add('ShaderNodeTexNoise', Scale=5, Detail=5, Roughness=0.6)
        n.link(n.where(), cloud, 'Vector')
        pile = n.blend(deep, color, n.range(cloud.outputs[0], 0.25, 0.65))
        n.color(n.scale(pile, n.range(edge.outputs['Facing'], 0, 1, 0.85, 1.5)))

    return room.nodes(('velvet', color), build, rough=0.9)


# --- shapes the kit does not have -----------------------------------------------------------------------------------


def skin(room, rings, mat, at=(0, 0, 0), caps=True, **how):
    """A surface over rings of points, all with the same number of them."""
    n = len(rings[0])
    points = [point for ring in rings for point in ring]
    faces = [
        (k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i)
        for k in range(len(rings) - 1)
        for i in range(n)
    ]
    if caps:
        faces += [tuple(range(n - 1, -1, -1)), tuple(range(len(points) - n, len(points)))]
    return room.add(room.outward(room.mesh(points, faces)), at, mat, **how)


def cut(thing, across=(), up=(), out=()):
    """Cuts a part along planes of its own axes.

    What nobody can see is left out, a whole face at a time, and each is judged by its middle. So where only an edge of
    a face shows, that edge has to be a face of its own.
    """
    shape = bmesh.new()
    shape.from_mesh(thing.data)
    for axis, places in enumerate((across, up, out)):
        normal = [float(axis == i) for i in range(3)]
        for place in places:
            everything = [*shape.verts, *shape.edges, *shape.faces]
            bmesh.ops.bisect_plane(shape, geom=everything, plane_co=[place * n for n in normal], plane_no=normal)
    shape.to_mesh(thing.data)
    shape.free()
    return thing


def pillow(room, w, h, d, r, at, mat, puff=0.0, middle=3, **how):
    """A cushion: a box with round edges, whose sides swell by `puff`. `at` is the middle of its underside.

    It is made of triangles. A bent face of four corners covers its own middle, and would be left out as hidden.
    """
    half = np.array((w, h, d)) / 2
    bend = np.array((1, 0.414, 0)) * r
    lines = [
        np.concatenate((-(k - r) - bend, np.linspace(-(k - r), k - r, middle + 1)[1:-1], (k - r) + bend[::-1]))
        for k in half
    ]
    points, faces = [], []
    for axis in range(3):
        a, b = [i for i in range(3) if i != axis]
        for way in (-1, 1):
            first, across, up = len(points), len(lines[a]), len(lines[b])
            for v in lines[b]:
                for u in lines[a]:
                    p = np.zeros(3)
                    p[axis], p[a], p[b] = way * half[axis], u, v
                    core = np.clip(p, r - half, half - r)
                    off = p - core
                    p = core + off * r / np.linalg.norm(off)
                    p[axis] += way * puff * (1 - (u / half[a]) ** 2) * (1 - (v / half[b]) ** 2)
                    points.append(np.round(p + (0, half[1], 0), 6))
            for j in range(up - 1):
                for i in range(across - 1):
                    k = first + j * across + i
                    faces += [(k, k + 1, k + across + 1), (k, k + across + 1, k + across)]
    mesh = room.mesh(points, faces)
    room.weld(mesh)
    return room.add(room.outward(mesh), at, mat, smooth=80, **how)


def turned(room, profile, at, mat, sides=40, **how):
    """A round surface, open at its ends. A profile on its way up shows its outside, on its way down its inside."""
    turns = [2 * math.pi * i / sides for i in range(sides)]
    points = [(r * math.sin(a), y, r * math.cos(a)) for r, y in profile for a in turns]
    faces = [
        (k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i)
        for k in range(len(profile) - 1)
        for i in range(sides)
    ]
    return room.add(room.mesh(points, faces), at, mat, smooth=40, **how)


def disc(room, r, at, mat, sides=48, **how):
    """A flat round face, looking up."""
    turns = [2 * math.pi * i / sides for i in range(sides)]
    return room.floor([(r * math.sin(a), r * math.cos(a)) for a in turns], at, mat, **how)


def curve(points, steps=6):
    """A smooth line through points."""
    p = [np.array(q, float) for q in points]
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    line = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for t in np.arange(steps) / steps:
            line.append(
                b + (c - a) * t / 2 + (2 * a - 5 * b + 4 * c - d) * t * t / 2 + (3 * b - a - 3 * c + d) * t**3 / 2
            )
    return [*line, p[-2]]


def leaves(room, which, mat, at=(0, 0, 0), **how):
    """Leaves, each from where it leaves the stem: (point, turn, rise in degrees, long, wide). All one part."""
    points, faces = [], []
    for root, turn, rise, long, wide in which:
        turn, spot, rows = math.radians(turn), np.array(root, float), []
        out, side = np.array((math.sin(turn), 0, math.cos(turn))), np.array((math.cos(turn), 0, -math.sin(turn)))
        steps = 5
        for k in range(steps + 1):
            t = k / steps
            slope = math.radians(rise - 75 * t * t)
            half = wide * math.sin(math.pi * min(1, 0.06 + 0.94 * t) ** 0.75) / 2
            fold = np.array((0, 0.3 * half, 0))
            lean = np.array((0, math.cos(slope), 0)) - out * math.sin(slope)
            rows += [(p, lean) for p in (spot - side * half + fold, spot, spot + side * half + fold)]
            spot = spot + (out * math.cos(slope) + np.array((0, math.sin(slope), 0))) * long / steps
        for lift, flip in ((0.0006, False), (-0.0006, True)):
            first = len(points)
            points += [p + lean * lift for p, lean in rows]
            for k in range(steps):
                for i in range(2):
                    a = first + k * 3 + i
                    face = (a, a + 1, a + 4, a + 3)
                    faces.append(face if flip else face[::-1])
    return room.add(room.mesh(points, faces), at, mat, smooth=60, **how)


def card(room, w, h, thick, at, mat, low=0.0, **how):
    """Something flat, standing on `at`. `low` leaves out what is below it, where a bin hides that.

    Its top slopes to the front, and so shares the front's place on the texture: a level edge this thin would be
    narrower than a pixel of it.
    """
    side = [(low, -thick / 2), (h, -thick / 2), (h - thick * 2.5, thick / 2), (low, thick / 2)]
    return skin(room, [[(s * w / 2, y, z) for y, z in side] for s in (-1, 1)], mat, at, **how)


def cover(room, number, at, low=0.0, **how):
    """A record in its sleeve."""
    mat = printed(room, ('sleeve', number), lambda: sleeve(number), size=SLEEVE, rough=0.45)
    return card(room, SLEEVE, SLEEVE, 0.004, at, mat, low, **how)


SLEEVE = 0.31


# --- the shop itself ------------------------------------------------------------------------------------------------

# Its corners. Walked in this order every wall is seen from inside, and has its left end first.
CORNERS = ((-3.5, 3.0), (-3.5, -1.8), (-2.1, -3.4), (2.1, -3.4), (3.5, -1.8), (3.5, 3.0))
LEFT, SLEEVES, STREET, SHELVES, RIGHT, FRONT = range(6)
HIGH = 3.15
# Openings in their walls: along, up, width, height.
WINDOW, DOOR = (0.6, 0.98, 3.0, 1.46), (4.25, 0, 0.9, 2.1)
SILL = -3.4


def span(wall):
    (x0, z0), (x1, z1) = CORNERS[wall], CORNERS[(wall + 1) % 6]
    long = math.hypot(x1 - x0, z1 - z0)
    return long, (x1 - x0) / long, (z1 - z0) / long


def beside(room, wall, along=0.0, up=0.0):
    """Places things on a wall: x along it from its left end, y up, z out into the room."""
    _, dx, dz = span(wall)
    x, z = CORNERS[wall]
    return room.at((x + dx * along, up, z + dz * along), math.degrees(math.atan2(-dz, dx)))


def moulding(room, profile, mat, gaps=None, **how):
    """A strip round the whole room, mitred in the corners. `profile` is its outline: out from the wall, and up."""

    def mitre(a, b):
        cos = span(a)[1] * span(b)[1] + span(a)[2] * span(b)[2]
        return math.sqrt((1 - cos) / (1 + cos))

    for wall in range(6):
        long = span(wall)[0]
        stops = [0, *(edge for gap in (gaps or {}).get(wall, ()) for edge in gap), long]
        for a, b in zip(stops[::2], stops[1::2]):
            slants = mitre(wall - 1, wall) if a == 0 else 0, -mitre(wall, (wall + 1) % 6) if b == long else 0
            with beside(room, wall):
                rings = [[(at + out * slant, up, out) for out, up in profile] for at, slant in zip((a, b), slants)]
                skin(room, rings, mat, **how)


def shell(room):
    # The floor is in pieces, so that what the furniture hides of it takes no room on the texture.
    # One of its lines runs along the foot of the bins at the window.
    xs, zs = np.linspace(-3.6, 3.6, 13), [SILL, *np.linspace(-2.805, 3, 10)]
    points = [(x, 0, z) for z in zs for x in xs]
    faces = [(k + i + 13, k + i + 14, k + i + 1, k + i) for k in range(0, 130, 13) for i in range(12)]
    room.add(room.mesh(points, faces), (0, 0, 0), room.nodes('boards', boards), detail=1)
    room.floor(CORNERS, (0, HIGH, 0), room.mottled('#2f6a6c', '#27595c', 1.4, 0.6, 0.9), up=False, detail=0.35)
    along, low, wide, high = WINDOW
    # The sill lies in the lowest centimetre of the opening.
    openings = {STREET: [(along, low - 0.01, wide, high + 0.01)], FRONT: [DOOR]}
    for wall in range(6):
        with beside(room, wall):
            part = room.wall(
                (0, 0),
                (span(wall)[0], 0),
                HIGH,
                walls(room),
                holes=openings.get(wall, ()),
                thick=0.3 if wall == STREET else 0.1,
                detail=0.5,
            )
            if wall == STREET:
                cut(part, (along + 0.04, along + wide - 0.04), (0.6,))
    door, window = (DOOR[0] - 0.08, DOOR[0] + DOOR[2] + 0.08), (along - 0.09, along + wide + 0.09)
    green, dark = teal(room), room.paint('#143c40', 0.5)
    panel = [(0, 0.12), (0.014, 0.12), (0.014, 0.99), (0, 0.99)]
    skirting = [(0, 0), (0.026, 0), (0.026, 0.11), (0.014, 0.135), (0, 0.135)]
    rail = [(0, 0.985), (0.03, 0.985), (0.045, 1.0), (0.045, 1.015), (0.02, 1.03), (0, 1.03)]
    # Nothing goes round behind the shelves, or along the floor behind the bins. A gap of nothing is only a joint.
    gaps = {FRONT: [door], STREET: [window], SHELVES: [(0.14, 2.02)]}
    low_gaps = {**gaps, STREET: [(0.48, 0.48), (along + 0.06, along + wide - 0.06), (3.72, 3.72)]}
    moulding(room, panel, green, gaps, detail=0.6)
    moulding(room, skirting, dark, low_gaps, detail=1)
    moulding(room, rail, green, gaps, detail=1.2)
    cornice = [(0, 3.03), (0.025, 3.03), (0.035, 3.06), (0.08, 3.115), (0.085, HIGH), (0, HIGH)]
    moulding(room, cornice, dark, detail=0.8)
    for wall, first, last in ((LEFT, 0.25, 4.7), (RIGHT, 1.6, 4.7), (FRONT, 0.25, 4.1), (FRONT, 5.35, 6.8)):
        count = round((last - first) / 0.46)
        with beside(room, wall):
            for i in range(count + 1):
                room.box(0.055, 0.85, 0.01, (first + (last - first) * i / count, 0.135, 0.019), green, detail=1.2)
    for z in (-2.55, -0.9, 0.75, 2.2):
        room.box(7, 0.2, 0.16, (0, HIGH - 0.17, z), walnut(room, 'x', 1), bevel=0.012, detail=0.8)


def outside(room):
    """The street, painted on half a drum round the outside of the window."""

    def dusk(n):
        look = n.add('ShaderNodeTexImage', image=image('street', street(), light=True), extension='EXTEND')
        apart, spot = n.add('ShaderNodeSeparateXYZ'), n.add('ShaderNodeCombineXYZ')
        n.link(n.where('Object'), apart, 0)
        x, y, z = apart.outputs
        n.link(n.math('ADD', n.math('DIVIDE', n.math('ARCTAN2', x, n.math('MULTIPLY', z, -1)), math.pi), 0.5), spot, 0)
        n.link(n.range(y, BELOW, ABOVE), spot, 1)
        n.link(spot, look, 'Vector')
        n.link(look.outputs['Color'], n.shader, 'Emission Color')
        n.shader.inputs['Emission Strength'].default_value = 1

    with room.at((0, 0, SILL - 0.3)):
        for a, b, steps in ((-90, -50, 4), (-50, 50, 12), (50, 90, 4)):
            for low, high in ((BELOW, 0), (0, 3), (3, ABOVE)):
                turns = np.radians(np.linspace(a, b, steps + 1))
                points = [(DRUM * math.sin(t), y, -DRUM * math.cos(t)) for y in (low, high) for t in turns]
                faces = [(i, i + 1, i + steps + 2, i + steps + 1) for i in range(steps)]
                # What is seen from the middle of the shop is the sharpest, for the rain on it.
                near = 3 if low == 0 and a == -50 else 0.8
                room.add(
                    room.mesh(points, faces),
                    (0, 0, 0),
                    room.nodes('street', dusk, color='#000000', rough=1),
                    detail=near,
                )
        half = [(DRUM * math.sin(t), -DRUM * math.cos(t)) for t in np.radians(np.linspace(-90, 90, 13))]
        room.floor(half, (0, BELOW, 0), room.glow('#182a44', 0.6), detail=0.2)
        room.floor(half, (0, ABOVE, 0), room.glow('#4c6ea3', 0.8), up=False, detail=0.2)


def lining(room, wide, high, deep, paint, low=0):
    """Boards on the sides and the top of an opening, or the wall's own colour would show in the depth of it."""
    for side in (-1, 1):
        room.box(0.012, high, deep, (side * (wide / 2 - 0.006), low, -deep / 2), paint)
    room.box(wide - 0.024, 0.012, deep, (0, low + high - 0.012, -deep / 2), paint)


def window(room):
    frame, (_, low, wide, high) = room.paint('#1c5c5f', 0.35), WINDOW
    top = low + high
    with room.at((0, 0, SILL)):
        lining(room, wide, high, 0.226, frame, low)
        for side in (-1, 1):
            room.box(0.09, high + 0.03, 0.03, (side * (wide / 2 + 0.045), low - 0.03, 0.015), frame, bevel=0.006)
        room.box(wide + 0.18, 0.085, 0.036, (0, top, 0.018), frame, bevel=0.006)
        room.box(wide + 0.26, 0.018, 0.07, (0, top + 0.085, 0.035), frame)
        room.box(wide + 0.24, 0.035, 0.37, (0, low - 0.035, -0.115), walnut(room), bevel=0.006)
        with room.at((0, low, -0.25)):
            for x in (-1.472, -0.77, 0.77, 1.472):
                room.box(0.056, high, 0.05, (x, 0, 0), frame, bevel=0.006, detail=1.5)
            for y in (0, high - 0.056):
                room.box(wide, 0.056, 0.046, (0, y, 0), frame, bevel=0.006, detail=1.3)
            for side in (-1, 1):
                room.box(0.65, 0.036, 0.04, (side * 1.12, 1.03, 0), frame, bevel=0.006)
                room.box(0.024, 0.36, 0.03, (side * 1.12, 1.06, 0), frame)


# --- records and where they stand -----------------------------------------------------------------------------------

PITCH = 0.365


def bins(room, columns, first, words=()):
    """Browsers full of sleeves, over a shelf of what does not fit. x from their left end, z out from the wall."""
    wide, deep, lip, back = columns * PITCH, 0.66, 0.675, 0.96
    wood, dark, dice = walnut(room), room.paint('#1a100b', 0.8), room.random
    room.box(wide - 0.05, 0.09, deep - 0.09, (wide / 2, 0, deep / 2 - 0.02), dark, detail=0.6)
    # The ends stand on the lower shelf. The upper one goes between them, let into each by a little.
    for y, across in ((0.09, wide), (0.47, wide - 0.036)):
        room.box(across, 0.025, deep - 0.01, (wide / 2, y, deep / 2 - 0.005), wood, detail=0.8)
    room.box(wide, lip - 0.485, 0.02, (wide / 2, 0.485, deep - 0.01), wood)
    room.box(wide, 0.02, 0.045, (wide / 2, lip, deep - 0.0125), walnut(room, 'x', 1), bevel=0.007, detail=1.3)
    # Beside each divider, and where the sleeves next to it begin: in between, what is behind and below them shows.
    lines = [i * PITCH + off for i in range(columns + 1) for off in (-0.07, -0.027, -0.006, 0.006, 0.027, 0.07)]
    board = room.box(wide, back - 0.12, 0.012, (wide / 2, 0.12, 0.006), wood, detail=0.4)
    cut(board, [x - wide / 2 for x in lines], (0.715, 0.77))
    # Dark under the tops of the sleeves, which is all there is of most of them, and behind and under the front ones.
    hollow = [(0.835, 0.01), (0.835, 0.532), (0.592, 0.532), (0.592, deep - 0.02)]
    points = [(x, y, z) for x in (0, wide) for y, z in hollow]
    part = room.add(room.mesh(points, [(k, k + 1, k + 5, k + 4) for k in range(3)]), (0, 0, 0), dark, detail=0.4)
    cut(part, [*lines, 0.0225, wide - 0.0225], (0.72,), (0.03, *np.arange(0.085, 0.6, 0.075)))
    for i in range(columns + 1):
        end = i in (0, columns)
        thick, low = 0.022 if end else 0.012, 0.115 if end or i % 2 == 0 else 0.49
        x = min(max(i * PITCH, thick / 2), wide - thick / 2)
        side = [(low, 0.012), (low, deep - 0.022), (lip - 0.004, deep - 0.022), (back, 0.012)]
        if end:
            # High enough to hide the hollow from the side.
            side.insert(3, (0.845, 0.532))
        skin(
            room,
            [[(x + s * thick / 2, y, z) for y, z in side] for s in (-1, 1)],
            walnut(room, 'z'),
            detail=1,
        )
    for i in range(0, columns, 2):
        across = min(2, columns - i) * PITCH - 0.03
        look = printed(room, ('spines', i // 2 % 4), lambda k=i // 2 % 4: spines(k), rough=0.6)
        room.box(across, 0.305, 0.3, ((i + min(2, columns - i) / 2) * PITCH, 0.115, deep - 0.24), look, detail=0.8)
    for i in range(columns):
        middle, count = (i + 0.5) * PITCH, 20
        for k in range(count):
            share = k / (count - 1)
            z = 0.12 + (deep - 0.185) * share
            how = dict(tilt=-(3.5 + 10 * share) + dice.uniform(-0.5, 0.5), roll=dice.uniform(-0.5, 0.5))
            at = (middle + dice.uniform(-0.005, 0.005), 0.6 + dice.uniform(-0.004, 0.008), z)
            if k == count - 1:
                cover(room, (first + i * 5) % 42, at, detail=1.3, **how)
            else:
                cover(room, dice.randrange(42), at, low=0.255, detail=0.7, **how)
        with room.at((middle, 0.55, deep)):
            room.box(0.13, 0.05, 0.003, (0, 0, 0), brass(room), detail=1.2)
            room.box(0.112, 0.034, 0.002, (0, 0.008, 0.0018), room.paint(CREAM, 0.7), detail=1.2)
        color = (CREAM, MUSTARD, CORAL, TEAL)[(i + first) % 4]
        with room.at((middle, 0.62, 0.085)):
            card(room, 0.325, 0.355, 0.003, (0, 0, 0), color, tilt=-3, detail=1.2)
            if i < len(words):
                ink_ = CREAM if color == TEAL else INK
                room.letters(words[i], 0.021, (0, 0.316, -0.0135), ink_, depth=0, tilt=-3, detail=1.5)


def ledges(room, columns, first, rows=4):
    """Rows of narrow shelves with one sleeve after another leaning on them. x from their left end."""
    wood, dice, wide = walnut(room, 'x', 1), room.random, columns * 0.35 + 0.03
    for row in range(rows):
        y = 1.17 + row * 0.372
        board = [(0, -0.018), (0.056, -0.018), (0.056, 0.008), (0.048, 0.008), (0.048, 0), (0.032, 0), (0, 0)]
        gaps = [0.015 + 0.35 * i + off for i in range(columns + 1) for off in (-0.015, 0.03)]
        skin(room, [[(x, y + up, out) for out, up in board] for x in (*gaps[:-1], wide)], wood, detail=1.5)
        for i in range(columns):
            at = (0.19 + i * 0.35 + dice.uniform(-0.007, 0.007), y, 0.036)
            cover(room, (first + row * columns + i) % 42, at, tilt=-5, roll=dice.uniform(-0.8, 0.8), detail=2)


# --- the counter, and what is on it ---------------------------------------------------------------------------------

TOP = 0.88


def counter_edge(inset):
    """The customers' edge of the counter, seen from above: along the shop, round the corner and over to the wall."""
    x, z, r = 2.2, -1.15, 0.65 - inset
    turns = np.linspace(0, math.pi / 2, 11)
    return [(1.55 + inset, -2.15), *((x - r * math.cos(a), z + r * math.sin(a)) for a in turns), (3.5, -0.5 - inset)]


def counter(room):
    wood, dark = walnut(room, 'y'), room.paint('#1a100b', 0.8)
    outline = lambda inset, back=0.59: counter_edge(inset)[::-1] + counter_edge(back)
    room.slab(outline(0.1), 0.09, (0, 0, 0), dark, detail=0.5)
    room.slab(outline(0.07), TOP - 0.125, (0, 0.09, 0), wood, detail=0.5)
    room.slab(outline(0, 0.6), 0.035, (0, TOP - 0.035, 0), walnut(room, 'z'), bevel=0.007, detail=1.2)
    # Its front is ribbed: one folded sheet, with a groove at the start of every rib.
    path = np.array(counter_edge(0.05))
    steps = np.hypot(*np.diff(path, axis=0).T)
    far = np.concatenate(([0], np.cumsum(steps)))
    count = round(far[-1] / 0.0415)
    fold = [(k + share, deep) for k in range(count) for share, deep in ((0, -0.006), (0.18, 0.012), (0.82, 0.012))]
    line = []
    for share, deep in [*fold, (count, -0.006)]:
        at = far[-1] * share / count
        i = min(max(np.searchsorted(far, at) - 1, 0), len(steps) - 1)
        along = (path[i + 1] - path[i]) / steps[i]
        line.append(path[i] + along * (at - far[i]) + np.array((-along[1], along[0])) * deep)
    n = len(line)
    points = [(x, y, z) for y in (0.09, TOP - 0.035) for x, z in line]
    ribs = room.mesh(points, [(k, k + 1, k + n + 1, k + n) for k in range(n - 1)])
    if ribs.polygons[1].normal.x > 0:
        ribs.flip_normals()
    room.add(ribs, (0, 0, 0), wood, detail=0.9)
    room.tube([(x, TOP - 0.043, z) for x, z in counter_edge(0.03)], 0.006, brass(room), sides=4, detail=1.8)


def vinyl(room, color='#5a5550', least=0.12):
    """Fine rings, and the two bright fans a lamp makes across a groove. `least` is how bright the rest is."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where(), apart, 0)
        x, _, z = apart.outputs
        r = n.math('SQRT', n.math('ADD', n.math('MULTIPLY', x, x), n.math('MULTIPLY', z, z)))
        ring = n.add('ShaderNodeTexNoise', noise_dimensions='1D', Scale=420, Detail=2)
        n.link(r, ring, 'W')
        turn = n.math('ADD', n.math('ARCTAN2', x, z), 0.6)
        fan = n.math('POWER', n.math('ABSOLUTE', n.math('COSINE', turn)), 26)
        light = n.math('ADD', n.math('MULTIPLY', fan, 0.75), least)
        n.color(n.scale(n.blend('#101012', color, n.range(ring.outputs[0], 0.35, 0.75)), light))
        n.shader.inputs['Coat Weight'].default_value = 0.3

    return room.nodes(('vinyl', color), build, rough=0.35)


def record(room, at, look, r=0.15, **how):
    """A record lying flat, its label up."""
    x, y, z = at
    room.lathe([(r, 0), (r, 0.0022), (0.004, 0.0022)], at, vinyl(room), sides=48, **how)
    disc(room, 0.05 * r / 0.15, (x, y + 0.0026, z), look, sides=32, **how)


def paper(room, which):
    inks = ((MUSTARD, TEAL, CREAM), (CORAL, CREAM, WINE), (CREAM, BURGUNDY, MUSTARD))[which]
    return printed(room, ('label', which), lambda: label(*inks), lying=True, rough=0.6)


def on_counter(room, at, turn):
    return room.at((at[0], TOP, at[1]), turn)


DECK, AMP = ((1.85, -1.53), -90), ((1.96, -0.9), -42)
# The middle of the platter, and what the arm turns on, in the deck's own space.
PLATTER, PIVOT = (-0.045, 0.1), (0.172, -0.1)


def arm(room, turn):
    silver = room.metal('#d5d3cc', 0.25)
    with room.at((PIVOT[0], 0.147, PIVOT[1]), turn):
        room.tube([(0, 0, -0.055), (0, 0, 0.14), (-0.012, -0.004, 0.19)], 0.0042, silver, bend=0.05, detail=2)
        room.cylinder(0.0135, 0.034, (0, 0, -0.082), room.metal('#3a3a3d', 0.35), tilt=90, sides=20, detail=2)
        room.box(0.017, 0.007, 0.036, (-0.0165, -0.012, 0.207), room.paint(INK, 0.4), turn=-14, detail=2)
        room.box(0.01, 0.011, 0.016, (-0.018, -0.0195, 0.212), room.paint(CORAL, 0.4), turn=-14, detail=2)


def turntable(room):
    silver, black = room.metal('#d5d3cc', 0.25), room.paint('#1b1b1e', 0.5)
    with on_counter(room, *DECK):
        for x in (-0.19, 0.19):
            for z in (-0.14, 0.14):
                room.cylinder(0.022, 0.02, (x, 0, z), black, sides=16)
        room.box(0.47, 0.08, 0.37, (0, 0.02, 0), walnut(room), bevel=0.008, detail=1.6)
        room.box(0.455, 0.004, 0.355, (0, 0.1, 0), black, detail=1.6)
        room.lathe(
            [(0.153, 0), (0.156, 0.004), (0.156, 0.016), (0.15, 0.02), (0.004, 0.02)],
            (PLATTER[0], 0.104, 0),
            silver,
            sides=56,
            detail=1.6,
        )
        record(room, (PLATTER[0], 0.1245, 0), paper(room, 0), detail=2.4)
        room.cylinder(0.0035, 0.012, (PLATTER[0], 0.127, 0), silver, sides=10, detail=2)
        x, z = PIVOT
        foot = [(0.034, 0), (0.034, 0.012), (0.015, 0.012), (0.015, 0.046), (0, 0.046)]
        room.lathe(foot, (x, 0.104, z), silver, sides=28, detail=2)
        room.cylinder(0.006, 0.036, (x + 0.017, 0.104, 0.05), black, sides=10, detail=2)
        for i, z in enumerate((0.1, 0.128)):
            room.cylinder(0.009, 0.006, (0.2, 0.104, z), silver if i else room.paint(CORAL, 0.4), sides=16, detail=2)
        room.box(0.012, 0.003, 0.085, (0.212, 0.104, 0.02), silver, detail=2)
        lid(room, (0, 0.103, -0.18))


def lid(room, at):
    """The clear cover, open. All the glass there is in the shop."""
    w, h, d = 0.225, 0.055, 0.35
    points = [(x, y, z) for y in (0, h) for x, z in ((-w, 0), (w, 0), (w, d), (-w, d))]
    faces = [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    glass = room.add(room.mesh(points, faces), at, room.paint('#e9d9bd'), tilt=-72)
    glass['opacity'] = 0.055
    room.parts.remove(glass)
    room.panes.append(glass)
    with room.at(at):
        rim = [(-w, 0, d), (-w, 0, 0), (w, 0, 0), (w, 0, d)]
        room.tube(rim, 0.0012, room.paint('#c9bda3', 0.2), closed=True, sides=5, tilt=-72, detail=1.5)
        room.tube(
            [(-w, h, d), (-w, h, 0), (w, h, 0), (w, h, d)],
            0.0012,
            room.paint('#c9bda3', 0.2),
            closed=True,
            sides=5,
            tilt=-72,
            detail=1.5,
        )
        for x in (-0.16, 0.16):
            room.box(0.03, 0.03, 0.02, (x, -0.02, -0.004), room.paint('#1b1b1e', 0.5))


def amplifier(room):
    silver, black, cream = room.metal('#cfc6b4', 0.32), room.paint('#17171a', 0.5), room.paint('#3c2a14', 0.4)
    with on_counter(room, *AMP):
        for x in (-0.18, 0.18):
            for z in (-0.12, 0.12):
                room.cylinder(0.018, 0.014, (x, 0, z), black, sides=14)
        case = room.box(0.44, 0.145, 0.31, (0, 0.014, -0.01), walnut(room), bevel=0.007, detail=1.4)
        cut(case, (-0.204, 0.204), (0.014, 0.13))
        room.box(0.41, 0.118, 0.012, (0, 0.027, 0.148), silver, bevel=0.003, detail=2)
        for x in (-0.145, -0.045):
            room.box(0.09, 0.058, 0.003, (x, 0.068, 0.1545), black, detail=2.4)
            room.box(0.08, 0.048, 0.002, (x, 0.073, 0.1555), cream, detail=2.4)
        room.cylinder(0.026, 0.022, (0.125, 0.098, 0.154), silver, top=0.024, tilt=90, sides=30, detail=2)
        for x in (-0.165, -0.125, -0.085, -0.045):
            room.cylinder(0.0085, 0.013, (x, 0.047, 0.154), silver, tilt=90, sides=14, detail=2)
        for x in (0.09, 0.115, 0.14, 0.165):
            room.cylinder(0.004, 0.016, (x, 0.05, 0.154), silver, tilt=78, sides=8, detail=2)
        room.box(0.36, 0.002, 0.2, (0, 0.159, -0.02), black, detail=1)
        for i in range(9):
            room.box(0.34, 0.003, 0.008, (0, 0.16, -0.1 + i * 0.02), walnut(room, 'x', 1), detail=0.8)


def playing(room):
    """What is different while a record plays. One piece for all that lights up, and one for what turns."""
    x, y, z = PLATTER[0], 0.1278, 0
    with on_counter(room, *DECK):
        with room.moving((x, y, z), spin=(0, -100 / 3 / 60 * 2 * math.pi, 0), thing='turntable'):
            disc(room, 0.05, (0, 0, 0), paper(room, 0), sides=40, detail=3)
            room.ring(0.1562, 0.0011, (0, -0.0145, 0), room.paint('#8d8a83', 0.4), sides=60, thick=4, detail=1)
            for i in range(60):
                a = 2 * math.pi * i / 60
                room.box(
                    0.006,
                    0.006,
                    0.0012,
                    (0.1566 * math.sin(a), -0.0175, 0.1566 * math.cos(a)),
                    '#26262a',
                    turn=math.degrees(a),
                    detail=1,
                )
        with room.moving((0, 0, 0), thing='turntable', when='off'):
            arm(room, 3)
    with room.moving((0, 0, 0), thing='turntable', when='on'):
        with on_counter(room, *DECK):
            arm(room, -37.7)
            room.cylinder(0.005, 0.0045, (0.2, 0.1055, 0.155), lit(room, '#ff7a4d', 1.8), sides=10, detail=2)
        with on_counter(room, *AMP):
            for x, lean in ((-0.145, 14), (-0.045, 24)):
                room.sheet(0.08, 0.048, (x, 0.073, 0.1572), dial(room), detail=3)
                room.box(0.0016, 0.034, 0.0008, (x, 0.077, 0.1578), '#2a0f0a', roll=lean, detail=3)
            room.cylinder(0.0042, 0.003, (0.1, 0.127, 0.154), lit(room, '#ff8a4a', 2), tilt=90, sides=10, detail=2)


def dial(room):
    """The face of a meter with its lamp on: brightest at the bottom, where the bulb is, and with a scale across it."""

    def build(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where('Generated'), apart, 0)
        x, y, _ = apart.outputs
        r = n.math(
            'SQRT',
            n.math(
                'ADD', n.math('POWER', n.math('SUBTRACT', x, 0.5), 2), n.math('POWER', n.math('MULTIPLY', y, 0.6), 2)
            ),
        )
        arc = n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', r, 0.46)), 0.012)
        glow = n.blend('#ffd27a', '#f08a2c', n.range(r, 0, 0.75))
        n.link(n.mix(glow, n.rgb('#3a1408'), arc), n.shader, 'Emission Color')
        n.shader.inputs['Emission Strength'].default_value = 1.35
        seen_only(n)

    return room.nodes('dial', build, color='#000000')


def headphones(room, at, turn):
    black, pad = room.paint('#202024', 0.45), room.paint('#3a2018', 0.7)
    with on_counter(room, at, turn):
        room.cylinder(0.075, 0.014, (0, 0, 0), walnut(room), sides=32)
        room.box(0.022, 0.27, 0.022, (0, 0.014, 0), walnut(room, 'y'))
        room.box(0.07, 0.016, 0.036, (0, 0.28, 0), walnut(room), bevel=0.006)
        band = [(0.088 * math.cos(a), 0.222 + 0.085 * math.sin(a), 0) for a in np.linspace(-0.25, math.pi + 0.25, 17)]
        room.tube(band, 0.0075, black, sides=8, detail=1.6)
        room.tube([(x * 0.93, y - 0.002, 0) for x, y, _ in band[4:13]], 0.011, pad, sides=8, detail=1.6)
        for side in (-1, 1):
            with room.at((side * 0.085, 0.19, 0), side * 90):
                room.lathe(
                    [(0.03, -0.014), (0.041, -0.004), (0.042, 0.012), (0.03, 0.016), (0.012, 0.018), (0, 0.018)],
                    (0, 0, 0),
                    room.paint(MUSTARD, 0.35),
                    tilt=90,
                    sides=28,
                    detail=1.8,
                )
                round_ = [
                    (0.03 + 0.0125 * math.cos(a), 0.0125 * math.sin(a)) for a in np.linspace(-math.pi, math.pi, 9)
                ]
                turned(room, round_, (0, 0, -0.022), pad, tilt=90, sides=24, detail=1.6)


def pendant(room, x, z, low, r, color):
    """A lamp hung over something: its shade, bright inside, and the light under it."""
    room.tube([(x, low + r * 0.9, z), (x, HIGH, z)], 0.004, room.paint(INK, 0.6), sides=6, detail=2.5)
    room.cylinder(0.045, 0.03, (x, HIGH - 0.03, z), brass(room), sides=20)
    dome = [(r * math.sin(a), r * 0.78 * math.cos(a)) for a in np.linspace(math.pi / 2, 0.1, 9)]
    outer = [(r * 1.0, -0.012), (r * 1.02, -0.012), *dome, (0.02, r * 0.8), (0.018, r * 0.92), (0.004, r * 0.92)]
    turned(room, outer, (x, low, z), room.paint(color, 0.35, coat=0.5), detail=1.3)
    inner = [(b * 0.98, y - 0.005) for b, y in dome[::-1]] + [(r, -0.012)]
    turned(room, inner, (x, low, z), lit(room, '#ffcf8f', 1.15), detail=0.8)
    room.ball(0.034, (x, low + 0.045, z), lit(room, '#fff0d0', 2), sides=16)
    room.lamp((x, low - 0.03, z), 26, '#ffc98a', 0.04)


# --- the furniture --------------------------------------------------------------------------------------------------


def loudspeaker(room, at, turn):
    """A big old one, with the cloth off."""
    wood, baffle = walnut(room, 'y'), room.paint('#164a4d', 0.55)
    rubber, cream = room.paint('#1a1a1c', 0.55), room.mottled('#efe0c0', '#dcc8a2', 9, 0.6, 0.75)
    ring, copper, cap = room.metal('#d8c59a', 0.45), room.metal('#d98a4c', 0.35), room.paint('#3b1f16', 0.35)
    w, h, d, t = 0.5, 1.14, 0.38, 0.026
    with room.at(at, turn):
        room.box(w - 0.06, 0.07, d - 0.06, (0, 0, -0.01), room.paint('#1a100b', 0.8), detail=0.7)
        # The front lies back between the boards, so that the edges of their inner sides show.
        for x in (-1, 1):
            cut(room.box(t, h, d, (x * (w - t) / 2, 0.07, 0), wood, bevel=0.007, detail=1.2), out=(d / 2 - 0.022,))
        for y in (0.07, 0.07 + h - t):
            cut(room.box(w - 2 * t, t, d, (0, y, 0), walnut(room), detail=0.9), out=(d / 2 - 0.022,))
        holes = [(0.224 - 0.125, 0.4 - 0.125 - t, 0.25, 0.25), (0.224 - 0.05, 0.75 - 0.05 - t, 0.1, 0.1)]
        with room.at((-w / 2 + t, 0.07 + t, d / 2 - 0.022)):
            room.wall((0, 0), (w - 2 * t, 0), h - 2 * t, baffle, holes=holes, thick=0.06, detail=1.1)
        with room.at((0, 0.07, d / 2 - 0.022)):
            turned(
                room,
                [(0.19, 0), (0.19, 0.008), (0.183, 0.012), (0.165, 0.012), (0.163, 0.006)],
                (0, 0.4, 0),
                ring,
                tilt=90,
                sides=48,
                detail=1.3,
            )
            turned(
                room,
                [(0.166, 0.008), (0.157, 0.018), (0.147, 0.018), (0.138, 0.006)],
                (0, 0.4, 0),
                rubber,
                tilt=90,
                sides=48,
                detail=1.2,
            )
            cone = [(0.139, 0.007), (0.115, -0.006), (0.114, -0.009), (0.09, -0.021), (0.089, -0.024), (0.056, -0.042)]
            turned(room, cone, (0, 0.4, 0), cream, tilt=90, sides=48, detail=1.2)
            turned(
                room,
                [(0.056, -0.042), (0.05, -0.026), (0.03, -0.012), (0.0005, -0.007)],
                (0, 0.4, 0),
                cap,
                tilt=90,
                sides=32,
                detail=1.2,
            )
            turned(
                room,
                [(0.082, 0), (0.082, 0.006), (0.076, 0.01), (0.062, 0.01), (0.06, 0.004)],
                (0, 0.75, 0),
                ring,
                tilt=90,
                sides=36,
                detail=1.4,
            )
            turned(
                room,
                [(0.062, 0.006), (0.052, 0.002), (0.022, -0.018)],
                (0, 0.75, 0),
                cream,
                tilt=90,
                sides=36,
                detail=1.4,
            )
            turned(
                room, [(0.022, -0.018), (0.02, -0.008), (0.0005, 0.0)], (0, 0.75, 0), cap, tilt=90, sides=24, detail=1.4
            )
            room.lathe(
                [(0.052, 0), (0.052, 0.006), (0.045, 0.01), (0.028, 0.005), (0.022, 0.006), (0.012, 0.014), (0, 0.016)],
                (0, 0.94, 0),
                ring,
                tilt=90,
                sides=32,
                detail=1.5,
            )
            room.ball(0.0195, (0, 0.94, 0.006), copper, sides=16, detail=1.5)
            for x in (-0.13, 0.13):
                turned(
                    room,
                    [(0.036, 0), (0.036, 0.004), (0.028, 0.006), (0.026, 0.002)],
                    (x, 0.115, 0),
                    rubber,
                    tilt=90,
                    sides=24,
                )
                disc(room, 0.027, (x, 0.115, 0.0015), room.paint('#050506', 0.9), tilt=90, sides=20)


SEAT = ((-1.9, -0.6), 55)


def armchair(room):
    """Deep, in mustard velvet, on turned legs. The seat is at 0.47 m."""
    cloth, seam = velvet(room, '#e0a531', '#c98a20'), room.paint('#a86f18', 0.8)
    (x, z), turn = SEAT
    with room.at((x, 0.005, z), turn):
        for sx in (-0.36, 0.36):
            for sz, lean in ((0.27, 8), (-0.36, -10)):
                room.cylinder(
                    0.014,
                    0.16,
                    (sx * 1.03, 0, sz + 0.02 * (1 if lean > 0 else -1)),
                    walnut(room, 'y'),
                    top=0.023,
                    tilt=-lean,
                    sides=14,
                )
        base = pillow(room, 0.92, 0.17, 0.82, 0.05, (0, 0.14, -0.05), cloth, detail=1.6, puff=0.008)
        cut(base, (-0.34, 0.34), out=(-0.24, 0.372, 0.384))
        pillow(room, 0.655, 0.17, 0.62, 0.06, (0, 0.296, 0.03), cloth, detail=1.6, puff=0.014, middle=5)
        for side in (-1, 1):
            pillow(room, 0.155, 0.42, 0.8, 0.07, (side * 0.41, 0.215, -0.045), cloth, detail=1.6, puff=0.012, middle=4)
        with room.at((0, 0.3, -0.33)):
            pillow(room, 0.74, 0.72, 0.17, 0.08, (0, 0, -0.07), cloth, detail=1.6, tilt=-13, puff=0.012, middle=5)
            pillow(room, 0.6, 0.48, 0.13, 0.06, (0, 0.17, 0.015), cloth, detail=1.6, tilt=-13, puff=0.03, middle=5)
        # The piping runs along the round edge of the seat, halfway between its top and its sides.
        edge, y, front = 0.31, 0.4495, 0.3225
        loop = [(-edge, y, -0.24), (-edge, y, front), (edge, y, front), (edge, y, -0.24)]
        cut(room.tube(loop, 0.0055, seam, bend=0.042, sides=6, detail=2.5), (-0.1, 0.1), out=(-0.12, 0, 0.12))


def side_table(room, at):
    x, z = at
    with room.at((x, 0, z)):
        room.cylinder(0.225, 0.022, (0, 0.5, 0), walnut(room), sides=40, bevel=0.006, detail=1.3)
        room.ring(0.224, 0.006, (0, 0.511, 0), brass(room), sides=40, thick=5, detail=2)
        room.cylinder(0.018, 0.4, (0, 0.1, 0), walnut(room, 'y'), sides=14)
        for turn in (20, 140, 260):
            with room.at((0, 0, 0), turn):
                room.tube(
                    [(0, 0.17, 0), (0, 0.12, 0.06), (0, 0.012, 0.19)], 0.012, walnut(room, 'z'), bend=0.05, sides=8
                )
        # The lamp: a glazed body, a brass neck, and a shade of cloth with the light in it.
        with room.at((-0.03, 0.522, -0.04)):
            body = [
                (0.06, 0),
                (0.066, 0.01),
                (0.1, 0.075),
                (0.104, 0.11),
                (0.085, 0.165),
                (0.04, 0.205),
                (0.026, 0.222),
                (0.026, 0.235),
                (0, 0.235),
            ]
            room.lathe(body, (0, 0, 0), room.mottled('#1e7a7b', '#145257', 14, 0.6, 0.15, coat=1), sides=36, detail=1.5)
            room.cylinder(0.011, 0.07, (0, 0.23, 0), brass(room), sides=12)
            shade(room, 0.29, 0.17, 0.125, 0.22)


def left_behind(room):
    """What the last one to sit down has left: a blanket over the chair, a sleeve against it, a cup and two singles."""
    (x, z), turn = SEAT
    with room.at((x, 0.005, z), turn):
        wool = room.nodes('blanket', stripes, rough=0.95)
        fall = [
            (-0.19, 0.5),
            (-0.215, 0.72),
            (-0.255, 0.95),
            (-0.31, 1.035),
            (-0.39, 1.03),
            (-0.445, 0.95),
            (-0.47, 0.7),
            (-0.485, 0.42),
        ]
        line = curve(fall, 3)
        rings = []
        for side in np.linspace(-1, 1, 9):
            u = 0.2 + side * 0.13
            sway = [
                (u + 0.008 * math.sin(k * 0.9 + side * 2), y, z + 0.004 * math.sin(side * 9 + k * 0.4))
                for k, (z, y) in enumerate(line)
            ]
            rings.append(sway)
        n = len(line)
        points = [p for ring in rings for p in ring]
        faces = [(k * n + i, k * n + i + 1, k * n + n + i + 1, k * n + n + i) for k in range(8) for i in range(n - 1)]
        cloth = room.outward(room.mesh(points, faces))
        thick = room.add(cloth, (0, 0, 0), wool, smooth=60, detail=1.2).modifiers.new('thick', 'SOLIDIFY')
        thick.thickness, thick.offset = 0.008, 0
        cover(room, 9, (0.47, 0, 0.43), tilt=-13, detail=1.8)
    with room.at((-1.47, 0.522, -1.2)):
        cup = room.mottled('#c9543a', '#a43f2b', 20, 0.6, 0.3, coat=0.6)
        room.lathe(
            [(0.026, 0), (0.036, 0.02), (0.038, 0.06), (0.035, 0.06), (0.033, 0.022), (0, 0.018)],
            (0.13, 0, 0.09),
            cup,
            sides=22,
            detail=1.3,
        )
        disc(room, 0.034, (0.13, 0.048, 0.09), room.paint('#2b160a', 0.15), sides=18)
        for i, color in enumerate((TEAL, CREAM)):
            room.box(0.18, 0.004, 0.18, (-0.08, 0.0045 * i, 0.1), room.paint(color, 0.6), turn=12 + 14 * i, detail=1.2)


def stripes(n):
    """Woven stripes across a blanket."""
    apart = n.add('ShaderNodeSeparateXYZ')
    n.link(n.where(), apart, 0)
    up = n.math('ADD', apart.outputs[1], n.math('MULTIPLY', apart.outputs[2], 0.6))
    band = n.math('PINGPONG', n.math('MULTIPLY', up, 9), 1)
    fine = n.math('PINGPONG', n.math('MULTIPLY', up, 27), 1)
    base = n.mix(n.rgb('#ead9b5'), n.rgb('#1f6a6c'), n.math('LESS_THAN', band, 0.42))
    n.color(n.mix(base, n.rgb('#7d2331'), n.math('LESS_THAN', fine, 0.16)))


def shade(room, y, low, top, h):
    """A cloth shade, brighter towards the bulb inside."""

    def glowing(n):
        apart = n.add('ShaderNodeSeparateXYZ')
        n.link(n.where('Generated'), apart, 0)
        up = apart.outputs[1]
        near = n.math('SUBTRACT', 1, n.math('ABSOLUTE', n.math('MULTIPLY', n.math('SUBTRACT', up, 0.45), 1.7)))
        n.link(n.blend('#c8641f', '#ffc97e', near), n.shader, 'Emission Color')
        n.link(n.range(near, 0, 1, 0.55, 1.5), n.shader, 'Emission Strength')
        seen_only(n)

    cloth = room.nodes('shade', glowing, color='#000000')
    turned(room, [(low, 0), (top, h)], (0, y, 0), cloth, detail=1.2)
    turned(room, [(top - 0.004, h), (low - 0.004, 0)], (0, y, 0), lit(room, '#ffdca4', 1.5), detail=0.6)
    for r, up in ((low, 0), (top, h)):
        room.ring(r - 0.001, 0.0032, (0, y + up, 0), room.paint('#7a3f16', 0.7), sides=40, thick=5, detail=2.5)
    room.ball(0.03, (0, y + h * 0.4, 0), lit(room, '#fff0d0', 2), sides=14)
    room.lamp((0, y + h * 0.45, 0), 14, '#ffbe78', 0.05)


def plant(room, at, tall, count, long):
    """A tall one in a glazed pot, with big leaves all the way up."""
    x, z = at
    dice = room.random
    with room.at((x, 0, z)):
        pot = [
            (0.11, 0),
            (0.125, 0.01),
            (0.165, 0.27),
            (0.175, 0.3),
            (0.175, 0.315),
            (0.155, 0.315),
            (0.15, 0.27),
            (0, 0.27),
        ]
        room.lathe(pot, (0, 0, 0), room.mottled(MUSTARD, OCHRE, 9, 0.7, 0.3, coat=0.8), sides=36)
        disc(room, 0.152, (0, 0.272, 0), room.mottled('#2a1c12', '#120b07', 40, 0.6, 1), sides=24)
        stem = curve([(0, 0.27, 0), (0.02, tall * 0.4, 0.01), (-0.02, tall * 0.7, 0.03), (0.02, tall, 0.05)], 5)
        room.tube(stem, 0.011, room.paint('#5a4326', 0.8), sides=7)
        which = []
        for i in range(count):
            share = 0.22 + 0.78 * i / (count - 1)
            root = stem[min(int(share * (len(stem) - 1)), len(stem) - 1)]
            which.append(
                (
                    root,
                    40 + i * 137.5,
                    62 - 38 * (1 - share) + dice.uniform(-8, 8),
                    long * dice.uniform(0.75, 1.1),
                    long * 0.5,
                )
            )
        green = room.mottled('#6fae56', '#3b7a42', 7, 0.7, 0.38, coat=0.3)
        leaves(room, which, green, detail=0.9)


def carpet(room):
    """It lies in the floor's own thickness: what walks on it walks at the height of the boards."""
    look = printed(room, 'rug', rug, lying=True, rough=0.95)
    with room.at((0, 0, -0.2), -3):
        room.box(2.5, 0.005, 1.75, (0, 0, 0), look, detail=1.3)


# --- lights that are part of the room -------------------------------------------------------------------------------

# One bent glass tube after another, in units of 0.165 m: the word on the sign.
STROKES = (
    (
        (-0.15, 0.35),
        (0.2, 0.75),
        (0.52, 1.45),
        (0.6, 2.05),
        (0.42, 2.3),
        (0.24, 2.0),
        (0.2, 1.2),
        (0.26, 0.4),
        (0.5, 0.02),
        (0.82, 0.2),
        (1.05, 0.62),
        (1.2, 1.02),
    ),
    ((1.2, 1.02), (1.14, 0.5), (1.24, 0.08), (1.5, 0.06), (1.8, 0.45), (2.08, 1.0), (2.2, 1.22)),
    ((2.2, 1.22), (2.26, 0.92), (2.5, 0.6), (2.56, 0.25), (2.32, 0.0), (2.0, 0.05), (1.88, 0.24)),
    ((2.54, 0.18), (2.85, 0.42), (3.12, 1.0), (3.3, 1.9)),
    (
        (3.3, 1.9),
        (3.16, 1.1),
        (3.12, 0.4),
        (3.3, 0.03),
        (3.6, 0.1),
        (3.9, 0.42),
        (4.2, 0.72),
        (4.36, 1.0),
        (4.2, 1.16),
        (3.98, 0.95),
        (3.92, 0.5),
        (4.1, 0.08),
        (4.42, 0.03),
        (4.75, 0.3),
        (5.0, 0.8),
        (5.1, 1.05),
    ),
    ((2.86, 1.42), (3.2, 1.46), (3.62, 1.56)),
    ((5.1, 1.05), (5.06, 0.5), (5.0, 0.0)),
    ((5.02, 0.35), (5.2, 0.8), (5.5, 1.08), (5.74, 0.92), (5.72, 0.45), (5.78, 0.08), (6.02, 0.05), (6.4, 0.42)),
    ((1.27, 1.5), (1.3, 1.56)),
)
CORAL_LIGHT = (1.0, 0.2, 0.16)


def sign_lines():
    """The tubes, in metres along the wall over the window and up it."""
    return [curve([(2.1 + (x - 3.125) * 0.165, 2.6 + y * 0.165) for x, y in stroke], 5) for stroke in STROKES]


def cast(across, up, off):
    """How much of the sign's light reaches each spot of a wall `off` metres behind it, about 1 beside a letter."""
    x, y = np.meshgrid(across, up)
    total = np.zeros_like(x)
    for line in sign_lines():
        for a, b in zip(line, line[1:]):
            here, long = (a + b) / 2, np.linalg.norm(b - a)
            total += long * off / ((x - here[0]) ** 2 + (y - here[1]) ** 2 + off**2) ** 1.5
    return total * off / 2


def neon(room):
    glass, black = room.paint('#cfb9b2', 0.12, coat=1), room.paint(INK, 0.6)
    lines, r, off = sign_lines(), 0.0085, 0.045

    def burning(n):
        edge = n.add('ShaderNodeLayerWeight', Blend=0.35)
        n.link(
            n.mix(n.rgb((2.0, 1.05, 0.95)), n.rgb((1.9, 0.2, 0.17)), edge.outputs['Facing']), n.shader, 'Emission Color'
        )
        n.shader.inputs['Emission Strength'].default_value = 1
        seen_only(n)

    def tubes(radius, mat, sides, **how):
        for i, line in enumerate(lines):
            z = off + 0.02 * (i in (2, 5))
            room.tube([(x, y, z) for x, y in line], radius, mat, sides=sides, **how)

    with beside(room, STREET):
        tubes(r, glass, 8, detail=1.2)
        for i, at in ((0, 3), (0, 30), (0, 48), (1, 14), (3, 9), (4, 14), (4, 60), (5, 5), (7, 8), (7, 30)):
            x, y = lines[i][at]
            room.cylinder(0.0045, off, (x, y, 0), black, tilt=90, sides=6)
        end = lines[7][-1]
        room.tube(
            [
                (*end, off),
                (end[0] + 0.05, end[1] + 0.02, 0.02),
                (end[0] + 0.12, 2.8, 0.012),
                (end[0] + 0.12, 3.04, 0.012),
            ],
            0.004,
            black,
            bend=0.04,
            sides=6,
        )
        with room.moving((0, 0, 0), thing='neon', when='on'):
            tubes(r + 0.0012, room.nodes('burning', burning, color='#000000'), 8, detail=1.6)
            glow_on_wall(room, off)


def glow_on_wall(room, off):
    """What the sign lights when it is on, laid over the same wall: its plaster again, with the light added."""
    left, right, low, high = 0.3, 3.9, 2.56, 3.029

    def lit_wall(n):
        plaster(n)
        w, h = 200, 40
        light = cast(np.linspace(left, right, w), np.linspace(low, high, h), off)
        # It fades to nothing at the ends of the piece, so that no edge shows.
        fade = np.clip(np.minimum(np.linspace(0, 1, w), np.linspace(1, 0, w)) / 0.18, 0, 1)
        colored = (light * fade)[..., None] * np.array(CORAL_LIGHT)
        look = n.add('ShaderNodeTexImage', image=image('cast', colored.clip(0, 4), light=True), extension='EXTEND')
        spot = n.add('ShaderNodeVectorMath', operation='MULTIPLY_ADD')
        n.link(n.where(), spot, 0)
        spot.inputs[1].default_value = (1 / (right - left), 1 / (high - low), 0)
        spot.inputs[2].default_value = (-left / (right - left), -low / (high - low), 0)
        n.link(spot, look, 'Vector')
        n.link(look.outputs['Color'], n.shader, 'Emission Color')
        n.shader.inputs['Emission Strength'].default_value = 0.8
        seen_only(n)

    corners = [(left, low, 0.0006), (right, low, 0.0006), (right, high, 0.0006), (left, high, 0.0006)]
    room.add(room.mesh(corners, [(0, 1, 2, 3)]), (0, 0, 0), room.nodes('lit wall', lit_wall, rough=0.85), detail=0.9)


def cord(room):
    """What switches the sign: a cord from the beam, with a wooden acorn on it."""
    with room.at((0.95, 0, -2.55)):
        room.lathe([(0.004, 0), (0.03, 0), (0.03, 0.025)], (0, 2.955, 0), room.paint(CREAM, 0.4), sides=20)
        room.tube([(0, 2.96, 0), (0.002, 2.2, 0), (0, 1.47, 0)], 0.0028, room.paint('#d8c49a', 0.8), sides=5, detail=2)
        acorn = curve([(0, 0), (0.0115, 0.006), (0.017, 0.022), (0.0135, 0.038), (0.004, 0.05)], 3)
        room.lathe(acorn, (0, 1.425, 0), walnut(room, 'y'), sides=24, detail=2.5)


def string_lights(room):
    """Small bulbs on a dark wire, along the beam at the back and in a bow to the next one on either side."""
    wire, bulb, cap = room.paint('#141210', 0.7), lit(room, '#ffcb84', 1.7), room.paint('#141210', 0.7)
    left, right, hook = (-0.78, 2.99, -2.462), (0.78, 2.99, -2.462), brass(room)
    ends = (-3.0, 2.99, -0.988), (3.0, 2.99, -0.988)
    for a, b, drop, count in ((left, right, 0.06, 7), (left, ends[0], 0.34, 10), (right, ends[1], 0.34, 10)):
        a, b = np.array(a), np.array(b)
        at = lambda t: a + (b - a) * t - np.array((0, 4 * drop * t * (1 - t), 0))
        room.tube([at(t) for t in np.linspace(0, 1, 15)], 0.003, wire, sides=4, detail=2.5)
        for i in range(count):
            x, y, z = at((i + 0.5) / count)
            room.cylinder(0.0085, 0.026, (x, y - 0.03, z), cap, sides=8)
            room.lathe(
                [(0, -0.05), (0.013, -0.044), (0.019, -0.03), (0.017, -0.014), (0.009, 0)],
                (x, y - 0.029, z),
                bulb,
                sides=10,
                detail=1.5,
            )
        for t in (0.17, 0.5, 0.83):
            x, y, z = at(t)
            room.lamp((x, y - 0.09, z), 1.6, '#ffbe78', 0.04)
    for (x, y, z), way in ((left, 1), (right, 1), (ends[0], -1), (ends[1], -1)):
        room.tube([(x, y, z - 0.012 * way), (x, y, z), (x, y + 0.016, z + 0.006 * way)], 0.0028, hook, sides=6)


def sconce(room, wall, along, up):
    with beside(room, wall, along, up):
        room.cylinder(0.05, 0.014, (0, 0, 0), brass(room), tilt=90, sides=28)
        room.tube([(0, 0, 0.01), (0, 0, 0.1), (0, 0.075, 0.12)], 0.007, brass(room), bend=0.05, sides=8)
        room.cylinder(0.03, 0.02, (0, 0.07, 0.12), brass(room), top=0.036, sides=24)
        room.ball(0.068, (0, 0.145, 0.12), lit(room, '#ffd08c', 1.6), sides=24)
        room.lamp((0, 0.145, 0.13), 9, '#ffc07a', 0.068)


def track(room, a, b, heads):
    """A rail under the ceiling, and its lamps: (share of the rail, what it points at, watts, angle, colour)."""
    a, b = np.array(a, float), np.array(b, float)
    black = room.paint('#17171a', 0.45)
    room.tube([a, b], 0.014, black, sides=6, detail=1.3)
    for end in (a + (b - a) * 0.08, a + (b - a) * 0.92):
        room.cylinder(0.006, HIGH - end[1], tuple(end), black, sides=8)
    for share, aim, watts, angle, color in heads:
        at = a + (b - a) * share - np.array((0, 0.11, 0))
        way = np.array(aim, float) - at
        way /= np.linalg.norm(way)
        turn, tilt = math.degrees(math.atan2(way[0], way[2])), math.degrees(math.acos(way[1]))
        room.tube([at, at + (0, 0.1, 0)], 0.006, black, sides=6)
        with room.at(tuple(at), turn):
            can = [(0.0005, -0.078), (0.032, -0.07), (0.04, -0.04), (0.046, 0.075)]
            turned(room, can, (0, 0, 0), black, tilt=tilt, sides=24)
            turned(room, [(0.046, 0.075), (0.03, 0.03)], (0, 0, 0), brass(room), tilt=tilt, sides=24)
            spot = 0.031 * math.cos(math.radians(tilt)), 0.031 * math.sin(math.radians(tilt))
            disc(room, 0.031, (0, *spot), lit(room, '#ffe6bd', 1.9), tilt=tilt, sides=24)
        room.spot(tuple(at + way * 0.09), aim, watts, angle, color, 0.04)


# --- the walls ------------------------------------------------------------------------------------------------------


def shelves(room):
    """Behind the counter, up to well over head height: records, and what else has collected there."""
    wide, deep, rise, wood = 1.92, 0.32, 0.36, walnut(room)
    levels = [0.09 + rise * i for i in range(7)]
    bays = [0.012 + 0.632 * i for i in range(4)]
    with beside(room, SHELVES, 0.12):
        room.box(wide, 0.09, deep - 0.05, (wide / 2, 0, deep / 2 - 0.02), room.paint('#1a100b', 0.8), detail=0.5)
        room.box(wide, levels[-1], 0.012, (wide / 2, 0.04, 0.008), walnut(room, 'y', 1), detail=0.7)
        for x in bays:
            room.box(0.024, levels[-1] - 0.05, deep, (x, 0.09, deep / 2), walnut(room, 'y'), detail=0.9)
        for y in levels:
            room.box(
                wide + 0.02,
                0.024,
                deep + 0.008,
                (wide / 2, y - 0.024 + 0.024 * (y == levels[0]), deep / 2),
                wood,
                detail=1.1,
            )
        for y in levels[3:]:
            room.box(wide - 0.05, 0.006, 0.012, (wide / 2, y - 0.031, deep - 0.03), lit(room, '#ffcf8c', 1.9), detail=2)
            room.panel_light(
                (wide / 2, y - 0.034, deep - 0.05), (wide / 2, y - 0.35, 0.12), 7, wide - 0.06, 0.03, '#ffc27c'
            ).visible_camera = False
        full = {
            (0, 0),
            (0, 1),
            (0, 2),
            (1, 0),
            (1, 1),
            (1, 2),
            (2, 0),
            (2, 1),
            (2, 2),
            (3, 0),
            (3, 2),
            (4, 1),
            (4, 2),
            (5, 0),
        }
        for level, bay in sorted(full):
            row_of_records(room, bays[bay] + 0.012, levels[level], 0.608, level * 3 + bay)
        with room.at((bays[1] + 0.316, levels[3], 0.17)):
            wireless(room)
        with room.at((bays[0] + 0.316, levels[4], 0.17)):
            for x, color, k in ((-0.19, TEAL, 0), (0.03, MUSTARD, 1)):
                box_of_singles(room, (x, 0, 0), color, k * 6 - 3)
            small_pot(room, (0.215, 0, 0.03), 0.045)
        with room.at((bays[1] + 0.316, levels[5], 0.17)):
            for i, (w, color) in enumerate(((0.4, WINE), (0.36, PETROL), (0.33, OCHRE))):
                room.box(
                    w,
                    0.075,
                    0.24,
                    (0.01 * (-1) ** i, i * 0.076, 0),
                    room.paint(color, 0.7),
                    turn=(-3, 2, 5)[i],
                    detail=1.1,
                )
                room.box(
                    0.05,
                    0.022,
                    0.002,
                    (0.01 * (-1) ** i, i * 0.076 + 0.026, 0.121),
                    room.paint(CREAM, 0.7),
                    turn=(-3, 2, 5)[i],
                    detail=1.3,
                )
        with room.at((bays[2] + 0.2, levels[5], 0.19)):
            hanging_plant(room)
        with room.at((bays[2] + 0.46, levels[5], 0.15)):
            for i in range(3):
                room.box(
                    0.2,
                    0.045,
                    0.2,
                    (0, i * 0.046, 0),
                    room.paint((CREAM, CORAL, TEAL)[i], 0.6),
                    turn=(4, -5, 1)[i],
                    detail=1.1,
                )
        with room.at((bays[2] + 0.02, levels[6], 0.17), 14):
            gramophone(room)
        with room.at((bays[0] + 0.36, levels[6], 0.17)):
            crate(room, 0.46, 0.27, 0.3, 7, turn=-4)


def row_of_records(room, x, y, wide, number, z=0.0):
    """A shelf filled from end to end, in a few runs that stand out more or less, and one record pulled half out."""
    dice, at = room.random, x
    while at < x + wide - 0.02:
        w = min(dice.uniform(0.1, 0.24), x + wide - at)
        w = w if x + wide - at - w > 0.05 else x + wide - at
        k = (number * 5 + int(at * 40)) % 12
        look = printed(room, ('run', k), lambda k=k: spines(k + 20, 120, 100), rough=0.55)
        high, out = 0.302 + dice.uniform(-0.006, 0.006), 0.137 + dice.uniform(-0.012, 0.006) + z
        cut(room.box(w - 0.002, high, 0.25, (at + w / 2, y, out), look, detail=1.1), out=(0.1,))
        at += w
    if number % 3 == 0:
        with room.at((x + wide * dice.uniform(0.3, 0.7), y + 0.001, 0.2 + z), 90):
            cover(room, number * 3 % 42, (0, 0, 0), detail=1)


def box_of_singles(room, at, color, turn):
    with room.at(at, turn):
        case = room.paint(color, 0.6)
        room.box(0.195, 0.15, 0.2, (0, 0, 0), case, detail=1.1)
        room.box(0.182, 0.045, 0.16, (0, 0.145, 0), printed(room, ('run', 2), lambda: spines(22, 120, 100)), detail=1)
        room.box(0.2, 0.05, 0.03, (0, 0.15, -0.088), case)
        room.box(0.07, 0.03, 0.002, (0, 0.07, 0.1), room.paint(CREAM, 0.7), detail=1.2)


def small_pot(room, at, r, color=CORAL):
    """A little pot with something spiky in it."""
    room.lathe(
        [(r * 0.75, 0), (r, r * 1.5), (r * 0.88, r * 1.5), (r * 0.8, r * 1.2), (0, r * 1.2)],
        at,
        room.paint(color, 0.6),
        sides=20,
    )
    x, y, z = at
    spikes = [((x, y + r * 1.2, z), i * 137.5, 88 - i * 5, r * 2.6, r * 0.5) for i in range(11)]
    leaves(room, spikes, room.mottled('#5d8a55', '#38603c', 20, 0.7, 0.5))


def hanging_plant(room):
    """Its shoots have grown over the edge of the shelf and down in front of it."""
    room.lathe(
        [(0.05, 0), (0.075, 0.1), (0.078, 0.11), (0.066, 0.11), (0.06, 0.09), (0, 0.09)],
        (0, 0, 0),
        room.mottled('#e9dcc0', '#cfbd98', 9, 0.6, 0.5),
        sides=24,
    )
    dice, which = room.random, []
    green = room.mottled('#4d8a4a', '#2c5f36', 20, 0.7, 0.5)
    for i, down in enumerate((0.55, 0.3, 0.72, 0.42, 0.2)):
        out = -0.12 + 0.06 * i
        shoot = curve(
            [
                (out * 0.3, 0.1, 0.02),
                (out * 0.8, 0.14, 0.1),
                (out, 0.03, 0.165),
                (out * 1.15, -down * 0.5, 0.17),
                (out * 1.05, -down, 0.165),
            ],
            6,
        )
        room.tube(shoot, 0.0025, room.paint('#3c6b38', 0.7), sides=4)
        which += [(p, dice.uniform(-90, 90), dice.uniform(-30, 25), 0.052, 0.042) for p in shoot[3:]]
        which += [(p, dice.uniform(-90, 90), dice.uniform(-50, 10), 0.045, 0.036) for p in shoot[8::2]]
    leaves(room, which, green, detail=0.8)


def wireless(room):
    """An old set with a round dial."""
    room.box(0.44, 0.25, 0.19, (0, 0, 0), walnut(room), bevel=0.012, detail=1.4)
    room.box(
        0.2,
        0.19,
        0.004,
        (-0.1, 0.03, 0.095),
        room.mottled('#c9b183', '#9c8456', 60, 0.8, 0.95),
        detail=1.4,
    )
    for i in range(6):
        room.box(0.004, 0.19, 0.006, (-0.18 + i * 0.032, 0.03, 0.097), walnut(room, 'y', 1), detail=1.2)
    rim = [(0.052, 0), (0.052, 0.006), (0.044, 0.006)]
    turned(room, rim, (0.11, 0.155, 0.093), brass(room), tilt=90, sides=32, detail=1.6)
    disc(room, 0.046, (0.11, 0.155, 0.0995), lit(room, '#ffb55e', 1.1), tilt=90, sides=28, detail=1.6)
    room.box(0.002, 0.04, 0.001, (0.11, 0.155, 0.1003), INK, roll=-38, detail=1.6)
    for x in (0.07, 0.15):
        room.cylinder(
            0.017, 0.02, (x, 0.06, 0.094), room.paint('#2a1a12', 0.35), top=0.014, tilt=90, sides=18, detail=1.4
        )


def gramophone(room):
    """The oldest thing in the shop, up where nobody can sell it."""
    gold = room.mottled('#e3b055', '#b87f2c', 5, 0.7, 0.3, coat=0.6)
    room.box(0.33, 0.13, 0.33, (0, 0, 0), walnut(room), bevel=0.01, detail=1.2)
    room.box(0.36, 0.022, 0.36, (0, 0, 0), walnut(room, 'x', 1), bevel=0.006)
    record(room, (0, 0.142, 0), paper(room, 1), r=0.13)
    room.cylinder(0.12, 0.012, (0, 0.13, 0), room.paint('#2a4a3a', 0.9), sides=32)
    neck = [(-0.02, 0.16, -0.02), (0.03, 0.2, -0.1), (0.02, 0.27, -0.15), (0, 0.33, -0.13)]
    room.tube(neck, 0.012, gold, bend=0.05, sides=10)
    bell = [(0.014, 0), (0.022, 0.08), (0.042, 0.17), (0.085, 0.25), (0.15, 0.31), (0.215, 0.345), (0.222, 0.35)]
    with room.at((0, 0.32, -0.13)):
        turned(room, bell, (0, 0, 0), gold, tilt=62, sides=36, detail=1.1)
        turned(room, [(r - 0.003, y) for r, y in bell[::-1]], (0, 0, 0), gold, tilt=62, sides=36, detail=1.1)
        room.ring(
            0.222,
            0.004,
            (0, 0.35 * math.cos(math.radians(62)), 0.35 * math.sin(math.radians(62))),
            gold,
            tilt=62,
            sides=36,
            thick=6,
        )
    room.tube([(0.165, 0.07, 0.05), (0.22, 0.07, 0.05), (0.22, 0.0, 0.05), (0.25, 0.0, 0.05)], 0.005, gold, sides=6)


def crate(room, w, h, d, records, turn=0):
    """A slatted box, with some records in it."""
    pale = room.wood('#b98d59', '#7d5730', along='x', rough=0.7)
    with room.at((0, 0, 0), turn):
        room.box(w - 0.02, 0.012, d - 0.02, (0, 0.004, 0), pale)
        for side in (-1, 1):
            for i in range(3):
                room.box(w, h * 0.27, 0.011, (0, h * (0.02 + 0.345 * i), side * (d / 2 - 0.0055)), pale)
                room.box(
                    0.011,
                    h * 0.27,
                    d - 0.024,
                    (side * (w / 2 - 0.0055), h * (0.02 + 0.345 * i), 0),
                    room.wood('#b98d59', '#7d5730', along='z', rough=0.7),
                )
            for x in (-1, 1):
                post = room.box(0.022, h, 0.018, (x * (w / 2 - 0.022), 0, side * (d / 2 - 0.02)), pale)
                cut(post, up=[h * share for share in (0.29, 0.365, 0.635, 0.71)])
        for i in range(records):
            with room.at((-w / 2 + 0.05 + (w - 0.12) * i / max(records - 1, 1), 0.017, 0), 90):
                cover(room, room.random.randrange(42), (0, 0, 0), tilt=6 + room.random.uniform(-2, 3), detail=0.8)


def framed(room, number, w, h, at, word=None, color=INK):
    """A poster behind a thin frame. `at` is the middle of its lower edge, on the wall."""
    x, y = at
    look = printed(room, ('poster', number), lambda: poster(number), rough=0.35)
    room.sheet(w, h, (x, y, 0.014), look, detail=1.2)
    edge = room.paint(color, 0.4)
    for side in (-1, 1):
        room.box(0.018, h + 0.036, 0.022, (x + side * (w / 2 + 0.009), y - 0.018, 0.011), edge)
        room.box(w, 0.018, 0.022, (x, y - 0.018 if side < 0 else y + h, 0.011), edge)
    if word:
        ground = SETS[(number * 4 + number // len(DESIGNS)) % len(SETS)]
        room.letters(word, w * 0.105, (x, y + h * 0.075, 0.0146), ground[2], depth=0, detail=1.3)


def framed_record(room, at, metal, middle):
    """A record of plated metal in a deep frame, with a small plate under it. `at` is the middle of its lower edge."""
    x, y = at
    room.box(0.42, 0.42, 0.012, (x, y, 0.006), room.paint('#241318', 0.8), detail=0.9)
    for side in (-1, 1):
        room.box(0.02, 0.456, 0.034, (x + side * 0.22, y - 0.018, 0.017), walnut(room, 'y'))
        room.box(0.42, 0.018, 0.034, (x, y + 0.201 + side * 0.219, 0.017), walnut(room))
    room.cylinder(0.15, 0.004, (x, y + 0.235, 0.012), vinyl(room, metal, 0.35), tilt=90, sides=48, detail=1.2)
    disc(room, 0.05, (x, y + 0.235, 0.0165), room.paint(middle, 0.6), tilt=90, sides=32)
    disc(room, 0.006, (x, y + 0.235, 0.017), room.paint(INK, 0.8), tilt=90, sides=12)
    room.box(0.1, 0.028, 0.003, (x, y + 0.03, 0.013), brass(room))


def right_wall(room):
    with beside(room, RIGHT, 2.3):
        bins(room, 5, 25, ('Loud', 'Louder', 'Sunday', 'Maybe', 'Odd ones'))
    with beside(room, RIGHT):
        framed(room, 6, 0.6, 0.84, (2.72, 1.42), 'All night')
        framed(room, 16, 0.6, 0.84, (3.5, 1.42), 'Side B')
        framed(room, 53, 0.42, 0.588, (4.22, 1.55), 'Tonight')
        framed(room, 11, 0.5, 0.7, (1.0, 1.55), 'Encore')
        framed_record(room, (1.86, 1.95), '#d8a23c', CREAM)
        framed_record(room, (1.86, 1.42), '#c9c5bb', CORAL)


def left_wall(room):
    """A sideboard with a small player on it, and a big print over that."""
    with beside(room, LEFT):
        with room.at((3.25, 0, 0)):
            ledges(room, 4, 20)
        framed(room, 89, 0.78, 1.09, (1.85, 1.3), 'Turn it over')
        with room.at((1.85, 0, 0.235)):
            sideboard(room)


def sideboard(room):
    w, h, d, wood = 1.3, 0.66, 0.42, walnut(room)
    for x in (-0.55, 0.55):
        for z in (-0.14, 0.14):
            room.cylinder(0.012, 0.15, (x, 0, z), walnut(room, 'y'), top=0.02, sides=12)
    room.box(w, h - 0.15, d, (0, 0.15, 0), wood, bevel=0.006)
    for y in (0.156, 0.63):
        room.box(w - 0.012, 0.024, 0.006, (0, y, d / 2 + 0.003), wood)
    for x in (-0.631, -0.21, 0.21, 0.631):
        room.box(0.026, 0.45, 0.006, (x, 0.18, d / 2 + 0.003), walnut(room, 'y'))
    for i in range(3):
        x = (i - 1) * 0.42
        room.box(
            0.41,
            h - 0.2,
            0.014,
            (x, 0.175, d / 2 + 0.005),
            room.wood('#a06a3e', '#5b3820', along='x', scale=1 + i * 0.13),
            detail=1.1,
        )
        room.ball(0.013, (x + 0.16, 0.42, d / 2 + 0.02), brass(room), sides=14)
    with room.at((-0.2, h, 0), 6):
        room.box(0.4, 0.11, 0.32, (0, 0, 0), room.paint(CORAL, 0.5), bevel=0.012, detail=1.3)
        room.box(0.39, 0.004, 0.31, (0, 0.109, 0), room.paint(CREAM, 0.5), detail=1.3)
        record(room, (-0.04, 0.116, 0), paper(room, 2), r=0.13, detail=1.6)
        room.box(0.4, 0.05, 0.32, (0, 0.0, -0.17), room.paint(CORAL, 0.5), tilt=-78, bevel=0.01)
        room.tube(
            [(0.15, 0.128, -0.1), (0.15, 0.128, 0.04), (0.11, 0.124, 0.08)], 0.004, room.metal('#d5d3cc', 0.25), sides=6
        )
    for i, number in enumerate((8, 21, 33)):
        with room.at((0.35 + 0.008 * i, h + 0.0045 * i, 0), 8 - 9 * i):
            cover(room, number, (0, 0, 0.155), tilt=-90, detail=1.1)


def front_wall(room):
    """Behind the visitor: the door, with the wet street in its glass, and what stands about beside a shop door."""
    paint, dark = room.paint('#1c5c5f', 0.4), room.paint('#143c40', 0.5)
    with beside(room, FRONT, DOOR[0] + DOOR[2] / 2):
        for side in (-1, 1):
            room.box(0.08, 2.14, 0.035, (side * 0.49, 0, 0.0175), paint, bevel=0.007)
        room.box(1.1, 0.1, 0.045, (0, 2.1, 0.0225), paint, bevel=0.007)
        lining(room, DOOR[2], DOOR[3], 0.031, paint)
        room.box(0.9, 0.009, 0.09, (0, 0, -0.03), brass(room))
        room.wall((-0.45, -0.03), (0.45, -0.03), 2.1, paint, holes=[(0.17, 0.98, 0.56, 0.94)], thick=0.045)
        with room.at((0, 0, -0.031)):
            lining(room, 0.56, 0.94, 0.044, paint, 0.98)
            room.box(0.536, 0.012, 0.044, (0, 0.98, -0.022), paint)
        for side in (-1, 1):
            room.box(0.025, 0.56, 0.012, (side * 0.28, 0.2, -0.024), dark)
            room.box(0.56, 0.025, 0.012, (0, 0.4675 + side * 0.2675, -0.024), dark)
        room.box(0.02, 0.94, 0.03, (0, 0.98, -0.055), paint)
        room.box(0.56, 0.02, 0.03, (0, 1.44, -0.055), paint)
        wet = room.nodes('door', far_lights, color='#000000')
        # Wide enough for whoever looks out at a slant.
        cut(room.sheet(3.6, 2.6, (0, 0.2, -0.3), wet, detail=0.7), np.arange(-1.35, 1.4, 0.45), (0.65, 1.3, 1.95))
        turned(room, [(0.013, 0), (0.013, 0.05), (0.004, 0.05)], (-0.37, 1.03, -0.03), brass(room), tilt=90, sides=14)
        room.tube([(-0.37, 1.03, 0.02), (-0.27, 1.03, 0.02)], 0.009, brass(room), sides=8)
        room.box(0.045, 0.2, 0.006, (-0.37, 0.94, -0.027), brass(room))
        room.box(0.6, 0.14, 0.004, (0, 0.03, -0.028), brass(room))
        with room.at((0.0, 1.5, -0.03)):
            room.tube([(-0.1, 0.08, 0.004), (0, 0.17, 0.004), (0.1, 0.08, 0.004)], 0.0015, INK, sides=4)
            room.box(0.26, 0.1, 0.006, (0, -0.01, 0.006), room.paint(CREAM, 0.6))
            room.letters('Closed', 0.036, (0, 0.024, 0.0094), BURGUNDY, depth=0, detail=1.4)
        with room.at((0.3, 2.13, 0.06)):
            room.tube([(0, 0, -0.03), (0, 0.03, 0.0), (0, 0.0, 0.05)], 0.003, brass(room), bend=0.03, sides=6)
            room.lathe(
                [(0.026, 0), (0.022, 0.012), (0.014, 0.032), (0, 0.036)], (0, -0.034, 0.05), brass(room), sides=18
            )
        room.box(0.85, 0.012, 0.5, (0, 0, 0.36), room.mottled('#4a3524', '#2a1c12', 90, 0.8, 1), detail=0.7)
    with beside(room, FRONT):
        noticeboard(room, (2.2, 1.25))
        radiator(room, (2.2, 0.12), 1.0)
        framed(room, 27, 0.5, 0.7, (0.9, 1.5), 'Again')
        framed(room, 38, 0.42, 0.588, (6.35, 1.5), 'Softly')
        for x in (5.55, 5.7, 5.85):
            turned(room, [(0.014, 0), (0.014, 0.008), (0.004, 0.008)], (x, 1.72, 0.016), brass(room), tilt=90, sides=14)
            room.tube([(x, 1.72, 0.016), (x, 1.7, 0.06), (x, 1.74, 0.075)], 0.005, brass(room), bend=0.02, sides=6)
        room.box(0.42, 0.075, 0.016, (5.7, 1.685, 0.008), walnut(room))
        umbrellas(room, (5.62, 0.24))
        room.box(0.075, 0.12, 0.012, (3.98, 1.2, 0.006), room.paint(CREAM, 0.4))
        room.box(0.022, 0.035, 0.01, (3.98, 1.245, 0.014), room.paint(CREAM, 0.4))


def far_lights(n):
    """What is left of a street through a wet pane: round lights on blue."""
    look = n.add('ShaderNodeTexImage', image=image('far', street()[180:560, 572:1188], light=True), extension='EXTEND')
    n.link(n.where('Generated'), look, 'Vector')
    n.link(look.outputs['Color'], n.shader, 'Emission Color')
    n.shader.inputs['Emission Strength'].default_value = 1


def noticeboard(room, at):
    x, y = at
    dice = room.random
    room.box(1.1, 0.75, 0.014, (x, y, 0.007), room.mottled('#b98a55', '#8d6233', 45, 0.9, 1), detail=0.8)
    for side in (-1, 1):
        room.box(0.03, 0.81, 0.026, (x + side * 0.565, y - 0.03, 0.013), walnut(room, 'y'))
        room.box(1.1, 0.03, 0.026, (x, y - 0.03 if side < 0 else y + 0.75, 0.013), walnut(room))
    papers = [CREAM, '#e8c9a0', ROSE, SKY, MUSTARD, '#f4efe2']
    for i in range(14):
        w, h = dice.uniform(0.1, 0.17), dice.uniform(0.1, 0.2)
        u, v = (
            x - 0.42 + 0.14 * (i % 7) + dice.uniform(-0.02, 0.02),
            y + 0.08 + 0.33 * (i // 7) + dice.uniform(-0.03, 0.04),
        )
        room.box(
            w,
            h,
            0.0015,
            (u, v, 0.0155 + 0.0012 * i),
            room.paint(papers[i % 6], 0.8),
            roll=dice.uniform(-7, 7),
            detail=1,
        )
        room.ball(0.006, (u, v + h * 0.88, 0.02 + 0.0012 * i), room.paint((CORAL, TEAL, INK)[i % 3], 0.3), sides=10)


def radiator(room, at, wide):
    x, y = at
    iron = room.paint('#e4d9c2', 0.4)
    count = round(wide / 0.062)
    for i in range(count):
        u = x + (i - (count - 1) / 2) * 0.062
        room.box(0.048, 0.62, 0.11, (u, y, 0.09), iron, bevel=0.018, detail=0.6)
    for v in (0.06, 0.54):
        room.tube(
            [(x - wide / 2 + 0.03, y + v, 0.09), (x + wide / 2 - 0.03, y + v, 0.09)], 0.02, iron, sides=10, detail=0.6
        )
    room.tube(
        [(x + wide / 2 - 0.03, y + 0.06, 0.09), (x + wide / 2 + 0.06, y + 0.06, 0.09), (x + wide / 2 + 0.06, 0, 0.09)],
        0.009,
        iron,
        bend=0.03,
        sides=8,
    )


def umbrellas(room, at):
    x, z = at
    with room.at((x, 0, z)):
        room.lathe(
            [(0.1, 0), (0.115, 0.01), (0.12, 0.42), (0.125, 0.44), (0.112, 0.44), (0.108, 0.03), (0, 0.03)],
            (0, 0, 0),
            brass(room),
            sides=28,
        )
        for turn, lean, color in ((30, 7, CORAL), (200, 9, PETROL)):
            with room.at((0, 0.04, 0), turn):
                cloth = [
                    (0.004, 0),
                    (0.022, 0.12),
                    (0.034, 0.32),
                    (0.03, 0.55),
                    (0.012, 0.66),
                    (0.006, 0.68),
                    (0, 0.68),
                ]
                room.lathe(cloth, (0, 0, -0.04), room.paint(color, 0.7), tilt=lean, sides=10, smooth=20)
                with room.at((0, 0.67, 0.67 * math.sin(math.radians(lean)) - 0.04)):
                    room.tube(
                        [(0, 0, 0), (0, 0.12, 0.012), (0, 0.16, 0.03), (0, 0.14, 0.065), (0, 0.1, 0.07)],
                        0.009,
                        walnut(room, 'y'),
                        bend=0.03,
                        sides=8,
                    )


# --- small things ---------------------------------------------------------------------------------------------------


def small_things(room):
    """What people leave about: on the counter, on the sill, on the floor."""
    with on_counter(room, (2.62, -0.8), -5):
        till(room)
    with on_counter(room, (2.32, -0.66), 0):
        room.cylinder(
            0.036, 0.085, (0, 0, 0), room.mottled(TEAL, PETROL, 20, 0.6, 0.3, coat=0.6), top=0.04, sides=24, detail=1.3
        )
        disc(room, 0.036, (0, 0.078, 0), room.paint('#2b160a', 0.15), sides=20)
        room.tube(
            [(0.036, 0.065, 0), (0.062, 0.06, 0), (0.06, 0.03, 0), (0.036, 0.022, 0)],
            0.005,
            room.mottled(TEAL, PETROL, 20, 0.6, 0.3, coat=0.6),
            bend=0.015,
            sides=8,
        )
    with on_counter(room, (3.15, -0.72), -8):
        for y, high, turn in ((0, 0.02, 0), (0.02, 0.005, 13)):
            room.box(0.26, high, 0.33, (0, y, 0), room.paint('#b68a5a', 0.9), turn=turn, detail=2)
        room.lathe(
            [(0.036, 0), (0.036, 0.006), (0.03, 0.012), (0.012, 0.034), (0.004, 0.038), (0.004, 0.046), (0, 0.046)],
            (-0.25, 0, 0.1),
            brass(room),
            sides=24,
        )
    with on_counter(room, (2.95, -0.9), 0):
        mug = [(0.033, 0), (0.035, 0.004), (0.035, 0.095), (0.029, 0.095), (0.029, 0.008), (0, 0.008)]
        room.lathe(mug, (0, 0, 0), room.paint(CORAL, 0.4), sides=20, detail=1.5)
        for i in range(6):
            a = i * 1.1
            room.cylinder(
                0.0035,
                0.15,
                (0.014 * math.cos(a), 0.01, 0.014 * math.sin(a)),
                room.paint((MUSTARD, INK, TEAL)[i % 3], 0.5),
                turn=i * 63,
                tilt=9,
                sides=6,
                detail=2.5,
            )
    # The sleeve of what is on the deck, on a little stand beside it.
    with on_counter(room, (2.0, -1.86), -80):
        cover(room, 14, (0, 0.012, 0.02), tilt=-14, detail=1.8)
        room.box(0.24, 0.014, 0.05, (0, 0, 0.02), walnut(room))
        for x in (-0.08, 0.08):
            room.box(0.014, 0.25, 0.01, (x, 0.01, -0.012), walnut(room, 'y'), tilt=-14)
    black = room.paint(INK, 0.5)
    (a, b), (c, d) = DECK[0], AMP[0]
    room.tube(
        [
            (a + 0.16, TOP + 0.03, b + 0.1),
            (a + 0.24, TOP + 0.006, b + 0.2),
            (c + 0.18, TOP + 0.006, d - 0.12),
            (c + 0.13, TOP + 0.05, d - 0.1),
        ],
        0.004,
        black,
        bend=0.06,
        sides=6,
    )
    room.tube(
        [
            (1.94, TOP + 0.14, -1.96),
            (2.02, TOP + 0.006, -1.98),
            (2.12, TOP + 0.006, -1.6),
            (2.1, TOP + 0.006, -1.1),
            (c + 0.1, TOP + 0.03, d - 0.14),
        ],
        0.003,
        black,
        bend=0.08,
        sides=6,
    )
    with room.at((0, WINDOW[1], SILL - 0.08)):
        small_pot(room, (-1.3, 0, 0), 0.05)
        small_pot(room, (-1.08, 0, -0.03), 0.04, MUSTARD)
        with room.at((1.24, 0, -0.02), 12):
            for i in range(5):
                room.box(
                    0.19 - 0.004 * i,
                    0.006,
                    0.19,
                    (0.004 * (-1) ** i, 0.0062 * i, 0),
                    room.paint((CREAM, CORAL, PETROL, MUSTARD, ROSE)[i], 0.6),
                    turn=i * 5 - 9,
                )
        room.lathe(
            [(0.028, 0), (0.032, 0.05), (0.03, 0.055), (0.027, 0.055), (0.027, 0.02), (0, 0.02)],
            (0.98, 0, 0),
            brass(room),
            sides=18,
        )
        room.cylinder(0.021, 0.05, (0.98, 0.021, 0), room.paint('#f3e7cd', 0.5), sides=16)
    clock(room)
    with room.at((2.72, 0, -0.1), 20):
        stool(room)
    with room.at((3.12, 0, 2.62), -80):
        crate(room, 0.46, 0.27, 0.34, 11)
    with room.at((-3.14, 0, 2.66), 84):
        crate(room, 0.46, 0.27, 0.34, 9)
        with room.at((0.01, 0.272, 0), 6):
            crate(room, 0.46, 0.27, 0.34, 0)
            small_pot(room, (-0.07, 0.018, 0.0), 0.13, MUSTARD)


def till(room):
    """The money goes in here, with a bell."""
    body, key = room.paint('#8f2d38', 0.4, coat=0.5), room.paint(CREAM, 0.4)
    side = [(0, -0.17), (0, 0.17), (0.09, 0.17), (0.2, 0.02), (0.3, -0.02), (0.3, -0.17)]
    skin(room, [[(x, y, z) for y, z in side] for x in (-0.17, 0.17)], body, bevel=0.008, detail=1.1)
    room.box(0.35, 0.075, 0.35, (0, 0, 0), walnut(room), bevel=0.007)
    room.box(0.05, 0.012, 0.01, (0, 0.035, 0.178), brass(room))
    room.box(0.26, 0.06, 0.012, (0, 0.225, -0.012), room.paint(INK, 0.4), tilt=-20)
    lean = math.degrees(math.atan2(0.15, 0.11))
    for row in range(4):
        for i in range(6):
            t = 0.16 + 0.22 * row
            room.cylinder(
                0.0115,
                0.013,
                ((i - 2.5) * 0.045, 0.09 + 0.11 * t, 0.17 - 0.15 * t),
                key if (row + i) % 5 else room.paint(CORAL, 0.4),
                tilt=90 - lean + 18,
                sides=10,
                detail=1.2,
            )


def clock(room):
    with beside(room, STREET, 3.93, 2.36):
        case = [(0.15, 0), (0.15, 0.029), (0.144, 0.035), (0.132, 0.035), (0.132, 0.026)]
        turned(room, case, (0, 0, 0), walnut(room), tilt=90, detail=1.3)
        disc(room, 0.133, (0, 0, 0.027), room.paint(CREAM, 0.6), tilt=90, sides=40, detail=1.4)
        black = room.paint(INK, 0.5)
        for i in range(12):
            a = math.radians(30 * i)
            long = 0.024 if i % 3 == 0 else 0.013
            room.box(
                0.006,
                long,
                0.0015,
                ((0.122 - long) * math.sin(a), (0.122 - long) * math.cos(a), 0.0275),
                black,
                roll=-30 * i,
                detail=1.5,
            )
        # Twenty-two minutes past seven.
        for turn, long, wide in ((-221, 0.07, 0.008), (-132, 0.1, 0.006)):
            room.box(wide, long, 0.0015, (0, 0, 0.0295), black, roll=turn, detail=1.5)
        with room.moving((0, 0, 0.033), spin=(0, 0, -2 * math.pi / 60)):
            room.box(0.0025, 0.13, 0.001, (0, -0.025, 0), room.paint(CORAL, 0.5), detail=1.6)
            room.cylinder(0.006, 0.003, (0, 0, -0.001), room.paint(CORAL, 0.5), tilt=90, sides=12, detail=1.6)


def stool(room):
    room.cylinder(0.165, 0.035, (0, 0.6, 0), walnut(room), sides=36, bevel=0.008)
    for turn in (0, 90, 180, 270):
        with room.at((0, 0, 0), turn + 45):
            room.tube([(0, 0.6, 0.1), (0, 0, 0.19)], 0.014, walnut(room, 'y'), sides=10)
    room.ring(0.158, 0.008, (0, 0.21, 0), brass(room), sides=32, thick=8)


def lighting(room):
    """One strong lamp on the host, from over the visitor's right shoulder, and small pools round the walls."""
    warm = '#ffd9a8'
    track(
        room,
        (-2.3, 3.06, -0.75),
        (-0.5, 3.06, -1.45),
        (
            (0.15, (-3.3, 1.75, -1.6), 60, 62, warm),
            (0.55, (-2.75, 1.9, -2.65), 70, 58, warm),
            (0.92, (-0.8, 0.8, -3.0), 45, 60, warm),
        ),
    )
    track(room, (0.9, 3.06, 2.45), (2.2, 3.06, 2.45), ((0.5, (0, 0.8, -0.1), 380, 40, '#ffd29a'),))
    track(
        room,
        (-1.9, 3.06, 1.25),
        (2.3, 3.06, 1.25),
        (
            (0.05, (-3.4, 1.35, 1.15), 130, 70, warm),
            (0.3, (-1.2, 1.1, 3.0), 120, 80, warm),
            (0.55, (1.9, 0.45, -0.75), 90, 46, warm),
            (0.72, (1.3, 1.4, 3.0), 120, 80, warm),
            (0.95, (3.45, 1.35, 1.1), 210, 92, warm),
        ),
    )
    with beside(room, SHELVES, 0.12):
        light = room.panel_light((0.96, 2.27, 0.27), (0.96, 2.9, 0.05), 16, 1.8, 0.05, '#ffbd74')
        light.visible_camera = False
        room.box(1.84, 0.012, 0.014, (0.96, 2.25, 0.29), lit(room, '#ffcf8c', 1.6), detail=1.5)
    dusk = room.panel_light((0, 1.7, SILL - 0.27), (0, 1.0, 0), 70, 2.9, 1.4, '#6d9bea')
    fill = room.panel_light((0, 3.0, 1.0), (0, 0.6, -1.4), 14, 2.5, 2.5, '#ffcf9d')
    # What the floor and the furniture throw back up, a little more of it than they do.
    bounce = room.panel_light((0, 1.9, 0.2), (0, 3, 0.2), 9, 5, 4, '#ffb877')
    dusk.visible_camera = fill.visible_camera = bounce.visible_camera = False


# --- build ----------------------------------------------------------------------------------------------------------


def build(room):
    room.inside = (-3.1, -2.4, 3.1, 2.7)
    # All of it is lower by the thickness of the rug, so that shoes stand on the rug and not in it.
    with room.at((0, -0.005, 0)):
        shell(room)
        outside(room)
        window(room)
        with room.at((-1.46, 0, SILL), 0):
            bins(
                room,
                8,
                3,
                ('Sunday', 'Rainy days', 'Loud', 'Slow dancing', 'Long drives', 'Quiet', 'After dark', 'New love'),
            )
        with beside(room, SLEEVES, 0.13):
            bins(room, 4, 11, ('Kitchen', 'Old friends', 'Far away', 'Try me'))
        with beside(room, SLEEVES, 0.16):
            ledges(room, 5, 0)
        left_wall(room)
        right_wall(room)
        front_wall(room)
        shelves(room)
        small_things(room)
        counter(room)
        turntable(room)
        amplifier(room)
        playing(room)
        headphones(room, (1.84, -1.96), -75)
        pendant(room, 1.92, -1.42, 1.98, 0.19, '#d6962a')
        loudspeaker(room, (-1.83, 0, -3.13), 14)
        loudspeaker(room, (1.83, 0, -3.13), -14)
        armchair(room)
        side_table(room, (-1.47, -1.2))
        left_behind(room)
        plant(room, (-2.42, -2.92), 1.5, 19, 0.35)
        neon(room)
        cord(room)
        string_lights(room)
        sconce(room, STREET, 0.27, 1.75)
        sconce(room, STREET, 3.93, 1.75)
        lighting(room)
        carpet(room)
