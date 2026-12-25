"""Small mesh toolkit shared by the asset scripts.

Everything here is plain numpy in, Blender mesh out. The models are generated
rather than sculpted so that a proportion can be changed in one place and the
whole asset rebuilt from the command line:

    blender -b --factory-startup --python tools/blender/ship.py

One unit is 100 mm throughout.
"""

import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

FONT_DIR = os.path.join(bpy.utils.resource_path("LOCAL"), "datafiles", "fonts")
MONO = os.path.join(FONT_DIR, "DejaVuSansMono.woff2")
SANS = os.path.join(FONT_DIR, "Inter.woff2")


def wipe():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# --- curves ---------------------------------------------------------------


def resample(points, n, closed=True):
    """Even spacing along the arc, so edge loops never bunch up."""
    p = np.asarray(points, float)
    if closed:
        p = np.vstack([p, p[:1]])
    seg = np.linalg.norm(np.diff(p, axis=0), axis=1)
    keep = np.concatenate([[True], seg > 1e-9])
    p = p[keep]
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    t = np.linspace(0, s[-1], n + 1 if closed else n)
    if closed:
        t = t[:-1]
    return np.stack([np.interp(t, s, p[:, k]) for k in range(p.shape[1])], axis=1)


def spline_closed(points, n, alpha=0.5, dense=80):
    """Periodic cubic spline. C2, because a glossy surface shows every kink a
    C1 curve leaves behind in its reflections."""
    p = np.asarray(points, float)
    m = len(p)
    h = np.linalg.norm(np.roll(p, -1, 0) - p, axis=1) ** alpha
    a = np.zeros((m, m))
    b = np.zeros_like(p)
    for i in range(m):
        hm, hi = h[i - 1], h[i]
        a[i, i - 1] += hm
        a[i, i] += 2 * (hm + hi)
        a[i, (i + 1) % m] += hi
        b[i] = 6 * ((p[(i + 1) % m] - p[i]) / hi - (p[i] - p[i - 1]) / hm)
    c = np.linalg.solve(a, b)
    out = []
    for i in range(m):
        j = (i + 1) % m
        t = np.linspace(0, 1, dense, endpoint=False)[:, None]
        u, v = 1 - t, t
        out.append(u * p[i] + v * p[j] + ((u**3 - u) * c[i] + (v**3 - v) * c[j]) * h[i] ** 2 / 6)
    return resample(np.vstack(out), n)


def spline_open(points, n, alpha=0.5, dense=60):
    p = np.asarray(points, float)
    m = len(p)
    h = np.linalg.norm(np.diff(p, axis=0), axis=1) ** alpha
    a = np.eye(m)
    b = np.zeros_like(p)
    for i in range(1, m - 1):
        a[i, i - 1], a[i, i], a[i, i + 1] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        b[i] = 6 * ((p[i + 1] - p[i]) / h[i] - (p[i] - p[i - 1]) / h[i - 1])
    c = np.linalg.solve(a, b)
    out = []
    for i in range(m - 1):
        t = np.linspace(0, 1, dense, endpoint=i == m - 2)[:, None]
        u, v = 1 - t, t
        out.append(u * p[i] + v * p[i + 1] + ((u**3 - u) * c[i] + (v**3 - v) * c[i + 1]) * h[i] ** 2 / 6)
    return resample(np.vstack(out), n, closed=False)


def rounded_rect(w, h, r, seg=6, cx=0.0, cy=0.0):
    """Counter-clockwise rounded rectangle outline."""
    r = min(r, w / 2 - 1e-5, h / 2 - 1e-5)
    pts = []
    for qx, qy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        ox, oy = cx + qx * (w / 2 - r), cy + qy * (h / 2 - r)
        for k in range(seg + 1):
            a = math.radians(a0 + 90 * k / seg)
            pts.append((ox + r * math.cos(a), oy + r * math.sin(a)))
    return np.array(pts)


def area(p):
    x, y = p[:, 0], p[:, 1]
    return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)


def ccw(p):
    return p if area(p) > 0 else p[::-1]


def normals2(p):
    """Inward normals of a counter-clockwise loop."""
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12
    return np.stack([-t[:, 1], t[:, 0]], axis=1)


def dist(q, loop):
    """Distance from each point of q to a closed polyline."""
    q = np.asarray(q, float)
    a = loop
    b = np.roll(loop, -1, 0)
    ab = b - a
    ll = np.sum(ab * ab, axis=1) + 1e-18
    out = np.empty(len(q))
    for s in range(0, len(q), 2048):
        k = q[s : s + 2048]
        ap = k[:, None, :] - a[None]
        t = np.clip(np.sum(ap * ab[None], axis=2) / ll, 0, 1)
        d = ap - t[..., None] * ab[None]
        out[s : s + 2048] = np.sqrt(np.min(np.sum(d * d, axis=2), axis=1))
    return out


def inside(q, loop):
    q = np.asarray(q, float)
    x, y = q[:, 0][:, None], q[:, 1][:, None]
    a, b = loop, np.roll(loop, -1, 0)
    cond = (a[:, 1][None] > y) != (b[:, 1][None] > y)
    dy = b[:, 1] - a[:, 1]
    dy = np.where(np.abs(dy) < 1e-15, 1e-15, dy)
    xi = (b[:, 0] - a[:, 0])[None] * (y - a[:, 1][None]) / dy[None] + a[:, 0][None]
    return (np.sum(cond & (x < xi), axis=1) % 2) == 1


def offset_loop(loop, d, n=None):
    """Inward offset with the self-crossings that a tight corner produces
    thrown away rather than untangled."""
    loop = ccw(loop)
    q = loop + normals2(loop) * d
    ok = (dist(q, loop) > d * 0.985) & inside(q, loop)
    q = q[ok]
    return resample(q, n or len(loop))


# --- meshes ---------------------------------------------------------------


def make(name, verts, faces, mat=None, smooth=38, parent=None, uv=None, uv2=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.validate(clean_customdata=False)
    me.update()
    for label, data in (("UVMap", uv), ("UV2", uv2)):
        if data is None:
            continue
        layer = me.uv_layers.new(name=label)
        idx = np.empty(len(me.loops), int)
        me.loops.foreach_get("vertex_index", idx)
        layer.data.foreach_set("uv", np.asarray(data, float)[idx].ravel())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    if smooth:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(smooth))
    if parent:
        ob.parent = parent
    return ob


def fix_normals(ob, flip=False):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if flip:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def sheet_points(outline, holes=(), rings=(), spacing=0.12, decimate=()):
    """Points for a filled outline: tight loops where the edge profile curves,
    a loose hexagonal scatter in the middle where nothing happens."""
    outline = ccw(outline)
    pts = [outline]
    edges = []
    n = len(outline)
    edges += [(i, (i + 1) % n) for i in range(n)]
    base = n
    for hole in holes:
        pts.append(hole)
        m = len(hole)
        edges += [(base + i, base + (i + 1) % m) for i in range(m)]
        base += m
    nrm = normals2(outline)
    last = 0.0
    for k, d in enumerate(rings):
        step = decimate[k] if k < len(decimate) else 1
        q = outline[::step] + nrm[::step] * d
        ok = (dist(q, outline) > d * 0.97) & inside(q, outline)
        for hole in holes:
            ok &= ~inside(q, hole) & (dist(q, hole) > 0.012)
        pts.append(q[ok])
        last = d
    lo, hi = outline.min(0), outline.max(0)
    gy = np.arange(lo[1], hi[1], spacing * 0.866)
    grid = []
    for r, y in enumerate(gy):
        xs = np.arange(lo[0] + (spacing / 2 if r % 2 else 0), hi[0], spacing)
        grid.append(np.stack([xs, np.full_like(xs, y)], axis=1))
    g = np.vstack(grid)
    ok = inside(g, outline) & (dist(g, outline) > last + spacing * 0.55)
    for hole in holes:
        ok &= ~inside(g, hole) & (dist(g, hole) > spacing * 0.4)
    pts.append(g[ok])
    return np.vstack(pts), edges


def sheet(outline, holes=(), rings=(), spacing=0.12, decimate=()):
    """Triangulated 2D region. Returns points and upward-facing triangles."""
    p, edges = sheet_points(outline, holes, rings, spacing, decimate)
    v, _, f, *_ = delaunay_2d_cdt([Vector(q) for q in p], edges, [], 0, 1e-7)
    v = np.array([(q.x, q.y) for q in v])
    f = np.array([t for t in f if len(t) == 3], int)
    c = v[f].mean(axis=1)
    ok = inside(c, ccw(outline))
    for hole in holes:
        ok &= ~inside(c, hole)
    f = f[ok]
    cross = np.cross(
        np.append(v[f[:, 1]] - v[f[:, 0]], np.zeros((len(f), 1)), 1),
        np.append(v[f[:, 2]] - v[f[:, 0]], np.zeros((len(f), 1)), 1),
    )[:, 2]
    f[cross < 0] = f[cross < 0][:, ::-1]
    f = f[np.abs(cross) > 1e-12]
    used = np.unique(f)
    remap = -np.ones(len(v), int)
    remap[used] = np.arange(len(used))
    return v[used], remap[f]


def loft(rings, closed=True, cap_start=False, cap_end=False):
    """Skin a list of equal-length rings."""
    n = len(rings[0])
    v = np.vstack(rings)
    f = []
    span = n if closed else n - 1
    for r in range(len(rings) - 1):
        a, b = r * n, (r + 1) * n
        for i in range(span):
            j = (i + 1) % n
            f.append((a + i, a + j, b + j, b + i))
    if cap_start:
        f.append(tuple(range(n))[::-1])
    if cap_end:
        o = (len(rings) - 1) * n
        f.append(tuple(o + i for i in range(n)))
    return v, f


def lathe(profile, seg=32, wobble=None):
    """Spin (radius, z) pairs around Z. A profile that comes back to where it
    started is a ring, and a ring has a hole in it."""
    ring = len(profile) > 2 and abs(profile[0][0] - profile[-1][0]) + abs(profile[0][1] - profile[-1][1]) < 1e-9
    rings = []
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    for r, z in profile:
        k = wobble(a, r, z) if wobble else 1.0
        rings.append(np.stack([np.cos(a) * r * k, np.sin(a) * r * k, np.full(seg, z)], axis=1))
    return loft(rings, cap_start=not ring and profile[0][0] > 1e-6, cap_end=not ring and profile[-1][0] > 1e-6)


def slab(outline, z0, z1, bevel=0.01, seg=2, bottom=True):
    """Extruded outline with a rounded top edge."""
    outline = ccw(outline)
    nrm = normals2(outline)
    rings = [np.column_stack([outline, np.full(len(outline), z0)])]
    rings.append(np.column_stack([outline, np.full(len(outline), z1 - bevel)]))
    for k in range(1, seg + 1):
        a = math.pi / 2 * k / seg
        q = outline + nrm * bevel * (1 - math.cos(a))
        rings.append(np.column_stack([q, np.full(len(outline), z1 - bevel + bevel * math.sin(a))]))
    return loft(rings, cap_start=bottom, cap_end=True)


def tube(path, radius, seg=8, closed=False, cap=True):
    """Sweep a circle along a path with parallel-transported frames."""
    p = np.asarray(path, float)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12
    ref = np.array([0, 0, 1.0]) if abs(t[0][2]) < 0.9 else np.array([1.0, 0, 0])
    u = np.cross(t[0], ref)
    u /= np.linalg.norm(u)
    rings = []
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    rad = np.broadcast_to(radius, len(p))
    for i in range(len(p)):
        u = u - t[i] * np.dot(u, t[i])
        u /= np.linalg.norm(u) + 1e-12
        w = np.cross(t[i], u)
        rings.append(p[i] + (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w) * rad[i])
    return loft(rings, cap_start=cap, cap_end=cap)


def merge(parts):
    """Concatenate (verts, faces) pairs into one mesh."""
    vs, fs, o = [], [], 0
    for v, f in parts:
        v = np.asarray(v, float)
        vs.append(v)
        fs += [tuple(int(i) + o for i in q) for q in f]
        o += len(v)
    return np.vstack(vs), fs


def moved(part, loc=(0, 0, 0), rot=None, scale=None):
    v, f = part
    v = np.asarray(v, float)
    if scale is not None:
        v = v * np.asarray(scale, float)
    if rot is not None:
        v = v @ np.array(rot.to_3x3()).T
    return v + np.asarray(loc, float), f


def rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, axis)


def text_mesh(body, size=1.0, font=MONO, extrude=0.004, embolden=0.0, res=3):
    """Glyph outlines as a solid, centred on the origin. Returns verts, faces."""
    cu = bpy.data.curves.new("t", "FONT")
    cu.body = body
    cu.font = bpy.data.fonts.load(font, check_existing=True)
    cu.size = 1.0
    cu.extrude = extrude / size
    cu.offset = embolden
    cu.resolution_u = res
    cu.align_x = "CENTER"
    ob = bpy.data.objects.new("t", cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    v = np.array([tuple(q.co) for q in me.vertices])
    f = [tuple(p.vertices) for p in me.polygons]
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    c = (v.min(0) + v.max(0)) / 2
    c[2] = v[:, 2].min()
    return (v - c) * size, f


def mat(name, color=(0.8, 0.8, 0.8), rough=0.4, metal=0.0, coat=0.0, emit=None, strength=1.0):
    """Flat placeholder. The site swaps every one of these for its own shader
    by name; the values only have to be close enough to judge a render."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.04
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    return m


def empty(name, loc=(0, 0, 0), parent=None):
    ob = bpy.data.objects.new(name, None)
    ob.location = loc
    bpy.context.scene.collection.objects.link(ob)
    if parent:
        ob.parent = parent
    return ob


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# --- plating on parametric surfaces -----------------------------------------
def unit(a):
    return a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12)


def round_polygon(pts, r, seg=5):
    """Closed polygon with circular fillets."""
    p = np.asarray(pts, float)
    out = []
    n = len(p)
    for i in range(n):
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        u, w = unit(a - b), unit(c - b)
        half = math.acos(np.clip(np.dot(u, w), -1, 1)) / 2
        if half > math.radians(88):
            out.append(b)
            continue
        cut = min(r / math.tan(half), np.linalg.norm(a - b) * 0.45, np.linalg.norm(c - b) * 0.45)
        rad = cut * math.tan(half)
        o = b + unit(u + w) * (rad / math.sin(half))
        s, e = b + u * cut - o, b + w * cut - o
        a0, a1 = math.atan2(s[1], s[0]), math.atan2(e[1], e[0])
        d = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(seg + 1):
            t = a0 + d * k / seg
            out.append(o + rad * np.array([math.cos(t), math.sin(t)]))
    return np.array(out)


class Surface:
    """Anything that maps (v, u) to a point. v runs round the section, u along
    the length, ordered so that dP/dv x dP/du points outwards."""

    eps = 1e-3

    def P(self, q):
        raise NotImplementedError

    def frame(self, q):
        q = np.asarray(q, float)
        e = self.eps
        p = self.P(q)
        tv = self.P(q + [e, 0]) - self.P(q - [e, 0])
        tu = self.P(q + [0, e]) - self.P(q - [0, e])
        n = unit(np.cross(tv, tu))
        return p, tv / (2 * e), tu / (2 * e), n


class Hull(Surface):
    """Section swept along Y. stations: rows of (y, half width, top, bottom, centre z)."""

    def __init__(self, section, stations):
        c = resample(section, 1440)
        self.sec = np.vstack([c, c[:1]])
        self.tab = np.array(sorted(stations), float)

    def dims(self, y):
        t = self.tab
        return [smooth_interp(y, t[:, 0], t[:, k]) for k in range(1, t.shape[1])]

    def P(self, q):
        q = np.asarray(q, float)
        s = (q[:, 0] % 1.0) * (len(self.sec) - 1)
        i = np.minimum(s.astype(int), len(self.sec) - 2)
        f = (s - i)[:, None]
        c = self.sec[i] * (1 - f) + self.sec[i + 1] * f
        a, b1, b2, cz = self.dims(q[:, 1])
        z = np.where(c[:, 1] > 0, c[:, 1] * b1, c[:, 1] * b2)
        return np.column_stack([c[:, 0] * a, q[:, 1], cz + z])


class Wing(Surface):
    """Section carried from root to tip. u in 0..1, section in (forward, up)."""

    def __init__(self, section, root, tip, chord, thick, up=(0, 0, 1)):
        c = resample(section, 960)
        self.sec = np.vstack([c, c[:1]])
        self.root, self.tip = np.array(root, float), np.array(tip, float)
        self.chord, self.thick = chord, thick
        self.up = np.array(up, float)

    def P(self, q):
        q = np.asarray(q, float)
        s = (q[:, 0] % 1.0) * (len(self.sec) - 1)
        i = np.minimum(s.astype(int), len(self.sec) - 2)
        f = (s - i)[:, None]
        c = self.sec[i] * (1 - f) + self.sec[i + 1] * f
        u = q[:, 1][:, None]
        o = self.root * (1 - u) + self.tip * u
        ch = self.chord[0] * (1 - u[:, 0]) + self.chord[1] * u[:, 0]
        th = self.thick[0] * (1 - u[:, 0]) + self.thick[1] * u[:, 0]
        return o + np.outer(c[:, 0] * ch, [0, 1, 0]) + np.outer(c[:, 1] * th, self.up)


class Lathe(Surface):
    """Round body along Y through a centre line. profile: rows of (y, radius)."""

    def __init__(self, profile, centre=(0, 0, 0)):
        self.tab = np.array(sorted(profile), float)
        self.c = np.array(centre, float)

    def P(self, q):
        q = np.asarray(q, float)
        a = q[:, 0] * 2 * np.pi
        r = smooth_interp(q[:, 1], self.tab[:, 0], self.tab[:, 1])
        return self.c + np.column_stack([np.sin(a) * r, q[:, 1], np.cos(a) * r])


class Ring(Surface):
    """Torus-like band in the XZ plane. u runs round the big circle (0..1)."""

    def __init__(self, radius, section, facets=0):
        c = resample(section, 960)
        self.sec = np.vstack([c, c[:1]])
        self.r, self.facets = radius, facets

    def P(self, q):
        q = np.asarray(q, float)
        s = (q[:, 0] % 1.0) * (len(self.sec) - 1)
        i = np.minimum(s.astype(int), len(self.sec) - 2)
        f = (s - i)[:, None]
        c = self.sec[i] * (1 - f) + self.sec[i + 1] * f
        a = q[:, 1] * 2 * np.pi
        r = self.r + c[:, 0]
        if self.facets:
            w = 2 * np.pi / self.facets
            d = (a + w / 2) % w - w / 2
            r = r * math.cos(w / 2) / np.cos(d)
        return np.column_stack([np.cos(a) * r, c[:, 1], np.sin(a) * r])


def smooth_interp(x, xp, fp):
    """Monotone cubic (Fritsch-Carlson), so a hull never bulges past the
    stations it was given."""
    x = np.asarray(x, float)
    h = np.diff(xp)
    d = np.diff(fp) / h
    m = np.zeros(len(xp))
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(xp) - 1):
        if d[i - 1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    x = np.clip(x, xp[0], xp[-1])
    i = np.clip(np.searchsorted(xp, x) - 1, 0, len(xp) - 2)
    t = (x - xp[i]) / h[i]
    t2, t3 = t * t, t * t * t
    return (
        (2 * t3 - 3 * t2 + 1) * fp[i]
        + (t3 - 2 * t2 + t) * h[i] * m[i]
        + (-2 * t3 + 3 * t2) * fp[i + 1]
        + (t3 - t2) * h[i] * m[i + 1]
    )


def plate(S, poly, thick=0.035, sink=0.04, bevel=0.012, wear=0.018, spacing=0.3, maxseg=0.22, fine=True):
    """One armour plate: a polygon in (v, u) lifted off the surface with a
    rounded edge. Returns verts, faces and a per-vertex edge factor the shader
    uses to wear the paint off the corners."""
    poly = ccw(np.asarray(poly, float))
    pts = []
    n = len(poly)
    P = S.P(poly)
    for i in range(n):
        j = (i + 1) % n
        k = max(1, int(math.ceil(np.linalg.norm(P[j] - P[i]) / maxseg)))
        for s in range(k):
            pts.append(poly[i] + (poly[j] - poly[i]) * s / k)
    q = np.array(pts)
    p, tv, tu, nn = S.frame(q)
    e1 = unit(p - np.roll(p, 1, 0))
    e2 = unit(np.roll(p, -1, 0) - p)
    n1, n2 = np.cross(nn, e1), np.cross(nn, e2)
    m = unit(n1 + n2)
    m = m / np.maximum(0.4, np.sum(m * n1, axis=1))[:, None]
    loops = [
        p - nn * sink,
        p + nn * (thick - bevel),
        p + m * bevel * 0.35 + nn * (thick - bevel * 0.35),
        p + m * bevel + nn * thick,
        p + m * (bevel + wear) + nn * thick,
    ]
    if not fine:
        # seen from far enough away that a chamfer is as good as a round
        loops = [loops[0], p + nn * (thick - bevel), p + m * bevel + nn * thick]
    v, f = loft(loops)
    k = len(q)
    edge = np.concatenate([np.zeros(k), np.ones(k * 3), np.zeros(k)]) if fine else np.concatenate([np.zeros(k), np.ones(k), np.full(k, 0.45)])
    last = len(loops) - 1
    sv = np.linalg.norm(tv, axis=1).mean()
    su = np.linalg.norm(tu, axis=1).mean()
    q2 = q * [sv, su]
    pv, pf = sheet(q2, spacing=spacing)
    ref = {(round(a, 6), round(b, 6)): i for i, (a, b) in enumerate(q2)}
    base = last * k
    remap = []
    extra = []
    for a, b in pv:
        key = (round(a, 6), round(b, 6))
        if key in ref:
            remap.append(base + ref[key])
        else:
            remap.append((last + 1) * k + len(extra))
            extra.append((a / sv, b / su))
    if extra:
        ep, _, _, en = S.frame(np.array(extra))
        v = np.vstack([v, ep + en * thick])
        edge = np.concatenate([edge, np.zeros(len(extra))])
    f = f + [tuple(remap[i] for i in t) for t in pf]
    return v, f, edge


def cells(v0, v1, u0, u1, sv, su, rng, big=0.9, small=0.28, stop=0.25):
    """Split a (v, u) rectangle into irregular panels. sv, su are metres per
    unit of v and u, so the cuts land by real size."""
    w, h = (v1 - v0) * sv, (u1 - u0) * su
    if max(w, h) < small * 1.7 or (max(w, h) < big and rng.random() < stop):
        return [(v0, v1, u0, u1)]
    t = rng.choice([1 / 3, 0.5, 2 / 3, 0.42])
    if w * 1.15 > h:
        m = v0 + (v1 - v0) * t
        return cells(v0, m, u0, u1, sv, su, rng, big, small, stop) + cells(m, v1, u0, u1, sv, su, rng, big, small, stop)
    m = u0 + (u1 - u0) * t
    return cells(v0, v1, u0, m, sv, su, rng, big, small, stop) + cells(v0, v1, m, u1, sv, su, rng, big, small, stop)


def cell_poly(cell, sv, su, gap, rng, chamfer=0.07, chance=0.4, notch=0.12):
    """Panel outline: the cell minus its gap, some corners cut, the odd notch."""
    v0, v1, u0, u1 = cell
    gv, gu = gap / 2 / sv, gap / 2 / su
    v0, v1, u0, u1 = v0 + gv, v1 - gv, u0 + gu, u1 - gu
    if v1 <= v0 or u1 <= u0:
        return None
    w, h = (v1 - v0) * sv, (u1 - u0) * su
    c = min(chamfer * rng.uniform(0.6, 1.5), w * 0.4, h * 0.4)
    pts = []
    corners = [(v0, u0, 1, 1), (v1, u0, -1, 1), (v1, u1, -1, -1), (v0, u1, 1, -1)]
    for i, (a, b, da, db) in enumerate(corners):
        if rng.random() < chance:
            one = (a + da * c / sv, b)
            two = (a, b + db * c / su)
            pts += [two, one] if i in (0, 2) else [one, two]
        else:
            pts.append((a, b))
    if rng.random() < notch and h > 0.4 and w > 0.18:
        d = min(0.05, w * 0.25) / sv
        m, k = (u0 + u1) / 2, min(0.09, h * 0.18) / su
        s = [p for p in pts]
        # cut into the high-v edge, between its two corners
        idx = max(i for i, p in enumerate(s) if p[0] > (v0 + v1) / 2 and p[1] < m)
        s[idx + 1 : idx + 1] = [(v1, m - k), (v1 - d, m - k * 0.6), (v1 - d, m + k * 0.6), (v1, m + k)]
        pts = s
    return np.array(pts)


def box_at(o, x, y, z, sx, sy, sz, ch=0.2):
    """Chamfered box sitting on a surface: o is the foot, z points away."""
    c = min(sx, sy, sz) * ch
    rings = []
    for (a, b, h) in ((sx, sy, 0), (sx, sy, sz - c), (sx - 2 * c, sy - 2 * c, sz)):
        r = np.array([(-a, -b), (a, -b), (a, b), (-a, b)]) / 2
        rings.append(o + r[:, :1] * x + r[:, 1:] * y + z * h)
    return loft(rings, cap_end=True)


def v_of(S, point):
    """Section parameter of the point on the profile nearest to the given one."""
    d = np.sum((S.sec[:-1] - np.asarray(point, float)) ** 2, axis=1)
    return float(np.argmin(d)) / (len(S.sec) - 1)


def skin(S, v0, v1, u0, u1, outer=-0.04, inner=None, nv=40, nu=24):
    """The plain surface under the plates. With an inner offset it becomes a
    closed shell, for panels that are going to be seen from behind."""
    vs = np.linspace(v0, v1, nv + 1)
    us = np.linspace(u0, u1, nu + 1)
    full = abs((v1 - v0) - 1) < 1e-6
    cols = nv if full else nv + 1
    q = np.array([(v, u) for u in us for v in vs[:cols]])
    p, _, _, n = S.frame(q)
    f = []
    for j in range(nu):
        for i in range(nv):
            a, b = j * cols + i, j * cols + (i + 1) % cols if full else j * cols + i + 1
            f.append((a, b, b + cols, a + cols))
    out = p + n * outer
    if inner is None:
        if full:
            f.append(tuple(range(cols))[::-1])
            f.append(tuple(nu * cols + i for i in range(cols)))
        return out, f
    k = len(out)
    v = np.vstack([out, p + n * inner])
    g = f + [tuple(i + k for i in t)[::-1] for t in f]
    rim = []
    if not full:
        for j in range(nu):
            a, b = j * cols, (j + 1) * cols
            rim += [(a, b, b + k, a + k), (b + nv, a + nv, a + nv + k, b + nv + k)]
    for i in range(nv):
        j = (i + 1) % cols if full else i + 1
        o = nu * cols
        rim += [(j, i, i + k, j + k), (o + i, o + j, o + j + k, o + i + k)]
    return v, g + rim


def bay(B, node, S, cell, rng, mirror=None, height=0.05, density=70, pipes=2):
    """Open equipment bay: what fills a gap in the plating."""
    v0, v1, u0, u1 = cell
    mid = np.array([[(v0 + v1) / 2, (u0 + u1) / 2]])
    _, tv, tu, _ = S.frame(mid)
    sv, su = np.linalg.norm(tv), np.linalg.norm(tu)
    w, h = (v1 - v0) * sv, (u1 - u0) * su
    for _ in range(int(w * h * density) + 4):
        a = rng.uniform(0.12, 0.88), rng.uniform(0.08, 0.92)
        q = np.array([[v0 + (v1 - v0) * a[0], u0 + (u1 - u0) * a[1]]])
        p, tv, tu, n = (k[0] for k in S.frame(q))
        x, y = unit(tv), unit(np.cross(n, unit(tv)))
        sx = min(rng.uniform(0.03, 0.12), w * 0.7)
        sy = min(rng.uniform(0.04, 0.2), h * 0.6)
        sz = rng.uniform(0.3, 1.0) * height
        m = rng.choice(["metal", "dark", "dark", "black"])
        B.add(node, m, box_at(p - n * 0.04, x, y, n, sx, sy, sz + 0.03), rng.random(), mirror=mirror)
    for _ in range(pipes):
        a = rng.uniform(0.15, 0.85)
        us = np.linspace(u0 + (u1 - u0) * 0.04, u1 - (u1 - u0) * 0.04, max(4, int(h / 0.12)))
        q = np.array([(v0 + (v1 - v0) * a, u) for u in us])
        p, _, _, n = S.frame(q)
        r = rng.uniform(0.008, 0.016)
        B.add(node, rng.choice(["metal", "black", "accent"], p=[0.5, 0.35, 0.15]),
              tube(p + n * (height * 0.55), r, 7), rng.random(), mirror=mirror)


def place(part, o, x, y, z):
    """Local (x, y, z) mesh into the frame (o; x, y, z)."""
    v, f = np.asarray(part[0], float), part[1]
    return o + v[:, :1] * x + v[:, 1:2] * y + v[:, 2:3] * z, f


class Build:
    """Collects geometry by (node, material) and writes one mesh for each."""

    def __init__(self):
        self.parts = {}

    def add(self, node, material, part, rnd=0.5, edge=None, mirror=None):
        v, f = np.asarray(part[0], float), part[1]
        e = np.zeros(len(v)) if edge is None else np.asarray(edge, float)
        if len(part) > 2 and edge is None:
            e = part[2]
        self.parts.setdefault((node, material), []).append((v, f, np.full(len(v), rnd), e))
        if mirror:
            w = v * [-1, 1, 1]
            g = [tuple(q)[::-1] for q in f]
            self.parts.setdefault((mirror, material), []).append((w, g, np.full(len(v), rnd), e))

    def flush(self, mats, nodes, smooth=48, weighted=True):
        made = []
        for (node, material), parts in self.parts.items():
            vs, fs, rs, es, o = [], [], [], [], 0
            for v, f, r, e in parts:
                vs.append(v)
                rs.append(r)
                es.append(e)
                fs += [tuple(int(i) + o for i in t) for t in f]
                o += len(v)
            parent = nodes.get(node)
            v = np.vstack(vs)
            if parent is not None:
                v = v - np.array(parent.matrix_world.translation)
            ob = make(f"{node}__{material}", v, fs, mats[material], smooth, parent)
            me = ob.data
            col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
            data = np.ones((len(me.vertices), 4))
            data[:, 1] = np.concatenate(rs)
            data[:, 2] = np.concatenate(es)
            col.data.foreach_set("color", data.ravel())
            if weighted:
                w = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
                w.keep_sharp = True
                w.weight = 60
            made.append(ob)
        return made

# --- export ---------------------------------------------------------------


def bake_ao(objs, hidden=(), distance=1.1, samples=64):
    """Ambient occlusion into the red channel of each vertex colour. Things
    listed as hidden are taken out of the scene first, so that parts which are
    enclosed until the model opens are not baked black."""
    use_gpu(samples)
    sc = bpy.context.scene
    if sc.world is None:
        sc.world = bpy.data.worlds.new("w")
    sc.world.light_settings.distance = distance
    for o in hidden:
        o.hide_render = True
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        me = o.data
        ao = me.color_attributes.new("AO", "FLOAT_COLOR", "POINT")
        me.color_attributes.active_color = ao
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS", use_clear=True)
    for o in objs:
        me = o.data
        n = len(me.vertices)
        a, c = np.empty(n * 4), np.empty(n * 4)
        me.color_attributes["AO"].data.foreach_get("color", a)
        me.color_attributes["Col"].data.foreach_get("color", c)
        c[0::4] = a[0::4]
        me.color_attributes["Col"].data.foreach_set("color", c)
        me.color_attributes.remove(me.color_attributes["AO"])
        me.color_attributes.active_color = me.color_attributes["Col"]
        o.select_set(False)
    for o in hidden:
        o.hide_render = False


def export(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", export_apply=True, export_yup=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_attributes=False,
        export_texcoords=False, export_materials="EXPORT", export_animations=False,
        export_cameras=False, export_lights=False, export_extras=False,
    )


# --- render preview -------------------------------------------------------


def use_gpu(samples=96):
    """Unless something else is using it: CYCLES_DEVICE=CPU, and -t for how much."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    if os.environ.get("CYCLES_DEVICE") == "CPU":
        sc.cycles.device = "CPU"
        sc.cycles.samples = samples
        return
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "OPTIX"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == "OPTIX"
    sc.cycles.device = "GPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = "OPTIX"


def softbox(name, loc, target, size, color, power):
    li = bpy.data.lights.new(name, "AREA")
    li.shape = "RECTANGLE"
    li.size, li.size_y = size
    li.color = color
    li.energy = power
    ob = bpy.data.objects.new(name, li)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(ob)
    return ob


def camera(loc, target, lens=50, roll=0.0):
    cu = bpy.data.cameras.new("cam")
    cu.lens = lens
    ob = bpy.data.objects.new("cam", cu)
    ob.location = loc
    q = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")
    ob.rotation_euler = (q.to_matrix() @ Matrix.Rotation(math.radians(roll), 3, "Z")).to_euler()
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.scene.camera = ob
    return ob


def render(path, w=1280, h=800, exposure=0.0):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.render.filepath = path
    sc.render.image_settings.file_format = "JPEG" if path.endswith("jpg") else "PNG"
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.view_settings.exposure = exposure
    bpy.ops.render.render(write_still=True)
