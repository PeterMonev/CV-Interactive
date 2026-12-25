"""The satellites that carry the certificates.

A pane of glass in a machined frame, and beside it the spacecraft that holds it
up: foil over the electronics, mirrors that throw the heat away, a dish, star
trackers, thrusters, and an array that is a node of its own so that it can turn
after the sun.

    blender -b --factory-startup --python tools/blender/sat.py -- --out DIR
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403

ap = argparse.ArgumentParser()
ap.add_argument("--out")
ap.add_argument("--samples", type=int, default=48)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])

wipe()
rng = np.random.default_rng(41)
X, Y, Z = np.eye(3)
MATS = {n: mat(n) for n in ("hull", "white", "dark", "metal", "black", "foil", "copper", "mirror", "solar", "screen", "glowA", "glowB", "glowC", "window", "accent")}

B = Build()  # everything with proper edges
F = Build()  # what is crumpled, and has nothing else


def P(*a):
    return np.array(a, float)


def foil(node, o, x, y, w, h, m="foil", step=0.115, puff=0.050, ties=0.46):
    """A blanket: many layers thick, stitched down here and there, and creased by
    whoever put it on. The creases are real ones, each facet its own triangle."""
    n = np.cross(x, y)
    outline = rounded_rect(w, h, 0.03, 2)
    p, f = sheet(outline, spacing=step)
    d = dist(p, ccw(outline))
    free = np.clip(d / 0.07, 0, 1)
    p = p + rng.uniform(-0.34, 0.34, p.shape) * step * (d > step * 0.6)[:, None]
    nx, ny = max(1, round(w / ties)), max(1, round(h / ties))
    knots = np.array([((i + 0.5) / nx * w - w / 2, (j + 0.5) / ny * h - h / 2) for i in range(nx) for j in range(ny)])
    knots = knots + rng.uniform(-0.03, 0.03, knots.shape)
    v = p[:, None] - knots[None]
    r = np.linalg.norm(v, axis=2)
    k = r.argmin(1)
    rr = r[np.arange(len(p)), k]
    a = np.arctan2(v[np.arange(len(p)), k, 1], v[np.arange(len(p)), k, 0])
    ph = rng.uniform(0, 6.28, len(knots))[k]
    z = puff * (1 - np.exp(-((rr / 0.12) ** 2)))
    z = z + 0.016 * np.sin(a * 5 + ph) * np.exp(-((rr - 0.13) ** 2) / 0.010)
    z = (z + rng.uniform(-0.019, 0.019, len(p))) * free
    F.add(node, m, (o + p[:, :1] * x + p[:, 1:] * y + (z + 0.004)[:, None] * n, [tuple(t) for t in f]), rng.random())
    for q in knots:
        B.add(node, "metal", box_at(o + q[0] * x + q[1] * y + n * 0.002, x, y, n, 0.030, 0.030, 0.012), rng.random())


def frame(node, m, outline, profile, rnd=0.5):
    """A moulding: a profile of (inwards, up) pairs carried round an outline
    that lies in the plane of the display."""
    o = ccw(outline)
    nrm = normals2(o)
    rings = [np.column_stack([o + nrm * d, np.full(len(o), z)]) for d, z in profile]
    rings.append(rings[0])
    v, f = loft(rings)
    B.add(node, m, place((v, f), P(0, 0, 0), X, Z, -Y), rnd)


def bolt(node, o, x, y, n, r=0.022, m="metal"):
    v, f = lathe([(r, 0.0), (r, r * 0.62), (r * 0.8, r * 0.8)], 6)
    B.add(node, m, place((v, f), o, x, y, n), rng.random())


def cone(node, m, o, axis, profile, seg=20, rnd=0.5):
    """A thing turned on a lathe, standing on o and pointing along axis."""
    n = unit(np.asarray(axis, float))
    x = unit(np.cross(n, Z if abs(n[2]) < 0.9 else X))
    B.add(node, m, place(lathe(profile, seg), o, x, np.cross(n, x), n), rnd)


# --- the display -------------------------------------------------------------
W, H = 4.46, 2.20
outer = rounded_rect(W, H, 0.17, 6)
frame("sat", "metal", outer, [(0.0, -0.10), (0.0, 0.035), (0.018, 0.055), (0.090, 0.055), (0.104, 0.043), (0.150, 0.004), (0.150, -0.10)], 0.62)
# a dark channel round the outside, with the light in it
frame("sat", "black", outer, [(-0.004, -0.060), (-0.004, -0.020), (0.010, -0.020), (0.010, -0.060)])
v, f = slab(rounded_rect(W - 0.27, H - 0.27, 0.07, 4), -0.02, 0.012, 0.004, 1)
B.add("sat", "screen", place((v, f), P(0, 0, 0), X, Z, -Y))
v, f = slab(rounded_rect(W - 0.05, H - 0.05, 0.16, 5), 0.0, 0.10, 0.03, 2)
B.add("sat", "dark", place((v, f), P(0, 0.09, 0), X, -Z, Y), 0.4)
for s in (-1, 1):
    # the light runs up both sides, where it is nobody's background
    B.add("sat", "glowA", box_at(P(s * (W / 2 + 0.001), 0.040, 0), Z, Y, X * s, 1.56, 0.030, 0.012))
    for t in (-1, 1):
        # corner fittings: an angle of titanium and three bolts
        a = 0.36
        L = [(0, 0), (a, 0), (a, 0.105), (0.105, 0.105), (0.105, a), (0, a)]
        L = round_polygon(L, 0.03, 3)
        L = np.array([(s * (W / 2 - 0.004 - q[0]), t * (H / 2 - 0.004 - q[1])) for q in L])
        v, f = slab(L, 0.03, 0.074, 0.008, 1)
        B.add("sat", "dark", place((v, f), P(0, 0, 0), X, Z, -Y), rng.random())
        for q in ((0.058, 0.058), (0.27, 0.052), (0.052, 0.27)):
            bolt("sat", P(s * (W / 2 - q[0]), -0.072, t * (H / 2 - q[1])), X, Z, -Y, 0.021)
# status lamps and a camera, let into the frame
for k, m in enumerate(("glowC", "glowC", "glowB")):
    B.add("sat", m, box_at(P(1.62 + k * 0.075, -0.052, -H / 2 + 0.050), X, Z, -Y, 0.034, 0.014, 0.008))
cone("sat", "black", P(0, -0.045, H / 2 - 0.052), -Y, [(0.036, 0.0), (0.036, 0.020), (0.028, 0.026), (0.022, 0.012)], 18)
cone("sat", "screen", P(0, -0.052, H / 2 - 0.052), -Y, [(0.022, 0.0), (0.015, 0.008), (0.004, 0.011)], 14)
# ribs and boxes on the back of it
for x in (-1.5, -0.5, 0.5, 1.5):
    B.add("sat", "metal", box_at(P(x, 0.18, 0), X, -Z, Y, 0.07, 1.86, 0.07), rng.random())
for x, z, w, h, t, m in ((-1.0, 0.35, 0.74, 0.62, 0.22, "dark"), (0.98, -0.30, 0.66, 0.80, 0.18, "hull"), (0.0, 0.46, 0.6, 0.5, 0.26, "metal")):
    B.add("sat", m, box_at(P(x, 0.18, z), X, -Z, Y, w, h, t, 0.12), rng.random())

# --- the spacecraft, which goes on whichever side is away from the flight path ---
cx, cy = 3.70, 0.70
bw, bd, bh = 1.46, 1.36, 1.72  # width, depth, height
x0, x1, y0, y1, z0, z1 = cx - bw / 2, cx + bw / 2, cy - bd / 2, cy + bd / 2, -bh / 2, bh / 2
B.add("wing", "black", box_at(P(cx, y1 - 0.02, 0), X, Z, -Y, bw - 0.08, bh - 0.08, bd - 0.04, 0.05))
e = 0.055
for a in (x0, x1):
    for b in (y0, y1):
        B.add("wing", "metal", box_at(P(a, b, z0 - e / 2), X, Y, Z, e, e, bh + e, 0.25), rng.random())
for a in (x0, x1):
    for c in (z0, z1):
        B.add("wing", "metal", box_at(P(a, y0 - e / 2, c), X, -Z, Y, e, e, bd + e, 0.25), rng.random())
for b in (y0, y1):
    for c in (z0, z1):
        B.add("wing", "metal", box_at(P(x0 - e / 2, b, c), Y, Z, X, e, e, bw + e, 0.25), rng.random())
g = e + 0.01
foil("wing", P(cx, cy, z1), X, Y, bw - g, bd - g)
foil("wing", P(cx, cy, z0), X, -Y, bw - g, bd - g)
foil("wing", P(x1, cy, 0), Y, Z, bd - g, bh - g)
foil("wing", P(x0, cy, 0), -Y, Z, bd - g, bh - g)
foil("wing", P(cx, y1, 0), -X, Z, bw - g, bh - g)
# the front of it: mirrors above, foil below, and an instrument looking out
split = 0.10
v, f = slab(rounded_rect(bw - g - 0.10, z1 - split - 0.13, 0.02, 2), 0.0, 0.030, 0.006, 1)
B.add("wing", "mirror", place((v, f), P(cx, y0, (z1 + split) / 2 + 0.005), X, Z, -Y), 0.5)
foil("wing", P(cx, y0, (z0 + split) / 2 - 0.005), X, Z, bw - g, split - z0 - 0.06)
B.add("wing", "metal", box_at(P(cx, y0, split), X, Z, -Y, bw, 0.045, 0.040), 0.5)
lens = P(cx - 0.22, y0 - 0.02, -0.40)
cone("wing", "metal", lens, -Y, [(0.285, 0.0), (0.285, 0.05), (0.262, 0.07), (0.25, 0.07)], 36)
cone("wing", "dark", lens, -Y, [(0.250, 0.0), (0.250, 0.30), (0.238, 0.315), (0.218, 0.315), (0.205, 0.06)], 36)
cone("wing", "black", lens - Y * 0.05, -Y, [(0.206, 0.02), (0.14, 0.02), (0.13, 0.05), (0.10, 0.05)], 32)
cone("wing", "screen", lens - Y * 0.10, -Y, [(0.196, 0.0), (0.17, 0.028), (0.12, 0.050), (0.06, 0.062), (0.01, 0.065)], 32)
cone("wing", "copper", lens - Y * 0.315, -Y, [(0.248, 0.0), (0.248, 0.010), (0.222, 0.010), (0.222, 0.0)], 36)
for k in range(8):
    t = 2 * math.pi * k / 8
    bolt("wing", lens + P(math.cos(t) * 0.268, -0.07, math.sin(t) * 0.268), X, Z, -Y, 0.013)
# a second, smaller one, and a flat patch antenna beside it
eye2 = P(cx + 0.36, y0 - 0.02, -0.22)
cone("wing", "dark", eye2, -Y, [(0.115, 0.0), (0.115, 0.17), (0.105, 0.18), (0.09, 0.18), (0.084, 0.05)], 24)
cone("wing", "screen", eye2 - Y * 0.06, -Y, [(0.086, 0.0), (0.06, 0.018), (0.01, 0.026)], 20)
v, f = slab(rounded_rect(0.34, 0.34, 0.03, 3), 0.0, 0.045, 0.008, 1)
B.add("wing", "hull", place((v, f), P(cx + 0.38, y0 - 0.02, -0.63), X, Z, -Y), 0.6)
for i in (-1, 1):
    for j in (-1, 1):
        B.add("wing", "copper", box_at(P(cx + 0.38 + i * 0.075, y0 - 0.065, -0.63 + j * 0.075), X, Z, -Y, 0.11, 0.11, 0.006))
# thrusters: four to a block, a block on every corner that faces out
for sx, sz in ((x0, z0), (x1, z0), (x1, z1), (x0, z1)):
    s, t = (1 if sx > cx else -1), (1 if sz > 0 else -1)
    o = P(sx + s * 0.02, y0 + 0.10, sz + t * 0.02)
    B.add("wing", "hull", box_at(o - P(0, 0.09, 0), X, Z, Y, 0.17, 0.17, 0.19, 0.22), rng.random())
    for ax in (X * s, Z * t, -Y):
        cone("wing", "metal", o + ax * 0.075, ax, [(0.020, 0.0), (0.026, 0.03), (0.052, 0.095), (0.046, 0.095), (0.012, 0.02)], 14)
# the engine it got here with
cone("wing", "metal", P(cx + 0.05, cy, z0 - 0.02), -Z, [(0.30, 0.0), (0.30, 0.03), (0.16, 0.05), (0.11, 0.13), (0.16, 0.22), (0.24, 0.36), (0.285, 0.50), (0.272, 0.50), (0.10, 0.18), (0.02, 0.16)], 32)
cone("wing", "copper", P(cx + 0.05, cy, z0 - 0.27), -Z, [(0.196, 0.0), (0.200, 0.008), (0.215, 0.030), (0.205, 0.030)], 32)
# star trackers, each at its own piece of sky
for q, ax in ((P(cx - 0.42, y0 + 0.20, z1 + 0.02), unit(P(-0.45, -0.75, 0.70))), (P(cx - 0.10, y0 + 0.17, z1 + 0.02), unit(P(0.25, -0.85, 0.62)))):
    B.add("wing", "hull", box_at(q, X, Y, Z, 0.19, 0.19, 0.10, 0.2), rng.random())
    cone("wing", "dark", q + Z * 0.07, ax, [(0.055, 0.0), (0.062, 0.10), (0.100, 0.30), (0.094, 0.30), (0.05, 0.12)], 20)
    cone("wing", "screen", q + Z * 0.07 + ax * 0.12, ax, [(0.056, 0.0), (0.03, 0.012), (0.004, 0.016)], 14)
# the dish: reflector, three legs, feed
hub = P(cx + 0.40, cy + 0.12, z1 + 0.34)
look = unit(P(-0.16, -0.90, 0.40))
sx_ = unit(np.cross(look, Z))
sy_ = np.cross(look, sx_)
B.add("wing", "metal", tube([P(cx + 0.40, cy + 0.12, z1), hub - look * 0.10], 0.045, 10))
cone("wing", "dark", hub - look * 0.14, look, [(0.10, 0.0), (0.12, 0.03), (0.12, 0.09), (0.09, 0.12)], 20)
Rd, fo = 0.80, 0.44
r_ = np.linspace(0.05, Rd, 11)
inn = [(r, r * r / (4 * fo)) for r in r_]
prof = inn[::-1] + [(r, r * r / (4 * fo) - 0.022) for r in r_] + [(Rd + 0.012, Rd * Rd / (4 * fo) - 0.016), (Rd + 0.012, Rd * Rd / (4 * fo) + 0.008)]
v, f = lathe(prof + [prof[0]], 56)
B.add("wing", "white", place((v, f), hub, sx_, sy_, look), 0.7)
for r in (0.28, 0.54):
    z = r * r / (4 * fo)
    v, f = lathe([(r - 0.004, z + 0.001), (r + 0.004, z + 0.003), (r + 0.004, z - 0.004), (r - 0.004, z - 0.004), (r - 0.004, z + 0.001)], 48)
    B.add("wing", "dark", place((v, f), hub, sx_, sy_, look), 0.4)
for k in range(12):
    t = 2 * math.pi * k / 12
    q = [hub + (sx_ * math.cos(t) + sy_ * math.sin(t)) * r + look * (r * r / (4 * fo) - 0.030) for r in np.linspace(0.08, Rd - 0.02, 5)]
    B.add("wing", "metal", tube(q, 0.011, 5))
top = hub + look * (fo + 0.01)
for k in range(3):
    t = 2 * math.pi * k / 3 + math.pi / 2
    r = 0.66
    B.add("wing", "dark", tube([hub + (sx_ * math.cos(t) + sy_ * math.sin(t)) * r + look * (r * r / (4 * fo)), top + (sx_ * math.cos(t) + sy_ * math.sin(t)) * 0.05], 0.012, 6))
cone("wing", "white", top, look, [(0.075, 0.0), (0.085, 0.015), (0.085, 0.045), (0.05, 0.07)], 20)
cone("wing", "copper", hub, look, [(0.075, 0.0), (0.070, 0.07), (0.042, 0.12), (0.058, 0.24), (0.050, 0.24), (0.02, 0.12)], 20)
# a helix for whoever is close, two whips, and rails to hold on to
t = np.linspace(0, 1, 100)
B.add("wing", "copper", tube(np.column_stack([cx - 0.50 + np.cos(t * 44) * 0.062, cy + 0.38 + np.sin(t * 44) * 0.062, z1 + 0.05 + t * 0.62]), 0.0085, 5))
B.add("wing", "hull", tube([P(cx - 0.50, cy + 0.38, z1), P(cx - 0.50, cy + 0.38, z1 + 0.69)], 0.014, 6))
B.add("wing", "metal", tube([P(cx - 0.18, cy + 0.55, z1), P(cx - 0.24, cy + 0.62, z1 + 1.35)], 0.010, 5))
B.add("wing", "metal", tube([P(cx + 0.62, cy + 0.50, z0), P(cx + 0.72, cy + 0.60, z0 - 0.95)], 0.010, 5))
for z, s in ((z1 - 0.10, 1),):
    B.add("wing", "metal", tube([P(cx - 0.55, y0 - 0.01, z), P(cx - 0.55, y0 - 0.085, z), P(cx + 0.20, y0 - 0.085, z), P(cx + 0.20, y0 - 0.01, z)], 0.013, 6))
B.add("wing", "glowB", box_at(P(cx + 0.60, y0 - 0.02, z1 - 0.12), X, Z, -Y, 0.06, 0.06, 0.035))
B.add("wing", "window", box_at(P(cx + 0.60, y0 - 0.02, split + 0.10), X, Z, -Y, 0.045, 0.018, 0.02))
# two arms hold the display, with the cables between them
for z in (-0.62, 0.62):
    B.add("wing", "metal", tube([P(W / 2 - 0.12, 0.24, z), P(x0 + 0.02, y0 + 0.16, z)], 0.048, 12))
    for a in (P(W / 2 - 0.12, 0.24, z), P(x0 - 0.02, y0 + 0.155, z)):
        B.add("wing", "dark", box_at(a - P(0, 0, 0.075), X, Y, Z, 0.17, 0.15, 0.15, 0.2), rng.random())
B.add("wing", "metal", tube([P(W / 2 - 0.10, 0.24, -0.55), P(x0, y0 + 0.17, 0.55)], 0.018, 6))
B.add("wing", "metal", tube([P(W / 2 - 0.10, 0.24, 0.55), P(x0, y0 + 0.17, -0.55)], 0.018, 6))
for k in range(4):
    u = np.linspace(0, 1, 14)
    a, b = P(W / 2 - 0.05, 0.20, 0.10 - k * 0.05), P(x0 + 0.02, y0 + 0.12, 0.16 - k * 0.07)
    q = a[None] * (1 - u)[:, None] + b[None] * u[:, None]
    q[:, 2] -= np.sin(u * math.pi) * (0.07 + 0.03 * k)
    q[:, 1] -= np.sin(u * math.pi) * 0.05
    B.add("wing", ("black", "accent", "black", "copper")[k], tube(q, 0.014, 6), rng.random())
# on the inner side: a boom with a lamp and a camera, looking back at the display
B.add("wing", "metal", tube([P(-W / 2 + 0.05, 0.24, 0.0), P(-2.58, 0.24, 0.0)], 0.034, 10))
B.add("wing", "dark", tube([P(-2.55, 0.24, 0.0), P(-2.90, 0.24, 0.0)], 0.022, 8))
B.add("wing", "hull", box_at(P(-2.86, 0.24, 0), Y, Z, -X, 0.22, 0.26, 0.20, 0.18), 0.6)
cone("wing", "dark", P(-2.96, 0.14, 0.0), -Y, [(0.078, 0.0), (0.078, 0.13), (0.066, 0.14), (0.058, 0.03)], 20)
cone("wing", "screen", P(-2.96, 0.10, 0.0), -Y, [(0.06, 0.0), (0.03, 0.016), (0.004, 0.02)], 16)
B.add("wing", "glowA", box_at(P(-3.058, 0.24, 0), Y, Z, -X, 0.05, 0.17, 0.012))

# --- the array: its own node, round its own axis ---
yoke, pw, ph, gap = 0.56, 1.50, 2.24, 0.055
B.add("array", "metal", tube([P(0, 0, 0), P(0.10, 0, 0)], 0.075, 14))
for s in (-1, 1):
    B.add("array", "metal", tube([P(0.06, 0, 0), P(0.20, 0, s * 0.16), P(yoke, 0, s * 0.84)], 0.026, 8))
B.add("array", "metal", tube([P(0.36, 0, -0.48), P(0.36, 0, 0.48)], 0.018, 6))
for k in range(3):
    a = yoke + k * (pw + gap)
    mid = P(a + pw / 2, 0, 0)
    v, f = slab(rounded_rect(pw, ph, 0.02, 2), 0.0, 0.022, 0.004, 1)
    B.add("array", "solar", place((v, f), mid, X, Z, -Y), rng.random())
    v, f = slab(rounded_rect(pw, ph, 0.02, 2), 0.0, 0.014, 0.004, 1)
    B.add("array", "copper", place((v, f), mid, X, -Z, Y), rng.random())
    for z in (-0.74, 0.0, 0.74):
        B.add("array", "metal", box_at(mid + P(0, 0.012, z), X, -Z, Y, pw - 0.06, 0.030, 0.020), rng.random())
    for z in (-ph / 2, ph / 2):
        B.add("array", "metal", box_at(mid + P(0, 0.0, z), X, Y, Z * np.sign(z), pw, 0.040, 0.010), rng.random())
    if k:
        for z in (-0.74, 0.74):
            B.add("array", "metal", tube([P(a - gap / 2, -0.016, z - 0.07), P(a - gap / 2, -0.016, z + 0.07)], 0.020, 8))
            for s in (-1, 1):
                B.add("array", "dark", box_at(P(a - gap / 2 + s * 0.055, -0.020, z), X, Z, -Y, 0.085, 0.10, 0.012), rng.random())
end = yoke + 3 * pw + 2 * gap
B.add("array", "glowB", box_at(P(end, 0, ph / 2 - 0.10), Y, Z, X, 0.05, 0.10, 0.03))
B.add("array", "metal", tube([P(end, 0, 0), P(end + 0.34, 0, 0)], 0.011, 5))

root = empty("world")
NODES = {n: empty(n, (0, 0, 0), root) for n in ("sat", "wing", "array")}
bpy.context.view_layer.update()
objs = B.flush(MATS, NODES) + F.flush(MATS, NODES, smooth=9, weighted=False)
print("TRIS", sum(tris(o) for o in objs), "MESHES", len(objs), {n: sum(tris(o) for o in objs if o.parent and o.parent.name == n) for n in NODES})
if args.out:
    arr = [o for o in objs if o.parent.name == "array"]
    rest = [o for o in objs if o.parent.name != "array"]
    bake_ao(rest, arr, 0.7, args.samples)
    bake_ao(arr, rest, 0.7, args.samples)
    export(os.path.join(args.out, "sat.glb"))
