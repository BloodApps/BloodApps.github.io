"""Models the ports at the lower end of a bag: a soft plastic tube that is welded into the foil, with a plugged-in
connector or a cap to twist off. See README.md in this folder."""
import math, os, sys
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import add, argument, linear, material, mesh, new_scene, render, softbox

OUT = argument("out", "maps"); KIND = argument("kind", "open")  # open, cap or dry (a cap on an empty bag)
SCALE = argument("scale", 800); SAMPLES = argument("samples", 96)
os.makedirs(OUT, exist_ok=True)
# One unit is half the width of the bag. The picture is 0.48 wide and 0.92 high, the lower edge of the bag is 0.3 below its top.
scene = new_scene(int(0.48 * SCALE), int(0.92 * SCALE), SAMPLES)
scene.view_settings.view_transform = "Standard"

def loft(name, rings, mat, sides=96, closed=(False, False)):
    """A body through rings (height, half width, half depth[, power]). A power over 2 makes a ring squarer."""
    verts, faces = [], []
    for ring in rings:
        z, a, b = ring[:3]; n = ring[3] if len(ring) > 3 else 2
        for i in range(sides):
            c, s = math.cos(2 * math.pi * i / sides), math.sin(2 * math.pi * i / sides)
            verts.append((a * math.copysign(abs(c) ** (2 / n), c), b * math.copysign(abs(s) ** (2 / n), s), z))
    for k in range(len(rings) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((k * sides + i, (k + 1) * sides + i, (k + 1) * sides + j, k * sides + j))
    if closed[0]: faces.append(tuple(range(sides)))
    if closed[1]: faces.append(tuple(reversed(range((len(rings) - 1) * sides, len(rings) * sides))))
    return add(mesh(name, verts, faces), name, mat)

def smooth(points, steps=10):
    """More rings between the given ones, with soft corners."""
    out = []
    for a, b in zip(points, points[1:]):
        for k in range(steps):
            f = k / steps; f = f * f * (3 - 2 * f)
            out.append((a[0] + (b[0] - a[0]) * k / steps,) + tuple(x + (y - x) * f for x, y in zip(a[1:], b[1:])))
    return out + [points[-1]]

def wall(name, color, body, edge, rough):
    """Clear plastic without refraction: see-through in the middle, denser and shinier towards the edge."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); new = t.nodes.new
    facing = new("ShaderNodeLayerWeight"); facing.inputs["Blend"].default_value = 0.35
    dense = new("ShaderNodeMapRange"); dense.inputs["To Min"].default_value = body; dense.inputs["To Max"].default_value = edge
    t.links.new(facing.outputs["Facing"], dense.inputs["Value"])
    milk = new("ShaderNodeBsdfDiffuse"); milk.inputs["Color"].default_value = linear(color)
    first = new("ShaderNodeMixShader"); t.links.new(dense.outputs[0], first.inputs[0])
    t.links.new(new("ShaderNodeBsdfTransparent").outputs[0], first.inputs[1]); t.links.new(milk.outputs[0], first.inputs[2])
    gloss = new("ShaderNodeBsdfGlossy"); gloss.inputs["Color"].default_value = (0.8, 0.8, 0.8, 1); gloss.inputs["Roughness"].default_value = rough
    shiny = new("ShaderNodeFresnel"); shiny.inputs["IOR"].default_value = 1.45
    second = new("ShaderNodeMixShader"); t.links.new(shiny.outputs[0], second.inputs[0])
    t.links.new(first.outputs[0], second.inputs[1]); t.links.new(gloss.outputs[0], second.inputs[2])
    # Only the side that faces us, or the four walls of a tube add up to grey.
    side = new("ShaderNodeNewGeometry"); last = new("ShaderNodeMixShader"); t.links.new(side.outputs["Backfacing"], last.inputs[0])
    t.links.new(second.outputs[0], last.inputs[1]); t.links.new(new("ShaderNodeBsdfTransparent").outputs[0], last.inputs[2])
    t.links.new(last.outputs[0], new("ShaderNodeOutputMaterial").inputs["Surface"])
    return m

soft = wall("soft", "#fff6ec", 0.03, 0.75, 0.12)
clear = wall("clear", "#fff3e6", 0.12, 0.7, 0.2)
white = material("white", "#f6f1ea", 0.34, subsurface_weight=0.25, subsurface_radius=(0.05, 0.03, 0.02), coat_weight=0.25, coat_roughness=0.2)
blue = material("blue", "#2f78cf", 0.24, transmission_weight=0.35, ior=1.35, subsurface_weight=0.2, subsurface_radius=(0.02, 0.04, 0.08), coat_weight=0.5, coat_roughness=0.1)
blood = bpy.data.materials.new("blood"); blood.use_nodes = True; t = blood.node_tree; t.nodes.clear()
facing = t.nodes.new("ShaderNodeLayerWeight"); tint = t.nodes.new("ShaderNodeMix"); tint.data_type = "RGBA"; glow = t.nodes.new("ShaderNodeEmission")
tint.inputs[6].default_value = linear("#8c0a1c"); tint.inputs[7].default_value = linear("#43020c")
t.links.new(facing.outputs["Facing"], tint.inputs[0]); t.links.new(tint.outputs[2], glow.inputs["Color"])
t.links.new(glow.outputs[0], t.nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])

# The moulded foot sits between the foils and gets round where it leaves them.
loft("foot", smooth([(0.20, 0.120, 0.010), (0.10, 0.150, 0.040), (0.0, 0.128, 0.070), (-0.07, 0.092, 0.090), (-0.10, 0.086, 0.086)]), clear)
tube = [(0.24, 0.080, 0.080), (-0.085, 0.080, 0.080), (-0.27, 0.080, 0.080), (-0.285, 0.080, 0.080)]
loft("tube", smooth(tube), soft)
loft("bore", smooth([(-0.285, 0.058, 0.058), (0.24, 0.058, 0.058)]), soft)
if KIND != "dry":
    loft("blood", [(-0.28, 0.056, 0.056), (0.24, 0.056, 0.056)], blood, closed=(True, True))

if KIND == "open":
    # The connector: a grip with ribs, a flange, and a nozzle for the tube that goes on from here.
    loft("collar", smooth([(-0.235, 0.086, 0.086), (-0.240, 0.098, 0.098), (-0.262, 0.101, 0.101), (-0.268, 0.092, 0.092)], 5), white)
    loft("grip", smooth([(-0.262, 0.088, 0.088), (-0.276, 0.092, 0.092), (-0.375, 0.080, 0.080), (-0.384, 0.072, 0.072)], 6), white)
    for i in range(18):
        a = 2 * math.pi * i / 18
        rib = loft("rib", smooth([(-0.280, 0.004, 0.004), (-0.288, 0.0085, 0.0085), (-0.362, 0.0075, 0.0075), (-0.372, 0.003, 0.003)], 5), white, 16)
        rib.location = (0.089 * math.cos(a), 0.089 * math.sin(a), 0)
    loft("nozzle", smooth([(-0.380, 0.080, 0.080), (-0.390, 0.083, 0.083), (-0.412, 0.081, 0.081), (-0.420, 0.074, 0.074)], 5), white, closed=(False, True))
else:
    # The cap: a sleeve, a thin neck that breaks, and two wings to turn it.
    loft("sleeve", smooth([(-0.215, 0.086, 0.086), (-0.222, 0.098, 0.098), (-0.300, 0.096, 0.096), (-0.318, 0.074, 0.074), (-0.330, 0.046, 0.046), (-0.350, 0.040, 0.040)], 7), blue, closed=(False, True))
    loft("stem", smooth([(-0.335, 0.036, 0.036), (-0.375, 0.050, 0.046), (-0.500, 0.044, 0.040), (-0.535, 0.020, 0.018)], 8), blue, closed=(True, True))
    loft("wings", smooth([(-0.362, 0.060, 0.010, 4), (-0.378, 0.128, 0.017, 4), (-0.430, 0.146, 0.018, 4), (-0.480, 0.128, 0.017, 4), (-0.500, 0.060, 0.010, 4)], 8), blue, closed=(True, True))

cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = 0.92
eye = bpy.data.objects.new("c", cam); bpy.context.collection.objects.link(eye); scene.camera = eye
eye.location = (0, -3, -0.16); eye.rotation_euler = (math.pi / 2, 0, 0)
softbox((-1.5, -1.6, 0.9), (0, 0, -0.1), 0.7, 34, "#fff6ea", size_y=2.0)
softbox((1.7, -0.9, 0.2), (0, 0, -0.1), 0.25, 9, "#fff1e0", size_y=2.2)
softbox((0, 2.2, 0.4), (0, 0, -0.1), 2.2, 14, "#ffe2b0")
world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (1.0, 0.86, 0.68, 1); world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
render(f"{OUT}/port-{KIND}.png")
