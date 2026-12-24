"""The ship that carries the visitor through the page.

A grand tourer rather than a fighter: one body from the needle of the nose to
the swallow tail, melted together the way a car is modelled in clay, and only
then cut into panels. It opens along the seams the About section talks about:
cockpit, signal bus, reactor, data core.

Only the right half is made. The page mirrors it, which halves the download.

    blender -b --factory-startup --python tools/blender/ship.py -- --out FILE.glb [--h 0.036] [--samples 48]
"""

import argparse
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403
from form import *  # noqa: E402,F403

ap = argparse.ArgumentParser()
ap.add_argument("--out")
ap.add_argument("--h", type=float, default=0.036)
ap.add_argument("--samples", type=int, default=0)
ap.add_argument("--bend", type=float, default=8.0)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
T0 = time.time()


def say(*a):
    print(f"[{time.time() - T0:6.1f}s]", *a, flush=True)


wipe()
Y = Yard(5)
rng = Y.rng

NOSE, TAIL, ROOT = 2.42, -2.78, 0.72  # where it comes apart

# --- the lines ----------------------------------------------------------------

lead = spline_open(np.array([  # the leading edge from the needle to the wing tip: x, y
    (0.0, 5.24), (0.05, 5.12), (0.125, 4.90), (0.235, 4.50), (0.34, 4.00), (0.435, 3.40), (0.53, 2.70), (0.645, 2.00), (0.80, 1.36), (1.03, 0.76),
    (1.36, 0.20), (1.80, -0.36), (2.32, -0.90), (2.86, -1.44), (3.34, -1.98), (3.70, -2.46), (3.90, -2.84), (3.985, -3.14), (4.0, -3.42),
]), 500)
_k = int(np.argmax(lead[:, 0])) + 1
lead_y = lambda x: np.interp(np.abs(x), lead[:_k, 0], lead[:_k, 1])
TRAIL = Curve((0.0, -4.02), (0.45, -3.98), (0.95, -3.62), (1.60, -3.20), (2.20, -3.06), (2.80, -3.12), (3.40, -3.27), (4.0, -3.46))
SLOPE = lambda x: (TRAIL(x + 0.01) - TRAIL(x - 0.01)) / 0.02

thick = Curve((0.0, 0.150), (0.6, 0.145), (1.2, 0.128), (1.8, 0.106), (2.4, 0.084), (3.0, 0.062), (3.5, 0.045), (4.0, 0.034))
blunt = Curve((0.0, 0.052), (1.0, 0.044), (2.5, 0.038), (4.0, 0.032))
camber = Curve((0.0, 0.0), (0.7, -0.012), (1.5, -0.040), (2.3, -0.072), (3.0, -0.120), (3.5, -0.180), (4.0, -0.270))
spine = Curve((5.25, -0.105), (4.9, -0.045), (4.5, 0.035), (4.0, 0.125), (3.4, 0.215), (2.6, 0.320), (1.6, 0.420), (0.4, 0.490), (-1.0, 0.505), (-2.2, 0.470), (-3.2, 0.400), (-4.1, 0.335))
keel = Curve((5.25, -0.125), (4.9, -0.185), (4.5, -0.235), (4.0, -0.290), (3.2, -0.360), (2.2, -0.425), (1.0, -0.470), (-0.6, -0.480), (-2.2, -0.455), (-3.2, -0.405), (-4.1, -0.340))
wide_up = Curve((5.25, 0.05), (4.9, 0.10), (4.5, 0.165), (4.0, 0.235), (3.2, 0.330), (2.2, 0.420), (1.0, 0.485), (-0.6, 0.505), (-2.2, 0.480), (-3.2, 0.430), (-4.1, 0.370))
wide_lo = Curve((5.25, 0.06), (4.5, 0.20), (3.2, 0.36), (2.2, 0.47), (1.0, 0.56), (-0.6, 0.60), (-2.2, 0.56), (-3.2, 0.48), (-4.1, 0.40))


def sheets(x, y):
    """Upper and lower surface of the wing and the hull, as heights over the plan."""
    ax = np.abs(x)
    y0 = lead_y(ax)
    k = np.clip((y0 - y) / np.maximum(y0 - TRAIL(ax), 0.05), 0, 1)
    s = step01(k, 0.35, 1.0)
    t = (1 - (1 - np.minimum(k / 0.30, 1)) ** 3) * (thick(ax) * (1 - s) + blunt(ax) * s)
    k0 = np.clip((lead_y(0.0) - y) / (lead_y(0.0) - TRAIL(0.0)), 0, 1)
    s0 = step01(k0, 0.35, 1.0)
    t0 = (1 - (1 - np.minimum(k0 / 0.30, 1)) ** 3) * (thick(0.0) * (1 - s0) + blunt(0.0) * s0)
    cam = camber(ax)
    up = cam + t + (spine(y) - t0) / (1 + (ax / wide_up(y)) ** 3.2)
    lo = cam - t * 0.9 - (-keel(y) - t0 * 0.9) / (1 + (ax / wide_lo(y)) ** 3.6)
    return up, lo


_out = np.vstack([lead, [(4.0, -7.0)]])
PLAN = Plan(np.vstack([_out, _out[::-1][:-1] * [-1, 1]]), 0.03)


def hull_sdf(p, trim=True):
    x, y, z = p.T
    u, l = sheets(x, y)

    def slope(k, far):
        # how steep the sheet is, over a base as wide as the point is far away:
        # up close the leading edge is a corner, from a distance it must not be
        e = np.clip(np.abs(far) * 0.30, 2e-3, 0.10)
        a = (sheets(x + e, y)[k] - sheets(x - e, y)[k]) / (2 * e)
        b = (sheets(x, y + e)[k] - sheets(x, y - e)[k]) / (2 * e)
        return np.sqrt(1 + a * a + b * b)

    d = np.maximum((z - u) / slope(0, z - u), (l - z) / slope(1, l - z))
    r = -PLAN.rough(x, y)  # ahead of the leading edge there is nothing, not a sheet without thickness
    by = (np.abs(r) < 0.40) & (np.abs(np.abs(x) - NX) < 0.70)
    if by.any():  # and next to a nacelle it is part of a fillet, which has to be smooth
        r = r.copy()
        w = (1 - step01(np.abs(r[by]), 0.26, 0.40)) * (1 - step01(np.abs(np.abs(x[by]) - NX), 0.55, 0.70))
        r[by] += (np.copysign(dist(np.column_stack([np.abs(x[by]), y[by]]), NEAR), r[by]) - r[by]) * w
    d = np.where(r > 0, np.hypot(np.maximum(d, 0), r), d)
    if not trim:
        return d
    ax = np.abs(x)
    return smax(d, (TRAIL(ax) - y) / np.sqrt(1 + SLOPE(ax) ** 2), 0.02)


NX, NZ, LEAN = 2.16, -0.075, math.radians(16)
NEAR = np.vstack([lead[(lead[:, 0] > 1.1) & (lead[:, 0] < 3.2)], [(3.2, 9.0), (1.1, 9.0)]])

can_a = Curve((4.42, 0.02), (4.25, 0.075), (3.95, 0.150), (3.5, 0.225), (3.0, 0.262), (2.5, 0.262), (2.0, 0.235), (1.4, 0.180), (0.8, 0.110), (0.3, 0.04))
can_b = Curve((4.42, 0.02), (4.25, 0.055), (3.95, 0.120), (3.5, 0.205), (3.0, 0.262), (2.5, 0.272), (2.0, 0.240), (1.4, 0.175), (0.8, 0.105), (0.3, 0.04))
can_z = Curve((4.42, 0.045), (4.25, 0.070), (3.95, 0.120), (3.5, 0.190), (3.0, 0.262), (2.5, 0.330), (2.0, 0.375), (1.4, 0.415), (0.8, 0.450), (0.3, 0.46))
belt = Curve((4.52, 0.40), (4.42, 0.215), (4.34, 0.142), (4.25, 0.116), (4.1, 0.128), (3.95, 0.160), (3.5, 0.255), (3.0, 0.345), (2.5, 0.42), (2.0, 0.478), (1.6, 0.535), (1.25, 0.60), (0.9, 0.68))

nac_r = Curve((1.42, 0.285), (1.2, 0.312), (0.8, 0.350), (0.2, 0.385), (-0.6, 0.405), (-1.5, 0.405), (-2.4, 0.380), (-3.1, 0.338), (-3.75, 0.290))


def canopy_sdf(x, y, z):
    q = np.clip(y, 0.3, 4.42)
    d = ellipse(x, z - can_z(q), np.maximum(can_a(q), 0.01), np.maximum(can_b(q), 0.01))
    return np.where(y != q, np.sqrt(np.maximum(d, 0) ** 2 + (y - q) ** 2), d)


def nacelle(p):
    x, y, z = p.T
    q = np.clip(y, -3.75, 1.42)
    d = (np.sqrt((np.abs(x) - NX) ** 2 + (z - NZ) ** 2) - nac_r(q)) * 0.985
    return np.where(y != q, np.sqrt(np.maximum(d, 0) ** 2 + (y - q) ** 2), d)


def stub(p):
    """What the fin turns on: a low blade growing out of the nacelle."""
    x, y, z = p.T
    ax = np.abs(x) - NX
    n = ax * math.cos(LEAN) + (z - NZ) * math.sin(LEAN)
    s = -ax * math.sin(LEAN) + (z - NZ) * math.cos(LEAN)
    k = np.clip((-1.18 - y) / 1.96, 0, 1)
    w = 0.030 + 0.034 * np.sin(np.pi * k**0.72)
    d = np.hypot(np.maximum(np.abs(y + 2.16) - 0.95, 0), np.maximum(np.abs(n) - w + 0.03, 0)) - 0.03
    return np.maximum(np.maximum(d, s - 0.70), 0.2 - s)


def body(p, trim=True):
    d = smin(hull_sdf(p, trim), canopy_sdf(*p.T), 0.16)
    d = smin(d, nacelle(p), 0.30)
    return smin(d, stub(p), 0.10)


bare = lambda p: body(p, False)  # without the cut across the trailing edge

# --- where things are ------------------------------------------------------------

X = lambda p: np.abs(p[:, 0])
MARGIN = Curve((5.3, 0.03), (4.84, 0.040), (4.3, 0.060), (3.4, 0.085), (2.0, 0.100), (0.6, 0.115), (-1.5, 0.105), (-3.5, 0.085))
GAP, LINE = 0.011, 0.030  # an ordinary shut line, and one with a light in it

ahead = lambda c, s=0.0, x0=0.0: true(lambda p, n: (p[:, 1] - c + s * (X(p) - x0)) / math.hypot(1, s))
behind = lambda c, s=0.0, x0=0.0: true(lambda p, n: (c - s * (X(p) - x0) - p[:, 1]) / math.hypot(1, s))
beyond = lambda x0, s=0.0, y0=0.0: true(lambda p, n: (X(p) - x0 - s * (p[:, 1] - y0)) / math.hypot(1, s))
within = lambda x0, s=0.0, y0=0.0: true(lambda p, n: (x0 + s * (p[:, 1] - y0) - X(p)) / math.hypot(1, s))
from_lead = lambda d: true(lambda p, n: PLAN(X(p), p[:, 1]) - d)
to_lead = lambda d: true(lambda p, n: d - PLAN(X(p), p[:, 1]))
from_trail = lambda d: true(lambda p, n: (p[:, 1] - TRAIL(X(p))) / np.sqrt(1 + SLOPE(X(p)) ** 2) - d)
to_trail = lambda d: true(lambda p, n: d - (p[:, 1] - TRAIL(X(p))) / np.sqrt(1 + SLOPE(X(p)) ** 2))
mid = lambda p: np.add(*sheets(p[:, 0], p[:, 1])) / 2
above = lambda p, n: (p[:, 2] - mid(p)) * 4
below = lambda p, n: (mid(p) - p[:, 2]) * 4
cowl = lambda w=0.46: true(lambda p, n: w - np.abs(X(p) - NX))
glass = lambda d=0.0: true(lambda p, n: p[:, 2] - belt(p[:, 1]) - d)
_edge = true(lambda p, n: PLAN(X(p), p[:, 1]) - MARGIN(p[:, 1]))
lit_edge = lambda p, n: _edge(p, n) - (LINE - GAP) / 2  # the light runs here
low_edge = _edge
tail_edge = from_trail(0.085)

say("skin")
BOX = (-0.075, -4.06, -0.62), (4.04, 4.98, 1.0)
S = kept(__file__, "# --- where things are", ("skin", args.h, args.bend), lambda: Skin(body, *BOX, args.h, args.bend, 5, 0.014, where=lambda v: (PLAN(X(v), v[:, 1]) > 0.04) | (np.abs(X(v) - NX) < 0.5)), body)
U = kept(__file__, "# --- where things are", ("under",), lambda: Skin(body, *BOX, 0.075, 0, 4), body)
# the nacelles are where thin meets round, and get a finer net of their own
C = kept(__file__, "# --- where things are", ("cowl", args.h, args.bend), lambda: Skin(body, (1.60, -3.44, -0.56), (2.74, 1.34, 0.56), 0.030, args.bend + 3, 5, 0.016, half=False), body)
say("made", len(S.t), len(U.t), len(C.t))


def panel(node, slot, *fields, lift=0.0, gap=GAP, rnd=None, r=0.035, deep=0.045, roll=0.006, fine=0, of=None):
    part = (of or S).cut(both(*fields, r=r) if len(fields) > 1 else fields[0], lift, gap, roll, deep, 2, fine)
    if part is None:
        say("nothing left of a panel on", node, slot)
    Y.add(node, slot, part, rnd)


def height(x, y, s, f=bare):
    """The skin over a point of the plan: above it (s=1) or below it (s=-1)."""
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
    z = sheets(x, y)[0 if s > 0 else 1] + s * 0.02
    for _ in range(12):
        p = np.column_stack([x, y, z])
        g = (f(p + [0, 0, 1e-3]) - f(p - [0, 0, 1e-3])) / 2e-3
        g = np.where(np.abs(g) < 0.08, 0.08 * s, g)
        z = z - np.clip(f(p) / g, -0.08, 0.08)
    return z


def orient(v, t, n):
    c = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    bad = np.sum(c * (n[t[:, 0]] + n[t[:, 1]] + n[t[:, 2]]), 1) < 0
    t = t.copy()
    t[bad] = t[bad][:, ::-1]
    return t[np.linalg.norm(c, axis=1) > 1e-11]


def weave(rows_v, rows_n, rows_e=None):
    """A grid of points, row after row, into a surface."""
    a, b = len(rows_v), len(rows_v[0])
    v, n = np.vstack(rows_v), unit(np.vstack(rows_n))
    e = np.zeros(len(v)) if rows_e is None else np.repeat(rows_e, b)
    i = np.arange(a * b).reshape(a, b)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    return v, orient(v, np.vstack([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]), n), n, e


def outline(y0, y1, step=0.042):
    """The leading edge between two stations, and which way the wing is from it."""
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(lead, axis=0), axis=1))])
    a, b = np.interp([-y0, -y1], -lead[:, 1], s)
    k = np.linspace(a, b, max(4, int((b - a) / step)))
    at = lambda q: np.column_stack([np.interp(q, s, lead[:, 0]), np.interp(q, s, lead[:, 1])])
    t = at(np.minimum(k + 0.02, s[-1])) - at(np.maximum(k - 0.02, 0))
    return at(k), unit(np.column_stack([t[:, 1], -t[:, 0]]))


def trimmed(part, *keep):
    """A part cut off square by planes: each keep(v) is positive where it stays."""
    v, t, n, e = part
    q = np.hstack([v, n, np.reshape(e, (-1, 1))])
    for k in keep:
        q, t, _ = clip(q, t, k(q[:, :3]))
    return q[:, :3], t, unit(q[:, 3:6]), q[:, 6]


def lead_strip(node, y0, y1, *keep, slot="metal", under=lambda x: 0 * x):
    """The leading edge is a part of its own, with the light running along it."""
    q, inn = outline(y0, y1)
    m = MARGIN(q[:, 1])
    out3 = np.column_stack([-inn, np.zeros(len(q))])
    rv, rn, re = [], [], []

    def at(d, s):
        xy = q + inn * d[:, None]
        p = np.column_stack([xy, height(np.maximum(xy[:, 0], 0), xy[:, 1], s)])
        return p, unit(grad(bare, p))

    zc = sheets(q[:, 0], q[:, 1])
    zc = np.add(*zc) / 2
    sink = (np.clip(under(q[:, 0]), 0, 1) * 0.016)[:, None]
    for s in (1, -1):
        w = m - (LINE if s > 0 else GAP) / 2
        p, n = at(w, s)
        rows = [(p - n * 0.045, -out3, 0.0), (p - n * 0.006, -out3 * 0.9 + n * 0.45, 1.0)]
        p1, n1 = at(w - 0.006, s)
        rows.append((p1, n1, 0.6))
        for f in (0.70, 0.42, 0.20):
            rows.append((*at(np.maximum(w * f, 0.012), s), 0.0))
        pe, ne = at(np.full(len(q), 0.010), s)
        rows.append((pe, unit(ne + out3 * 0.35), 0.9))
        pt = np.column_stack([q + inn * 0.002, zc + (pe[:, 2] - zc) * 0.55])
        rows.append((pt, unit(ne + out3 * 1.4), 1.0))
        rows = rows if s > 0 else rows[::-1]
        if s < 0:
            tip = np.column_stack([q - inn * 0.001, zc])
            rv.append(tip + out3 * -sink), rn.append(out3), re.append(1.0)
        for a, b, c in rows:
            rv.append(a - unit(b) * sink), rn.append(b), re.append(c)
    Y.add(node, slot, trimmed(weave(rv, rn, re), *keep), 0.5)
    ribbon(node, "glowB", q, inn, m - LINE * 0.9, m + LINE * 0.9, 1, 0.011, *keep)


def ribbon(node, slot, q, inn, a, b, s, depth, *keep, k=2):
    rv, rn = [], []
    for f in np.linspace(0, 1, k):
        xy = q + inn * (a * (1 - f) + b * f)[:, None]
        p = np.column_stack([xy, height(np.maximum(xy[:, 0], 0), xy[:, 1], s)])
        n = unit(grad(bare, p))
        rv.append(p - n * depth), rn.append(n)
    Y.add(node, slot, trimmed(weave(rv, rn), *keep), 0.5)


def trail_strip(node, x0, x1, slot="metal"):
    """The trailing edge: a blunt bar with the tail light let into it."""
    x = np.linspace(x0, x1, max(4, int((x1 - x0) / 0.05)))
    q = np.column_stack([x, TRAIL(x)])
    inn = unit(np.column_stack([-SLOPE(x), np.ones(len(x))]))
    back = np.column_stack([-inn, np.zeros(len(x))])
    rv, rn, re = [], [], []

    def at(d, s):
        xy = q + inn * d
        p = np.column_stack([xy, height(xy[:, 0], xy[:, 1], s)])
        return p, unit(grad(bare, p))

    zc = None
    top, tn = at(0.009, 1)
    low, ln = at(0.009, -1)
    zc = (top[:, 2] + low[:, 2]) / 2
    for s, e, en in ((1, top, tn), (-1, low, ln)):
        p, n = at(0.085 - GAP / 2, s)
        p1, n1 = at(0.079 - GAP / 2, s)
        f1 = np.column_stack([q, e[:, 2] - s * 0.009])
        f2 = np.column_stack([q, zc + s * 0.0125])
        rows = [(p - n * 0.04, -back, 0.0), (p - n * 0.006, -back + n * 0.5, 1.0), (p1, n1, 0.6), (*at(0.045, s), 0.0), (e, en, 0.5), (e + (f1 - e) * 0.5 + (en + back) * 0.002, en + back, 1.0), (f1, back, 0.6), (f2, back, 0.6),
                (f2 + np.column_stack([inn * 0.016, np.zeros(len(x))]), np.tile([0, 0, -s * 1.0], (len(x), 1)), 0.0)]
        rv, rn, re = [], [], []
        for a, b, c in rows:
            rv.append(a), rn.append(b), re.append(c)
        Y.add(node, slot, weave(rv, rn, re), 0.5)
    deep = np.column_stack([q + inn * 0.012, zc])
    Y.add(node, "glowB", weave([deep + [0, 0, 0.0125], deep - [0, 0, 0.0125]], [back, back]), 0.5)


def spin(profile, x=0.0, z=0.0, seg=48, half=False, edge=None, sharp=38.0):
    """Turned on a lathe along Y: rows of (radius, y). Normals point to the left
    of the direction the profile is drawn in, seen with the axis below."""
    pr = np.asarray(profile, float)
    d = np.diff(pr, axis=0)
    sn = unit(np.column_stack([d[:, 1], -d[:, 0]]))
    a = np.linspace(-np.pi / 2, np.pi / 2, seg // 2 + 1) if half else np.linspace(0, 2 * np.pi, seg + 1)
    c, s = np.cos(a), np.sin(a)
    vs, ts, ns, es, o = [], [], [], [], 0
    lim = math.cos(math.radians(sharp))
    ed = np.zeros(len(pr)) if edge is None else np.asarray(edge, float)
    for i in range(len(d)):
        n0 = unit(sn[i] + sn[i - 1]) if i and np.dot(sn[i], sn[i - 1]) > lim else sn[i]
        n1 = unit(sn[i] + sn[i + 1]) if i + 1 < len(d) and np.dot(sn[i], sn[i + 1]) > lim else sn[i]
        rows, nor = [], []
        for (r, y), nn in ((pr[i], n0), (pr[i + 1], n1)):
            rows.append(np.column_stack([x + c * r, np.full(len(a), y), z + s * r]))
            nor.append(np.column_stack([c * nn[0], np.full(len(a), nn[1]), s * nn[0]]))
        v, t, n, _ = weave(rows, nor)
        vs.append(v), ts.append(t + o), ns.append(n), es.append(np.repeat(ed[[i, i + 1]], len(a)))
        o += len(v)
    return np.vstack(vs), np.vstack(ts), np.vstack(ns), np.concatenate(es)


def section(y, n=60, inset=0.0, cz=0.0, xmax=None):
    """Where the skin is, going round at one station. Only the right half."""
    a = np.linspace(-np.pi / 2, np.pi / 2, n)
    r = np.linspace(0.0, 1.2, 240)
    pts = np.stack([np.cos(a)[:, None] * r, np.full((n, len(r)), y), cz + np.sin(a)[:, None] * r], -1)
    f = bare(pts.reshape(-1, 3)).reshape(n, len(r)) + inset
    if xmax is not None:
        f = np.maximum(f, pts[..., 0] - xmax)
    k = np.argmax(f > 0, axis=1)
    i = np.arange(n)
    f0, f1 = f[i, k - 1], f[i, k]
    rr = r[k - 1] + (r[k] - r[k - 1]) * (-f0 / (f1 - f0))
    return np.column_stack([np.cos(a) * rr, np.full(n, y), cz + np.sin(a) * rr])


def solid(node, slot, v, f, rnd=None, angle=38):
    v, t, n = facet(v, f, angle)
    Y.add(node, slot, (v, t, n, np.zeros(len(v))), rnd)


# --- nose --------------------------------------------------------------------------

DECK = [(1.30, 0.55), (0.30, 0.55), (-0.90, 0.55), (-2.02, 0.55)]
NAV = 4.30  # the radome starts here
off_glass = lambda p, n, g=glass(-0.040): -g(p, n)

panel("nose", "dark", above, lit_edge, ahead(NAV), behind(4.84))
panel("nose", "dark", below, low_edge, ahead(NAV), behind(4.84))
panel("nose", "hull", above, lit_edge, ahead(NOSE), behind(NAV), off_glass)
panel("nose", "dark", below, low_edge, ahead(3.30), behind(NAV))
panel("nose", "dark", below, low_edge, ahead(NOSE), behind(3.30))
panel("nose", "metal", glass(-0.040), lambda p, n, g=glass(0.0): -g(p, n), ahead(NOSE), gap=0.007, lift=0.003, roll=0.004, fine=0.014)
panel("nose", "glass", glass(0.0), ahead(3.50), gap=0.012, lift=0.002)
panel("nose", "metal", glass(0.0), ahead(3.455), behind(3.50), gap=0.006, lift=0.004, roll=0.004, r=0.004, fine=0.014)
panel("nose", "glass", glass(0.0), ahead(NOSE), behind(3.455), gap=0.012, lift=0.002)
HALF = GAP / 2
lead_strip("nose", 4.845, NOSE - 0.06, lambda v: v[:, 1] - NOSE - HALF)

ring0 = section(4.852, 61, 0.0, -0.110)
ring0 = np.vstack([ring0, ring0[-2:0:-1] * [-1, 1, 1]]) - [0, 0, -0.110]
xs = lambda y: np.interp(-y, -lead[:, 1], lead[:, 0])
turn = np.arctan2(ring0[:, 2], ring0[:, 0])
round_ = np.column_stack([np.cos(turn), np.zeros(len(turn)), np.sin(turn)])
rows = []
for y in np.linspace(4.852, 5.12, 14):  # from the section of the hull to the round of the needle
    k = (y - 4.852) / 0.268
    flat = ring0 * [1, 0, 1] * float(xs(y) / xs(4.852)) * (1 - 0.35 * k)
    rows.append(flat + (round_ * (0.075 * (1 - k) ** 1.15 + 0.0175) - flat) * float(step01(k, 0.0, 0.85)) + [0, y, -0.110])
v, t, n = facet(*loft(rows, cap_end=True), 42)
if np.sum(n * (v - [0, 4.9, -0.110])) < 0:
    t, n = t[:, ::-1], -n
t = t[v[t].mean(1)[:, 0] > 0]
Y.add("nose", "metal", (v, t, n, np.zeros(len(v))), 0.5)
Y.add("nose", "metal", spin([(0.0175, 5.10), (0.0150, 5.40), (0.0085, 5.43), (0.0050, 5.80), (0.0, 5.82)], 0, -0.111, 16, True), 0.6)
say("nose")

# --- the deck and the belly ----------------------------------------------------------

SPINE = 0.155
panel("top", "metal", glass(-0.040), lambda p, n, g=glass(0.0): -g(p, n), behind(NOSE), gap=0.007, lift=0.003, roll=0.004, fine=0.014)
panel("top", "glass", glass(0.0), behind(NOSE), gap=0.012, lift=0.002)
bounds = [ahead(NOSE)] + [ahead(c, s, SPINE) for c, s in DECK] + [ahead(TAIL)]
for i in range(5):
    front = lambda p, n, g=bounds[i]: -g(p, n)
    panel("top", "hull", above, lit_edge, front, bounds[i + 1], beyond(SPINE), within(ROOT), off_glass)
panel("top", "dark", above, behind(NOSE), ahead(0.42), within(SPINE), off_glass, lift=0.006)
panel("top", "dark", above, behind(-1.46), ahead(TAIL), within(SPINE), lift=0.006)
panel("top", "dark", above, behind(0.42), ahead(-1.46), within(SPINE), beyond(0.112), lift=0.006, r=0.004, fine=0.014)
for y in np.arange(-1.40, 0.40, 0.118):
    # louvres over the reactor, each one leaning into the next
    x = np.linspace(0, 0.108, 9)
    f, b = y + 0.050, y - 0.036
    a0, a1 = np.column_stack([x, np.full(9, f), height(x, f, 1) - 0.034]), np.column_stack([x, np.full(9, b), height(x, b, 1) + 0.010])
    solid("top", "metal", *loft([a0, a1, a1 - [0, 0, 0.012], a0 - [0, 0, 0.012], a0], closed=False), 0.5)
x = np.linspace(0, 0.12, 5)
rows = [np.column_stack([x, np.full(5, y), height(x, y, 1) - 0.075]) for y in np.linspace(-1.47, 0.43, 14)]
Y.add("top", "ember", weave(rows, [np.tile([0, 0, 1.0], (5, 1))] * 14), 0.5)
lead_strip("top", NOSE + 0.06, float(lead_y(ROOT)) - 0.4, lambda v: NOSE - HALF - v[:, 1], lambda v: ROOT - HALF - v[:, 0])

KEEL = [NOSE, 1.25, -0.10, -1.50, TAIL]
for i in range(4):
    a, b = behind(KEEL[i], -0.35 if i else 0, 0), ahead(KEEL[i + 1], -0.35 if i < 3 else 0, 0)
    panel("bottom", "dark", below, low_edge, a, b, beyond(0.15), within(ROOT))
panel("bottom", "hull", below, behind(NOSE), ahead(0.35), within(0.15), lift=0.004)
panel("bottom", "hull", below, behind(0.35), ahead(TAIL), within(0.15), lift=0.004)
say("deck")

# --- tail ------------------------------------------------------------------------------

panel("tail", "hull", above, behind(TAIL), from_trail(0.085), beyond(SPINE), within(ROOT))
panel("tail", "dark", above, behind(TAIL), from_trail(0.085), within(SPINE), lift=0.006)
panel("tail", "dark", below, behind(TAIL), from_trail(0.085), within(ROOT))
trail_strip("tail", 0.50, ROOT - 0.006)

# --- wings -------------------------------------------------------------------------------

IN, OUT = NX - 0.46, NX + 0.46
root = beyond(ROOT)
for face, edge, paint, k in ((above, lit_edge, "hull", 1), (below, low_edge, "dark", -1)):
    inner = (face, root, within(IN), edge, tail_edge)
    if k > 0:
        panel("right", paint, *inner, to_lead(0.62), from_trail(0.60))
        panel("right", paint, *inner, from_lead(0.62), from_trail(0.60), within(1.22, -0.18, -2))
        panel("right", paint, *inner, from_lead(0.62), from_trail(0.60), beyond(1.22, -0.18, -2))
    else:
        panel("right", paint, *inner, to_lead(0.95), from_trail(0.60))
        panel("right", paint, *inner, from_lead(0.95), from_trail(0.60))
    panel("right", paint, *inner, to_trail(0.60), gap=0.016)
    outer = (face, beyond(OUT), edge, tail_edge)
    panel("right", paint, *outer, to_lead(0.46), from_trail(0.44), within(3.52))
    panel("right", paint, *outer, from_lead(0.46), from_trail(0.44), within(3.52))
    panel("right", paint, *outer, to_trail(0.44), within(3.52), gap=0.016)
    panel("right", "accent" if k > 0 else "dark", *outer, beyond(3.52))
lead_strip("right", float(lead_y(ROOT)) + 0.4, float(lead_y(IN)) - 0.10, lambda v: v[:, 0] - ROOT - HALF, lambda v: IN + 0.07 - v[:, 0], under=lambda x: (x - IN + 0.012) / 0.012)
lead_strip("right", float(lead_y(OUT)) + 0.10, -3.42, lambda v: v[:, 0] - OUT + 0.07, under=lambda x: (OUT + 0.012 - x) / 0.012)
trail_strip("right", ROOT + 0.006, IN - 0.006)
trail_strip("right", OUT + 0.006, 3.97)
say("wings")

# --- nacelles ------------------------------------------------------------------------------

CUTS = [1.24, 0.42, -0.50, -0.585, -1.74, -3.13, -3.36]
FIN_AT = 0.548
stub_s = lambda p: -(X(p) - NX) * math.sin(LEAN) + (p[:, 2] - NZ) * math.cos(LEAN)
low_stub = true(lambda p, n: FIN_AT - stub_s(p))
for i, paint in enumerate(("hull", "hull", "accent", "hull", "hull", "dark")):
    panel("right", paint, cowl(), behind(CUTS[i]), ahead(CUTS[i + 1]), low_stub, r=0.02, fine=0.02 if paint == "accent" else 0, of=C)


def petals(node, x, z, r, y, count, half=False):
    """An iris of titanium: every blade its own, bowed, hotter towards the end."""
    prof = Curve((0.0, 1.04), (0.45, 1.02), (1.0, 0.80))
    inn = Curve((0.0, 0.95), (0.5, 0.92), (1.0, 0.765))
    ln = 0.62 * (r / 0.30)
    for k in range(count):
        a0 = 2 * math.pi * (k + 0.5) / count
        if half and math.cos(a0) < 0:
            continue
        w = math.pi / count * 0.93
        ks = np.linspace(0, 1, 9)
        rows, nor, ed = [], [], []
        for u, lift, tilt in ((-1, -0.022, -1.2), (-0.97, 0.0, -0.5), (-0.55, 0.0, 0), (-0.12, 0.0, 0), (-0.09, 0.007, -0.35), (0.09, 0.007, 0.35), (0.12, 0.0, 0), (0.55, 0.0, 0), (0.97, 0.0, 0.5), (1, -0.022, 1.2)):
            a = a0 + w * u
            rr = (prof(ks) * r + lift)
            rad, tan = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
            rows.append(np.outer(rr, rad) + np.outer(y - ks * ln, [0, 1, 0]) + [x, 0, z])
            sl = np.gradient(prof(ks) * r, ks * ln)
            nor.append(unit(rad + np.outer(sl, [0, 1.0, 0]) + tan * tilt))
        v, t, n, _ = weave(rows, nor)
        Y.add(node, "heat", (v, t, n, np.tile(ks, 10)), rng.random())
        # and the blade on the inside that it closes on
        rows, nor = [], []
        for u, lift in ((-1, 0), (-0.5, -0.006), (0, -0.008), (0.5, -0.006), (1, 0)):
            a = a0 + math.pi / count * u
            rad = np.array([math.cos(a), 0, math.sin(a)])
            tan = np.array([-math.sin(a), 0, math.cos(a)])
            rows.append(np.outer(inn(ks) * r + lift, rad) + np.outer(y - ks * ln * 0.985, [0, 1, 0]) + [x, 0, z])
            nor.append(np.tile(-rad + tan * u * 0.7, (9, 1)))
        v, t, n, _ = weave(rows, nor)
        Y.add(node, "heat", (v, t, n, np.tile(0.35 + ks * 0.65, 5)), rng.random())
        # lip between the two
        a = np.array([a0 - w, a0, a0 + w])
        c = np.column_stack([np.cos(a), np.zeros(3), np.sin(a)])
        o = np.array([x, y - ln, z])
        Y.add(node, "heat", (*weave([o + c * prof(1.0) * r, o + c * inn(1.0) * r + [0, ln * 0.015, 0]], [np.tile([0, -1.0, 0], (3, 1))] * 2)[:3], np.ones(6)), 0.5)
    return ln


def engine(node, x, z, r, y, count, half=False):
    """What there is behind the iris: a liner, rings that hold the flame, and the flame."""
    Y.add(node, "metal", spin([(r * 0.98, y + 0.05), (r * 1.075, y + 0.045), (r * 1.095, y + 0.02), (r * 1.095, y - 0.035), (r * 1.075, y - 0.05), (r * 1.0, y - 0.05)][::-1], x, z, 64, half, [0, 1, 0.4, 0.4, 1, 0]), 0.5)
    ln = petals(node, x, z, r, y - 0.02, count, half)
    ks = np.linspace(0, 1, 8)
    seal = Curve((0.0, 1.04), (0.45, 1.02), (1.0, 0.80))(ks) * r - 0.021
    Y.add(node, "black", spin(np.column_stack([seal, y - 0.02 - ks * ln * 0.99])[::-1], x, z, 64, half), 0.5)
    liner = [(r * 0.95, y - 0.02)]
    for k in range(6):
        yy = y + 0.02 + k * 0.075
        liner += [(r * (0.93 - k * 0.012), yy), (r * (0.93 - k * 0.012), yy + 0.05), (r * (0.89 - k * 0.012), yy + 0.056)]
    Y.add(node, "black", spin(liner[::-1], x, z, 48, half), 0.5)
    end = liner[-1][1]
    Y.add(node, "engine", spin([(0.0, end - 0.01), (r * 0.87, end - 0.01)], x, z, 40, half), 0.5)
    for q in (0.24, 0.48, 0.72):
        g = r * 0.028
        Y.add(node, "dark", spin([(r * q - g, end - 0.10), (r * q, end - 0.055), (r * q + g, end - 0.10), (r * q, end - 0.072), (r * q - g, end - 0.10)][::-1], x, z, 40, half), 0.5)
    for k in range(12):
        a = 2 * math.pi * (k + 0.5) / 12
        if half and math.cos(a) < 0:
            continue
        rad, tan = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
        solid(node, "dark", *box_at(np.array([x, end - 0.08, z]) + rad * r * 0.52, tan, rad, np.array([0, 1.0, 0]), 0.009, r * 0.70, 0.02))
    Y.add(node, "dark", spin([(0.0, end - 0.20), (r * 0.05, end - 0.16), (r * 0.11, end - 0.06), (r * 0.12, end)], x, z, 24, half), 0.5)
    return y - ln


Y.add("right", "black", spin([(0.27, -3.385), (0.334, -3.385)], NX, NZ, 48), 0.5)
q = section(-3.93, 40, 0.035, 0.0, 0.49)
v, t, n = facet(np.vstack([[0, -3.93, 0], q]), [(0, i + 2, i + 1) for i in range(39)])
Y.add("tail", "black", (v, t if n[0, 1] < 0 else t[:, ::-1], np.tile([0, -1.0, 0], (len(v), 1)), np.zeros(len(v))), 0.5)
print("jet right", engine("right", NX, NZ, 0.300, -3.42, 18))
print("jet tail", engine("tail", 0.0, 0.0, 0.330, -3.98, 20, True))

# the way in: a blade of a lip, a spike to bring the air to its senses, a fan
Y.add("right", "metal", spin([(0.300, 1.232), (0.2955, 1.30), (0.2860, 1.40), (0.2790, 1.432), (0.2735, 1.432), (0.2680, 1.40), (0.2600, 1.28), (0.2500, 1.08)], NX, NZ, 72, False, [0, 0, 0.6, 1, 1, 0.6, 0, 0]), 0.5)
Y.add("right", "black", spin([(0.2500, 1.08), (0.2380, 0.84), (0.2300, 0.62)], NX, NZ, 48), 0.5)
Y.add("right", "metal", spin([(0.0, 1.93), (0.012, 1.90), (0.050, 1.70), (0.098, 1.50)][::-1], NX, NZ, 48, False, [1, 0.5, 0, 0][::-1]), 0.4)
Y.add("right", "dark", spin([(0.098, 1.495), (0.1000, 1.485), (0.1220, 1.385)][::-1], NX, NZ, 48), 0.4)
Y.add("right", "metal", spin([(0.1235, 1.380), (0.1430, 1.27), (0.1520, 1.12), (0.1480, 0.95), (0.1250, 0.72)][::-1], NX, NZ, 48), 0.6)
Y.add("right", "glowA", spin([(0.2360, 0.80), (0.2250, 0.80), (0.2250, 0.775), (0.2360, 0.775)], NX, NZ, 48), 0.5)
Y.add("right", "black", spin([(0.0, 0.64), (0.235, 0.64)][::-1], NX, NZ, 32), 0.5)
for k in range(22):
    a = 2 * math.pi * k / 22
    rad, tan = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0.0, math.cos(a)])
    rows, nor = [], []
    for u in np.linspace(0, 1, 5):
        tw = math.radians(28 + 34 * u)
        ch = tan * math.cos(tw) + np.array([0, 1.0, 0]) * math.sin(tw)
        nn = np.cross(ch, rad)
        o = np.array([NX, 0.70, NZ]) + rad * (0.115 + 0.115 * u)
        rows.append(np.array([o - ch * 0.030, o + nn * 0.005, o + ch * 0.030]))
        nor.append(np.array([nn - ch * 0.4, nn, nn + ch * 0.4]))
    Y.add("right", "metal", weave(rows, nor), rng.random())
for k in range(4):
    a = math.pi / 4 + math.pi / 2 * k
    rad, tan = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0.0, math.cos(a)])
    solid("right", "metal", *box_at(np.array([NX, 1.06, NZ]) + rad * 0.14, tan, np.array([0, 1.0, 0]), rad, 0.012, 0.15, 0.105))
say("engines")

# --- fins ------------------------------------------------------------------------------------

FA, FB = np.array([-math.sin(LEAN), 0, math.cos(LEAN)]), np.array([math.cos(LEAN), 0, math.sin(LEAN)])
F0, F1 = 0.572, 1.56


def fin(slot, c0, c1, h0, h1, rnd, grow=0.0, node="right"):
    up, dn, nu, nd = [], [], [], []
    hs = np.linspace(h0, h1, max(2, int((h1 - h0) / 0.09)))
    cs = np.linspace(0, 1, 13) ** (1.6 if c0 == 0 else 1.0) * (c1 - c0) + c0
    rows, nor, ed = [], [], []

    def at(h, c, s):
        k = (h - F0) / (F1 - F0)
        front, back = -1.24 - 1.42 * k, -3.10 - 0.44 * k
        th = (0.050 * (1 - k) + 0.017 * k) * (1 - (1 - min(c / 0.35, 1)) ** 2.6) * (1 - 0.80 * float(step01(c, 0.3, 1.0))) + 0.0012 + grow
        return np.array([NX, front + (back - front) * c, NZ]) + FA * h + FB * th * s

    e = 0.004
    loop = [(c, 1) for c in cs] + [(c, -1) for c in cs[::-1]]
    for h in hs:
        r, m = [], []
        for c, s in loop:
            p = at(h, c, s)
            a, b = at(h + e, c, s) - at(h - e, c, s), at(h, min(c + e, 1), s) - at(h, max(c - e, 0), s)
            r.append(p), m.append(unit(np.cross(a, b)) * 1.0)
        m = np.array(m)
        m *= np.sign(np.sum(m * FB, 1) * np.array([s for _, s in loop]))[:, None]
        if c0 == 0:
            m[0] = m[-1] = [0, 1.0, 0]
        r.append(r[0]), rows.append(np.array(r)), nor.append(np.vstack([m, m[:1]]))
    v, t, n, _ = weave(rows, nor)
    Y.add(node, slot, (v, t, n, np.zeros(len(v))), rnd)
    for h, s in ((h0, -1), (h1, 1)):
        r = np.array([at(h, c, q) for c, q in loop])
        solid(node, slot, r, [tuple(range(len(r)))[:: s]], rnd)
    back = np.array([[at(h, c1, 1), at(h, c1, -1)] for h in hs])
    solid(node, slot, *loft(list(back), closed=False), rnd)


k = np.linspace(0, 1, 40)
ys = -1.18 - 1.96 * k
w = np.minimum(0.064, 0.030 + 0.034 * np.sin(np.pi * k**0.72)) * np.sqrt(np.clip(1 - np.abs(2 * k - 1) ** 40, 0, 1))
o = np.array([NX, 0, NZ]) + FA * (FIN_AT - 0.004) + np.outer(ys, [0, 1.0, 0])
Y.add("right", "dark", weave([o + np.outer(w, FB), o - np.outer(w, FB)], [np.tile(FA, (40, 1))] * 2), 0.5)
FT = 1.392
fin("metal", 0.0, 0.085, F0, FT, 0.5)
fin("hull", 0.092, 0.655, F0, FT, 0.5)
fin("hull", 0.664, 0.985, F0 + 0.03, FT, 0.8)
fin("accent", 0.0, 0.985, FT + 0.010, F1, 0.5)
rows = []
for h in np.linspace(F0 + 0.05, FT, 14):
    k = (h - F0) / (F1 - F0)
    o = np.array([NX, -3.10 - 0.44 * k + 0.012, NZ]) + FA * h
    rows.append(np.array([o + FB * 0.0065, o + FB * 0.0065 - [0, 0.012, 0], o - FB * 0.0065 - [0, 0.012, 0], o - FB * 0.0065]))
solid("right", "glowB", *loft(rows, closed=True, cap_start=True, cap_end=True))
say("fins")

# --- lights and probes --------------------------------------------------------------------------

for x in (2.82, 3.02, 3.22, 3.42):
    y = float(TRAIL(x))
    z = float(np.mean(sheets(np.array([x]), np.array([y + 0.02]))))
    solid("right", "metal", *tube([(x, y + 0.01, z), (x + 0.012, y - 0.16, z - 0.004)], [0.0035, 0.0012], 5))
q, inn = outline(-2.98, -3.24, 0.03)
rv, rn = [], []
for a in np.linspace(-1.3, 1.3, 7):
    zc = np.add(*sheets(q[:, 0], q[:, 1])) / 2
    swell = np.sin(np.linspace(0, np.pi, len(q))) ** 0.5
    o = np.column_stack([-inn, np.zeros(len(q))])
    rv.append(np.column_stack([q + inn * 0.012, zc]) + (o * math.cos(a) * 0.030 + np.array([0, 0, 1.0]) * math.sin(a) * 0.018) * swell[:, None])
    rn.append(o * math.cos(a) + np.array([0, 0, 1.0]) * math.sin(a))
Y.add("right", "nav", weave(rv, rn), 0.5)

# --- cockpit ----------------------------------------------------------------------------------------


def lathe_box(node, slot, o, x, y, z, sx, sy, sz, r=0.25, rnd=None):
    """A cushion: a box with everything rounded off. Kept whole if it stands beside the middle."""
    o, c = np.asarray(o, float), min(sx, sy) * r
    rows = []
    for k in (0, 0.5, 1.0):
        a = math.pi / 2 * k
        rows.append((rounded_rect(sx - 2 * c * (1 - math.cos(a)) * 0.9, sy - 2 * c * (1 - math.cos(a)) * 0.9, c, 4), sz - c + c * math.sin(a)))
    rows.insert(0, (rounded_rect(sx, sy, c, 4), 0.0))
    v, f = loft([np.column_stack([q, np.full(len(q), h)]) for q, h in rows], cap_end=True)
    v = o + v[:, :1] * np.asarray(x) + v[:, 1:2] * np.asarray(y) + v[:, 2:] * np.asarray(z)
    v, t, n = facet(v, f, 60)
    if abs(o[0]) < 1e-6:  # on the middle: only the half that is ours
        v, t, fresh = clip(np.hstack([v, n]), t, v[:, 0] + 1e-6)
        v, n = v[:, :3], unit(v[:, 3:])
        v[np.abs(v[:, 0]) < 1e-5, 0] = 0
    Y.add(node, slot, (v, t, n, np.zeros(len(v))), rnd)


def belt_x(y, up=0.0):
    """How wide the canopy is where the glass starts."""
    y = np.atleast_1d(np.asarray(y, float))
    z = belt(y) + up
    lo, hi = np.zeros(len(y)), np.full(len(y), 0.7)
    for _ in range(30):
        m = (lo + hi) / 2
        out = body(np.column_stack([m, y, z])) > 0
        hi, lo = np.where(out, m, hi), np.where(out, lo, m)
    return lo


EX, EY, EZ = np.eye(3)
ys = np.linspace(4.17, NOSE + 0.012, 34)
w = belt_x(ys, 0.004)
edge_ = np.column_stack([w, ys, belt(ys) + 0.004])
well = np.maximum(np.minimum(w - 0.045, 0.172) * step01(ys, 4.0, 3.70) * step01(ys, 2.44, 2.52), 0.0)
ledge = np.column_stack([well, ys, belt(ys) - 0.006])
floor = np.minimum(ledge[:, 2] - 0.012, 0.085 + 0.02 * (ys - 3))
deck_ = [edge_, edge_ - [0.012, 0, 0.010], ledge]
Y.add("nose", "dark", weave(deck_, [np.tile(EZ, (34, 1))] * 3), 0.3)
wall = np.column_stack([well * 0.90, ys, floor])
Y.add("nose", "black", weave([ledge, wall], [np.tile([-1.0, 0, 0.2], (34, 1))] * 2), 0.3)
Y.add("nose", "black", weave([wall, wall * [0, 1, 1]], [np.tile(EZ, (34, 1))] * 2), 0.3)
Y.add("nose", "glowA", weave([ledge + [-0.001, 0, -0.012], ledge + [-0.001, 0, -0.018]], [np.tile([-1.0, 0, 0], (34, 1))] * 2), 0.5)
# the panel in front, and what it says
tilt = lambda a: (np.array([0, -math.sin(math.radians(a)), math.cos(math.radians(a))]), np.array([0, math.cos(math.radians(a)), math.sin(math.radians(a))]))
up_, fw = tilt(38)
lathe_box("nose", "dark", (0, 3.60, 0.10), EX, EZ, -EY, 0.30, 0.16, 0.07, 0.2, 0.4)
lathe_box("nose", "dark", (0, 3.70, 0.165), EX, EY, EZ, 0.33, 0.26, 0.045, 0.3, 0.7)
for x, sx, m in ((0.0, 0.10, "glowA"), (0.098, 0.074, "glowB")):
    q = np.array([(-sx / 2, -0.035), (sx / 2, -0.035), (sx / 2, 0.035), (-sx / 2, 0.035)]) * 0.94
    p = np.array([x, 3.518, 0.158]) + q[:, :1] * EX + q[:, 1:] * EZ
    p[:, 0] = np.maximum(p[:, 0], 0)
    Y.add("nose", m, (p, np.array([[0, 1, 2], [0, 2, 3]]), np.tile(-EY, (4, 1)), np.zeros(4)), 0.5)
lathe_box("nose", "dark", (0.0, 3.16, 0.085), EX, EY, EZ, 0.066, 0.56, 0.085, 0.25, 0.4)
solid("nose", "metal", *tube([(0.0, 3.50, 0.150), (0.018, 3.40, 0.176), (0.060, 3.37, 0.186), (0.078, 3.375, 0.205)], 0.0085, 8))
# two chairs, one behind the other
for y0 in (3.10, 2.70):
    u, n_ = tilt(20)
    z0 = 0.095 + (3.10 - y0) * 0.16
    lathe_box("nose", "seat", (0, y0 + 0.10, z0), EX, EY, EZ, 0.176, 0.20, 0.050, 0.3, 0.5)
    lathe_box("nose", "seat", (0, y0 - 0.055, z0 + 0.150), EX, u, n_, 0.168, 0.26, 0.048, 0.32, 0.6)
    lathe_box("nose", "seat", (0, y0 - 0.108, z0 + 0.300), EX, u, n_, 0.088, 0.070, 0.045, 0.4, 0.7)
    lathe_box("nose", "accent", (0, y0 - 0.050, z0 + 0.150), EX, u, n_, 0.028, 0.25, 0.0525, 0.3, 0.5)
    for sy, sz, o in ((0.24, 0.074, (0.082, y0 - 0.047, z0 + 0.140)),):
        lathe_box("nose", "seat", o, EX, u, n_, 0.034, sy, sz, 0.45, 0.4)
    lathe_box("nose", "seat", (0.082, y0 + 0.10, z0 + 0.02), EX, EY, EZ, 0.032, 0.20, 0.050, 0.45, 0.4)
# behind them the glass has nothing to show
ys = np.linspace(NOSE - 0.012, 1.262, 26)
w = belt_x(ys, 0.004)
e_ = np.column_stack([w, ys, belt(ys) + 0.004])
Y.add("top", "dark", weave([e_, e_ * [0, 1, 1]], [np.tile(EZ, (26, 1))] * 2), 0.3)
for y in np.arange(1.62, 2.40, 0.13):
    lathe_box("top", "metal", (0, y, float(belt(y)) + 0.004), EX, EY, EZ, float(belt_x(y)[0]) * 1.5, 0.05, 0.02, 0.3)

# --- the frames the skin hangs on, and the faces it parts at -------------------------------------------


def ring_frame(y, a=0.085, b=0.160, w=0.030, slot="metal"):
    out, in_ = section(y, 41, a, -0.03, 0.62), section(y, 41, b, -0.03, 0.56)
    rows = [out + [0, w / 2, 0], out - [0, w / 2, 0], in_ - [0, w / 2, 0], in_ + [0, w / 2, 0], out + [0, w / 2, 0]]
    solid("frame", slot, *loft(rows, closed=False), 0.5, 30)
    lip = section(y, 41, a + 0.004, -0.03, 0.62), section(y, 41, a + 0.018, -0.03, 0.62)
    for s in (1, -1):
        rows = [lip[0] + [0, s * w / 2, 0], lip[0] + [0, s * (w / 2 + 0.014), 0], lip[1] + [0, s * (w / 2 + 0.014), 0], lip[1] + [0, s * w / 2, 0]]
        solid("frame", "dark", *loft(rows if s > 0 else rows[::-1], closed=False), 0.6, 30)


for y in (-2.62, -1.72, -0.98, 0.92, 1.62, 2.28):
    ring_frame(y)
for i in (6, 15, 25, 34):
    path = np.array([section(y, 41, 0.120, -0.03, 0.60)[i] for y in np.linspace(TAIL + 0.03, NOSE - 0.03, 22)])
    solid("frame", "metal" if i % 2 else "dark", *tube(path, 0.0155, 8), 0.5, 60)
    if i in (15, 25):
        solid("frame", "glowA" if i == 15 else "glowB", *tube(path * [0.94, 1, 0.94], 0.0045, 5), 0.5, 80)


def bulkhead(node, y, s, light):
    """The face a part of the ship closes with. s: the way it looks along Y."""
    cz = -0.03
    face = lambda v, f: Y.add(node, "dark", (lambda a, t, n: (a, t, n, np.zeros(len(a))))(*facet(v, f, 30)), 0.35)
    q = [section(y, 61, d, cz, 0.70) for d in (0.030, 0.052, 0.060, 0.090, 0.098)]
    h = [0.0, 0.028, 0.034, 0.034, 0.006]
    rows = [a + [0, s * b, 0] for a, b in zip(q, h)]
    solid(node, "metal", *loft(rows if s < 0 else rows[::-1], closed=False), 0.5, 30)
    c = np.array([[0, y + s * 0.006, cz]])
    f = [(0, i + 2, i + 1) if s < 0 else (0, i + 1, i + 2) for i in range(60)]
    face(np.vstack([c, rows[-1]]), f)
    disc = lambda prof, m, seg=56: Y.add(node, m, spin([(r, y + s * k) for r, k in (prof if s > 0 else prof)][:: (-1 if s > 0 else 1)], 0, cz, seg, True), 0.5)
    disc([(0.0, 0.020), (0.085, 0.020), (0.10, 0.038), (0.150, 0.038), (0.160, 0.006)], "metal")
    disc([(0.0, 0.024), (0.055, 0.024), (0.062, 0.018)], light)
    disc([(0.190, 0.006), (0.196, 0.040), (0.210, 0.052), (0.262, 0.052), (0.276, 0.040), (0.282, 0.006)], "dark")
    disc([(0.286, 0.006), (0.286, 0.022), (0.298, 0.022), (0.298, 0.006)], light)
    out = np.array([0, s * 1.0, 0])
    for k in range(8):
        a = 2 * math.pi * (k + 0.5) / 8
        if math.cos(a) < 0:
            continue
        r = np.array([math.cos(a), 0, math.sin(a)])
        o = np.array([0, y, cz])
        solid(node, "metal", *tube([o + r * 0.236 + out * 0.03, o + r * 0.236 + out * 0.105], [0.021, 0.016], 12), 0.5, 40)
        solid(node, "metal", *tube([o + r * 0.236 + out * 0.105, o + r * 0.236 + out * 0.112], [0.010, 0.006], 12), 0.5, 40)
    k = 0
    for a in np.linspace(-1.45, 1.45, 15):
        r = np.array([math.cos(a), 0, math.sin(a)])
        far = float(np.interp(a, np.linspace(-np.pi / 2, np.pi / 2, 61), np.hypot(rows[-1][:, 0], rows[-1][:, 2] - cz)))
        ln = far - 0.03 - 0.312
        if ln < 0.03:
            continue
        t_ = np.cross(out, r)
        for j in range(max(1, int(ln / 0.10))):
            m = min(0.085, ln)
            solid(node, ("dark", "metal", "hull")[k % 3], *box_at(np.array([0, y + s * 0.004, cz]) + r * (0.318 + m / 2 + j * 0.10), r, t_, out, m * 0.86, 0.040, 0.014 + 0.012 * (k % 4)), None)
            k += 1


bulkhead("nose", NOSE, -1, "glowA")
bulkhead("tail", TAIL, 1, "glowC")

# the face of a wing where it leaves the hull
ys = np.linspace(float(lead_y(ROOT)) - 0.12, float(TRAIL(ROOT)) + 0.10, 70)
x0 = ROOT + 0.014
hi, lo_ = height(x0, ys, 1) - 0.030, height(x0, ys, -1) + 0.030
holes = [(0.55, 0.095), (-0.02, 0.120), (-0.62, 0.125), (-1.24, 0.120), (-1.84, 0.105), (-2.40, 0.080)]
mid_z = lambda y: float((np.interp(-y, -ys, hi) + np.interp(-y, -ys, lo_)) / 2)
circle = lambda c, r, n=28: np.array([(c[0] + r * math.cos(a), c[1] + r * math.sin(a)) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)])
v, t = sheet(np.vstack([np.column_stack([ys, hi]), np.column_stack([ys, lo_])[::-1]]), [circle((y, mid_z(y)), r) for y, r in holes], spacing=0.16)
v3 = np.column_stack([np.full(len(v), x0), v])
Y.add("right", "dark", (v3, orient(v3, t, np.tile(-EX, (len(v), 1))), np.tile(-EX, (len(v), 1)), np.zeros(len(v))), 0.5)
back = np.vstack([np.column_stack([np.full(70, x0 + 0.055), ys, hi]), np.column_stack([np.full(70, x0 + 0.055), ys, lo_])])
Y.add("right", "black", weave([back[:70], back[70:]], [np.tile(-EX, (70, 1))] * 2), 0.5)


def spin_x(profile, x, y, z, seg=32):
    v, t, n, e = spin(profile, 0, 0, seg)
    sw = lambda a: np.column_stack([-a[:, 1], a[:, 0], a[:, 2]])
    return sw(v) + [x, y, z], t, sw(n), e


for y, r in holes:
    Y.add("right", "metal", spin_x([(r + 0.014, 0.0), (r + 0.012, 0.010), (r, 0.012), (r - 0.006, 0.004), (r - 0.006, -0.05)], x0, y, mid_z(y)), 0.5)
for y in (0.28, -0.32, -0.93, -1.54, -2.12):
    Y.add("right", "metal", spin_x([(0.034, 0.0), (0.032, 0.045), (0.024, 0.055), (0.0, 0.055)], x0, y, mid_z(y), 24), 0.5)
    Y.add("right", "glowA" if y > -1 else "glowB", spin_x([(0.046, 0.003), (0.040, 0.006), (0.036, 0.003)], x0, y, mid_z(y), 24), 0.5)

# --- what is inside --------------------------------------------------------------------------------------


class Whole:
    """The older modules were written whole and with another set of tools."""

    def add(self, node, slot, part, rnd=0.5, edge=None, mirror=None):
        v, t, n = facet(part[0], part[1], 45)
        Y.add(node, slot, (v, t, n, np.zeros(len(v))), rnd)


def ring(profile, seg=48):
    """Lathe along Y from (radius, y) pairs."""
    v, f = lathe([(r, y) for r, y in profile], seg)
    return np.column_stack([v[:, 0], v[:, 2], -v[:, 1]]), f


B = Whole()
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

# --- what the panels are laid on ---------------------------------------------------------------------


def under_depth(v):
    up, lo = sheets(v[:, 0], v[:, 1])
    return np.where(np.abs(X(v) - NX) < 0.44, 0.040, np.minimum(0.040, 0.40 * (up - lo)))


body_only = lambda p, n: 0.6 - np.abs(p[:, 0])
no_glass = lambda p, n, g=glass(0.02): -g(p, n)
no_window = lambda p, n: np.maximum(np.maximum(X(p) - 0.115, np.maximum(p[:, 1] - 0.41, -1.45 - p[:, 1])), -p[:, 2])
near = from_lead(0.035)
for node, fields in {
    "nose": (ahead(NOSE + 0.004), behind(4.86), near, no_glass),
    "top": (above, behind(NOSE - 0.004), ahead(TAIL + 0.004), within(ROOT - 0.004), near, no_glass, no_window),
    "bottom": (below, behind(NOSE - 0.004), ahead(TAIL + 0.004), within(ROOT - 0.004), near),
    "tail": (behind(TAIL - 0.004), within(ROOT - 0.004), from_trail(0.02)),
    "right": (beyond(ROOT + 0.004), lambda p, n: np.maximum(np.minimum(near(p, n), tail(p, n)), cowl(0.40)(p, n)), behind(1.24), ahead(-3.37), lambda p, n: 0.43 - stub_s(p)),
}.items():
    tail = from_trail(0.02)
    part = U.under(both(*fields, r=0.004), under_depth, node in ("top", "bottom", "nose", "tail"))
    Y.add(node, "shell", part, 0.5)
say("under")

# --- write -------------------------------------------------------------------------------------------

NODES = {
    "nose": (0, NOSE, 0), "tail": (0, TAIL, 0), "top": (0, 0, 0.3), "bottom": (0, 0, -0.3), "right": (ROOT, 0, 0), "frame": (0, 0, 0),
    "bus": (0, 1.55, 0), "core": (0, -0.03, 0), "data": (0, -1.85, 0), "gima": (0, -0.03, 0), "gimb": (0, -0.03, 0), "gimc": (0, -0.03, 0),
}
M = Y.joined()


def bake(samples, reach=1.1):
    """How much of the surroundings every point can see. Done with the ship
    standing open, or the faces it parts at would come out black."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.render.threads_mode, sc.render.threads = "FIXED", 6
    sc.world = bpy.data.worlds.new("w")
    sc.world.light_settings.distance = reach
    apart = {"nose": (0, 5, 0), "tail": (0, -5, 0), "top": (0, 0, 5), "bottom": (0, 0, -5), "right": (7, 0, 0), "bus": (0, 1, 0), "data": (0, -1, 0), "gima": (0, 60, 0), "gimb": (0, 70, 0), "gimc": (0, 80, 0), "frame": (0, 40, 0)}
    made = []
    for (node, slot), (v, t, n, c) in M.items():
        if slot in ("glass", "engine", "nav", "ember", "reactor") or slot.startswith("glow"):
            continue
        me = bpy.data.meshes.new(node + slot)
        me.vertices.add(len(v)), me.loops.add(len(t) * 3), me.polygons.add(len(t))
        me.vertices.foreach_set("co", (v + apart.get(node, (0, 0, 0))).astype("f4").ravel())
        me.loops.foreach_set("vertex_index", t.astype("i4").ravel())
        me.polygons.foreach_set("loop_start", np.arange(0, len(t) * 3, 3, dtype="i4"))
        me.update()
        me.shade_smooth()
        me.normals_split_custom_set_from_vertices([tuple(q) for q in unit(n)])
        me.color_attributes.active_color = me.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
        ob = bpy.data.objects.new(node + slot, me)
        sc.collection.objects.link(ob)
        ob.select_set(True)
        if node in ("nose", "tail", "top", "bottom", "frame"):
            other = bpy.data.objects.new(node + slot + "-", me)
            other.scale = (-1, 1, 1)
            sc.collection.objects.link(other)
        made.append(((node, slot), ob))
    bpy.context.view_layer.objects.active = made[0][1]
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS", use_clear=True)
    for key, ob in made:
        v, t, n, c = M[key]
        a = np.empty(len(v) * 4)
        ob.data.color_attributes["AO"].data.foreach_get("color", a)
        a = a[0::4]
        # what is left of the noise goes when neighbours compare notes
        e = edges_of(t)
        deg = np.bincount(e.ravel(), minlength=len(v)) + 2.0
        for _ in range(2):
            q = a * 2
            np.add.at(q, e[:, 0], a[e[:, 1]])
            np.add.at(q, e[:, 1], a[e[:, 0]])
            a = q / deg
        c[:, 0] = a


if args.samples:
    bake(args.samples)
    say("occlusion")
for k, (v, t, n, c) in sorted(M.items(), key=lambda q: -len(q[1][1])):
    print(f"{k[0]:7s} {k[1]:7s} {len(v):7d} v {len(t):7d} t")
print("TRIANGLES", sum(len(m[1]) for m in M.values()), "for one half")
if args.out:
    write_glb(args.out, M, NODES)
say("written")
