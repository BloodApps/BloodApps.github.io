"""Draws the logo: a drop made of four app tiles, in three reds on a dark ground. Writes the SVG files. Run it in this folder.
The favicon has wider gaps, so that the tiles stay apart at 16 px."""
import math
from pathlib import Path

NIGHT, BLOOD, ROSE, DEEP = "#1c1517", "#e8213f", "#ff7486", "#a50f2b"
X, TOP, ROUND, R, CROSS = 512, 70, 628, 306, 600  # middle, tip, centre and radius of the round part, centre of the gaps
CURVE = [(X, TOP), (X + 66, 250), (X + R, 392), (X + R, ROUND)]

mix = lambda a, b, t: tuple(p + (q - p) * t for p, q in zip(a, b))

def split(points, t):
    left, right = [points[0]], [points[-1]]
    while len(points) > 1:
        points = [mix(a, b, t) for a, b in zip(points, points[1:])]
        left.append(points[0])
        right.append(points[-1])
    return left, right[::-1]

def outline(u):
    """Point and inward normal on the right side. 0 to 1 is the curve, 1 to 2 the arc down to the bottom."""
    if u > 1:
        a = (u - 1) * math.pi / 2
        return (X + R * math.cos(a), ROUND + R * math.sin(a)), (-math.cos(a), -math.sin(a))
    point = split(CURVE, u)[0][-1]
    a, b, c, d = CURVE
    dx, dy = (3 * ((1 - u) ** 2 * (b[i] - a[i]) + 2 * u * (1 - u) * (c[i] - b[i]) + u * u * (d[i] - c[i])) for i in (0, 1))
    length = math.hypot(dx, dy)
    return point, (-dy / length, dx / length)

def corner(slope, side, low, high, gap, r):
    """The rounded corner between the outline and a gap: point on the outline, point on the gap."""
    n = (side * math.sqrt(0.5), -side * slope * math.sqrt(0.5))
    def miss(u):
        (x, y), (nx, ny) = outline(u)
        return (x + r * nx - X) * n[0] + (y + r * ny - CROSS) * n[1] - gap / 2 - r
    grows = miss(high) > miss(low)
    for _ in range(60):
        middle = (low + high) / 2
        if (miss(middle) > 0) == grows: high = middle
        else: low = middle
    (x, y), (nx, ny) = outline(low)
    return low, (x, y), (x + r * (nx - n[0]), y + r * (ny - n[1]))

def tiles(gap, r):
    p = lambda q, flip=False: f"{2 * X - q[0] if flip else q[0]:.1f} {q[1]:.1f}".replace(".0", "")
    arc = lambda q, flip=False: f"A{r} {r} 0 0 {0 if flip else 1} {p(q, flip)}"
    near, far = gap * math.sqrt(0.5) + r * (math.sqrt(2) - math.sqrt(0.5)), r * math.sqrt(0.5)
    # Above and below the upper gap, above and below the lower gap
    u1, a1, b1 = corner(-1, -1, 0.05, 1, gap, r)
    u2, a2, b2 = corner(-1, 1, 0.05, 1, gap, r)
    u3, a3, b3 = corner(1, 1, 1, 1.95, gap, r)
    u4, a4, b4 = corner(1, -1, 1, 1.95, gap, r)
    _, c1, c2, _ = split(CURVE, u1)[0]
    top = f"M{p(CURVE[0])}C{p(c1)} {p(c2)} {p(a1)}{arc(b1)}L{p((X + far, CROSS - near))}{arc((X - far, CROSS - near))}L{p(b1, True)}{arc(a1, True).replace(' 0 0 0 ', ' 0 0 1 ')}C{p(c2, True)} {p(c1, True)} {p(CURVE[0])}Z"
    _, d1, d2, d3 = split(CURVE, u2)[1]
    side = lambda f: f"M{p(a2, f)}C{p(d1, f)} {p(d2, f)} {p(d3, f)}A{R} {R} 0 0 {0 if f else 1} {p(a3, f)}{arc(b3, f)}L{p((X + near, CROSS + far), f)}{arc((X + near, CROSS - far), f)}L{p(b2, f)}{arc(a2, f)}Z"
    bottom = f"M{p(a4)}A{R} {R} 0 0 1 {p(a4, True)}{arc(b4, True).replace(' 0 0 0 ', ' 0 0 1 ')}L{p((X - far, CROSS + near))}{arc((X + far, CROSS + near))}L{p(b4)}{arc(a4)}Z"
    return f'<path fill="{BLOOD}" d="{top}"/><path fill="{ROSE}" d="{side(False)}{side(True)}"/><path fill="{DEEP}" d="{bottom}"/>'

def write(name, box, content):
    Path(name).write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}">{content}</svg>\n')

normal = tiles(36, 34)
write("logo.svg", "0 0 1024 1024", f'<path fill="{NIGHT}" d="M0 0H1024V1024H0Z"/>{normal}')
write("mark.svg", "80 70 864 864", normal)
write("../site/favicon.svg", "0 0 1024 1024", f'<rect width="1024" height="1024" rx="210" fill="{NIGHT}"/>{tiles(64, 26)}')
