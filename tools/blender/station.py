"""The station: a wheel with a town inside it, under glass, and a hub that the
ship flies straight through.

What is written is a sixth of the wheel, an eighth of the hub (a quarter of it,
seen from one end) and an eighth of the way through (half of two bays).

    blender -b --factory-startup --python tools/blender/station.py -- --out DIR
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rings import *  # noqa: E402,F403

ap = argparse.ArgumentParser()
ap.add_argument("--out")
ap.add_argument("--samples", type=int, default=40)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])

wipe()
S = Slices({n: mat(n) for n in ("hull", "ceramic", "dark", "accent", "metal", "heat", "black", "glass", "rooms", "town", "glowA", "glowB", "glowC", "window")}, 11)
add, rng = S.add, S.rng

# --- the wheel ---------------------------------------------------------------------
N = 24
A = TAU / N
half = [
    ((43.70, -3.00), 0.30), ((42.70, -3.50), 0.10), ((42.45, -4.10), 0.25), ((43.10, -4.95), 0.35), ((44.15, -5.16), 0.05), ((44.30, -4.76), 0.02),
    ((46.90, -4.84), 0.02), ((47.05, -5.26), 0.05), ((48.10, -5.16), 0.90), ((49.75, -3.90), 1.10), ((50.45, -1.90), 0.60), ((50.45, -0.90), 0.05), ((49.95, -0.80), 0.02),
]
rim = soft(half + mirrored(half)[::-1], 26)
rib = soft([((42.20, -3.90), 0.2), ((42.60, -5.25), 0.35), ((48.10, -5.52), 0.8), ((50.10, -4.10), 1.0), ((50.85, -1.90), 0.6), ((50.85, 1.90), 0.6), ((50.10, 4.10), 1.0), ((48.10, 5.52), 0.8), ((42.60, 5.25), 0.35), ((42.20, 3.90), 0.2), ((43.80, 2.9), 0.1), ((43.80, -2.9), 0.1)], 30)
for k in range(N):
    a0, a1 = k * A, (k + 1) * A
    mine = k < N // 6
    g = 0.011 / 4
    if k % 4 == 1:
        # white, and once in every four a piece of the livery
        add("wheel", "accent", sweep(rim, a0 + g, a0 + A * 0.34 - g, 2, 0.10), 0.5, mine)
        add("wheel", "hull", sweep(rim, a0 + A * 0.34 + g, a1 - g, 4, 0.10), None, mine)
    else:
        add("wheel", "hull", sweep(rim, a0 + g, a1 - g, 5, 0.10), None, mine)
    # frames between the pieces; one in four is a tower
    tower = k % 4 == 0
    add("wheel", "hull" if tower else "ceramic", sweep(rib, a0 - 0.0135, a0 + 0.0135, 1, 0.07), 0.5, mine)
    for s in (-1, 1):
        add("wheel", "rooms", sector(44.32, 46.88, s * 4.835, a0, a1, 5, s), 0.5, mine)
        # rails across the windows, one to a deck
        for r in (45.17, 46.03):
            add("wheel", "dark", arc([(r - 0.05, s * 4.80), (r + 0.05, s * 4.80), (r + 0.05, s * 4.90), (r - 0.05, s * 4.90)], a0, a1, 5), 0.5, mine)
        for j in range(1, 6):
            o, t, ax, out = frame_at(45.6, s * 4.80, a0 + A * j / 6)
            add("wheel", "dark", box_at(o, out, t * -s, ax * s, 2.56, 0.14, 0.13, 0.2), 0.5, mine)
        # covers, slots and lamps on the shoulder
        for q, w, m in ((0.20, 0.16, "dark"), (0.62, 0.22, "metal"), (0.80, 0.06, "ceramic")):
            cover = [(47.35, s * 5.22), (48.05, s * 5.18), (48.05, s * 5.30), (47.35, s * 5.32)]
            add("wheel", m, sweep(cover, a0 + A * (q - w / 2), a0 + A * (q + w / 2), 2, 0.05), None, mine)
        for j in range(6):
            o, t, ax, out = frame_at(47.70, s * 5.20, a0 + A * (0.36 + j * 0.022))
            add("wheel", "black", box_at(o, out, t * -s, ax * s, 0.62, 0.10, 0.04, 0.2), 0.5, mine)
        o, t, ax, out = frame_at(47.70, s * 5.21, a0 + A * 0.90)
        add("wheel", "glowC" if k % 2 else "glowB", box_at(o, out, t * -s, ax * s, 0.16, 0.16, 0.08, 0.2), 0.5, mine)
        # and on the tower, landing lights
        if tower:
            for j in range(9):
                o, t, ax, out = frame_at(43.2 + j * 0.62, s * 5.46, a0)
                add("wheel", "glowB" if j % 4 == 0 else "window", box_at(o, out, t * -s, ax * s, 0.22, 0.16, 0.08, 0.2), 0.5, mine)
    if tower:
        o, t, ax, out = frame_at(50.6, 0.0, a0)
        add("wheel", "dark", place(lathe([(0.75, 0), (0.75, 0.5), (0.35, 0.9), (0.22, 3.2), (0.10, 5.2), (0.02, 6.4)], 10), o, t, ax, out), 0.5, mine)
        add("wheel", "glowB", place(lathe([(0.02, 0), (0.17, 0.12), (0.17, 0.30), (0.02, 0.42)], 8), o + out * 6.35, t, ax, out), 0.5, mine)
        for j in (0.9, 1.7, 2.5):
            add("wheel", "metal", box_at(o + out * j - ax * 0.55, t, out, ax, 0.9, 0.12, 1.1, 0.1), 0.5, mine)
for s in (-1, 1):
    S.ring("wheel", "glowA", [(43.92, s * 5.10), (44.02, s * 5.11), (44.02, s * 5.20), (43.92, s * 5.19)], 144)
    S.ring("wheel", "glowB", [(47.12, s * 5.24), (47.20, s * 5.24), (47.20, s * 5.33), (47.12, s * 5.33)], 144)
S.ring("wheel", "glowA", [(49.90, -0.22), (50.14, -0.22), (50.14, 0.22), (49.90, 0.22)], 144)

# the town: a canal down the middle, streets, and houses as high as the glass lets them
for k in range(6):
    a0, a1 = k * TAU / 6, (k + 1) * TAU / 6
    add("wheel", "town", drum(43.68, -3.0, 3.0, a0, a1, 24, -1), 0.5, k == 0)
    add("wheel", "glowA", drum(43.60, -0.16, 0.16, a0, a1, 24, -1), 0.5, k == 0)
for k in range(N):
    for i in range(8):
        for y in (-2.42, -1.62, -0.84, 0.84, 1.62, 2.42):
            if rng.random() < 0.16:
                continue
            a = (k + (i + 0.5) / 8) * A + rng.uniform(-0.004, 0.004)
            o, t, ax, out = frame_at(43.7, y, a)
            top = 2.3 * math.sqrt(max(0.1, 1 - (y / 3.6) ** 2)) + 0.6
            h = min(top, 0.35 + rng.exponential(0.62))
            w, d = rng.uniform(0.55, 1.15), rng.uniform(0.42, 0.66)
            r = rng.random()
            add("wheel", "town", box_at(o, t, ax, -out, w, d, h, 0.06), r, k < N // 6)
            if h > 1.35 and rng.random() < 0.5:
                add("wheel", "town", box_at(o - out * h, t, ax, -out, w * 0.5, d * 0.6, 0.35, 0.1), r, k < N // 6)


# the glass over it, on ribs
def arch(y):
    return 42.55 - 2.55 * math.sqrt(max(0.0, 1 - (y / 3.95) ** 2))


ys = 3.95 * np.sin(np.linspace(-math.pi / 2, math.pi / 2, 11))
for k in range(6):
    ang = np.linspace(k * TAU / 6, (k + 1) * TAU / 6, 21)
    v = np.array([[arch(y) * math.cos(a), y, arch(y) * math.sin(a)] for a in ang for y in ys])
    c = len(ys)
    f = [(i * c + j, i * c + j + 1, (i + 1) * c + j + 1, (i + 1) * c + j) for i in range(20) for j in range(c - 1)]
    n0 = np.cross(v[f[5][1]] - v[f[5][0]], v[f[5][2]] - v[f[5][0]])
    if np.dot(n0, v[f[5][0]] * [1, 0, 1]) > 0:
        f = [t[::-1] for t in f]
    add("glass", "glass", (v, f), 0.5, k == 0)
for k in range(72):
    a = k * TAU / 72
    p = np.array([[(arch(y) - 0.02) * math.cos(a), y, (arch(y) - 0.02) * math.sin(a)] for y in ys])
    add("wheel", "hull" if k % 3 == 0 else "metal", tube(p, 0.115 if k % 3 == 0 else 0.06, 5, cap=False), 0.5, k < 12)
for y in (-2.5, 0.0, 2.5):
    r = arch(y) - 0.02
    S.ring("wheel", "metal", [(r - 0.06, y - 0.06), (r + 0.06, y - 0.06), (r + 0.06, y + 0.06), (r - 0.06, y + 0.06)], 120)

# --- spokes ------------------------------------------------------------------------
prof = np.array(rounded_rect(1.0, 1.0, 0.24, 4))
for k in range(6):
    mine = k == 0
    o, t, ax, out = frame_at(0.0, 0.0, TAU / 6 * (k + 0.5))
    rows = []
    for r, w, h in ((13.4, 3.3, 3.9), (14.6, 2.9, 3.5), (16.6, 2.05, 2.9), (22, 1.85, 2.7), (32, 1.70, 2.5), (39.5, 1.75, 2.6), (41.6, 2.6, 3.9), (43.4, 3.4, 5.4)):
        rows.append(out * r + prof[:, :1] * w * t + prof[:, 1:] * h * ax)
    add("wheel", "hull", outward(loft(rows)), 0.5, mine)
    for j in range(7):
        r = 17.6 + j * 3.5
        w = 2.02 if j == 0 else 1.86 - 0.02 * j
        q = [out * (r + e) + prof[:, :1] * (w + 0.22 + g_) * t + prof[:, 1:] * (w * 1.46 + 0.22 + g_) * ax for e, g_ in ((-0.22, -0.2), (-0.16, 0), (0.16, 0), (0.22, -0.2))]
        add("wheel", "ceramic" if j % 3 else "accent", outward(loft(q)), 0.5, mine)
    for s in (-1, 1):
        # the lift: a column of windows down each face
        for j in range(6):
            r0, r1 = 17.6 + j * 3.5 + 0.35, 17.6 + (j + 1) * 3.5 - 0.35
            add("wheel", "rooms", box_at(out * (r0 + r1) / 2 + ax * s * 1.235, out, t * -s, ax * s, r1 - r0, 0.62, 0.05 + 0.004 * (5 - j), 0.1), 0.5, mine)
        # and a girder on each side of it
        add("wheel", "metal", tube([out * 15.4 + t * s * 2.35, out * 42.0 + t * s * 2.35], 0.17, 7), 0.5, mine)
        for j in range(12):
            r0 = 15.6 + j * 2.2
            add("wheel", "dark", tube([out * r0 + t * s * 2.35, out * (r0 + 1.1) + t * s * 0.86], 0.075, 5), 0.5, mine)
            add("wheel", "dark", tube([out * (r0 + 1.1) + t * s * 0.86, out * (r0 + 2.2) + t * s * 2.35], 0.075, 5), 0.5, mine)

# --- the hub -----------------------------------------------------------------------
# It does not turn: the wheel goes round it on a bearing, and whoever flies
# through finds the floors where a floor should be.
petal = [((8.35, -13.5), 0.05), ((8.55, -14.65), 0.35), ((9.75, -15.05), 0.55), ((12.05, -14.05), 1.0), ((13.45, -11.75), 0.7), ((13.45, -10.95), 0.08), ((12.75, -10.95), 0.05), ((11.60, -13.05), 0.6), ((9.80, -13.95), 0.3), ((8.75, -13.5), 0.05)]
shoulder = [((12.85, -7.10), 0.05), ((13.75, -6.80), 0.40), ((14.25, -5.60), 0.50), ((14.25, -2.95), 0.30), ((13.70, -2.45), 0.05), ((12.85, -2.45), 0.05)]
belt = [((12.90, -2.20), 0.05), ((14.55, -2.00), 0.35), ((15.05, -1.20), 0.4), ((15.05, 0.0), 0.0), ((12.90, 0.0), 0.0)]
BAY = 3.0


def hoop_section(y, grow=0.0):
    return soft([((7.46, y - 0.46 - grow), 0.02), ((7.02, y - 0.34 - grow), 0.06), ((6.88 - grow, y - 0.12 - grow), 0.08), ((6.88 - grow, y + 0.12 + grow), 0.08), ((7.02, y + 0.34 + grow), 0.06), ((7.46, y + 0.46 + grow), 0.02)], 30)


for s in (-1, 1):
    m_ = lambda q: mirrored(q) if s > 0 else q  # noqa: E731
    front = s < 0
    P, H, D = soft(m_(petal), 22), soft(m_(shoulder), 24), soft(m_(belt), 26)
    S.ring("hub", "black", [(7.75, s * 13.2), (12.60, s * 12.0), (12.80, s * 10), (12.80, 0), (7.75, 0)], 72, 4, front)
    for k in range(16):
        a0, a1 = k * TAU / 16, (k + 1) * TAU / 16
        mine = front and k < 4
        add("hub", "accent" if k % 4 == 2 else "hull", sweep(P, a0 + 0.008, a1 - 0.008, 5, 0.05), None, mine)
        # light in the gap between two petals
        o, t, ax, out = frame_at(10.6, s * 14.05, a0)
        add("hub", "glowB" if k % 2 else "glowA", box_at(o, out, t * -s, ax * s, 2.7, 0.07, 0.16, 0.1), 0.5, mine)
        o, t, ax, out = frame_at(9.15, s * 14.86, (a0 + a1) / 2)
        add("hub", "window", box_at(o, t * -s, -out, ax * s, 0.62, 0.13, 0.05, 0.1), 0.5, mine)
        # what a petal is held by, and what is under it
        for q in (0.2, 0.8):
            o, t, ax, out = frame_at(12.2, s * 14.02, a0 + (a1 - a0) * q)
            n = unit(out * 0.55 + ax * s)
            add("hub", "metal", place(lathe([(0.16, -0.05), (0.16, 0.06), (0.11, 0.10), (0.02, 0.10)], 12), o, t, np.cross(n, t), n), 0.5, mine)
    for k in range(12):
        a0, a1 = k * TAU / 12, (k + 1) * TAU / 12
        mine = front and k < 3
        add("hub", "ceramic" if k % 3 == 1 else "hull", sweep(H, a0 + 0.006, a1 - 0.006, 4, 0.06), None, mine)
        for j in range(5):
            o, t, ax, out = frame_at(14.24, s * 4.2, a0 + TAU / 12 * (0.3 + j * 0.035))
            add("hub", "black", box_at(o, ax, -t, out, 1.7, 0.13, 0.04, 0.2), 0.5, mine)
    for k in range(4):
        a0, a1 = k * TAU / 4, (k + 1) * TAU / 4
        # two decks of windows behind the petals
        add("hub", "rooms", drum(12.84, min(s * 7.2, s * 10.8), max(s * 7.2, s * 10.8), a0, a1, 18, 1), 0.5, front and k == 0)
    for y in (7.3, 9.0, 10.7):
        S.ring("hub", "metal", [(12.82, s * (y - 0.07)), (13.06, s * (y - 0.07)), (13.06, s * (y + 0.07)), (12.82, s * (y + 0.07))], 72, 4, front)
    # the lip of the door
    S.ring("hub", "heat", soft([((7.38, s * 12.9), 0.02), ((7.44, s * 13.95), 0.10), ((7.75, s * 14.15), 0.12), ((8.05, s * 13.95), 0.08), ((8.05, s * 12.9), 0.02)], 24), 96, 4, front)
    S.ring("hub", "glowA", [(8.12, s * 13.80), (8.26, s * 13.80), (8.26, s * 13.98), (8.12, s * 13.98)], 96, 4, front)
    S.ring("hub", "ceramic", D, 72, 4, front)
    S.ring("hub", "glowA", [(14.80, s * 1.50), (14.93, s * 1.50), (14.93, s * 1.60), (14.80, s * 1.60)], 96, 4, front)
    # the first hoop of the way through
    for j in range(8):
        a0 = j * TAU / 8
        add("hub", "accent" if j % 2 else "hull", sweep(hoop_section(s * 12, 0.015), a0 + 0.006, a0 + TAU / 8 - 0.006, 6, 0.02), 0.5, front and j < 2)
    for r, d in ((7.16, 0.075), (6.965, 0.03)):
        yy = s * (12 + (0.415 if d > 0.05 else 0.285))
        S.ring("hub", "glowB", [(r - d, yy - 0.05), (r + d, yy - 0.05), (r + d, yy + 0.05), (r - d, yy + 0.05)], 96, 4, front)

# --- through the middle ------------------------------------------------------------
for k in range(1, 8):
    y = -12 + k * BAY
    for j in range(8):
        a0 = j * TAU / 8
        add("tunnel", "accent" if (j + k) % 4 == 0 else "hull", sweep(hoop_section(y), a0 + 0.006, a0 + TAU / 8 - 0.006, 6, 0.02), None, k < 3 and j < 4)
    # two lines of light on each, on the side you come from
    for r, d in ((7.16, 0.075), (6.965, 0.03)):
        yy = y - (0.40 if d > 0.05 else 0.27)
        S.ring("tunnel", "glowA" if k % 2 else "glowB", [(r - d, yy - 0.05), (r + d, yy - 0.05), (r + d, yy + 0.05), (r - d, yy + 0.05)], 96, 2, k < 3)
for k in range(8):
    y0, y1 = -12 + k * BAY + 0.48, -12 + (k + 1) * BAY - 0.48
    ym = (y0 + y1) / 2
    for j in range(2):
        add("tunnel", "black", drum(7.46, y0 - 0.05, y1 + 0.05, j * TAU / 2, (j + 1) * TAU / 2, 32, -1), 0.5, k < 2 and j == 0)
    for j in range(16):
        a0, a1 = (j - 0.5) * TAU / 16, (j + 0.5) * TAU / 16
        am = (a0 + a1) / 2
        mine = k < 2 and j < 8
        if j % 8 in (0, 1, 7):
            # galleries, three floors of them on either hand: people stand here and
            # watch the ships go through
            add("tunnel", "rooms", drum(7.40, y0 + 0.14, y1 - 0.14, a0 + 0.03, a1 - 0.03, 5, -1), 0.5, mine)
            for q in (y0 + 0.08, y1 - 0.08):
                add("tunnel", "metal", sweep([(7.26, q - 0.07), (7.44, q - 0.07), (7.44, q + 0.07), (7.26, q + 0.07)], a0 + 0.016, a1 - 0.016, 4), 0.5, mine)
            for q in (a0 + 0.022, a1 - 0.022):
                o, t, ax, out = frame_at(7.44, ym, q)
                add("tunnel", "metal", box_at(o, t, ax, -out, 0.13, y1 - y0, 0.18, 0.2), 0.5, mine)
        elif j % 8 == 4:
            # lights that lead the way
            o, t, ax, out = frame_at(7.42, ym, am)
            add("tunnel", "dark", box_at(o, t, ax, -out, 1.9, y1 - y0, 0.12, 0.3), 0.5, mine)
            for q in (-0.62, 0.0, 0.62):
                add("tunnel", "window", box_at(o - out * 0.12 + ax * q, t, ax, -out, 0.95, 0.10, 0.03, 0.1), 0.5, mine)
        else:
            # everything a station needs and nobody looks at
            sec = soft([((7.44, y0), 0.01), ((7.44, y1), 0.01), ((7.20, y1 - 0.05), 0.06), ((7.20, y0 + 0.05), 0.06)], 40)
            add("tunnel", "ceramic" if (j + k) % 2 else "dark", sweep(sec, a0 + 0.010, a1 - 0.010, 4, 0.03), None, mine)
            o, t, ax, out = frame_at(7.205, ym, am)
            if (j + k) % 2:
                add("tunnel", "metal", box_at(o, t, ax, -out, 0.9, 1.1, 0.035, 0.3), None, mine)
                for q in range(6):
                    add("tunnel", "black", box_at(o - out * 0.034 + ax * (-0.40 + q * 0.16), t, ax, -out, 0.66, 0.055, 0.008, 0.1), 0.5, mine)
            else:
                for q in (-0.62, -0.40, -0.18):
                    add("tunnel", "metal", tube([o - out * 0.10 + t * q - ax * 1.0, o - out * 0.10 + t * q + ax * 1.0], 0.075, 8), 0.5, mine)
                    for e in (-0.7, 0.7):
                        add("tunnel", "black", box_at(o + t * q + ax * e, t, ax, -out, 0.20, 0.10, 0.19, 0.2), 0.5, mine)
                add("tunnel", "metal", box_at(o + t * 0.45, t, ax, -out, 0.80, 1.3, 0.12, 0.2), None, mine)
                add("tunnel", "glowC", box_at(o + t * 0.45 - out * 0.12 + ax * 0.45, t, ax, -out, 0.30, 0.05, 0.02, 0.1), 0.5, mine)

S.finish(args.out and os.path.join(args.out, "station.glb"), clear=("glass",), smooth=38, distance=3.5, samples=args.samples)
