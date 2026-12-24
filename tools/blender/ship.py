"""The ship that carries the visitor through the page.

Seen from above it is a pair of angle brackets with a hull between them. The
hull opens along the same seams the About section talks about: cockpit,
signal bus, reactor, data core.

    blender -b --factory-startup --python tools/blender/ship.py -- --out DIR [--shots DIR]
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403

ap = argparse.ArgumentParser()
ap.add_argument("--out")
ap.add_argument("--shots")
ap.add_argument("--views", default="hero,top,rear,open,inside")
ap.add_argument("--samples", type=int, default=64)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])

wipe()
rng = np.random.default_rng(11)
B = Build()

CYAN, PINK, VIOLET, MINT = (0.0, 0.78, 1.0), (1.0, 0.05, 0.58), (0.26, 0.10, 0.92), (0.11, 0.82, 0.66)
MATS = {
    "hull": mat("hull", (0.62, 0.66, 0.76), 0.36, 0.0, 0.5),
    "dark": mat("dark", (0.030, 0.036, 0.062), 0.42, 0.55),
    "accent": mat("accent", (0.86, 0.015, 0.30), 0.35, 0.0, 0.8),
    "metal": mat("metal", (0.50, 0.53, 0.62), 0.28, 1.0),
    "black": mat("black", (0.008, 0.009, 0.014), 0.55, 0.2),
    "glass": mat("glass", (0.004, 0.012, 0.03), 0.03, 0.1, 1.0),
    "glowA": mat("glowA", CYAN, 0.5, emit=CYAN, strength=14),
    "glowB": mat("glowB", PINK, 0.5, emit=PINK, strength=12),
    "glowC": mat("glowC", MINT, 0.5, emit=MINT, strength=10),
    "engine": mat("engine", CYAN, 0.5, emit=(0.35, 0.85, 1.0), strength=30),
    "reactor": mat("reactor", PINK, 0.5, emit=(1.0, 0.12, 0.62), strength=22),
    "decal": mat("decal", (0.02, 0.024, 0.05), 0.5),
}

# --- hull ------------------------------------------------------------------

PROFILE = round_polygon(
    [(0, 1), (0.46, 1), (1, 0.28), (1, -0.18), (0.62, -1), (0, -1), (-0.62, -1), (-1, -0.18), (-1, 0.28), (-0.46, 1)],
    0.10,
)
# y, half width, height above centre, depth below, centre
hull = Hull(PROFILE, [
    (4.90, 0.07, 0.05, 0.06, -0.17), (4.55, 0.20, 0.10, 0.13, -0.16), (3.90, 0.36, 0.19, 0.22, -0.12),
    (3.00, 0.51, 0.33, 0.33, -0.06), (2.20, 0.61, 0.45, 0.40, -0.02), (1.20, 0.70, 0.54, 0.46, 0.0),
    (0.00, 0.76, 0.58, 0.50, 0.0), (-1.50, 0.78, 0.58, 0.50, 0.0), (-2.70, 0.74, 0.54, 0.47, 0.0),
    (-3.60, 0.63, 0.46, 0.42, 0.0), (-4.10, 0.55, 0.40, 0.38, 0.0),
])
v1, v2, v3, v4 = (v_of(hull, p) for p in ((0.46, 1), (1, 0.28), (1, -0.18), (0.62, -1)))
NOSE, TAIL = 2.42, -2.78
CH = 0.016  # half width of the spine channel


def metric(S, v, u):
    _, tv, tu, _ = S.frame(np.array([[v, u]]))
    return np.linalg.norm(tv), np.linalg.norm(tu)


def fittings(node, S, c, t, mirror):
    """The small stuff that gives a hull its scale: vents, hatches, bolts."""
    sv, su = metric(S, (c[0] + c[1]) / 2, (c[2] + c[3]) / 2)
    w, h = (c[1] - c[0]) * sv, (c[3] - c[2]) * su
    if w < 0.2 or h < 0.22:
        return
    at = lambda a, b: (c[0] + (c[1] - c[0]) * a, c[2] + (c[3] - c[2]) * b)
    kind = rng.choice(["vent", "hatch", "seam", "bolts", "none"], p=[0.20, 0.20, 0.16, 0.16, 0.28])
    if kind == "vent":
        a, b0 = rng.uniform(0.35, 0.65), rng.uniform(0.2, 0.5)
        for k in range(rng.integers(3, 7)):
            q = np.array([[at(a, 0)[0], at(0, b0)[1] + k * 0.030 / su]])
            if q[0, 1] > at(0, 0.9)[1]:
                break
            p, tv, tu, n = (k_[0] for k_ in S.frame(q))
            B.add(node, "black", box_at(p + n * (t - 0.004), unit(tv), unit(np.cross(n, unit(tv))), n, min(0.13, w * 0.5), 0.013, 0.007), mirror=mirror)
    elif kind == "hatch":
        a, b = rng.uniform(0.3, 0.7), rng.uniform(0.25, 0.75)
        hw, hh = min(0.075, w * 0.25) / sv, min(0.10, h * 0.25) / su
        o = at(a, b)
        poly = [(o[0] - hw, o[1] - hh * 0.6), (o[0] - hw * 0.6, o[1] - hh), (o[0] + hw, o[1] - hh), (o[0] + hw, o[1] + hh * 0.6), (o[0] + hw * 0.6, o[1] + hh), (o[0] - hw, o[1] + hh)]
        B.add(node, rng.choice(["dark", "hull", "metal"], p=[0.5, 0.35, 0.15]), plate(S, poly, t + 0.009, -t + 0.004, 0.004, 0.006), rng.random(), mirror=mirror)
    elif kind == "seam":
        b = rng.uniform(0.3, 0.7)
        a0, a1 = at(0.10, b), at(0.90, b)
        d = 0.010 / su
        B.add(node, "black", plate(S, [(a0[0], a0[1] - d), (a1[0], a1[1] - d), (a1[0], a1[1] + d), (a0[0], a0[1] + d)], t + 0.0015, -t + 0.004, 0.001, 0.001), mirror=mirror)
    elif kind == "bolts":
        for a, b in ((0.16, 0.14), (0.84, 0.14), (0.84, 0.86), (0.16, 0.86)):
            p, tv, tu, n = (k_[0] for k_ in S.frame(np.array([at(a, b)])))
            B.add(node, "metal", box_at(p + n * (t - 0.004), unit(tv), unit(np.cross(n, unit(tv))), n, 0.022, 0.022, 0.009, 0.3), mirror=mirror)


def panels(node, S, v0, v1_, u0, u1, paint, mirror=None, big=0.95, small=0.27, stop=0.22, gap=0.014,
           thick=0.024, bays=0.10, chance=0.35, notch=0.12, detail=True):
    """Cover a region with plates. paint(v, u, rng) picks the material."""
    sv, su = metric(S, (v0 + v1_) / 2, (u0 + u1) / 2)
    for c in cells(v0, v1_, u0, u1, sv, su, rng, big, small, stop):
        w, h = (c[1] - c[0]) * sv, (c[3] - c[2]) * su
        if rng.random() < bays and w > 0.14 and h > 0.22:
            bay(B, node, S, c, rng, mirror)
            continue
        poly = cell_poly(c, sv, su, gap, rng, 0.07, chance, notch)
        if poly is None:
            continue
        t = thick * rng.choice([0.75, 1.0, 1.0, 1.25])
        B.add(node, paint((c[0] + c[1]) / 2, (c[2] + c[3]) / 2), plate(S, poly, t, bevel=0.0075, wear=0.014), rng.random(), mirror=mirror)
        if detail:
            fittings(node, S, c, t, mirror)


def stripe(u):
    return 0.52 < u < 0.92 or 1.02 < u < 1.12


def paint_top(v, u):
    if stripe(u):
        return "accent"
    return rng.choice(["hull", "dark"], p=[0.88, 0.12])


def paint_side(v, u):
    if stripe(u):
        return "accent"
    return rng.choice(["dark", "hull"], p=[0.72, 0.28])


def paint_low(v, u):
    return rng.choice(["hull", "dark"], p=[0.55, 0.45])


# under-skin
B.add("nose", "black", skin(hull, 0, 1, NOSE, 4.88, -0.03, None, 96, 26))
B.add("tail", "black", skin(hull, 0, 1, -4.08, TAIL, -0.03, None, 96, 12))
for node, a, b in (("top", -v2, v2), ("right", v2, v4), ("left", 1 - v4, 1 - v2), ("bottom", v4, 1 - v4)):
    B.add(node, "black", skin(hull, a, b, TAIL + 0.02, NOSE - 0.02, -0.03, -0.075, 34, 26))
    # what is on the inside, for when the shells come away: ribs, then pipework
    # and equipment racked between them
    for y in np.arange(TAIL + 0.3, NOSE - 0.1, 0.42):
        q = np.array([(a + (b - a) * t, y) for t in np.linspace(0.06, 0.94, 22)])
        p, _, _, n = hull.frame(q)
        B.add(node, "metal", tube(p - n * 0.085, 0.018, 6))
        for t in np.linspace(0.12, 0.88, 5 if b - a > 0.2 else 4):
            for half in (0.13, 0.29):
                if y + half > NOSE - 0.12 or rng.random() < 0.22:
                    continue
                o, tv, tu, m_ = (k[0] for k in hull.frame(np.array([[a + (b - a) * (t + rng.uniform(-0.03, 0.03)), y + half]])))
                kind = rng.choice(["dark", "hull", "metal", "accent"], p=[0.5, 0.24, 0.2, 0.06])
                sx, sy, h = rng.uniform(0.07, 0.13), rng.uniform(0.07, 0.17), rng.uniform(0.02, 0.07)
                B.add(node, kind, box_at(o - m_ * 0.076, unit(tu), unit(tv), -m_, sx, sy, h, 0.18), rng.random())
                if rng.random() < 0.34:
                    B.add(node, rng.choice(["glowA", "glowB", "glowC"], p=[0.5, 0.35, 0.15]),
                          box_at(o - m_ * (0.076 + h), unit(tu), unit(tv), -m_, sx * 0.6, 0.012, 0.004))
    for t, m_, r_ in ((0.24, "metal", 0.014), (0.29, "accent", 0.010), (0.50, "metal", 0.020), (0.72, "metal", 0.012), (0.76, "dark", 0.018)):
        ys = np.linspace(TAIL + 0.12, NOSE - 0.12, 30)
        p, _, _, n = hull.frame(np.column_stack([np.full(30, a + (b - a) * t), ys]))
        B.add(node, m_, tube(p - n * (0.104 + r_), r_, 6))

for u0, u1, tag in ((NOSE + 0.01, 3.35, "nose"), (3.35, 4.35, "nose"), (TAIL + 0.03, NOSE - 0.03, None), (-4.06, TAIL - 0.01, "tail")):
    long = tag is None
    r, l = ("right", "left") if long else (tag, tag)
    t = "top" if long else tag
    b = "bottom" if long else tag
    if tag != "nose":
        panels(t, hull, CH, v1 - 0.002, u0, u1, paint_top, t, 1.1, 0.20, 0.35)
    elif u0 > 3.3:
        pass
    panels(t, hull, v1 + 0.002, v2 - 0.006, u0, u1, paint_top, t, 1.9, 0.30, 0.42)
    panels(r, hull, v2 + 0.006, v3 - 0.002, u0, u1, paint_side, l, 0.8, 0.22, bays=0.26)
    panels(r, hull, v3 + 0.003, v4 - 0.003, u0, u1, paint_low, l, 1.6, 0.32, 0.35)
    panels(b, hull, v4 + 0.003, 0.5, u0, u1, lambda v, u: "dark", b, 1.0, 0.3, bays=0.16)

# nose cap
for a, b in ((-v1, v1), (v1 + 0.004, v2 - 0.004), (v2 + 0.004, v3 - 0.004), (v3 + 0.004, v4 - 0.004), (v4 + 0.004, 0.5)):
    m = None if a < 0 else "nose"
    B.add("nose", "dark" if a in (v2 + 0.004,) or a > v3 else "hull",
          plate(hull, [(a, 4.38), (b, 4.38), (b, 4.84), (a, 4.84)], 0.03), 0.5, mirror=m)

# light strips down both flanks, broken where the shells part
for u0, u1, node, other in ((2.52, 4.30, "nose", "nose"), (-2.6, 0.42, "top", "top"), (1.22, 2.3, "top", "top"), (-3.9, -2.9, "tail", "tail")):
    B.add(node, "glowA", plate(hull, [(v2 - 0.0035, u0), (v2 + 0.0035, u0), (v2 + 0.0035, u1), (v2 - 0.0035, u1)], 0.030, bevel=0.006, wear=0.002), mirror=other)

# spine: conduits in the channel along the back
for x in (-0.026, 0.026):
    ys = np.linspace(TAIL + 0.05, NOSE - 0.05, 40)
    p, _, _, n = hull.frame(np.column_stack([np.full(40, x / 4.0), ys]))
    B.add("top", "metal", tube(p + n * 0.012, 0.017, 7))
for y in np.arange(TAIL + 0.2, NOSE - 0.1, 0.36):
    p, tv, tu, n = (k[0] for k in hull.frame(np.array([[0.0, y]])))
    B.add("top", rng.choice(["dark", "metal"]), box_at(p - n * 0.02, unit(tv), unit(tu), n, 0.11, rng.uniform(0.06, 0.16), 0.065), rng.random())

# --- cockpit ---------------------------------------------------------------

CANOPY = round_polygon([(0, 1), (0.52, 0.94), (0.95, 0.42), (1, -0.1), (0.9, -0.6), (-0.9, -0.6), (-1, -0.1), (-0.95, 0.42), (-0.52, 0.94)], 0.16, 6)


def deck(y):
    a, b1, b2, c = hull.dims(np.array([y]))
    return float(c[0] + b1[0])


can = Hull(CANOPY, [
    (2.46, 0.20, 0.07, 0.12, deck(2.46) + 0.00), (2.62, 0.29, 0.17, 0.12, deck(2.62) + 0.00), (2.95, 0.335, 0.235, 0.12, deck(2.95)),
    (3.35, 0.30, 0.215, 0.12, deck(3.35)), (3.80, 0.215, 0.14, 0.10, deck(3.80)), (4.12, 0.12, 0.055, 0.06, deck(4.12)), (4.26, 0.05, 0.01, 0.03, deck(4.26)),
])
B.add("nose", "glass", skin(can, 0, 1, 2.48, 4.25, 0.0, None, 60, 30))
c1, c2 = v_of(can, (0.95, 0.42)), v_of(can, (0.52, 0.94))
for y, w in ((2.50, 0.07), (2.84, 0.035), (3.34, 0.035), (3.86, 0.035)):
    B.add("nose", "dark", plate(can, [(-0.27, y), (0.27, y), (0.27, y + w), (-0.27, y + w)], 0.014, 0.01, 0.005, 0.004, maxseg=0.06), 0.4)
for a in (c2, c1 + 0.02):
    B.add("nose", "dark", plate(can, [(a - 0.007, 2.52), (a + 0.007, 2.52), (a + 0.007, 4.16), (a - 0.007, 4.16)], 0.012, 0.01, 0.004, 0.003, maxseg=0.12), 0.4, mirror="nose")
# chin sensor
B.add("nose", "dark", moved(lathe([(0.10, 0), (0.12, 0.03), (0.12, 0.10), (0.07, 0.15)], 24), (0, 3.7, -0.36), rot("X", 180)))
B.add("nose", "glowB", moved(lathe([(0.045, 0), (0.045, 0.012), (0, 0.02)], 20), (0, 3.7, -0.505), rot("X", 180)))
for x in (0.30,):
    B.add("nose", "metal", tube([(x, 3.55, -0.24), (x, 4.35, -0.24), (x, 5.05, -0.24)], [0.028, 0.022, 0.014], 10), mirror="nose")
    B.add("nose", "black", tube([(x, 3.45, -0.24), (x, 4.0, -0.24)], 0.045, 10), mirror="nose")

# --- wings: the two brackets -----------------------------------------------

BLADE = round_polygon([(0, 0.5), (-0.30, 0.5), (-0.5, 0.08), (-0.5, -0.08), (-0.28, -0.5), (0.26, -0.5), (0.5, -0.06), (0.5, 0.05), (0.27, 0.5)], 0.02, 3)
front = Wing(BLADE, (0.52, 1.42, 0.02), (3.30, -0.72, -0.36), (1.42, 0.86), (0.26, 0.17))
back = Wing(BLADE, (0.56, -2.62, 0.04), (3.30, -1.62, -0.36), (0.86, 0.74), (0.25, 0.16))


def wing(S, node, other, lead):
    B.add(node, "black", skin(S, 0, 1, 0.0, 1.0, -0.018, None, 72, 10), mirror=other)
    t0, t1 = v_of(S, (0.27, 0.5)) - 1, v_of(S, (-0.30, 0.5))
    b0, b1 = v_of(S, (-0.28, -0.5)), v_of(S, (0.26, -0.5))
    le0, le1 = v_of(S, (0.5, 0.05)), v_of(S, (0.27, 0.5))
    te0, te1 = v_of(S, (-0.30, 0.5)), v_of(S, (-0.5, 0.08))

    def paint(v, u):
        if 0.60 < u < 0.74:
            return "accent"
        return rng.choice(["hull", "dark"], p=[0.84, 0.16])

    panels(node, S, t0 + 0.004, t1 - 0.004, 0.10, 0.92, paint, other, 0.95, 0.26, thick=0.026, bays=0.12)
    panels(node, S, b0 + 0.004, b1 - 0.004, 0.10, 0.92, lambda v, u: rng.choice(["dark", "hull"], p=[0.7, 0.3]), other, 1.1, 0.36, thick=0.024, bays=0.12)
    for (a, b, glow) in ((le0, le1, lead), (te0, te1, not lead)):
        us = np.linspace(0.10, 0.92, 6)
        for u0, u1 in zip(us[:-1], us[1:]):
            B.add(node, "hull" if glow else "dark", plate(S, [(a + 0.004, u0 + 0.004), (b - 0.004, u0 + 0.004), (b - 0.004, u1 - 0.004), (a + 0.004, u1 - 0.004)], 0.02), rng.random(), mirror=other)
    # the lit edge that draws the bracket
    e = v_of(S, (0.5, -0.0)) if lead else v_of(S, (-0.5, 0.0))
    B.add(node, "glowA", plate(S, [(e - 0.010, 0.10), (e + 0.010, 0.10), (e + 0.010, 0.93), (e - 0.010, 0.93)], 0.022, bevel=0.006, wear=0.002), mirror=other)


wing(front, "right", "left", True)
wing(back, "right", "left", False)
# root fairings
for y, ln in ((1.42, 1.62), (-2.62, 1.02)):
    e = ln / 2
    pod = round_polygon([(-0.12, -e - 0.30), (0.04, -e - 0.22), (0.135, -e + 0.14), (0.135, e - 0.14), (0.04, e + 0.26), (-0.12, e + 0.36)], 0.05, 3)
    B.add("right", "dark", moved(slab(pod, -0.165, 0.165, 0.06, 3), (0.70, y, 0.03)), 0.3, mirror="left")
    B.add("right", "hull", moved(slab(pod * [0.62, 0.80], 0, 0.028, 0.01, 2, False), (0.69, y, 0.185)), 0.6, mirror="left")
    for k in range(4):
        B.add("right", "black", box_at(np.array([0.70, y - ln * 0.24 + ln * 0.16 * k, 0.208]), np.array([1, 0, 0]), np.array([0, 1, 0]), np.array([0, 0, 1]), 0.09, 0.022, 0.010), mirror="left")

# --- nacelles --------------------------------------------------------------

NX, NZ = 3.42, -0.38
nac = Lathe([(-3.02, 0.25), (-2.70, 0.315), (-2.15, 0.36), (-1.20, 0.385), (-0.30, 0.385), (0.35, 0.36), (0.86, 0.315), (1.20, 0.27)], (NX, 0, NZ))
B.add("right", "black", skin(nac, 0, 1, -2.98, 1.12, -0.022, None, 48, 24), mirror="left")
for u0, u1, k in ((-2.84, -2.08, 8), (-1.93, -0.42, 6), (-0.22, 0.62, 7)):
    for i in range(k):
        for c in cells(i / k, (i + 1) / k, u0, u1, 2.3, 1, rng, 1.3, 0.26, 0.4):
            poly = cell_poly(c, 2.3, 1, 0.014, rng, 0.06, 0.3, 0.1)
            if poly is not None:
                if rng.random() < 0.08:
                    bay(B, "right", nac, c, rng, "left")
                else:
                    B.add("right", rng.choice(["hull", "dark"], p=[0.76, 0.24]), plate(nac, poly, 0.022, bevel=0.007, wear=0.012, maxseg=0.12), rng.random(), mirror="left")
                    fittings("right", nac, c, 0.022, "left")


def ring(profile, seg=48):
    """Lathe along Y from (radius, y) pairs."""
    v, f = lathe([(r, y) for r, y in profile], seg)
    return np.column_stack([v[:, 0], v[:, 2], -v[:, 1]]), f


def put(node, m, part, x, y, z, other=None):
    B.add(node, m, moved(part, (x, y, z)), mirror=other)


def band(r, y0, y1, h=0.03):
    return ring([(r - 0.04, y0), (r + h * 0.6, y0), (r + h, y0 + 0.012), (r + h, y1 - 0.012), (r + h * 0.6, y1), (r - 0.04, y1)])


for y0, y1, r in ((-2.07, -1.95, 0.365), (-0.40, -0.24, 0.385)):
    put("right", "metal", band(r, y0, y1), NX, 0, NZ, "left")
put("right", "glowA", band(0.382, -0.342, -0.298, 0.036), NX, 0, NZ, "left")
# intake
put("right", "metal", ring([(0.34, 0.66), (0.325, 1.04), (0.306, 1.22), (0.276, 1.27), (0.252, 1.20), (0.232, 1.02), (0.220, 0.70)][::-1]), NX, 0, NZ, "left")
put("right", "dark", ring([(0.105, 0.70), (0.090, 0.92), (0.05, 1.06), (0.0, 1.09)][::-1]), NX, 0, NZ, "left")
put("right", "black", ring([(0.222, 0.72), (0.0, 0.72)][::-1]), NX, 0, NZ, "left")
put("right", "glowB", ring([(0.226, 0.86), (0.229, 0.90), (0.214, 0.90), (0.214, 0.86)]), NX, 0, NZ, "left")
for k in range(14):
    a = 2 * math.pi * k / 14
    x, z = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0.0, math.cos(a)])
    blade = moved(slab(rounded_rect(0.13, 0.10, 0.02, 1), -0.006, 0.006, 0.003, 1), (0.155, 0, 0), rot("X", 35))
    B.add("right", "metal", place(blade, np.array([NX, 0.80, NZ]), x, np.array([0, 1.0, 0]), z), mirror="left")


def nozzle(node, x, y, z, r, other=None, petals=16):
    """Exhaust: a ring of petals around a lit throat."""
    put(node, "dark", ring([(r * 0.62, y + 0.34), (r * 0.80, y + 0.20), (r * 0.98, y + 0.02), (r * 0.93, y - 0.02), (r * 0.74, y + 0.16), (r * 0.60, y + 0.30)]), x, 0, z, other)
    put(node, "engine", ring([(0.0, y + 0.19), (r * 0.36, y + 0.185), (r * 0.68, y + 0.17)], 40), x, 0, z, other)
    put(node, "metal", ring([(r * 0.44, y + 0.18), (r * 0.48, y + 0.15), (r * 0.52, y + 0.18)], 40), x, 0, z, other)
    put(node, "dark", ring([(0.0, y + 0.05), (r * 0.10, y + 0.09), (r * 0.15, y + 0.19)], 24), x, 0, z, other)
    for k in range(petals):
        a = 2 * math.pi * (k + 0.5) / petals
        rad = np.array([math.cos(a), 0, math.sin(a)])
        tan = np.array([-math.sin(a), 0, math.cos(a)])
        w = 2 * math.pi * r / petals * 0.80
        axis = unit(np.array([0, -1.0, 0]) + rad * 0.16)
        out = unit(rad - axis * np.dot(rad, axis))
        petal = slab(rounded_rect(w, 0.40, 0.03, 2), 0, 0.03, 0.01, 2)
        B.add(node, "metal" if k % 2 else "dark", place(petal, np.array([x, y + 0.16, z]) + rad * r * 0.90, tan, axis, out) if np.dot(np.cross(tan, axis), out) > 0 else
              place(petal, np.array([x, y + 0.16, z]) + rad * r * 0.90, -tan, axis, out), rng.random(), mirror=other)


nozzle("right", NX, -3.26, NZ, 0.30, "left")
nozzle("tail", 0, -4.36, 0.0, 0.40)
for x, z in ((0.40, 0.17), (0.40, -0.19)):
    nozzle("tail", x, -4.22, z, 0.105, "tail", 8)

for y, z, m in ((0.52, 0.372, "glowB"), (-1.2, 0.392, "glowA"), (-2.45, 0.35, "glowB")):
    B.add("right", m, box_at(np.array([NX + z, y, NZ]), np.array([0, 0, 1.0]), np.array([0, 1.0, 0]), np.array([1.0, 0, 0]), 0.035, 0.13, 0.016), mirror="left")

# --- fins ------------------------------------------------------------------

FIN = round_polygon([(0, 0.5), (-0.42, 0.42), (-0.5, 0), (-0.42, -0.42), (0.30, -0.5), (0.5, 0), (0.30, 0.5)], 0.03, 3)
fin = Wing(FIN, (0.40, -3.16, 0.36), (0.92, -3.86, 1.30), (1.30, 0.52), (0.10, 0.045), up=unit(np.array([-0.94, 0, 0.52])))
B.add("tail", "black", skin(fin, 0, 1, 0, 1, -0.008, None, 40, 8), mirror="tail")
for a, b, m in ((v_of(fin, (0.30, 0.5)) - 1, v_of(fin, (-0.42, 0.42)), "hull"), (v_of(fin, (-0.42, -0.42)), v_of(fin, (0.30, -0.5)), "hull")):
    panels("tail", fin, a + 0.006, b - 0.006, 0.06, 0.97, lambda v, u: "accent" if u > 0.80 else rng.choice(["hull", "dark"], p=[0.8, 0.2]), "tail", 0.9, 0.22, thick=0.012, bays=0, gap=0.012, detail=False)
e = v_of(fin, (-0.5, 0))
B.add("tail", "glowB", plate(fin, [(e - 0.02, 0.1), (e + 0.02, 0.1), (e + 0.02, 0.97), (e - 0.02, 0.97)], 0.012, bevel=0.004, wear=0.002), mirror="tail")

# --- what is inside --------------------------------------------------------

for x in (0.25,):
    for z in (0.22, -0.22):
        B.add("frame", "metal", tube([(x, TAIL - 0.1, z), (x, 0, z), (x, NOSE + 0.1, z)], 0.024, 8), mirror="frame")
for y in (-2.68, -0.98, 0.92, 2.34):
    B.add("frame", "dark", ring([(0.30, y - 0.035), (0.44, y - 0.035), (0.455, y - 0.02), (0.455, y + 0.02), (0.44, y + 0.035), (0.30, y + 0.035), (0.30, y - 0.035)], 40))
    B.add("frame", "metal", ring([(0.27, y - 0.02), (0.31, y - 0.045), (0.31, y + 0.045), (0.27, y + 0.02), (0.27, y - 0.02)], 40))

# signal bus: radial boards around a hub, receivers up front
B.add("bus", "metal", ring([(0.0, 1.08), (0.10, 1.08), (0.12, 1.12), (0.12, 2.02), (0.09, 2.08), (0.0, 2.08)][::-1], 28))
for k in range(12):
    a = 2 * math.pi * k / 12
    r, t = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
    y = np.array([0, 1.0, 0])
    o = np.array([0, 1.52, 0]) + r * 0.255
    card = slab(ccw(np.array([(-0.13, -0.40), (0.10, -0.40), (0.155, -0.33), (0.155, 0.22), (0.06, 0.38), (-0.13, 0.38)])), -0.008, 0.008, 0.003, 1)
    B.add("bus", "dark", place(card, o, r, y, -t), rng.random())
    # both faces are populated: traces and parts, no two boards alike
    for side in (1, -1):
        w = t * side
        for j in range(6):
            ln = rng.uniform(0.07, 0.19)
            B.add("bus", "glowA", box_at(o + r * (0.12 - ln / 2) + y * (-0.31 + j * 0.105) + w * 0.008, r * side, y, w, ln, 0.009, 0.003))
        for j in range(4):
            sx, sy = rng.uniform(0.05, 0.10), rng.uniform(0.05, 0.10)
            at = o + r * rng.uniform(-0.08, 0.05) + y * (-0.29 + j * 0.17 + rng.uniform(-0.02, 0.02)) + w * 0.008
            m = rng.choice(["black", "metal", "hull", "accent"], p=[0.46, 0.28, 0.18, 0.08])
            B.add("bus", m, box_at(at, r * side, y, w, sx, sy, rng.uniform(0.014, 0.034), 0.16), rng.random())
    # the edge every board talks to the next one through
    B.add("bus", "glowA" if k % 3 else "glowB", box_at(o + r * 0.152 - y * 0.055, y, t, r, 0.50, 0.013, 0.012))
    B.add("bus", "metal", tube([o + r * 0.10 + y * 0.36, o + r * 0.10 + y * 0.46, o - r * 0.12 + y * 0.50], 0.008, 5))
for yy in (1.17, 1.80):
    B.add("bus", "metal", ring([(0.395, yy - 0.012), (0.415, yy - 0.012), (0.415, yy + 0.012), (0.395, yy + 0.012), (0.395, yy - 0.012)], 48))
# one dish up front, for whatever is calling
dish = lathe([(0.0, 0.0), (0.09, 0.008), (0.18, 0.036), (0.27, 0.082), (0.335, 0.128), (0.345, 0.126), (0.28, 0.070), (0.18, 0.018), (0.09, -0.010), (0.0, -0.016)][::-1], 44)
c = np.array([0.0, 2.16, 0.0])
B.add("bus", "metal", moved(dish, tuple(c), rot("X", -90)), 0.5)
B.add("bus", "glowA", moved(lathe([(0.337, 0.129), (0.349, 0.129), (0.349, 0.139), (0.337, 0.139), (0.337, 0.129)], 44), tuple(c), rot("X", -90)))
for k in range(3):
    a = 2 * math.pi * k / 3 + 0.3
    B.add("bus", "metal", tube([c + np.array([math.cos(a) * 0.24, 0.065, math.sin(a) * 0.24]), c + np.array([math.cos(a) * 0.03, 0.27, math.sin(a) * 0.03])], 0.007, 5))
B.add("bus", "metal", tube([c + np.array([0, 0.25, 0]), c + np.array([0, 0.30, 0])], 0.036, 12))
B.add("bus", "glowA", tube([c + np.array([0, 0.235, 0]), c + np.array([0, 0.252, 0])], 0.026, 12))
for k in range(8):
    a = 2 * math.pi * k / 8
    B.add("bus", "dark", tube([c + np.array([math.cos(a) * 0.05, -0.03, math.sin(a) * 0.05]), c + np.array([math.cos(a) * 0.26, 0.045, math.sin(a) * 0.26])], 0.009, 5))

# reactor: a sphere in gimbals
ico = bmesh.new()
bmesh.ops.create_uvsphere(ico, u_segments=56, v_segments=34, radius=0.232)
B.add("core", "reactor", (np.array([tuple(v.co) for v in ico.verts]) + [0, -0.03, 0], [tuple(v.index for v in f.verts) for f in ico.faces]))
ico.free()
# three gimbals, each its own part: they turn against one another
for node, r, m in (("gima", 0.282, "metal"), ("gimb", 0.318, "dark"), ("gimc", 0.354, "metal")):
    g = ring([(r - 0.011, -0.022), (r + 0.011, -0.022), (r + 0.015, -0.015), (r + 0.015, 0.015), (r + 0.011, 0.022), (r - 0.011, 0.022), (r - 0.011, -0.022)], 72)
    B.add(node, m, moved(g, (0, -0.03, 0)))
    B.add(node, "glowB", moved(ring([(r + 0.0155, -0.004), (r + 0.0175, -0.004), (r + 0.0175, 0.004), (r + 0.0155, 0.004), (r + 0.0155, -0.004)], 72), (0, -0.03, 0)))
    for k in range(4):
        a = math.pi / 2 * k
        q = np.array([math.cos(a), 0, math.sin(a)])
        B.add(node, "accent" if k % 2 else "metal", box_at(np.array([0, -0.03, 0]) + q * (r - 0.012), np.array([-math.sin(a), 0, math.cos(a)]), np.array([0, 1.0, 0]), q, 0.05, 0.062, 0.034), 0.4)
for s in (1, -1):
    prof = [(0.0, 0.62), (0.16, 0.62), (0.26, 0.70), (0.30, 0.80), (0.30, 0.90), (0.0, 0.90)] if s > 0 else [(0.0, -0.94), (0.30, -0.94), (0.30, -0.84), (0.26, -0.74), (0.16, -0.66), (0.0, -0.66)]
    B.add("core", "dark", ring(prof, 36))
    B.add("core", "metal", ring([(0.0, 0.30), (0.05, 0.31), (0.09, 0.42), (0.17, 0.63), (0.0, 0.63)] if s > 0 else [(0.0, -0.67), (0.17, -0.67), (0.09, -0.46), (0.05, -0.35), (0.0, -0.34)], 28))
    for k in range(4):
        y = (0.44 + k * 0.05) if s > 0 else (-0.50 - k * 0.05)
        B.add("core", "glowB", ring([(0.10 + k * 0.022, y - 0.010), (0.125 + k * 0.022, y - 0.006), (0.125 + k * 0.022, y + 0.006), (0.10 + k * 0.022, y + 0.010)], 28))
for k in range(6):
    a = 2 * math.pi * k / 6
    B.add("core", "metal", tube([(math.cos(a) * 0.36, -0.86, math.sin(a) * 0.36), (math.cos(a) * 0.405, -0.03, math.sin(a) * 0.405), (math.cos(a) * 0.36, 0.82, math.sin(a) * 0.36)], 0.014, 6))

# data core: the stacked discs every schema diagram draws, for real this time
for k in range(6):
    y = -1.18 - k * 0.252
    B.add("data", "hull" if k % 2 == 0 else "dark", ring([(0.0, y - 0.19), (0.35, y - 0.19), (0.372, y - 0.172), (0.372, y - 0.02), (0.35, y), (0.0, y)], 56), 0.5)
    B.add("data", "glowC", ring([(0.33, y - 0.112), (0.3765, y - 0.112), (0.3765, y - 0.082), (0.33, y - 0.082)], 56))
    for j in range(20):
        a = 2 * math.pi * j / 20
        r, t = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
        m = "glowC" if rng.random() < 0.45 else "black"
        B.add("data", m, box_at(np.array([0, y - 0.045, 0]) + r * 0.368, t, np.array([0, 1.0, 0]), r, 0.05, 0.018, 0.008), rng.random())
B.add("data", "metal", ring([(0.0, -2.62), (0.10, -2.62), (0.10, -1.05), (0.0, -1.05)], 24))

# --- bulkheads: the faces the hull parts at ---------------------------------


def bulkhead(node, y, s, glow_):
    """s is the way the face looks along Y."""
    vs = np.linspace(0, 1, 97)[:-1]
    p0 = hull.frame(np.column_stack([vs, np.full(96, y)]))[0]
    c = p0.mean(axis=0)
    loops = []
    for k, d in ((0.955, -0.01), (0.955, 0.045), (0.935, 0.055), (0.865, 0.055), (0.85, 0.045), (0.85, 0.0)):
        q = c + (p0 - c) * k
        q[:, 1] = y + s * d
        loops.append(q[::-1] if s > 0 else q)
    B.add(node, "metal", loft(loops))
    up, rt, out = np.array([0, 0, 1.0]), np.array([1.0, 0, 0]), np.array([0, s * 1.0, 0])
    cz = c[2]

    def disc(profile, m, seg=48):
        # (radius, height above the face)
        prof = [(r, y + s * h) for r, h in profile]
        v, f = ring(prof[::-1] if s > 0 else prof, seg)
        B.add(node, m, (np.asarray(v) + np.array([0, 0, cz]), f))

    disc([(0.0, 0.012), (0.085, 0.012), (0.10, 0.03), (0.155, 0.03), (0.165, 0.0)], "metal")
    disc([(0.0, 0.016), (0.055, 0.016), (0.06, 0.010)], glow_)
    disc([(0.195, 0.0), (0.20, 0.035), (0.215, 0.045), (0.285, 0.045), (0.30, 0.035), (0.305, 0.0)], "dark")
    disc([(0.307, 0.0), (0.307, 0.018), (0.322, 0.018), (0.322, 0.0)], glow_)
    for k in range(8):
        a = 2 * math.pi * (k + 0.5) / 8
        r = rt * math.cos(a) + up * math.sin(a)
        t = np.cross(out, r)
        o = np.array([0, y, cz])
        # docking pins, and the sockets they leave
        B.add(node, "metal", tube([o + r * 0.25 + out * 0.03, o + r * 0.25 + out * 0.10], [0.022, 0.017], 10))
        # how far the face goes in this direction
        far = min(np.linalg.norm(q - c) for q in p0 if np.dot(unit(q - c), r) > 0.985) if any(np.dot(unit(q - c), r) > 0.985 for q in p0) else 0.36
        ln = far * 0.85 - 0.335
        if ln > 0.03:
            B.add(node, "dark", box_at(o + r * (0.335 + ln / 2), r, t, out, ln, 0.035, 0.035), rng.random())
    for q in p0[::6]:
        d = q - c
        if np.linalg.norm(d) * 0.79 < 0.36:
            continue
        r = unit(d)
        B.add(node, rng.choice(["hull", "dark", "metal"], p=[0.4, 0.4, 0.2]), box_at(np.array([q[0] * 0.0 + c[0] + d[0] * 0.77, y, c[2] + d[2] * 0.77]), r, np.cross(out, r), out, 0.05, 0.06, rng.uniform(0.012, 0.035)), rng.random())


bulkhead("nose", NOSE, -1, "glowA")
bulkhead("tail", TAIL, 1, "glowC")

# --- lettering -------------------------------------------------------------


def decal(node, S, v, u, body, size, right, m="decal", font=SANS, lift=0.034, bold=0.012):
    p, _, _, n = (k[0] for k in S.frame(np.array([[v, u]])))
    x = unit(np.asarray(right, float) - n * np.dot(right, n))
    y = np.cross(n, x)
    B.add(node, m, place(text_mesh(body, size, font, 0.002, bold), p + n * lift, x, y, n))


side_v = (v3 + v4) / 2 - 0.015
decal("right", hull, side_v, -0.55, "PM-01", 0.34, (0, 1, 0), "decal", lift=0.031)
decal("left", hull, 1 - side_v, -0.55, "PM-01", 0.34, (0, -1, 0), "decal", lift=0.031)

# --- write -----------------------------------------------------------------

root = empty("ship")
NODES = {n: empty(n, loc, root) for n, loc in {
    "nose": (0, 2.42, 0), "tail": (0, -2.78, 0), "top": (0, 0, 0.3), "bottom": (0, 0, -0.3), "left": (-0.7, 0, 0), "right": (0.7, 0, 0),
    "frame": (0, 0, 0), "bus": (0, 1.55, 0), "core": (0, -0.03, 0), "data": (0, -1.85, 0),
    "gima": (0, -0.03, 0), "gimb": (0, -0.03, 0), "gimc": (0, -0.03, 0),
}.items()}
bpy.context.view_layer.update()
objs = B.flush(MATS, NODES)
print("TRIS", sum(tris(o) for o in objs), "MESHES", len(objs))
heavy = {}
for o in objs:
    heavy[o.name] = tris(o)
print(sorted(heavy.items(), key=lambda k: -k[1])[:14])

if args.out:
    inner = [o for o in objs if o.parent.name in ("frame", "bus", "core", "data", "gima", "gimb", "gimc")]
    outer = [o for o in objs if o not in inner]
    bake_ao(outer, inner)
    bake_ao(inner, outer, 0.5)
    export(os.path.join(args.out, "ship.glb"))

if args.shots:
    use_gpu(args.samples)
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.006, 0.008, 0.02, 1)
    softbox("key", (6, 9, 9), (0, 0, 0), (5, 9), (0.86, 0.93, 1.0), 2600)
    softbox("rimA", (-10, -4, 3), (0, 0, 0), (3, 10), (0.0, 0.72, 1.0), 3200)
    softbox("rimB", (9, -7, -2), (0, 0, 0), (3, 10), (1.0, 0.06, 0.6), 3600)
    softbox("under", (0, 3, -9), (0, 0, 0), (9, 9), (0.3, 0.16, 1.0), 900)
    views = args.views.split(",")
    if "hero" in views:
        camera((-7.6, 12.4, 3.6), (0.1, 0.1, -0.1), 62, 0)
        render(os.path.join(args.shots, "ship-hero.jpg"), 1400, 860, 0.2)
    if "side" in views:
        camera((9.5, 8.0, 1.2), (0.0, 1.2, 0.0), 78, 0)
        render(os.path.join(args.shots, "ship-side.jpg"), 1400, 800, 0.2)
    if "top" in views:
        camera((0, -0.4, 21), (0, -0.4, 0), 60, 0)
        render(os.path.join(args.shots, "ship-top.jpg"), 1100, 1200, 0.2)
    if "rear" in views:
        camera((4.6, -13.5, 4.4), (0, -0.6, 0), 62, 0)
        render(os.path.join(args.shots, "ship-rear.jpg"), 1400, 860, 0.2)
    if "open" in views or "inside" in views:
        for n, d in {"nose": (0, 1.9, 0), "tail": (0, -1.9, 0), "top": (0, 0, 1.7), "bottom": (0, 0, -1.6), "left": (-2.0, 0, 0), "right": (2.0, 0, 0), "bus": (0, 0.75, 0), "data": (0, -0.75, 0)}.items():
            NODES[n].location = NODES[n].location + Vector(d)
        camera((13.5, 9.5, 7.6), (0, 0, 0), 58, 0)
        if "open" in views:
            render(os.path.join(args.shots, "ship-open.jpg"), 1500, 900, 0.2)
        if "inside" in views:
            NODES["gimb"].rotation_euler = (1.1, 0, 0.5)
            NODES["gimc"].rotation_euler = (0.3, 0, 1.3)
            camera((4.6, 1.2, 1.7), (0, 1.0, 0), 42, 0)
            render(os.path.join(args.shots, "ship-inside.jpg"), 1500, 900, 0.4)
            camera((3.2, -1.2, 1.6), (0, 4.6, 0), 42, 0)
            render(os.path.join(args.shots, "ship-caps.jpg"), 1200, 800, 0.4)
