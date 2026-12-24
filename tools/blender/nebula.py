"""The sky: a real volume, path traced once into a panorama.

A 2D noise sky always looks painted on. Here the gas has depth: dust in front
of light, light scattering through dust.

    blender -b --factory-startup --python tools/blender/nebula.py -- --out FILE --w 4096 --samples 256
"""

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *  # noqa: E402,F403

ap = argparse.ArgumentParser()
ap.add_argument("--out", required=True)
ap.add_argument("--w", type=int, default=1024)
ap.add_argument("--samples", type=int, default=48)
ap.add_argument("--seed", type=float, default=0.0)
ap.add_argument("--exposure", type=float, default=0.0)
args = ap.parse_args(sys.argv[sys.argv.index("--") + 1 :])

wipe()
use_gpu(args.samples)
sc = bpy.context.scene
sc.cycles.volume_bounces = 2
sc.cycles.volume_step_rate = 0.6
sc.cycles.volume_max_steps = 512
sc.cycles.use_adaptive_sampling = True
sc.cycles.adaptive_threshold = 0.02

world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.0011, 0.0016, 0.0052, 1)

bpy.ops.mesh.primitive_cube_add(size=60)
dom = bpy.context.object
m = bpy.data.materials.new("gas")
m.use_nodes = True
dom.data.materials.append(m)
nt = m.node_tree
nt.nodes.clear()
N, L = nt.nodes.new, nt.links.new


def node(kind, **kw):
    n = N(kind)
    for k, v in kw.items():
        if k == "op":
            n.operation = v
        elif hasattr(n, k) and not k.startswith("i"):
            setattr(n, k, v)
    return n


def math_(op, a, b=None, clamp=False):
    n = N("ShaderNodeMath")
    n.operation = op
    n.use_clamp = clamp
    for i, x in enumerate((a, b)):
        if x is None:
            continue
        if isinstance(x, (int, float)):
            n.inputs[i].default_value = x
        else:
            L(x, n.inputs[i])
    return n.outputs[0]


def ramp(x, stops, interp="EASE"):
    n = N("ShaderNodeValToRGB")
    n.color_ramp.interpolation = interp
    els = n.color_ramp.elements
    while len(els) < len(stops):
        els.new(0.5)
    for e, (p, c) in zip(els, stops):
        e.position = p
        e.color = (*c, 1) if len(c) == 3 else c
    L(x, n.inputs[0])
    return n.outputs[0]


def noise(vec, scale, detail, rough=0.55, lac=2.1, dist=0.0, w=0.0):
    n = N("ShaderNodeTexNoise")
    n.noise_dimensions = "4D"
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    n.inputs["Lacunarity"].default_value = lac
    n.inputs["Distortion"].default_value = dist
    n.inputs["W"].default_value = w + args.seed
    L(vec, n.inputs["Vector"])
    return n


geo = N("ShaderNodeNewGeometry").outputs["Position"]

# bend space before sampling it: this is what turns blobs into filaments
warp = noise(geo, 0.055, 4, 0.5, w=3.0)
sub = N("ShaderNodeVectorMath")
sub.operation = "SUBTRACT"
L(warp.outputs["Color"], sub.inputs[0])
sub.inputs[1].default_value = (0.5, 0.5, 0.5)
mul = N("ShaderNodeVectorMath")
mul.operation = "SCALE"
mul.inputs["Scale"].default_value = 15.0
L(sub.outputs[0], mul.inputs[0])
add = N("ShaderNodeVectorMath")
add.operation = "ADD"
L(geo, add.inputs[0])
L(mul.outputs[0], add.inputs[1])
P = add.outputs[0]

body = noise(P, 0.085, 9, 0.60, w=1.0).outputs["Fac"]
fine = noise(P, 0.34, 9, 0.66, w=5.0).outputs["Fac"]
hue = noise(geo, 0.042, 2, 0.45, w=9.0).outputs["Fac"]
dust = noise(P, 0.13, 9, 0.64, w=14.0).outputs["Fac"]

# a band across the sky, thick in places, so that some directions are nearly empty
sep = N("ShaderNodeSeparateXYZ")
L(geo, sep.inputs[0])
tilt = math_("ADD", math_("MULTIPLY", sep.outputs[2], 0.90), math_("MULTIPLY", sep.outputs[0], 0.42))
ln = N("ShaderNodeVectorMath")
ln.operation = "LENGTH"
L(geo, ln.inputs[0])
R = ln.outputs["Value"]
lat = math_("DIVIDE", tilt, math_("MAXIMUM", R, 0.5))
band = math_("SUBTRACT", 1.0, math_("MULTIPLY", math_("ABSOLUTE", lat), 1.05), True)
near = ramp(math_("DIVIDE", R, 30.0), [(0.20, (0, 0, 0)), (0.42, (1, 1, 1)), (0.86, (1, 1, 1)), (0.98, (0, 0, 0))])

shape = math_("ADD", math_("MULTIPLY", body, 0.64), math_("MULTIPLY", fine, 0.36))
lift = math_("ADD", shape, math_("MULTIPLY", math_("SUBTRACT", band, 0.5), 0.17))
gas = ramp(lift, [(0.485, (0, 0, 0)), (0.575, (0.20, 0.20, 0.20)), (0.70, (1, 1, 1))])
gas = math_("MULTIPLY", gas, near)
dark = ramp(dust, [(0.53, (0, 0, 0)), (0.68, (1, 1, 1))])
dark = math_("MULTIPLY", math_("MULTIPLY", dark, near), math_("POWER", band, 1.5))

# indigo -> violet -> cyclamen -> pale core, with a cyan family elsewhere in the sky
col = ramp(hue, [
    (0.36, (0.000, 0.42, 0.86)), (0.43, (0.00, 0.13, 0.80)), (0.49, (0.15, 0.01, 0.86)),
    (0.545, (0.60, 0.00, 0.72)), (0.61, (1.0, 0.00, 0.42)), (0.69, (1.0, 0.05, 0.48)),
])
core = ramp(gas, [(0.0, (0.35, 0.35, 0.35)), (0.55, (1, 1, 1)), (1.0, (2.4, 2.4, 2.4))])

emi = N("ShaderNodeEmission")
L(col, emi.inputs["Color"])
L(math_("MULTIPLY", math_("MULTIPLY", gas, core), 0.155), emi.inputs["Strength"])
sca = N("ShaderNodeVolumeScatter")
sca.inputs["Color"].default_value = (0.42, 0.34, 1.0, 1)
sca.inputs["Anisotropy"].default_value = 0.35
L(math_("ADD", math_("MULTIPLY", gas, 0.020), math_("MULTIPLY", dark, 0.03)), sca.inputs["Density"])
abso = N("ShaderNodeVolumeAbsorption")
abso.inputs["Color"].default_value = (0.42, 0.24, 0.30, 1)
L(math_("MULTIPLY", dark, 0.34), abso.inputs["Density"])
a1, a2 = N("ShaderNodeAddShader"), N("ShaderNodeAddShader")
L(emi.outputs[0], a1.inputs[0])
L(sca.outputs[0], a1.inputs[1])
L(a1.outputs[0], a2.inputs[0])
L(abso.outputs[0], a2.inputs[1])
out = N("ShaderNodeOutputMaterial")
L(a2.outputs[0], out.inputs["Volume"])

# young stars buried in the gas; the scattering around them is the point
r = np.random.default_rng(4)
for i in range(15):
    a = r.uniform(0, 2 * math.pi)
    d = r.uniform(13, 23)
    p = np.array([math.cos(a), math.sin(a), 0]) * d
    p[2] = -p[0] * 0.42 / 0.90 + r.normal(0, 3.2)
    li = bpy.data.lights.new(f"s{i}", "POINT")
    li.energy = r.uniform(700, 2600)
    li.color = [(1.0, 0.10, 0.60), (0.12, 0.62, 1.0), (0.55, 0.22, 1.0), (1.0, 0.35, 0.78)][i % 4]
    li.shadow_soft_size = 0.25
    ob = bpy.data.objects.new(f"s{i}", li)
    ob.location = p
    ob.visible_camera = False
    sc.collection.objects.link(ob)

cu = bpy.data.cameras.new("pano")
cu.type = "PANO"
cu.panorama_type = "EQUIRECTANGULAR"
cam = bpy.data.objects.new("pano", cu)
cam.rotation_euler = (math.pi / 2, 0, 0)
sc.collection.objects.link(cam)
sc.camera = cam

sc.render.resolution_x, sc.render.resolution_y = args.w, args.w // 2
sc.render.filepath = args.out
sc.render.image_settings.file_format = "PNG" if args.out.endswith("png") else "OPEN_EXR"
sc.render.image_settings.color_depth = "16"
sc.view_settings.view_transform = "Standard"
sc.view_settings.exposure = args.exposure
bpy.ops.render.render(write_still=True)
