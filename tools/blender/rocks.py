"""What drifts about out there: stone for the belt, ice for the rings, and chips
of both for the small stuff.

Everything starts as a ball that has been broken: straight cuts first, then the
shells that come off a hard thing when it is hit, then weather.

    blender -b --factory-startup --python tools/blender/rocks.py -- --out DIR
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403

ap = argparse.ArgumentParser()
ap.add_argument("--out")
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])

wipe()
STONE = mat("rock")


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


def ball(level):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=level, radius=1.0)
    me = bpy.data.meshes.new("r")
    bm.to_mesh(me)
    bm.free()
    co = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", co)
    ed = np.empty(len(me.edges) * 2, int)
    me.edges.foreach_get("vertices", ed)
    return me, unit(co.reshape(-1, 3)), ed.reshape(-1, 2)


def cuts(d, g, n, near, far, soft):
    """Distance along d to the nearest of n planes, the corners a little worn."""
    rad = np.full(len(d), 1.35)
    for _ in range(n):
        nn = unit(g.normal(size=3))
        off = g.uniform(near, far)
        c = d @ nn
        cut = np.where(c > 0.05, off / np.maximum(c, 0.05), 9.0)
        rad = -soft * np.log(np.exp(-np.minimum(rad, 4) / soft) + np.exp(-np.minimum(cut, 4) / soft))
    return rad


def shells(p, d, g, n, lo, hi, deep):
    """Conchoidal breaks: a hollow with a sharp edge and ripples running out."""
    r = np.linalg.norm(p, axis=1)
    for _ in range(n):
        c = unit(g.normal(size=3))
        a = g.uniform(lo, hi)
        q = d - c
        t = np.linalg.norm(q, axis=1) / a
        bowl = np.where(t < 1, (1 - t * t), 0) * deep * a
        ring = np.where(t < 1, np.sin(t * 15 + g.uniform(0, 6)) * 0.05 * a * deep * (1 - t), 0)
        r = r - bowl + ring
    return d * r[:, None]


def finish(name, me, p, d, ed, seed, tris_, sharp, edge_gain=26):
    n = len(p)
    p = p / np.abs(p).max()
    me.vertices.foreach_set("co", p.ravel())
    me.materials.append(STONE)
    ob = bpy.data.objects.new(f"{name}__rock", me)
    bpy.context.scene.collection.objects.link(ob)
    # hollows and edges, from the detailed one, before most of its triangles go
    cnt = np.zeros(n)
    h = np.linalg.norm(p, axis=1)
    for a_ in (0, 1):
        np.add.at(cnt, ed[:, a_], 1)
    lap = h.copy()
    for _ in range(26):
        s_ = np.zeros(n)
        for a_, b_ in ((0, 1), (1, 0)):
            np.add.at(s_, ed[:, a_], lap[ed[:, b_]])
        lap = s_ / cnt
    ao = np.clip(1 + (h - lap) * 9, 0.12, 1.0)
    edge = np.clip((h - lap) * edge_gain, 0, 1)
    col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    data = np.ones((n, 4))
    data[:, 0], data[:, 1], data[:, 2] = ao, fractal(p * 1.1, 5 + seed, 2), edge
    col.data.foreach_set("color", data.ravel())
    dec = ob.modifiers.new("d", "DECIMATE")
    dec.ratio = tris_ / len(me.polygons)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier="d")
    me = ob.data
    me.shade_smooth()
    if sharp:
        me.set_sharp_from_angle(angle=math.radians(sharp))
    e = empty(name, (0, 0, 0), root)
    ob.parent = e
    return ob


root = empty("world")
made = []
for r in range(6):
    me, d, ed = ball(6)
    g = np.random.default_rng(100 + r)
    p = d * cuts(d, g, 16, 0.62, 1.05, 0.035)[:, None]
    p = p * (1 + (fractal(p * 1.3, 11 + r, 4) - 0.5)[:, None] * 0.55)
    for _ in range(9):
        c_ = unit(g.normal(size=3))
        a_ = g.uniform(0.12, 0.42)
        t = np.arccos(np.clip(d @ c_, -1, 1)) / a_
        bowl = np.where(t < 1, (t * t - 1) * 0.30, 0) + np.exp(-((t - 1.06) ** 2) * 26) * 0.075
        p = p * (1 + bowl * a_ * 0.9)[:, None]
    p = p + d * ((fractal(p * 3.2, 41 + r, 5, True) - 0.45) * 0.13 + (fractal(p * 11, 71 + r, 3) - 0.5) * 0.035)[:, None]
    p = p * np.array([1.0, g.uniform(0.7, 1.05), g.uniform(0.62, 0.95)])
    made.append(finish(f"rock{r}", me, p, d, ed, r, 1500, 0))
for r in range(6):
    me, d, ed = ball(6)
    g = np.random.default_rng(300 + r)
    p = d * cuts(d, g, 15, 0.50, 0.98, 0.010)[:, None]
    p = shells(p, d, g, 7, 0.28, 0.62, 0.34)
    p = p + d * ((fractal(p * 2.4, 141 + r, 3, True) - 0.5) * 0.035)[:, None]
    p = p * np.array([1.0, g.uniform(0.62, 0.9), g.uniform(0.55, 0.9)])
    made.append(finish(f"ice{r}", me, p, d, ed, r, 640, 24))
for r in range(4):
    me, d, ed = ball(5)
    g = np.random.default_rng(500 + r)
    p = d * cuts(d, g, 11, 0.45, 0.95, 0.012)[:, None]
    p = p * np.array([1.0, g.uniform(0.5, 0.8), g.uniform(0.45, 0.8)])
    made.append(finish(f"chip{r}", me, p, d, ed, r, 72, 20))
print("TRIS", {o.name.split("__")[0]: tris(o) for o in made})
if args.out:
    export(os.path.join(args.out, "rocks.glb"))
