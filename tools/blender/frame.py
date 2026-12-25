"""What a project hangs in: a frame like a painting's, with a lamp over it and a
plate with its name under it. The frame is written as its right half; the other
one is the same, turned upside down.

    blender -b --factory-startup --python tools/blender/frame.py -- --out DIR
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rings import *  # noqa: E402,F403

ap = argparse.ArgumentParser()
ap.add_argument("--out")
ap.add_argument("--samples", type=int, default=64)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])

wipe()
S = Slices({n: mat(n) for n in ("hull", "ceramic", "dark", "accent", "metal", "heat", "black", "screen", "glowA", "glowB", "window")}, 5)
add = S.add
X, Y, Z = np.eye(3)
HX, HZ, R0 = 8.0, 4.5, 0.10


def corner(sx, sz, a0, a1, seg=7):
    """The turn at one corner: points on the inner edge and the way out of it."""
    c = np.array([sx * (HX - R0), 0, sz * (HZ - R0)])
    out = []
    for a in np.linspace(a0, a1, seg):
        d = np.array([math.cos(a), 0, math.sin(a)])
        out.append((c + d * R0, d))
    return out


def run(path, section, ends=False, grow=None):
    """A section, given as (away from the picture, back), led along a path."""
    s = ccw(np.asarray(section, float))
    n = normals2(s)
    rings = []
    for i, (p, d) in enumerate(path):
        q = s - n * (grow[i] if grow is not None else 0.0)
        rings.append(p + np.outer(q[:, 0], d) + np.outer(q[:, 1], Y))
    return outward(loft(rings, cap_start=ends, cap_end=ends))


top, bottom = (np.array([0, 0, HZ]), Z), (np.array([0, 0, -HZ]), -Z)
right = corner(1, 1, math.pi / 2, 0) + corner(1, -1, 0, -math.pi / 2)
half = [top] + right + [bottom]

for side in (0, 1):
    keep = side == 0
    turn = np.diag([-1.0, 1.0, -1.0]) if side else np.eye(3)

    def put(m, part, rnd=None, keep=keep, turn=turn):
        add("frame", m, (np.asarray(part[0], float) @ turn.T, part[1]), rnd, keep)

    # --- the four things one sees going outwards from the picture -------------------
    put("black", run(half, [(-0.012, -0.020), (0.082, -0.050), (0.082, 0.10), (-0.012, 0.10)]), 0.5)
    put("glowA", run(half, [(0.088, -0.052), (0.120, -0.052), (0.120, 0.02), (0.088, 0.02)]), 0.5)
    put("metal", run(half, soft([((0.126, 0.05), 0.0), ((0.126, -0.090), 0.010), ((0.172, -0.172), 0.020), ((0.236, -0.190), 0.016), ((0.262, -0.165), 0.010), ((0.262, 0.05), 0.0)], 30)), 0.5)
    put("ceramic", run(half, soft([((0.270, 0.42), 0.02), ((0.270, -0.120), 0.012), ((0.302, -0.152), 0.020), ((0.395, -0.122), 0.050), ((0.452, -0.030), 0.050), ((0.452, 0.300), 0.060), ((0.400, 0.420), 0.030)], 26)), 0.5)
    put("glowA", run(half, [(0.300, 0.422), (0.360, 0.422), (0.360, 0.440), (0.300, 0.440)]), 0.5)

    # --- caps over the corners --------------------------------------------------------
    cap = soft([((0.262, 0.480), 0.02), ((0.262, -0.176), 0.012), ((0.300, -0.212), 0.030), ((0.418, -0.176), 0.060), ((0.512, -0.050), 0.080), ((0.512, 0.350), 0.080), ((0.440, 0.480), 0.030)], 22)
    for sx, sz, a0, a1 in ((1, 1, math.pi / 2, 0.0), (1, -1, 0.0, -math.pi / 2)):
        arc_ = corner(sx, sz, a0, a1, 9)
        (p0, d0), (p1, d1) = arc_[0], arc_[-1]
        t0, t1 = -unit(np.cross(d0, Y)), unit(np.cross(d1, Y))  # back along the path, and on along it
        if np.dot(t0, p1 - p0) > 0:
            t0 = -t0
        if np.dot(t1, p0 - p1) > 0:
            t1 = -t1
        long0, long1 = (2.10, 1.35) if sz > 0 else (1.35, 2.10)
        stops = [1.0, 0.985, 0.94, 0.5]
        path = [(p0 + t0 * long0 * s, d0) for s in stops] + arc_ + [(p1 + t1 * long1 * s, d1) for s in stops[::-1]]
        ease = [-0.045, -0.014, 0, 0] + [0] * len(arc_) + [0, 0, -0.014, -0.045]
        put("hull", run(path, cap, True, ease), 0.62)
        for p, d, t, L in ((p0, d0, t0, long0), (p1, d1, t1, long1)):
            # a band in the livery, and one of metal next to it
            for m, at, w, g in (("accent", 0.78, 0.075, 0.010), ("metal", 0.665, 0.022, 0.012)):
                c = p + t * L * at
                put(m, run([(c + t * w, d), (c + t * (w - 0.012), d), (c - t * (w - 0.012), d), (c - t * w, d)], cap, True, [-0.004, g, g, -0.004]), 0.5)
            # slots, bolts, and a lamp
            front = -Y * 0.196 + d * 0.352
            n = unit(-Y * 0.95 + d * 0.32)
            u = unit(np.cross(n, t))
            for j in range(4):
                put("black", box_at(p + t * L * (0.30 + j * 0.055 / L * 1.35) + front, t, u, n, 0.034, 0.105, 0.012, 0.2), 0.5)
            for at in (0.10, 0.56, 0.93):
                put("metal", place(lathe([(0.030, -0.004), (0.030, 0.016), (0.021, 0.024), (0.004, 0.024)], 8), p + t * L * at + front, t, np.cross(n, t), n), 0.5)
        o, d = arc_[4]
        put("glowB", box_at(o + d * 0.500 + Y * 0.10, np.cross(Y, d), Y, d, 0.13, 0.20, 0.022, 0.3), 0.5)

    # --- along the edges ----------------------------------------------------------------
    # fins, to let the heat of the lamps out
    put("dark", box_at(X * (HX + 0.452) + Y * 0.15, Z, Y, X, 4.30, 0.34, 0.035, 0.1), 0.4)
    for j in range(31):
        z = -2.02 + j * 4.04 / 30
        put("metal" if j % 10 == 5 else "dark", box_at(X * (HX + 0.472) + Z * z + Y * 0.15, Z, Y, X, 0.040, 0.30, 0.070, 0.12), 0.3 + 0.4 * (j % 2))
    # pipes along the top, held down here and there
    for q, r in ((0.02, 0.040), (0.13, 0.030), (0.22, 0.030)):
        put("metal", tube([np.array([3.10, q + 0.02, HZ + 0.480]), np.array([5.95, q + 0.02, HZ + 0.480])], r, 8), 0.5)
    for x in (3.30, 4.20, 5.10, 5.72):
        put("ceramic", box_at(X * x + Y * 0.13 + Z * (HZ + 0.448), X, Y, Z, 0.10, 0.36, 0.085, 0.3), 0.5)

# --- the lamp ------------------------------------------------------------------------------
top_z = HZ + 0.45
bar = np.array([0, -1.02, top_z + 0.52])
LONG, ARM, R = 2.85, 1.65, 0.170
for sx in (-1, 1):
    a = np.array([sx * ARM, 0.16, top_z - 0.03])
    path = spline_open(np.array([a, a + Z * 0.36, a + Z * 0.70 - Y * 0.20, np.array([sx * ARM, -0.62, top_z + 0.88]), np.array([sx * ARM, -0.98, top_z + 0.68])]), 18)
    add("hang", "metal", tube(path, 0.052, 10), 0.5)
    for m, prof in (("ceramic", [(0.15, 0.0), (0.15, 0.05), (0.10, 0.09), (0.075, 0.09)]), ("metal", [(0.075, 0.08), (0.075, 0.15), (0.050, 0.17)])):
        add("hang", m, place(lathe(prof, 20), a, X, Y, Z), 0.5)
    collar = [(math.cos(t) * (R + 0.026), math.sin(t) * (R + 0.026)) for t in np.linspace(-0.22, math.pi + 0.22, 15)] + [(math.cos(t) * (R - 0.02), math.sin(t) * (R - 0.02)) for t in np.linspace(math.pi + 0.22, -0.22, 15)]
    add("hang", "accent", outward(loft([bar + X * (sx * ARM + x) + np.outer([p[0] for p in collar], Y) + np.outer([p[1] for p in collar], Z) for x in (-0.085, 0.085)], cap_start=True, cap_end=True)), 0.5)
    # the ends of the bar
    for m, prof in (("metal", [(R + 0.016, 0.0), (R + 0.016, 0.06), (R - 0.004, 0.085)]), ("hull", [(R, 0.085), (R, 0.24), (R - 0.03, 0.28)]), ("metal", [(R - 0.03, 0.28), (R - 0.03, 0.31), (R - 0.07, 0.335), (0.004, 0.34)])):
        o = bar + X * sx * LONG
        add("hang", m, place(lathe(prof, 24), o, Y * sx, Z, X * sx), 0.5)


def along(section, m, long):
    add("hang", m, outward(loft([bar + X * x + np.outer([p[0] for p in section], Y) + np.outer([p[1] for p in section], Z) for x in (-long, long)], cap_start=True, cap_end=True)), 0.5)


# a shade over the top of it, and frosted glass under that
along([(math.cos(t) * R, math.sin(t) * R) for t in np.linspace(-0.20, math.pi + 0.20, 19)] + [(math.cos(t) * (R - 0.028), math.sin(t) * (R - 0.028)) for t in np.linspace(math.pi + 0.16, -0.16, 15)], "hull", LONG)
along([(math.cos(t) * (R - 0.036), math.sin(t) * (R - 0.036) - 0.004) for t in np.linspace(math.pi, 2 * math.pi, 15)], "window", LONG - 0.01)

# --- the plate ------------------------------------------------------------------------------
PW, PH, PZ = 6.0, 0.94, -(HZ + 0.45 + 0.72)
for sx in (-1, 1):
    for y in (0.02, 0.24):
        add("hang", "metal", tube([np.array([sx * 2.10, y, -(HZ + 0.44)]), np.array([sx * 2.10, y, PZ + PH / 2 - 0.03])], 0.036, 10), 0.5)
    add("hang", "ceramic", box_at(np.array([sx * 2.10, 0.13, -(HZ + 0.44)]), X, Y, -Z, 0.24, 0.42, 0.06, 0.3), 0.5)
outline = ccw(np.array(rounded_rect(PW, PH, 0.13, 6)))
nn = normals2(outline)


def flat(o, y):
    q = outline - nn * o
    return np.column_stack([q[:, 0], np.full(len(q), y), q[:, 1] + PZ])


add("hang", "metal", outward(loft([flat(-0.070, -0.052), flat(-0.055, -0.086), flat(-0.012, -0.086), flat(0.0, -0.070), flat(0.0, 0.05), flat(-0.03, 0.08)], cap_end=True)), 0.5)
add("hang", "ceramic", outward(loft([flat(0.012, 0.0), flat(0.030, 0.018), flat(0.030, 0.20), flat(-0.02, 0.26)], cap_end=True, cap_start=True)), 0.5)
add("hang", "screen", box_at(np.array([0, -0.040, PZ]), X, Z, -Y, PW - 0.13, PH - 0.13, 0.012, 0.1), 0.5)
for sx in (-1, 1):
    for sz in (-1, 1):
        add("hang", "metal", place(lathe([(0.040, 0.0), (0.040, 0.014), (0.028, 0.024), (0.004, 0.024)], 10), np.array([sx * (PW / 2 - 0.17), -0.052, PZ + sz * (PH / 2 - 0.17)]), X, Z, -Y), 0.5)
add("hang", "glowA", box_at(np.array([0, 0.10, PZ - PH / 2 - 0.026]), X, Y, -Z, PW * 0.72, 0.05, 0.016, 0.1), 0.5)

S.finish(args.out and os.path.join(args.out, "frame.glb"), smooth=35, distance=0.8, samples=args.samples)
