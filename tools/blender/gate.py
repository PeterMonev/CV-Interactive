"""The gate each job is flown through.

A ring in two shells with the light coming out between them, six clamps that
hold it together, and inside it a bezel that turns. One sixth of it is written.

    blender -b --factory-startup --python tools/blender/gate.py -- --out DIR
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rings import *  # noqa: E402,F403

ap = argparse.ArgumentParser()
ap.add_argument("--out")
ap.add_argument("--samples", type=int, default=48)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])

wipe()
S = Slices({n: mat(n) for n in ("hull", "ceramic", "dark", "accent", "metal", "heat", "black", "glowA", "glowB", "glowC", "window")}, 77)
add = S.add
DEG = math.pi / 180

# --- the ring ------------------------------------------------------------------
S.ring("gate", "black", round_polygon([(8.74, -0.70), (9.30, -0.95), (9.92, -0.95), (10.50, -0.44), (10.64, 0), (10.50, 0.44), (9.92, 0.95), (9.30, 0.95), (8.74, 0.70)], 0.08, 2), 120)
shell = [((9.44, -1.22), 0.05), ((9.96, -1.24), 0.42), ((10.68, -0.88), 0.40), ((10.98, -0.36), 0.10), ((10.98, -0.150), 0.045), ((10.74, -0.150), 0.02), ((10.56, -0.46), 0.2), ((9.88, -0.99), 0.2), ((9.44, -0.99), 0.02)]
band = [((8.70, -0.74), 0.03), ((8.76, -1.08), 0.07), ((9.30, -1.13), 0.03), ((9.30, -0.93), 0.02), ((8.94, -0.74), 0.02)]
N = 12
W = TAU / N
for side in (-1, 1):
    P = soft(mirrored(shell) if side > 0 else shell)
    Q = soft(mirrored(band) if side > 0 else band)
    y = side * 1.215
    cover = soft([((9.60, 0.0), 0.02), ((10.02, 0.0), 0.02), ((10.02, 0.030), 0.012), ((9.60, 0.030), 0.012)])
    cover = np.column_stack([cover[:, 0], y + side * (cover[:, 1] - 0.012)])
    for k in range(N):
        a0 = (k + 0.5) * W
        a1 = a0 + W
        g = 0.003
        mine = k < 2
        # the long panel, and at one end of it a short one in the livery
        cut = a0 + W * 0.80
        add("gate", "hull", sweep(P, a0 + g, cut - g, 8, 0.030), None, mine)
        add("gate", "accent" if k % 2 else "dark", sweep(P, cut + g, a1 - g, 3, 0.030), None, mine)
        # the band inside the groove, in shorter pieces
        for j in range(3):
            b0, b1 = a0 + W * j / 3, a0 + W * (j + 1) / 3
            add("gate", "dark" if (j + k) % 3 else "metal", sweep(Q, b0 + 0.0022, b1 - 0.0022, 3), None, mine)
        # what has been let into the panels: covers, slots to let the heat out, bolts
        at = a0 + W * (0.12 if k % 2 else 0.44)
        add("gate", "metal" if k % 2 else "dark", sweep(cover, at, at + W * 0.22, 4, 0.02), None, mine)
        for j in range(7):
            o, t, ax, out = frame_at(9.81, y + side * 0.016, a0 + W * ((0.56 if k % 2 else 0.12) + j * 0.022))
            add("gate", "black", box_at(o, out, t * -side, ax * side, 0.34, 0.030, 0.008, 0.2), None, mine)
        for q in (0.025, 0.40, 0.775):
            for r in (9.52, 10.02):
                o, t, ax, out = frame_at(r, y - side * (0.0 if r < 10 else 0.018), a0 + W * q)
                add("gate", "metal", outward(place(lathe([(0.026, 0.0), (0.026, 0.020), (0.018, 0.028)], 6), o, out, t, ax * side)), None, mine)
        o, t, ax, out = frame_at(9.62, y + side * 0.010, a0 + W * 0.735)
        add("gate", "glowC" if k % 2 else "glowB", box_at(o, out, t * -side, ax * side, 0.050, 0.050, 0.022, 0.2), None, mine)
    S.ring("gate", "glowB", [(9.335, side * 1.00), (9.405, side * 1.00), (9.405, side * 1.045), (9.335, side * 1.045)], 144)
    S.ring("gate", "metal", [(8.40, side * 0.57), (8.52, side * 0.57), (8.52, side * 0.63), (8.40, side * 0.63)], 120)
S.ring("gate", "glowA", [(10.60, -0.055), (10.80, -0.055), (10.80, 0.055), (10.60, 0.055)], 144)

# the stator: fins all the way round, and light between them
S.ring("gate", "glowA", [(8.70, -0.40), (8.76, -0.40), (8.76, 0.40), (8.70, 0.40)], 120)
for k in range(132):
    a = k * TAU / 132
    big = k % 11 == 0
    s = [(8.36, -0.50), (8.46, -0.64), (8.76, -0.64), (8.76, 0.64), (8.46, 0.64), (8.36, 0.50)]
    if big:
        s = [(8.31, -0.56), (8.42, -0.74), (8.78, -0.74), (8.78, 0.74), (8.42, 0.74), (8.31, 0.56)]
    d = (0.055 if big else 0.024) / 8.5
    add("gate", "metal" if big else "dark", sweep(s, a - d, a + d, 1), 0.3 + 0.4 * (k % 2), k < 22)

# --- clamps ----------------------------------------------------------------------
hull = soft([((8.60, -0.86), 0.10), ((8.74, -1.18), 0.16), ((9.98, -1.28), 0.46), ((10.74, -0.92), 0.42), ((11.02, -0.38), 0.30), ((11.02, 0.38), 0.30), ((10.74, 0.92), 0.42), ((9.98, 1.28), 0.46), ((8.74, 1.18), 0.16), ((8.60, 0.86), 0.10)])
HALF = 9.6 * DEG


def swell(t):
    return 0.36 * max(0.0, 1 - abs(t) ** 2.6) ** 0.62 - 0.05


for k in range(6):
    c = k * TAU / 6
    mine = k == 0
    for s in (-1, 1):
        lo, hi = (0.27, 1.0) if s > 0 else (-1.0, -0.27)
        add("gate", "hull", sweep(hull, c + lo * HALF, c + hi * HALF, 12, 0.0, lambda t, lo=lo, hi=hi: swell(lo + (hi - lo) * t)), 0.62, mine)
        # the collar where it opens, heat-coloured like the ship's own nozzles
        a = c + s * 0.255 * HALF
        add("gate", "heat", sweep(hull, a - 0.0042, a + 0.0042, 2, 0.0, lambda t: 0.335), 0.5, mine)
        a = c + s * 0.46 * HALF
        add("gate", "accent", sweep(hull, a - 0.0085, a + 0.0085, 3, 0.0, lambda t: swell(0.46) + 0.010), 0.5, mine)
    add("gate", "dark", sweep(hull, c - 0.25 * HALF, c + 0.25 * HALF, 6, 0.0, lambda t: 0.225), 0.4, mine)
    # ribs over the dark part, a lit slot on each face, a lamp on the outside
    for j in (-0.16, -0.08, 0.0, 0.08, 0.16):
        a = c + j * HALF
        add("gate", "metal", sweep(hull, a - 0.0012, a + 0.0012, 1, 0.0, lambda t: 0.262), 0.5, mine)
    for y in (-1, 1):
        for j in (-0.12, -0.04, 0.04, 0.12):
            o, t, ax, out = frame_at(9.42, y * 1.45, c + j * HALF)
            add("gate", "glowA", box_at(o, out, t * -y, ax * y, 0.86, 0.034, 0.020, 0.2), 0.5, mine)
    # the emitter that looks at the middle
    o, t, ax, out = frame_at(8.42, 0.0, c)
    for m, prof, seg in (
        ("hull", [(0.60, -0.02), (0.60, 0.20), (0.52, 0.34), (0.43, 0.36), (0.36, 0.24)], 36),
        ("heat", [(0.40, 0.26), (0.40, 0.42), (0.36, 0.44), (0.30, 0.26)], 36),
        ("glowB", [(0.31, 0.24), (0.24, 0.33), (0.13, 0.385), (0.01, 0.40)], 24),
    ):
        add("gate", m, place(lathe(prof, seg), o, t, ax, -out), 0.6, mine)
    # a fin, swept the way the bezel turns
    f0, f1 = 11.18, 12.86
    q = np.array([(-0.72, f0), (0.46, f0), (1.30, f1), (0.98, f1 + 0.04)])
    for m, lo, hi, th in (("ceramic", 0.0, 0.74, 0.085), ("accent", 0.750, 1.0, 0.060)):
        a_, b_ = q[0] + (q[3] - q[0]) * lo, q[1] + (q[2] - q[1]) * lo
        d_, c_ = q[0] + (q[3] - q[0]) * hi, q[1] + (q[2] - q[1]) * hi
        poly = ccw(round_polygon([a_, b_, c_, d_], 0.05, 3))
        n_ = normals2(poly)
        rings = []
        for z, e in ((-th, 0.13), (-th * 0.72, 0.055), (0.0, 0.0), (th * 0.72, 0.055), (th, 0.13)):
            w = poly + n_ * e
            rings.append(np.outer(w[:, 1], out) + np.outer(w[:, 0], t) + np.outer(np.full(len(w), z), ax))
        add("gate", m, outward(loft(rings, cap_start=True, cap_end=True)), 0.55, mine)
    o, t, ax, out = frame_at(11.24, 0.0, c - 0.105)
    add("gate", "glowB", box_at(o, t, ax, out, 0.12, 0.12, 0.09, 0.3), 0.5, mine)

# --- the bezel -------------------------------------------------------------------
rim = soft([((7.70, -0.26), 0.04), ((7.80, -0.46), 0.05), ((8.21, -0.50), 0.04), ((8.26, -0.38), 0.04), ((8.26, 0.38), 0.04), ((8.21, 0.50), 0.04), ((7.80, 0.46), 0.05), ((7.70, 0.26), 0.04)])
for k in range(6):
    a0 = k * TAU / 6
    add("spin", "ceramic", sweep(rim, a0 + 0.0016, a0 + TAU / 6 - 0.0016, 24, 0.012), 0.5, k == 0)
S.ring("spin", "black", [(7.76, -0.2), (8.2, -0.2), (8.2, 0.2), (7.76, 0.2)], 96)
# marks round the edge of it, every fifth one longer
for k in range(180):
    a = k * TAU / 180
    long = k % 5 == 0
    for y in (-1, 1):
        o, t, ax, out = frame_at(8.140 if long else 8.160, y * 0.4915, a)
        add("spin", "window" if k % 15 else "glowB", box_at(o, out, t * -y, ax * y, 0.100 if long else 0.058, 0.026 if long else 0.014, 0.008, 0.1), 0.5, k < 30)
for k in range(24):
    a = k * TAU / 24
    add("spin", "glowA", sweep([(7.685, -0.10), (7.74, -0.10), (7.74, 0.10), (7.685, 0.10)], a, a + TAU / 24 * 0.62, 5, 0.01), 0.5, k < 4)
    o, t, ax, out = frame_at(7.71, 0.0, a + TAU / 24 * 0.81)
    add("spin", "dark", box_at(o, t, ax, -out, 0.20, 0.26, 0.030, 0.2), 0.5, k < 4)

S.finish(args.out and os.path.join(args.out, "gate.glb"), samples=args.samples)
