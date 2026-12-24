"""Everything the ship meets on the way: the jump gate, the ring station, the
satellites that carry the certificates, the frames the projects are shown in,
and the rocks.

    blender -b --factory-startup --python tools/blender/world.py -- --out DIR [--shots DIR] [--only gate,station]
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403

ap = argparse.ArgumentParser()
ap.add_argument("--out")
ap.add_argument("--shots")
ap.add_argument("--only", default="gate,station,sat,frame,rocks")
ap.add_argument("--samples", type=int, default=48)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
ONLY = args.only.split(",")

wipe()
rng = np.random.default_rng(29)

CYAN, PINK, MINT = (0.0, 0.78, 1.0), (1.0, 0.05, 0.58), (0.11, 0.82, 0.66)
MATS = {
    "hull": mat("hull", (0.62, 0.66, 0.76), 0.36, 0.0, 0.5),
    "dark": mat("dark", (0.030, 0.036, 0.062), 0.42, 0.55),
    "accent": mat("accent", (0.86, 0.015, 0.30), 0.35, 0.0, 0.8),
    "metal": mat("metal", (0.50, 0.53, 0.62), 0.28, 1.0),
    "black": mat("black", (0.008, 0.009, 0.014), 0.55, 0.2),
    "solar": mat("solar", (0.010, 0.020, 0.075), 0.16, 0.6, 1.0),
    "screen": mat("screen", (0.004, 0.006, 0.012), 0.10, 0.0, 1.0),
    "rock": mat("rock", (0.11, 0.10, 0.13), 0.85),
    "glowA": mat("glowA", CYAN, 0.5, emit=CYAN, strength=9),
    "glowB": mat("glowB", PINK, 0.5, emit=PINK, strength=9),
    "glowC": mat("glowC", MINT, 0.5, emit=MINT, strength=8),
    "window": mat("window", (0.9, 0.95, 1.0), 0.5, emit=(0.75, 0.92, 1.0), strength=5),
}


def metric(S, v, u):
    _, tv, tu, _ = S.frame(np.array([[v, u]]))
    return np.linalg.norm(tv), np.linalg.norm(tu)


def at(S, v, u):
    return (k[0] for k in S.frame(np.array([[v, u]])))


def panels(B, node, S, v0, v1, u0, u1, paint, k=1.0, big=0.95, small=0.27, stop=0.22, bays=0.08, chance=0.35, detail=0.6):
    """Plating at any size: k is how many times larger than the ship's own."""
    sv, su = metric(S, (v0 + v1) / 2, (u0 + u1) / 2)
    for c in cells(v0, v1, u0, u1, sv, su, rng, big * k, small * k, stop):
        w, h = (c[1] - c[0]) * sv, (c[3] - c[2]) * su
        if rng.random() < bays:
            for _ in range(int(rng.integers(5, 11))):
                q = np.array([[c[0] + (c[1] - c[0]) * rng.uniform(0.15, 0.85), c[2] + (c[3] - c[2]) * rng.uniform(0.15, 0.85)]])
                p, tv, tu, n = (z[0] for z in S.frame(q))
                x = unit(tv)
                B.add(node, rng.choice(["metal", "dark", "black"]), box_at(p - n * 0.05 * k, x, unit(np.cross(n, x)), n,
                      min(w * 0.5, rng.uniform(0.06, 0.24) * k), min(h * 0.5, rng.uniform(0.06, 0.3) * k), rng.uniform(0.05, 0.12) * k), rng.random())
            continue
        poly = cell_poly(c, sv, su, 0.018 * k, rng, 0.08 * k, chance, 0.0)
        if poly is None:
            continue
        t = 0.028 * k * rng.choice([0.7, 1.0, 1.0, 1.3])
        B.add(node, paint(), plate(S, poly, t, 0.04 * k, 0.014 * k, 0.018 * k, spacing=9 * k, maxseg=0.7 * k, fine=False), rng.random())
        if rng.random() < detail and w > 0.25 * k and h > 0.25 * k:
            q = np.array([[c[0] + (c[1] - c[0]) * rng.uniform(0.3, 0.7), c[2] + (c[3] - c[2]) * rng.uniform(0.3, 0.7)]])
            p, tv, tu, n = (z[0] for z in S.frame(q))
            x = unit(tv)
            y = unit(np.cross(n, x))
            kind = rng.integers(0, 3)
            if kind == 0:
                for j in range(4):
                    B.add(node, "black", box_at(p + n * (t - 0.004 * k) + y * (j - 1.5) * 0.04 * k, x, y, n, min(0.18 * k, w * 0.5), 0.016 * k, 0.009 * k))
            elif kind == 1:
                B.add(node, rng.choice(["dark", "metal", "hull"]), box_at(p + n * (t - 0.004 * k), x, y, n, min(0.2 * k, w * 0.45), min(0.26 * k, h * 0.45), 0.016 * k), rng.random())
            else:
                B.add(node, "metal", box_at(p + n * (t - 0.004 * k), x, y, n, 0.05 * k, 0.05 * k, 0.04 * k), rng.random())


def pick(**w):
    names, p = zip(*w.items())
    p = np.array(p) / sum(p)
    return lambda: rng.choice(names, p=p)


def strip(B, node, m, S, v, dv, u0, u1, t):
    B.add(node, m, plate(S, [(v - dv, u0), (v + dv, u0), (v + dv, u1), (v - dv, u1)], t, t, t * 0.3, 0.001, spacing=50, maxseg=1.4, fine=False))


def round_part(profile, seg=48):
    """(radius, y) pairs spun round the Y axis. A profile that never reaches
    the axis is a loop: it is closed on itself and left open in the middle."""
    hollow = min(r for r, _ in profile) > 1e-6
    if hollow and len(profile) > 2:
        profile = list(profile) + [profile[0]]
    v, f = lathe([(r, y) for r, y in profile], seg)
    if hollow:
        f = [t for t in f if len(t) == 4]
    return np.column_stack([v[:, 0], v[:, 2], -v[:, 1]]), f


root = empty("world")
NODES, OBJS = {}, {}

# --- jump gate ---------------------------------------------------------------
if "gate" in ONLY:
    B = Build()
    R, N = 9.6, 12
    sec = round_polygon([(-0.62, -1.15), (0.45, -1.15), (0.95, -0.62), (0.95, 0.62), (0.45, 1.15), (-0.62, 1.15), (-0.9, 0.78), (-0.9, -0.78)], 0.05, 3)
    S = Ring(R, sec, N)
    c = [v_of(S, p) for p in ((-0.62, -1.15), (0.45, -1.15), (0.95, -0.62), (0.95, 0.62), (0.45, 1.15), (-0.62, 1.15), (-0.9, 0.78), (-0.9, -0.78))]
    faces = [(c[0], c[1]), (c[1], c[2]), (c[2], c[3]), (c[3], c[4]), (c[4], c[5]), (c[5], c[6])]
    inner = (c[6], c[7])
    B.add("gate", "black", skin(S, 0, 1, 0.5 / N, 1 + 0.5 / N, -0.05, None, 40, N * 2))
    for k in range(N):
        u0, u1 = (k - 0.5) / N + 0.011, (k + 0.5) / N - 0.011
        for i, (a, b) in enumerate(faces):
            paint = pick(hull=0.74, dark=0.2, metal=0.06) if i in (0, 4) else pick(dark=0.7, hull=0.24, metal=0.06)
            if i == 2 and k % 3 == 0:
                paint = pick(accent=1)
            panels(B, "gate", S, a + 0.004, b - 0.004, u0, u1, paint, 1.7, 1.2, 0.3, 0.3, 0.10)
        a, b = inner
        mid = (a + b) / 2
        panels(B, "gate", S, a + 0.004, mid - 0.030, u0, u1, pick(dark=1), 1.5, 1.4, 0.3, 0.5, 0.0, detail=0.2)
        panels(B, "gate", S, mid + 0.030, b - 0.004, u0, u1, pick(dark=1), 1.5, 1.4, 0.3, 0.5, 0.0, detail=0.2)
        strip(B, "gate", "glowA", S, mid, 0.011, u0, u1, 0.05)
        # hairline lights on the face that greets you, and the one that sees you off
        for v in (faces[0][0] + 0.018, faces[4][1] - 0.018):
            strip(B, "gate", "glowB", S, v, 0.003, u0 + 0.004, u1 - 0.004, 0.075)
    # clamps over every other joint
    big = round_polygon([(-0.95, -1.42), (0.62, -1.42), (1.35, -0.85), (1.35, 0.85), (0.62, 1.42), (-0.95, 1.42), (-1.30, 1.02), (-1.30, -1.02)], 0.10, 3)
    C = Ring(R, big, N)
    for k in range(N):
        m = (k + 0.5) / N
        if k % 2 == 0:
            d = 0.019
            B.add("gate", "black", skin(C, 0, 1, m - d + 0.001, m + d - 0.001, -0.05, None, 40, 2))
            cc = [v_of(C, p) for p in ((-0.95, -1.42), (0.62, -1.42), (1.35, -0.85), (1.35, 0.85), (0.62, 1.42), (-0.95, 1.42), (-1.30, 1.02), (-1.30, -1.02))]
            for i in range(8):
                a, b = cc[i], cc[(i + 1) % 8] + (1 if i == 7 else 0)
                m_ = "accent" if i in (0, 4) else ("dark" if i in (6,) else "hull")
                B.add("gate", m_, plate(C, [(a + 0.004, m - d), (b - 0.004, m - d), (b - 0.004, m + d), (a + 0.004, m + d)], 0.05, 0.05, 0.02, 0.03, spacing=9, maxseg=0.5), rng.random())
            # the emitter: a lens that looks at the centre
            ang = m * 2 * math.pi
            n = -np.array([math.cos(ang), 0, math.sin(ang)])
            t = np.array([-math.sin(ang), 0, math.cos(ang)])
            o = -n * (R * math.cos(math.pi / N) / math.cos(math.pi / N) - 1.24)
            prof = [(0.0, 0.0), (0.62, 0.0), (0.62, 0.22), (0.50, 0.34), (0.44, 0.34), (0.40, 0.22), (0.0, 0.20)]
            v, f = lathe(prof[1:-1], 28)
            B.add("gate", "metal", place((v, f), o, t, np.array([0, 1.0, 0]), n))
            v, f = lathe([(0.40, 0.2), (0.30, 0.31), (0.12, 0.36)], 24)
            B.add("gate", "glowB", place((v, f), o, t, np.array([0, 1.0, 0]), n))
        else:
            q, tv, tu, n = at(S, (c[2] + c[3]) / 2, m)
            x = unit(tv)
            y = unit(np.cross(n, x))
            B.add("gate", "dark", box_at(q - n * 0.1, x, y, n, 1.2, 1.0, 0.42, 0.12), 0.5)
            for s in (-0.3, 0.0, 0.3):
                B.add("gate", "metal", tube([q + y * s, q + y * s + n * (1.1 + 0.5 * (s == 0))], 0.035, 6))
                B.add("gate", "glowB" if s == 0 else "black", box_at(q + y * s + n * (1.1 + 0.5 * (s == 0)), x, y, n, 0.11, 0.11, 0.11))
    # conduits hugging the outside
    for y, r_ in ((-0.34, 1.08), (0.0, 1.10), (0.34, 1.08)):
        a = np.linspace(0, 2 * np.pi, 145)
        rad = (R + r_) * math.cos(math.pi / N) / np.cos((a + math.pi / N) % (2 * math.pi / N) - math.pi / N)
        B.add("gate", "metal" if y else "black", tube(np.column_stack([np.cos(a) * rad, np.full_like(a, y), np.sin(a) * rad]), 0.055, 6))

    # the ring that turns inside it
    ri = 7.92
    isec = round_polygon([(-0.20, -0.42), (0.22, -0.42), (0.30, -0.30), (0.30, 0.30), (0.22, 0.42), (-0.20, 0.42), (-0.28, 0.30), (-0.28, -0.30)], 0.02, 2)
    I = Ring(ri, isec)
    ic = [v_of(I, p) for p in ((-0.20, -0.42), (0.22, -0.42), (0.30, -0.30), (0.30, 0.30), (0.22, 0.42), (-0.20, 0.42), (-0.28, 0.30), (-0.28, -0.30))]
    B.add("spin", "black", skin(I, 0, 1, 0, 1, -0.03, None, 24, 96))
    M = 36
    for k in range(M):
        u0, u1 = k / M + 0.0016, (k + 1) / M - 0.0016
        lit = k % 6 == 0
        for i in range(8):
            a, b = ic[i], ic[(i + 1) % 8] + (1 if i == 7 else 0)
            if b - a < 0.02:
                continue
            m_ = "glowA" if (i == 6 and k % 3 != 1) else ("accent" if lit else ("hull" if (k + i) % 3 else "dark"))
            B.add("spin", m_, plate(I, [(a + 0.004, u0), (b - 0.004, u0), (b - 0.004, u1), (a + 0.004, u1)], 0.03, 0.03, 0.008, 0.014, spacing=9, maxseg=0.45), rng.random())
        if k % 3 == 0:
            q, tv, tu, n = at(I, (ic[2] + ic[3]) / 2, (k + 0.5) / M)
            x = unit(tv)
            B.add("spin", "metal", box_at(q, x, unit(np.cross(n, x)), n, 0.42, 0.55, 0.20, 0.15), rng.random())
    NODES.update(gate=empty("gate", (0, 0, 0), root), spin=empty("spin", (0, 0, 0), root))
    bpy.context.view_layer.update()
    OBJS["gate"] = B.flush(MATS, NODES)

# --- ring station -------------------------------------------------------------
if "station" in ONLY:
    B = Build()
    R, N = 46.0, 24
    P0 = [(-3.4, -4.6), (2.6, -4.6), (4.6, -2.4), (4.6, 2.4), (2.6, 4.6), (-3.4, 4.6), (-4.4, 3.4), (-4.4, -3.4)]
    S = Ring(R, round_polygon(P0, 0.25, 3), N)
    c = [v_of(S, p) for p in P0]
    B.add("wheel", "black", skin(S, 0, 1, 0.5 / N, 1 + 0.5 / N, -0.3, None, 40, N * 2))
    for k in range(N):
        u0, u1 = (k - 0.5) / N + 0.004, (k + 0.5) / N - 0.004
        for i in range(8):
            a, b = c[i], c[(i + 1) % 8] + (1 if i == 7 else 0)
            side = i in (0, 4)
            paint = pick(hull=0.72, dark=0.24, metal=0.04) if side else (pick(dark=0.6, hull=0.36, metal=0.04) if i != 6 else pick(dark=0.9, hull=0.1))
            if i == 2 and k % 6 == 0:
                paint = pick(accent=0.8, hull=0.2)
            panels(B, "wheel", S, a + 0.003, b - 0.003, u0, u1, paint, 6.0, 1.3, 0.42, 0.35, 0.12, detail=0.5)
        # rows of windows: the only thing that says how big this is
        for i, rows in ((0, (0.24, 0.50, 0.76)), (4, (0.24, 0.50, 0.76)), (6, (0.3, 0.7)), (2, (0.2, 0.8))):
            a, b = c[i], c[(i + 1) % 8]
            for r_ in rows:
                v = a + (b - a) * r_
                for j in range(15):
                    if rng.random() < 0.34:
                        continue
                    q, tv, tu, n = at(S, v, u0 + (u1 - u0) * (j + 0.5) / 15)
                    x = unit(tv)
                    m_ = rng.choice(["window", "glowA", "glowB"], p=[0.74, 0.18, 0.08])
                    B.add("wheel", m_, box_at(q + n * 0.10, x, unit(np.cross(n, x)), n, 0.20, 0.42, 0.12, 0.05))
        strip(B, "wheel", "glowA" if k % 2 else "glowB", S, (c[2] + c[3]) / 2, 0.006, u0 + 0.002, u1 - 0.002, 0.26)
    # four spokes, each a girder with a lift shaft down the middle
    for k in range(4):
        a = math.pi / 2 * k + math.pi / 4
        d = np.array([math.cos(a), 0, math.sin(a)])
        t = np.array([-math.sin(a), 0, math.cos(a)])
        y = np.array([0, 1.0, 0])
        for sx, sy in ((1.25, 1.5), (1.25, -1.5), (-1.25, 1.5), (-1.25, -1.5)):
            B.add("wheel", "metal", tube([d * 12.4 + t * sx + y * sy, d * 41.6 + t * sx + y * sy], 0.20, 8))
        B.add("wheel", "hull", tube([d * 12.4, d * 41.6], 0.74, 16), 0.6)
        for j in range(12):
            r0, r1 = 13.2 + j * 2.36, 13.2 + (j + 1) * 2.36
            s = 1 if j % 2 else -1
            for sy in (1.5, -1.5):
                B.add("wheel", "dark", tube([d * r0 + t * 1.25 * s + y * sy, d * r1 - t * 1.25 * s + y * sy], 0.11, 6))
            for sx in (1.25, -1.25):
                B.add("wheel", "dark", tube([d * r0 + t * sx + y * 1.5 * s, d * r1 + t * sx - y * 1.5 * s], 0.11, 6))
            if j % 3 == 1:
                v, f = lathe([(0.95, -0.35), (0.95, 0.35)], 20)
                B.add("wheel", "glowB" if k % 2 else "glowA", place((v, f), d * (r0 + r1) / 2, t, y, d))
    # the hub is a tunnel: the ship goes straight through it
    prof = [(-13, 9.2), (-12.2, 11.4), (-8, 12.6), (-3, 13.0), (3, 13.0), (8, 12.6), (12.2, 11.4), (13, 9.2)]
    H = Lathe(prof)
    v, f = skin(H, 0, 1, -13, 13, -0.3, None, 64, 30)
    B.add("wheel", "black", (v, [t for t in f if len(t) == 4]))
    for u0, u1 in ((-12.9, -8.1), (-7.9, -3.4), (-3.2, 3.2), (3.4, 7.9), (8.1, 12.9)):
        for k in range(8):
            panels(B, "wheel", H, k / 8 + 0.004, (k + 1) / 8 - 0.004, u0, u1, pick(hull=0.7, dark=0.25, accent=0.05), 5.0, 1.2, 0.42, 0.3, 0.12, detail=0.4)
    for y in (-8.0, -3.3, 3.3, 8.0):
        B.add("wheel", "glowA" if abs(y) > 5 else "glowB", round_part([(12.4, y - 0.07), (13.35 if abs(y) < 5 else 12.95, y - 0.07), (13.35 if abs(y) < 5 else 12.95, y + 0.07), (12.4, y + 0.07)], 72))
    for y0, s in ((-13, -1), (13, 1)):
        lip = [(7.4, 0), (7.4, 1.0), (7.9, 1.6), (9.4, 1.6), (10.0, 1.0), (10.0, -0.6), (9.0, -0.6)]
        pr = [(r, y0 + s * z) for r, z in lip]
        v, f = round_part(pr if s > 0 else pr[::-1], 64)
        B.add("wheel", "hull", (v, f), 0.5)
        for k in range(16):
            a = 2 * math.pi * (k + 0.5) / 16
            r_, t_ = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
            B.add("wheel", "glowB" if k % 2 else "window", box_at(r_ * 8.6 + np.array([0, y0 + s * 1.58, 0]), t_, r_, np.array([0, float(s), 0]), 1.5, 0.22, 0.12))
    # inside the tunnel
    v, f = round_part([(7.4, 13.0), (7.4, -13.0)], 48)
    B.add("tunnel", "dark", (v, f), 0.3)
    for k in range(9):
        y = -12 + k * 3
        v, f = round_part([(7.45, y - 0.35), (6.9, y - 0.35), (6.8, y - 0.2), (6.8, y + 0.2), (6.9, y + 0.35), (7.45, y + 0.35)], 48)
        B.add("tunnel", "hull", (v, f), rng.random())
        v, f = round_part([(6.85, y - 0.07), (6.74, y - 0.07), (6.74, y + 0.07), (6.85, y + 0.07)], 48)
        B.add("tunnel", "glowA" if k % 2 else "glowB", (v, f))
        for j in range(8):
            a = 2 * math.pi * (j + 0.5) / 8
            r_, t_ = np.array([math.cos(a), 0, math.sin(a)]), np.array([-math.sin(a), 0, math.cos(a)])
            if k < 8:
                B.add("tunnel", rng.choice(["dark", "metal", "hull"]), box_at(r_ * 7.4 + np.array([0, y + 1.5, 0]), t_, np.array([0, 1.0, 0]), -r_, 1.8, 1.7, rng.uniform(0.10, 0.34)), rng.random())
                if j % 2:
                    B.add("tunnel", "window", box_at(r_ * 7.05 + np.array([0, y + 1.5, 0]), t_, np.array([0, 1.0, 0]), -r_, 0.12, 1.4, 0.08))
    # sails and masts
    for s in (1, -1):
        for k in range(3):
            z = s * (52.5 + k * 5.4)
            B.add("wheel", "solar", box_at(np.array([0, 0, z - 2.3]), np.array([1.0, 0, 0]), np.array([0, 0, 1.0]), np.array([0, 1.0, 0]), 11, 4.6, 0.12, 0.1), rng.random())
            for x in (-5.6, 0, 5.6):
                B.add("wheel", "metal", box_at(np.array([x, -0.08, z - 2.3]), np.array([1.0, 0, 0]), np.array([0, 0, 1.0]), np.array([0, 1.0, 0]), 0.22, 4.9, 0.30, 0.1))
        B.add("wheel", "metal", tube([(0, 0, s * 50), (0, 0, s * 66)], 0.24, 8))
        B.add("wheel", "glowB", box_at(np.array([0, 0, s * 66.0]), np.array([1.0, 0, 0]), np.array([0, float(s), 0]), np.array([0, 0, float(s)]), 0.5, 0.5, 0.5))
    NODES.update(wheel=empty("wheel", (0, 0, 0), root), tunnel=empty("tunnel", (0, 0, 0), root))
    bpy.context.view_layer.update()
    OBJS["station"] = B.flush(MATS, {k: NODES[k] for k in ("wheel", "tunnel")})

# --- certificate satellite -----------------------------------------------------
if "sat" in ONLY:
    B = Build()
    X, Y, Z = np.eye(3)
    # display, facing -Y so that it is read on the way in
    out = rounded_rect(4.3, 2.05, 0.16, 4)
    v, f = slab(out, 0, 0.12, 0.03, 2)
    B.add("sat", "dark", place((v, f), np.array([0, 0.12, 0.0]), X, Z, -Y), 0.4)
    v, f = slab(rounded_rect(4.02, 1.76, 0.10, 4), 0.12, 0.135, 0.004, 1)
    B.add("sat", "screen", place((v, f), np.array([0, 0.12, 0.0]), X, Z, -Y))
    for sx in (-1, 1):
        B.add("sat", "glowA", box_at(np.array([sx * 2.17, 0.06, 0]), Z, Y, X * sx, 1.5, 0.05, 0.035))
        for sz in (-1, 1):
            B.add("sat", "hull", box_at(np.array([sx * 1.96, -0.0, sz * 0.86]), X, Z, -Y, 0.46, 0.40, 0.09, 0.2), rng.random())
            B.add("sat", "metal", box_at(np.array([sx * 2.05, -0.08, sz * 0.94]), X, Z, -Y, 0.07, 0.07, 0.03, 0.2))
    # bus behind it
    L = Lathe([(0.12, 0.62), (0.3, 0.72), (1.35, 0.72), (1.55, 0.58)])
    B.add("sat", "black", skin(L, 0, 1, 0.12, 1.55, -0.03, None, 16, 4))
    for k in range(8):
        for u0, u1 in ((0.32, 0.8), (0.84, 1.33)):
            m = rng.choice(["hull", "dark", "metal", "accent"], p=[0.55, 0.25, 0.1, 0.1])
            B.add("sat", m, plate(L, [(k / 8 + 0.008, u0), ((k + 1) / 8 - 0.008, u0), ((k + 1) / 8 - 0.008, u1), (k / 8 + 0.008, u1)], 0.03, 0.03, 0.008, 0.014, spacing=2, maxseg=0.3), rng.random())
    B.add("sat", "metal", round_part([(0.30, 1.5), (0.30, 1.72), (0.46, 1.98), (0.42, 1.98), (0.0, 1.72)][::-1], 20))
    B.add("sat", "glowB", round_part([(0.24, 1.73), (0.0, 1.76)][::-1], 16))
    # one wing, on its own node so that it can go on whichever side is away
    # from the flight path; the instruments go on the other
    B.add("wing", "metal", tube([(0.7, 0.85, 0), (6.7, 0.85, 0)], 0.05, 6))
    for k in range(3):
        x0 = 3.05 + k * 1.42
        B.add("wing", "solar", box_at(np.array([x0, 0.83, 0]), X, Z, -Y, 1.32, 1.9, 0.04, 0.1), rng.random())
        for j in range(1, 4):
            B.add("wing", "metal", box_at(np.array([x0 - 0.66 + j * 0.33, 0.795, 0]), X, Z, -Y, 0.018, 1.9, 0.012))
        for j in (-1, 0, 1):
            B.add("wing", "metal", box_at(np.array([x0, 0.795, j * 0.62]), X, Z, -Y, 1.32, 0.018, 0.012))
        B.add("wing", "metal", box_at(np.array([x0 + 0.70, 0.86, 0]), X, Z, -Y, 0.06, 2.02, 0.07))
    B.add("wing", "glowB", box_at(np.array([6.72, 0.85, 0]), Y, Z, X, 0.13, 0.13, 0.13))
    B.add("wing", "metal", tube([(-0.7, 0.85, 0), (-2.75, 0.85, 0)], 0.045, 6))
    B.add("wing", "hull", box_at(np.array([-2.72, 0.85, 0]), Y, Z, -X, 0.34, 0.44, 0.30, 0.2), 0.6)
    B.add("wing", "dark", box_at(np.array([-2.80, 0.68, 0]), X, Z, -Y, 0.16, 0.30, 0.10, 0.2), 0.3)
    B.add("wing", "glowA", box_at(np.array([-3.02, 0.85, 0]), Y, Z, -X, 0.10, 0.26, 0.03))
    # dish and whip
    v, f = lathe([(0.05, 0.0), (0.26, 0.05), (0.46, 0.17), (0.48, 0.18), (0.26, 0.09), (0.05, 0.05)], 24)
    B.add("sat", "hull", place((v, f), np.array([0.35, 0.95, 1.05]), X, unit(np.array([0, 1.0, 0.5])), unit(np.array([0.2, -0.5, 1.0]))), 0.6)
    B.add("sat", "metal", tube([(0.32, 0.95, 0.68), (0.35, 0.95, 1.08)], 0.05, 6))
    B.add("sat", "metal", tube([(-0.4, 0.8, 0.68), (-0.5, 0.8, 1.9)], 0.018, 5))
    NODES["sat"] = empty("sat", (0, 0, 0), root)
    NODES["wing"] = empty("wing", (0, 0, 0), root)
    bpy.context.view_layer.update()
    OBJS["sat"] = B.flush(MATS, {k: NODES[k] for k in ("sat", "wing")})

# --- project frame --------------------------------------------------------------
if "frame" in ONLY:
    B = Build()
    X, Y, Z = np.eye(3)
    W, Hh = 16.0, 9.0
    for sx in (-1, 1):
        for sz in (-1, 1):
            o = np.array([sx * W / 2, 0, sz * Hh / 2])
            arm = 1.9
            B.add("frame", "hull", box_at(o + X * -sx * (arm / 2 - 0.26) + Y * 0.22 + Z * sz * 0.05, X, Z, -Y, arm, 0.42, 0.44, 0.16), rng.random())
            B.add("frame", "hull", box_at(o + Z * -sz * (arm / 2 - 0.26) + Y * 0.22 + X * sx * 0.05, X, Z, -Y, 0.42, arm, 0.44, 0.16), rng.random())
            B.add("frame", "accent", box_at(o + Y * 0.26 + X * sx * 0.08 + Z * sz * 0.08, X, Z, -Y, 0.66, 0.66, 0.54, 0.16), rng.random())
            B.add("frame", "glowB", box_at(o + Y * -0.27 + X * sx * 0.08 + Z * sz * 0.08, X, Z, -Y, 0.24, 0.24, 0.04, 0.1))
            B.add("frame", "glowA", box_at(o + X * -sx * (arm / 2 + 0.05) + Z * -sz * 0.14 - Y * 0.21, X, Z, -Y, arm * 0.7, 0.05, 0.03))
            B.add("frame", "dark", box_at(o + X * sx * 0.55 + Y * 0.2, X, Z, -Y, 0.5, 1.4, 0.3, 0.2), rng.random())
            for j in range(3):
                B.add("frame", "black", box_at(o + X * -sx * (0.5 + j * 0.16) + Z * sz * 0.05 - Y * 0.215, X, Z, -Y, 0.05, 0.26, 0.015))
    for s in (-1, 1):
        B.add("frame", "metal", tube([(-W / 2, 0, s * (Hh / 2 + 0.06)), (W / 2, 0, s * (Hh / 2 + 0.06))], 0.07, 8))
        B.add("frame", "metal", tube([(s * (W / 2 + 0.06), 0, -Hh / 2), (s * (W / 2 + 0.06), 0, Hh / 2)], 0.07, 8))
    NODES["frame"] = empty("frame", (0, 0, 0), root)
    bpy.context.view_layer.update()
    OBJS["frame"] = B.flush(MATS, {"frame": NODES["frame"]})

# --- rocks -----------------------------------------------------------------------
if "rocks" in ONLY:

    def value3(p, seed):
        i = np.floor(p).astype(np.int64)
        f = p - i
        f = f * f * f * (f * (f * 6 - 15) + 10)

        def h(a):
            n = (a[:, 0] * 374761393 + a[:, 1] * 668265263 + a[:, 2] * 1274126177 + seed * 69069) & 0xFFFFFFFF
            n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
            return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0

        out = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                    out = out + w * h(i + [dx, dy, dz])
        return out

    def fractal(p, seed, octaves, ridge=False):
        s, a, n = 0, 0.5, 0
        for k in range(octaves):
            v = value3(p * 2.03**k + 17.3 * k, seed + k)
            if ridge:
                v = (1 - np.abs(v * 2 - 1)) ** 2
            s, n, a = s + a * v, n + a, a * 0.5
        return s / n

    rocks = []
    for r in range(6):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1.0)
        me = bpy.data.meshes.new("r")
        bm.to_mesh(me)
        bm.free()
        n = len(me.vertices)
        co = np.empty(n * 3)
        me.vertices.foreach_get("co", co)
        d = unit(co.reshape(-1, 3))
        g = np.random.default_rng(100 + r)
        # fractured: a handful of cuts, softened, then weathered
        rad = np.full(n, 1.35)
        for _ in range(16):
            nn = unit(g.normal(size=3))
            off = g.uniform(0.62, 1.05)
            c_ = d @ nn
            cut = np.where(c_ > 0.05, off / np.maximum(c_, 0.05), 9.0)
            k_ = 0.035
            rad = -k_ * np.log(np.exp(-np.minimum(rad, 4) / k_) + np.exp(-np.minimum(cut, 4) / k_))
        p = d * rad[:, None]
        p = p * (1 + (fractal(p * 1.3, 11 + r, 4) - 0.5)[:, None] * 0.55)
        for _ in range(9):
            c_ = unit(g.normal(size=3))
            a_ = g.uniform(0.12, 0.42)
            t = np.arccos(np.clip(d @ c_, -1, 1)) / a_
            bowl = np.where(t < 1, (t * t - 1) * 0.30, 0) + np.exp(-((t - 1.06) ** 2) * 26) * 0.075
            p = p * (1 + bowl * a_ * 0.9)[:, None]
        p = p + d * ((fractal(p * 3.2, 41 + r, 5, True) - 0.45) * 0.13 + (fractal(p * 11, 71 + r, 3) - 0.5) * 0.035)[:, None]
        p *= np.array([1.0, g.uniform(0.7, 1.05), g.uniform(0.62, 0.95)])
        p /= np.abs(p).max()
        me.vertices.foreach_set("co", p.ravel())
        me.materials.append(MATS["rock"])
        ob = bpy.data.objects.new(f"rock{r}__rock", me)
        bpy.context.scene.collection.objects.link(ob)
        # occlusion from the detailed one, before most of its triangles go
        nbr = np.zeros(n)
        cnt = np.zeros(n)
        ed = np.empty(len(me.edges) * 2, int)
        me.edges.foreach_get("vertices", ed)
        ed = ed.reshape(-1, 2)
        h = np.linalg.norm(p, axis=1)
        for a_, b_ in ((0, 1), (1, 0)):
            np.add.at(nbr, ed[:, a_], h[ed[:, b_]])
            np.add.at(cnt, ed[:, a_], 1)
        lap = h.copy()
        for _ in range(26):
            s_ = np.zeros(n)
            for a_, b_ in ((0, 1), (1, 0)):
                np.add.at(s_, ed[:, a_], lap[ed[:, b_]])
            lap = s_ / cnt
        ao = np.clip(1 + (h - lap) * 9, 0.12, 1.0)
        edge = np.clip((h - lap) * 26, 0, 1)
        col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        data = np.ones((n, 4))
        data[:, 0], data[:, 1], data[:, 2] = ao, fractal(p * 1.1, 5 + r, 2), edge
        col.data.foreach_set("color", data.ravel())
        dec = ob.modifiers.new("d", "DECIMATE")
        dec.ratio = 1500 / (len(me.polygons))
        me.shade_smooth()
        e = empty(f"rock{r}", (0, 0, 0), root)
        NODES[f"rock{r}"] = e
        ob.parent = e
        rocks.append(ob)
    OBJS["rocks"] = rocks

for k, v in OBJS.items():
    print("TRIS", k, sum(tris(o) for o in v), "MESHES", len(v))

if args.out:
    for k, dist_, s in (("gate", 1.6, 48), ("station", 7.0, 48), ("sat", 1.0, 48), ("frame", 1.2, 32)):
        if k in OBJS:
            others = [o for g in OBJS for o in OBJS[g] if g != k]
            bake_ao(OBJS[k], others, dist_, s)
    export(os.path.join(args.out, "world.glb"))

if args.shots:
    use_gpu(args.samples)
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.010, 0.012, 0.03, 1)

    def show(group):
        for g in OBJS:
            for o in OBJS[g]:
                o.hide_render = g != group

    def lamps(s):
        for o in [o for o in bpy.data.objects if o.type == "LIGHT"]:
            bpy.data.objects.remove(o)
        softbox("key", (8 * s, -12 * s, 14 * s), (0, 0, 0), (6 * s, 9 * s), (0.9, 0.94, 1.0), 2200 * s * s)
        softbox("a", (-16 * s, -2 * s, 2 * s), (0, 0, 0), (4 * s, 16 * s), (0, 0.72, 1), 2600 * s * s)
        softbox("b", (14 * s, 6 * s, -8 * s), (0, 0, 0), (4 * s, 16 * s), (1, 0.06, 0.6), 3000 * s * s)

    if "gate" in OBJS:
        show("gate"); lamps(1.6)
        camera((-13, -27, 6.5), (0, 0, 0), 50)
        render(os.path.join(args.shots, "w-gate.jpg"), 1100, 1000)
    if "station" in OBJS:
        show("station"); lamps(7)
        camera((-62, -96, 46), (0, 0, 0), 38)
        render(os.path.join(args.shots, "w-station.jpg"), 1400, 1000)
        camera((-4, -34, 3), (0, 0, 0), 30)
        render(os.path.join(args.shots, "w-hub.jpg"), 1200, 900)
    if "sat" in OBJS:
        show("sat"); lamps(0.9)
        camera((-4.5, -13, 3.2), (0, 0.2, 0), 50)
        render(os.path.join(args.shots, "w-sat.jpg"), 1200, 700)
    if "frame" in OBJS:
        show("frame"); lamps(1.5)
        camera((-6, -22, 4), (0, 0, 0), 40)
        render(os.path.join(args.shots, "w-frame.jpg"), 1100, 700)
    if "rocks" in OBJS:
        show("rocks"); lamps(0.9)
        for k, o in enumerate(OBJS["rocks"]):
            o.parent.location = ((k % 3 - 1) * 2.4, 0, (0.5 - k // 3) * 2.2)
        camera((0, -12, 0.6), (0, 0, 0), 50)
        render(os.path.join(args.shots, "w-rocks.jpg"), 1200, 760)
