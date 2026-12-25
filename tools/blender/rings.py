"""Things that go round: rings, and pieces of rings, swept about the Y axis from
a section given as (radius, along the axis) pairs.

A thing that repeats as it goes round is sent once. All of it is built, because
every part throws a shadow on the next one, but only the first slice is kept;
whoever draws it turns it round the rest of the way."""

from kit import *  # noqa: F401,F403
from kit import Build, bake_ao, bpy, ccw, empty, export, loft, math, normals2, np, os, tris, unit

TAU = 2 * math.pi


def outward(part):
    """Turn the faces the right way, whichever way they were built."""
    v, f = np.asarray(part[0], float), part[1]
    c = v.mean(0)
    vol = 0.0
    for t in f:
        a = v[t[0]] - c
        for i in range(1, len(t) - 1):
            vol += np.dot(a, np.cross(v[t[i]] - c, v[t[i + 1]] - c))
    return (v, f) if vol > 0 else (v, [tuple(t)[::-1] for t in f])


def spun(p, a):
    p = np.asarray(p, float)
    return np.column_stack([p[:, 0] * np.cos(a), p[:, 1], p[:, 0] * np.sin(a)])


def arc(section, a0, a1, seg):
    """A piece of a ring that goes on at both ends."""
    s = ccw(np.asarray(section, float))
    n = len(s)
    v = np.vstack([spun(s, a) for a in np.linspace(a0, a1, seg + 1)])
    f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(seg) for i in range(n)]
    # the first turn of it, all the way round the section, has to look away from the middle
    mid = spun([s.mean(0)], a0)[0]
    way = 0.0
    for t in f[:n]:
        p = v[list(t)]
        way += np.dot(np.cross(p[2] - p[0], p[3] - p[1]), p.mean(0) - mid)
    return (v, f) if way > 0 else (v, [t[::-1] for t in f])


def sweep(section, a0, a1, seg=8, ease=0.0, taper=None):
    """A piece of a ring between two angles, its ends rounded off by ease (in
    metres). taper(t) may move the section outwards along its own normals."""
    s = ccw(np.asarray(section, float))
    nrm = normals2(s)  # these point inwards
    mid = s[:, 0].mean()
    if ease > 0:
        da = ease / mid
        rows = [(a0, -ease), (a0 + da * 0.3, -ease * 0.3), (a0 + da, 0.0)]
        rows += [(a, 0.0) for a in np.linspace(a0 + da, a1 - da, seg + 1)[1:-1]]
        rows += [(a1 - da, 0.0), (a1 - da * 0.3, -ease * 0.3), (a1, -ease)]
    else:
        rows = [(a, 0.0) for a in np.linspace(a0, a1, seg + 1)]
    rings = []
    for a, d in rows:
        t = (a - a0) / (a1 - a0)
        o = d + (taper(t) if taper else 0.0)
        rings.append(spun(s - nrm * o, a))
    return outward(loft(rings, cap_start=True, cap_end=True))


def frame_at(r, y, a):
    """A place on a ring: where it is, along the ring, along the axis, and out."""
    out = np.array([np.cos(a), 0.0, np.sin(a)])
    return out * r + np.array([0, y, 0]), np.array([-np.sin(a), 0, np.cos(a)]), np.array([0, 1.0, 0]), out


def soft(points, turn=20):
    """round_polygon with a radius for every corner; turn: how far the outline may
    bend, in degrees, before it needs another point."""
    p = np.array([q for q, _ in points], float)
    out = []
    n = len(p)
    for i in range(n):
        a, b, c, r = p[i - 1], p[i], p[(i + 1) % n], points[i][1]
        u, w = unit(a - b), unit(c - b)
        half = math.acos(np.clip(np.dot(u, w), -1, 1)) / 2
        if half > math.radians(88):
            out.append(b)
            continue
        cut = min(r / math.tan(half), np.linalg.norm(a - b) * 0.48, np.linalg.norm(c - b) * 0.48)
        rad = cut * math.tan(half)
        o = b + unit(u + w) * (rad / math.sin(half))
        s, e = b + u * cut - o, b + w * cut - o
        a0, a1 = math.atan2(s[1], s[0]), math.atan2(e[1], e[0])
        d = (a1 - a0 + math.pi) % TAU - math.pi
        k_ = max(1, int(abs(d) / math.radians(turn)))
        for k in range(k_ + 1):
            t = a0 + d * k / k_
            out.append(o + rad * np.array([math.cos(t), math.sin(t)]))
    return np.array(out)


def mirrored(points):
    return [((r, -y), c) for (r, y), c in points]


def sector(r0, r1, y, a0, a1, seg, side):
    """A flat piece of a disc, facing along the axis."""
    v = np.vstack([spun([(r0, y), (r1, y)], q) for q in np.linspace(a0, a1, seg + 1)])
    f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(seg)]
    n = np.cross(v[1] - v[0], v[2] - v[0])
    return (v, f) if n[1] * side > 0 else (v, [t[::-1] for t in f])


def drum(r, y0, y1, a0, a1, seg, out=1):
    """A piece of a cylinder's wall."""
    v = np.vstack([spun([(r, y0), (r, y1)], q) for q in np.linspace(a0, a1, seg + 1)])
    f = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(seg)]
    n = np.cross(v[1] - v[0], v[2] - v[0])
    return (v, f) if np.dot(n, spun([(1, 0)], a0)[0]) * out > 0 else (v, [t[::-1] for t in f])


class Slices:
    def __init__(self, mats, seed):
        self.mats, self.b, self.rng = mats, Build(), np.random.default_rng(seed)

    def add(self, node, m, part, rnd=None, keep=True):
        """rnd: 0.5 exactly is for what has to look the same in every slice."""
        self.b.add(node if keep else node + "~", m, part, self.rng.random() if rnd is None else rnd)

    def ring(self, node, m, section, seg, n=6, keep=True):
        """A ring without a seam: seg in all, cut into n."""
        for k in range(n):
            self.add(node, m, arc(section, k * TAU / n, (k + 1) * TAU / n, seg // n), 0.5, keep and k == 0)

    def finish(self, path, clear=(), smooth=40, distance=1.5, samples=48):
        """Bake the shadows, let go of everything but the first slices, and write
        them. clear: what is seen through, and throws none."""
        root = empty("world")
        names = sorted({n for n, _ in self.b.parts})
        nodes = {n: empty(n, (0, 0, 0), root) for n in names}
        bpy.context.view_layer.update()
        objs = self.b.flush(self.mats, nodes, smooth)
        mine = [o for o in objs if not o.parent.name.endswith("~")]
        print("TRIS", {n: sum(tris(o) for o in mine if o.parent.name == n) for n in names if "~" not in n}, "of", sum(tris(o) for o in objs))
        if not path:
            return
        lid = [o for o in mine if o.parent.name in clear]
        bake_ao([o for o in mine if o not in lid], [o for o in objs if o.parent.name.rstrip("~") in clear], distance, samples)
        if lid:
            bake_ao(lid, [], 0.1, 1)
        for o in objs:
            if o not in mine:
                bpy.data.objects.remove(o)
        for n in names:
            if "~" in n:
                bpy.data.objects.remove(nodes[n])
        export(path)
