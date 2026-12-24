"""Sculpting with distance fields.

A body is described as a function that says how far a point is from the skin.
Forms can then be melted into one another the way clay is, with a fillet of any
size between them, which is what separates a designed object from a pile of
parts. The skin is extracted once, and the panels are cut out of it afterwards
along lines drawn in plan and in profile, the way shut lines are drawn on a car.
"""

import math
import os

import numpy as np

from kit import dist, inside, resample, spline_closed, spline_open, unit  # noqa: F401


class Curve:
    """Natural cubic spline y(x). Twice continuous, because that is what a
    reflection needs to run through a body without a kink."""

    def __init__(self, *pts):
        p = np.array(sorted(pts), float)
        self.x, self.y = p[:, 0], p[:, 1]
        n = len(p)
        h = np.diff(self.x)
        a, b = np.eye(n), np.zeros(n)
        for i in range(1, n - 1):
            a[i, i - 1], a[i, i], a[i, i + 1] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
            b[i] = 6 * ((self.y[i + 1] - self.y[i]) / h[i] - (self.y[i] - self.y[i - 1]) / h[i - 1])
        self.m = np.linalg.solve(a, b)
        self.h = h

    def __call__(self, x):
        x = np.asarray(x, float)
        q = np.clip(x, self.x[0], self.x[-1])
        i = np.clip(np.searchsorted(self.x, q) - 1, 0, len(self.h) - 1)
        h = self.h[i]
        t = (q - self.x[i]) / h
        u = 1 - t
        return u * self.y[i] + t * self.y[i + 1] + ((u**3 - u) * self.m[i] + (t**3 - t) * self.m[i + 1]) * h * h / 6


def smin(a, b, k):
    """Union with a fillet. Cubic, so the fillet meets both sides curvature and all."""
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k / 6


def smax(a, b, k):
    return -smin(-a, -b, k)


def step01(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * t * (t * (t * 6 - 15) + 10)


def ellipse(x, z, a, b):
    """Close to the distance to an ellipse, and smooth everywhere it matters."""
    k0 = np.sqrt((x / a) ** 2 + (z / b) ** 2)
    k1 = np.sqrt((x / (a * a)) ** 2 + (z / (b * b)) ** 2) + 1e-9
    return k0 * (k0 - 1) / k1


class Plan:
    """Signed distance to a closed outline in a plane, positive inside."""

    def __init__(self, loop, cell=0.02):
        self.loop = np.asarray(loop, float)
        lo, hi = self.loop.min(0) - 1.0, self.loop.max(0) + 1.0
        self.lo, self.cell = lo, cell
        nx, ny = (np.ceil((hi - lo) / cell)).astype(int) + 1
        gx, gy = np.meshgrid(lo[0] + np.arange(nx) * cell, lo[1] + np.arange(ny) * cell, indexing="ij")
        q = np.column_stack([gx.ravel(), gy.ravel()])
        coarse = self.loop[:: max(1, len(self.loop) // 360)]
        self.grid = self.exact(q, coarse).reshape(nx, ny)

    def exact(self, q, loop=None):
        loop = self.loop if loop is None else loop
        d = np.empty(len(q))
        for s in range(0, len(q), 200000):
            k = q[s : s + 200000]
            d[s : s + 200000] = dist(k, loop) * np.where(inside_fast(k, loop), 1, -1)
        return d

    def rough(self, x, y):
        a = np.clip((x - self.lo[0]) / self.cell, 0, self.grid.shape[0] - 1.001)
        b = np.clip((y - self.lo[1]) / self.cell, 0, self.grid.shape[1] - 1.001)
        i, j = a.astype(int), b.astype(int)
        u, v = a - i, b - j
        g = self.grid
        return (g[i, j] * (1 - u) + g[i + 1, j] * u) * (1 - v) + (g[i, j + 1] * (1 - u) + g[i + 1, j + 1] * u) * v

    def __call__(self, x, y, fine=False, near=1.2):
        r = self.rough(x, y)
        if not fine:
            return r
        ok = np.abs(r) < near
        if ok.any():
            r = r.copy()
            r[ok] = self.exact(np.column_stack([x[ok], y[ok]]))
        return r


def inside_fast(q, loop):
    out = np.empty(len(q), bool)
    for s in range(0, len(q), 20000):
        out[s : s + 20000] = inside(q[s : s + 20000], loop)
    return out


# --- skin -------------------------------------------------------------------


def grad(f, p, e=1.5e-3):
    g = np.empty_like(p)
    for k in range(3):
        d = np.zeros(3)
        d[k] = e
        g[:, k] = (f(p + d) - f(p - d)) / (2 * e)
    return g


def settle(f, p, rounds=4, limit=0.05):
    """Walk points onto the skin."""
    for _ in range(rounds):
        g = grad(f, p)
        s = f(p) / (np.sum(g * g, axis=1) + 1e-9)
        p = p - g * np.clip(s, -limit, limit)[:, None]
    return p


def nets(f, lo, hi, h):
    """Surface nets: one vertex in every cell the skin passes through."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    ax = [lo[k] + np.arange(n[k]) * h for k in range(3)]
    val = np.empty(n)
    for i in range(0, n[0], 12):
        g = np.stack(np.meshgrid(ax[0][i : i + 12], ax[1], ax[2], indexing="ij"), -1)
        val[i : i + 12] = f(g.reshape(-1, 3)).reshape(g.shape[:3])
    neg = val < 0
    c = np.stack([neg[a : n[0] - 1 + a, b : n[1] - 1 + b, d : n[2] - 1 + d] for a in (0, 1) for b in (0, 1) for d in (0, 1)], -1)
    s = c.sum(-1)
    cells = np.argwhere((s > 0) & (s < 8))
    index = -np.ones(n - 1, int)
    index[tuple(cells.T)] = np.arange(len(cells))
    acc, cnt = np.zeros((len(cells), 3)), np.zeros(len(cells))
    corner = [np.array([a, b, d]) for a in (0, 1) for b in (0, 1) for d in (0, 1)]
    for i, a in enumerate(corner):
        for b in corner[i + 1 :]:
            if np.abs(a - b).sum() != 1:
                continue
            va, vb = val[tuple((cells + a).T)], val[tuple((cells + b).T)]
            on = (va < 0) != (vb < 0)
            t = va[on] / (va[on] - vb[on])
            acc[on] += a + (b - a) * t[:, None]
            cnt[on] += 1
    v = lo + (cells + acc / cnt[:, None]) * h
    tris = []
    for k in range(3):
        u, w = (k + 1) % 3, (k + 2) % 3
        sl = [slice(None)] * 3
        a, b = list(sl), list(sl)
        a[k], b[k] = slice(0, -1), slice(1, None)
        cross = neg[tuple(a)] != neg[tuple(b)]
        e = np.argwhere(cross)
        e = e[(e[:, u] > 0) & (e[:, w] > 0) & (e[:, u] < n[u] - 1) & (e[:, w] < n[w] - 1)]
        eu, ew = np.zeros(3, int), np.zeros(3, int)
        eu[u], ew[w] = 1, 1
        q = np.stack([index[tuple((e - eu - ew).T)], index[tuple((e - ew).T)], index[tuple(e.T)], index[tuple((e - eu).T)]], 1)
        flip = ~neg[tuple(e.T)]
        q[flip] = q[flip][:, ::-1]
        # split along the shorter diagonal
        d1 = np.linalg.norm(v[q[:, 0]] - v[q[:, 2]], axis=1)
        d2 = np.linalg.norm(v[q[:, 1]] - v[q[:, 3]], axis=1)
        s = d1 <= d2
        tris += [q[s][:, [0, 1, 2]], q[s][:, [0, 2, 3]], q[~s][:, [0, 1, 3]], q[~s][:, [1, 2, 3]]]
    return v, np.vstack(tris)


def edges_of(t):
    e = np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    return np.unique(np.sort(e, 1), axis=0)


def relax(f, v, t, rounds=6, keep=None):
    """Even the triangles out without leaving the skin."""
    e = edges_of(t)
    n = len(v)
    deg = np.bincount(e.ravel(), minlength=n)[:, None]
    for _ in range(rounds):
        acc = np.zeros_like(v)
        np.add.at(acc, e[:, 0], v[e[:, 1]])
        np.add.at(acc, e[:, 1], v[e[:, 0]])
        g = unit(grad(f, v))
        d = acc / np.maximum(deg, 1) - v
        d -= g * np.sum(d * g, axis=1)[:, None]
        if keep is not None:
            d[keep] = 0
        v = settle(f, v + d * 0.6, 1)
    return settle(f, v, 2)


def split(v, t, mark):
    """Split the marked edges (rows of vertex pairs) and stitch what is around them."""
    if not len(mark):
        return v, t, np.zeros((0, 2), int)
    key = lambda a, b: np.minimum(a, b) * (len(v) + 1) + np.maximum(a, b)
    mk = np.sort(np.unique(key(mark[:, 0], mark[:, 1])))
    pairs = np.stack([mk // (len(v) + 1), mk % (len(v) + 1)], 1)
    mid = np.arange(len(mk)) + len(v)
    nv = np.vstack([v, (v[pairs[:, 0]] + v[pairs[:, 1]]) / 2])

    def look(a, b):
        k = key(a, b)
        i = np.clip(np.searchsorted(mk, k), 0, len(mk) - 1)
        return np.where(mk[i] == k, mid[i], -1)

    a, b, c = t.T
    m = np.stack([look(a, b), look(b, c), look(c, a)], 1)
    k = (m >= 0).sum(1)
    out = [t[k == 0]]
    for r in range(3):
        q, w = np.roll(t, -r, 1), np.roll(m, -r, 1)
        s = (k == 1) & (w[:, 0] >= 0)
        out += [np.stack([q[s, 0], w[s, 0], q[s, 2]], 1), np.stack([w[s, 0], q[s, 1], q[s, 2]], 1)]
        s = (k == 2) & (w[:, 2] < 0)
        out += [np.stack([w[s, 0], q[s, 1], w[s, 1]], 1), np.stack([q[s, 0], w[s, 0], w[s, 1]], 1), np.stack([q[s, 0], w[s, 1], q[s, 2]], 1)]
    s = k == 3
    q, w = t[s], m[s]
    out += [np.stack([q[:, 0], w[:, 0], w[:, 2]], 1), np.stack([w[:, 0], q[:, 1], w[:, 1]], 1), np.stack([w[:, 2], w[:, 1], q[:, 2]], 1), w]
    return nv, np.vstack(out), pairs


def refine(f, v, t, bend=9.0, shortest=0.012, rounds=3, where=None):
    """More triangles where the skin turns quickly, and nowhere else."""
    for _ in range(rounds):
        n = unit(grad(f, v))
        e = edges_of(t)
        if where is not None:
            on = where(v)
            e = e[on[e[:, 0]] & on[e[:, 1]]]
        ang = np.degrees(np.arccos(np.clip(np.sum(n[e[:, 0]] * n[e[:, 1]], 1), -1, 1)))
        ln = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
        e = e[(ang > bend) & (ln > shortest * 2)]
        if not len(e):
            break
        k = len(v)
        v, t, _ = split(v, t, e)
        v[k:] = settle(f, v[k:], 3)
    return v, t


def clip(v, t, val):
    """Keep the part of a mesh where val > 0. Returns vertices, triangles, the
    values at the vertices, and the pairs each new vertex lies between."""
    val = np.where(np.abs(val) < 1e-9, 1e-9, val)
    pos = val > 0
    k = pos[t].sum(1)
    keep = [t[k == 3]]
    cut = t[(k == 1) | (k == 2)]
    e = np.vstack([cut[:, [0, 1]], cut[:, [1, 2]], cut[:, [2, 0]]])
    e = np.unique(np.sort(e[pos[e[:, 0]] != pos[e[:, 1]]], 1), axis=0)
    if len(e):
        kk = e[:, 0] * (len(v) + 1) + e[:, 1]
        order = np.argsort(kk)
        e, kk = e[order], kk[order]
        s = val[e[:, 0]] / (val[e[:, 0]] - val[e[:, 1]])
        nv = np.vstack([v, v[e[:, 0]] + (v[e[:, 1]] - v[e[:, 0]]) * s[:, None]])

        def look(a, b):
            q = np.minimum(a, b) * (len(v) + 1) + np.maximum(a, b)
            return np.searchsorted(kk, q) + len(v)

        for r in range(3):
            q = np.roll(cut, -r, 1)
            a, b, c = q.T
            one = pos[a] & ~pos[b] & ~pos[c]
            keep.append(np.stack([a[one], look(a, b)[one], look(a, c)[one]], 1))
            two = pos[a] & pos[b] & ~pos[c]
            x, y = look(b, c)[two], look(a, c)[two]
            keep += [np.stack([a[two], b[two], x], 1), np.stack([a[two], x, y], 1)]
    else:
        nv = v
    nt = np.vstack(keep)
    used = np.unique(nt)
    remap = -np.ones(len(nv), int)
    remap[used] = np.arange(len(used))
    fresh = used >= len(v)
    return nv[used], remap[nt], fresh


def tidy(v, t, fresh, tiny=0.10):
    """Slide vertices that a cut has left almost on top of one another together."""
    e = edges_of(t)
    ln = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
    typical = np.median(ln)
    e = e[(ln < typical * tiny) & (fresh[e[:, 0]] != fresh[e[:, 1]])]
    to = np.arange(len(v))
    for a, b in e:
        inner, edge = (b, a) if fresh[a] else (a, b)
        if to[inner] == inner:
            to[inner] = edge
    t = to[t]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])]
    used = np.unique(t)
    remap = -np.ones(len(v), int)
    remap[used] = np.arange(len(used))
    return v[used], remap[t], fresh[used]


def rims(t):
    """Boundary edges, in the direction the triangles run."""
    e = np.vstack([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    k = e[:, 0] * (t.max() + 2) + e[:, 1]
    r = e[:, 1] * (t.max() + 2) + e[:, 0]
    return e[~np.isin(k, r)]


def seams(v, t):
    """The rim, less the part of it that lies in the mirror."""
    e = rims(t)
    return e[(np.abs(v[e[:, 0], 0]) > 1e-6) | (np.abs(v[e[:, 1], 0]) > 1e-6)]


class Skin:
    """The extracted surface, ready to be cut."""

    def __init__(self, f, lo, hi, h=0.05, bend=8.0, rounds=6, shortest=0.012, where=None, half=True):
        self.f = f
        v, t = nets(f, lo, hi, h)
        v = settle(f, v, 5)
        v = relax(f, v, t, rounds)
        if bend:
            v, t = refine(f, v, t, bend, shortest, where=where)
        if half:
            # only one side is ever made; the other is its reflection
            v, t, _ = clip(v, t, v[:, 0] + 1e-7)
            v[np.abs(v[:, 0]) < 1e-5, 0] = 0
            t = t[np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1) > 1e-10]
        self.v, self.t = v, t
        self.n = unit(grad(f, self.v))

    def denser(self, v, t, field, off, size):
        """Smaller triangles along the lines of a cut that is narrower than they are."""
        used = np.unique(t)
        remap = -np.ones(len(v), int)
        remap[used] = np.arange(len(used))
        v, t = v[used], remap[t]
        for _ in range(5):
            val = np.abs(field(v, unit(grad(self.f, v))) - off)
            e = edges_of(t)
            ln = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1)
            e = e[(ln > size * 1.5) & (np.minimum(val[e[:, 0]], val[e[:, 1]]) < np.maximum(ln, size * 2))]
            if not len(e):
                break
            k = len(v)
            v, t, _ = split(v, t, e)
            v[k:] = settle(self.f, v[k:], 2)
        return v, t

    def cut(self, field, lift=0.0, gap=0.012, round_=0.008, deep=0.05, seg=2, fine=0):
        """One panel: the part of the skin where field > 0, less half a gap all
        round, with a rolled edge going down into the gap.

        field(p, n) must be a distance on the surface. Returns vertices, faces,
        normals and the edge factor."""
        inner = gap / 2 + round_
        val = field(self.v, self.n) - inner
        # a narrow cut may run between the corners of a triangle
        near = (val[self.t] > (-0.09 if fine else 0)).any(1)
        if not near.any():
            return None
        v, t = self.v, self.t[near]
        if fine:
            v, t = self.denser(v, t, field, inner, fine)
            val = field(v, unit(grad(self.f, v))) - inner
        v, t, fresh = clip(v, t, val)
        if not len(t):
            return None
        v, t, fresh = tidy(v, t, fresh)
        n = unit(grad(self.f, v))
        # the new edge is on the skin and exactly on the line
        for _ in range(3):
            q = v[fresh]
            s = field(q, n[fresh]) - inner
            g = surface_grad(field, q, n[fresh])
            q = q - g * np.clip(s / (np.sum(g * g, 1) + 1e-9), -0.02, 0.02)[:, None]
            v[fresh] = settle(self.f, q, 1)
            n[fresh] = unit(grad(self.f, v[fresh]))
        e = seams(v, t)
        # which way is out of the panel, at every vertex of its edge
        d = v[e[:, 1]] - v[e[:, 0]]
        out = np.cross(d, (n[e[:, 0]] + n[e[:, 1]]) / 2)
        acc = np.zeros_like(v)
        np.add.at(acc, e[:, 0], out)
        np.add.at(acc, e[:, 1], out)
        on = np.unique(e)
        o = acc[on]
        o = unit(o - n[on] * np.sum(o * n[on], 1)[:, None])
        base = v + n * lift
        P, N, E = [base], [n], [np.zeros(len(v))]
        E[0][on] = 0.35
        slot = -np.ones(len(v), int)
        slot[on] = np.arange(len(on))
        faces = [t]
        prev = on
        count = len(v)
        steps = [(math.pi / 2) * k / seg for k in range(1, seg + 1)]
        loops = [(round_ * math.sin(a), round_ * (1 - math.cos(a)), o * math.sin(a) + n[on] * math.cos(a), 1.0) for a in steps]
        loops.append((round_, deep, o, 0.0))
        for dx, dz, nn, ef in loops:
            P.append(base[on] + o * dx - n[on] * dz)
            N.append(nn)
            E.append(np.full(len(on), ef))
            now = np.arange(len(on)) + count
            a, b = slot[e[:, 0]], slot[e[:, 1]]
            faces.append(np.stack([prev[b], prev[a], now[a]], 1))
            faces.append(np.stack([prev[b], now[a], now[b]], 1))
            prev = now
            count += len(on)
        return np.vstack(P), np.vstack(faces), np.vstack(N), np.concatenate(E)

    def under(self, field, depth=0.05, both=False):
        """The dark surface below the panels."""
        val = field(self.v, self.n)
        near = (val[self.t] > 0).any(1)
        if not near.any():
            return None
        v, t, fresh = clip(self.v, self.t[near], val)
        if not len(t):
            return None
        n = unit(grad(self.f, v))
        if callable(depth):
            depth = depth(v)[:, None]
        p = v - n * depth
        if not both:
            return p, t, n, np.zeros(len(p))
        k = len(p)
        q = v - n * (depth + 0.03)
        e = seams(v, t)
        wall = np.vstack([np.stack([e[:, 1], e[:, 0], e[:, 0] + k], 1), np.stack([e[:, 1], e[:, 0] + k, e[:, 1] + k], 1)])
        return np.vstack([p, q]), np.vstack([t, t[:, ::-1] + k, wall]), np.vstack([n, -n]), np.zeros(2 * k)


def kept(source, until, key, make, f):
    """The skin takes a while and depends only on the form: keep it between runs."""
    import hashlib
    import tempfile

    text = open(source, encoding="utf8").read().split(until)[0]
    name = hashlib.sha1((text + repr(key)).encode()).hexdigest()[:16]
    path = os.path.join(tempfile.gettempdir(), f"skin-{name}.npz")
    if os.path.exists(path):
        d = np.load(path)
        s = Skin.__new__(Skin)
        s.f, s.v, s.t, s.n = f, d["v"], d["t"], d["n"]
        return s
    s = make()
    np.savez(path, v=s.v, t=s.t, n=s.n)
    return s


def surface_grad(field, p, n, e=2e-3):
    g = np.empty_like(p)
    for k in range(3):
        d = np.zeros(3)
        d[k] = e
        g[:, k] = (field(p + d, n) - field(p - d, n)) / (2 * e)
    return g - n * np.sum(g * n, axis=1)[:, None]


def true(field):
    """Turn any function that changes sign on a line into a distance from that
    line measured along the skin, so that a gap is the same width everywhere."""

    def g(p, n):
        s = field(p, n)
        d = surface_grad(field, p, n)
        return s / np.maximum(np.sqrt(np.sum(d * d, 1)), 0.15)

    return g


def both(*fields, r=0.03):
    """Inside all of them, with the corners rounded."""

    def g(p, n):
        out = fields[0](p, n)
        for f in fields[1:]:
            out = smax(-out, -f(p, n), r) * -1
        return out

    return g


def less(a, *others, r=0.03):
    """Inside a and outside the others."""
    return both(a, *[(lambda p, n, f=f: -f(p, n)) for f in others], r=r)


# --- the rest of the machine --------------------------------------------------


def facet(v, faces, angle=38.0):
    """Triangles and normals for an ordinary mesh: smooth where faces meet at
    less than the given angle, sharp where they do not."""
    v = np.asarray(v, float)
    t = np.array([(f[0], f[k], f[k + 1]) for f in faces for k in range(1, len(f) - 1)], int)
    c = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    a = np.linalg.norm(c, axis=1)
    ok = a > 1e-12
    t, c, a = t[ok], c[ok], a[ok]
    fn = c / a[:, None]
    corner_v = t.ravel()
    corner_f = np.repeat(np.arange(len(t)), 3)
    order = np.argsort(corner_v, kind="stable")
    cv, start, count = np.unique(corner_v[order], return_index=True, return_counts=True)
    normal = np.empty((len(corner_v), 3))
    lim = math.cos(math.radians(angle))
    for k in np.unique(count):
        s = start[count == k]
        idx = order[s[:, None] + np.arange(k)]
        n = fn[corner_f[idx]]
        w = a[corner_f[idx]]
        m = (np.einsum("aic,ajc->aij", n, n) > lim) * w[:, None, :]
        normal[idx.ravel()] = unit(np.einsum("aij,ajc->aic", m, n)).reshape(-1, 3)
    key = np.column_stack([corner_v, np.round(normal * 400).astype(int)])
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return v[corner_v[first]], back.reshape(-1, 3), normal[first]


class Yard:
    """Everything that has been made, by the node it belongs to and its material."""

    def __init__(self, seed=5):
        self.parts = {}
        self.rng = np.random.default_rng(seed)

    def add(self, node, slot, part, rnd=None, uv=None):
        """part: vertices, triangles, normals, edge factor; or just vertices and faces."""
        if part is None:
            return
        if len(part) == 2:
            v, t, n = facet(*part)
            part = v, t, n, np.zeros(len(v))
        v, t, n, e = part
        rnd = self.rng.random() if rnd is None else rnd
        col = np.column_stack([np.ones(len(v)), np.full(len(v), rnd), e])
        self.parts.setdefault((node, slot), []).append((v, t, n, col))

    def both(self, node, slot, part, rnd=None):
        """For what sits in the middle but was made on one side of it."""
        self.add(node, slot, part, rnd)

    def joined(self):
        out = {}
        for key, parts in self.parts.items():
            o, vs, ts, ns, cs = 0, [], [], [], []
            for v, t, n, c in parts:
                vs.append(v), ts.append(t + o), ns.append(n), cs.append(c)
                o += len(v)
            out[key] = [np.vstack(vs), np.vstack(ts), np.vstack(ns), np.vstack(cs)]
        return out


def write_glb(path, meshes, nodes):
    """meshes: (node, slot) -> vertices, triangles, normals, colours. Written by
    hand, because the normals come from the field and have to stay as they are."""
    import json
    import struct

    blob, views, acc, gm, gn, slots = bytearray(), [], [], [], [], []

    def push(a, kind, comp, target, normal=False, box=False):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": a.nbytes, "target": target})
        blob.extend(a.tobytes())
        d = {"bufferView": len(views) - 1, "componentType": comp, "count": len(a), "type": kind}
        if normal:
            d["normalized"] = True
        if box:
            d["min"], d["max"] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(d)
        return len(acc) - 1

    turn = lambda a: np.column_stack([a[:, 0], a[:, 2], -a[:, 1]]).astype("<f4")
    tops = []
    for name, at in nodes.items():
        kids = []
        for (node, slot), (v, t, n, c) in meshes.items():
            if node != name:
                continue
            if slot not in slots:
                slots.append(slot)
            c4 = np.clip(np.round(np.column_stack([c, np.ones(len(c))]) * 255), 0, 255).astype("u1")
            gm.append({"name": f"{node}__{slot}", "primitives": [{
                "attributes": {"POSITION": push(turn(v - np.array(at)), "VEC3", 5126, 34962, box=True), "NORMAL": push(turn(unit(n)), "VEC3", 5126, 34962), "COLOR_0": push(c4, "VEC4", 5121, 34962, True)},
                "indices": push(t.astype("<u4").ravel(), "SCALAR", 5125, 34963), "material": slots.index(slot),
            }]})
            gn.append({"name": f"{node}__{slot}", "mesh": len(gm) - 1})
            kids.append(len(gn) - 1)
        gn.append({"name": name, "translation": [float(at[0]), float(at[2]), float(-at[1])], "children": kids})
        tops.append(len(gn) - 1)
    gn.append({"name": "ship", "children": tops})
    doc = {
        "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [len(gn) - 1]}], "nodes": gn, "meshes": gm, "accessors": acc, "bufferViews": views,
        "materials": [{"name": s} for s in slots], "buffers": [{"byteLength": len(blob)}],
    }
    js = json.dumps(doc, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    while len(blob) % 4:
        blob.append(0)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(blob)))
        fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        fh.write(struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
