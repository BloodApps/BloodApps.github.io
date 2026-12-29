"""Models a blood bag: two foils that are welded at the edge and filled, as a cloth simulation.
Saves what the page needs to draw it live: how thick it is, how it reflects light, how light falls on it,
and where each place of the foil was when it still lay flat, so that a label can bend with it.
See README.md in this folder."""
import math, os, sys, random
import bpy, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import argument
KIND = argument("kind", "full"); OUT = argument("out", "maps"); STEP = argument("step", 0.025); FRAMES = argument("frames", 60)
SCALE = argument("scale", 240); SAMPLES = argument("samples", 40)
HW, HH = 1.0, 1.5
os.makedirs(OUT, exist_ok=True)

def box(x, z, cx, cz, bx, bz, r):
    qx, qz = np.abs(x - cx) - bx + r, np.abs(z - cz) - bz + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qz, 0)) + np.minimum(np.maximum(qx, qz), 0) - r
def outer(x, z):
    d = box(x, z, 0, 0, HW, HH, 0.17)
    return np.maximum(d, -box(x, z, 0, HH - 0.17, 0.15, 0.045, 0.045))
def chamber(x, z): return box(x, z, 0, -0.12, 0.88, HH - 0.24, 0.24)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
nx, nz = int(round(2 * HW / STEP)) + 1, int(round(2 * HH / STEP)) + 1
X, Z = np.meshgrid(np.linspace(-HW, HW, nx), np.linspace(-HH, HH, nz))
def snap(X, Z, f):
    d = f(X, Z); e = 1e-4
    gx, gz = (f(X + e, Z) - f(X - e, Z)) / (2 * e), (f(X, Z + e) - f(X, Z - e)) / (2 * e)
    near = np.abs(d) < STEP * 0.52
    return np.where(near, X - d * gx, X), np.where(near, Z - d * gz, Z), near
X, Z, edge = snap(X, Z, chamber)
X, Z, rim = snap(X, Z, outer)
inside = (chamber(X, Z) < -1e-3) & ~edge
there = (outer(X, Z) < 1e-3) | rim
rnd = np.random.default_rng(4 if KIND == "full" else 11)
verts, front, back = [], -np.ones(X.shape, int), -np.ones(X.shape, int)
for j in range(nz):
    for i in range(nx):
        if not there[j, i]: continue
        if inside[j, i]:
            front[j, i] = len(verts); verts.append((X[j, i], -0.012 - 0.003 * rnd.random(), Z[j, i]))
            back[j, i] = len(verts); verts.append((X[j, i], 0.012 + 0.003 * rnd.random(), Z[j, i]))
        else:
            front[j, i] = back[j, i] = len(verts); verts.append((X[j, i], 0, Z[j, i]))
faces, which = [], []
for j in range(nz - 1):
    for i in range(nx - 1):
        c = [(j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i)]
        got = [p for p in c if there[p]]
        if len(got) == 3: c = got
        elif len(got) < 3: continue
        faces.append([front[p] for p in c]); which.append(0)
        if any(inside[p] for p in c):
            faces.append([back[p] for p in reversed(c)]); which.append(1)
if KIND == "empty":
    # Creases of a bag that was folded in its box.
    verts = np.array(verts); x, z = verts[:, 0], verts[:, 2]
    calm = np.clip((HH - 0.3 - z) / 0.5, 0, 1)
    fold = lambda a, off, w: np.exp(-np.abs(x * math.cos(a) + z * math.sin(a) - off) / w)
    verts[:, 1] += calm * (0.10 * fold(1.45, -0.15, 0.16) - 0.08 * fold(1.75, -0.75, 0.13) + 0.07 * fold(0.35, 0.2, 0.14) - 0.06 * fold(2.5, 0.55, 0.12) + 0.05 * fold(0.9, -0.9, 0.12) + 0.05 * np.sin(3 * x + 1) * np.sin(2.3 * z))
    verts = [tuple(v) for v in verts]
mesh = bpy.data.meshes.new("bag"); mesh.from_pydata(verts, [], faces); mesh.update(); mesh.shade_smooth()
bag = bpy.data.objects.new("bag", mesh); bpy.context.collection.objects.link(bag)
V = np.array(verts)
hold = bag.vertex_groups.new(name="hold")
hold.add([int(k) for k in np.where((V[:, 2] > HH - 0.27))[0]], 1.0, "REPLACE")
cloth = bag.modifiers.new("cloth", "CLOTH"); s = cloth.settings
s.quality = 7; s.mass = 0.25; s.air_damping = 2.5
s.tension_stiffness = s.compression_stiffness = 60 if KIND == "full" else 30
s.shear_stiffness = 25; s.bending_model = "ANGULAR"; s.bending_stiffness = 1.6 if KIND == "full" else 0.9
s.tension_damping = s.compression_damping = s.shear_damping = 12; s.bending_damping = 0.5
s.vertex_group_mass = "hold"
s.use_pressure = True
s.uniform_pressure_force = argument("press", 2.2) if KIND == "full" else 0.35
if KIND == "full": s.fluid_density = argument("fluid", 0.7)
else: s.shrink_min = -0.045
cloth.collision_settings.use_collision = False; cloth.collision_settings.use_self_collision = False
if KIND == "empty":
    bpy.ops.object.effector_add(type="TURBULENCE", location=(0.3, 0, 0.2)); f = bpy.context.object.field
    f.strength = 6; f.size = 0.55; f.flow = 0; f.seed = 3
    o = bpy.context.object
    o.keyframe_insert("field.strength", frame=22); f.strength = 1.0; o.keyframe_insert("field.strength", frame=45)
scene.frame_end = FRAMES; cloth.point_cache.frame_end = FRAMES
for k in range(1, FRAMES + 1): scene.frame_set(k)
dep = bpy.context.evaluated_depsgraph_get()
done = bpy.data.meshes.new_from_object(bag.evaluated_get(dep)); bag.modifiers.clear(); bag.data = done
P = np.array([v.co for v in done.vertices]); print("size", P.min(0), P.max(0))
flat = done.attributes.new("flat", "FLOAT_VECTOR", "POINT")
flat.data.foreach_set("vector", np.stack([V[:, 0], np.zeros(len(V)), V[:, 2]], 1).astype(np.float32).ravel())
soft = bag.modifiers.new("soft", "SMOOTH"); soft.factor = 0.5; soft.iterations = argument("soft", 6)
for x in (-0.3, 0.3, 0): near = P[np.abs(P[:, 0] - x) < 0.05]; print("lower end at", x, near[:, 2].min())
sub = bag.modifiers.new("smooth", "SUBSURF"); sub.levels = sub.render_levels = 2
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f"{OUT}/{KIND}.blend"))

# Pictures from the front, without perspective. Middle and size fit VIEW in paint.js.
scene.render.engine = "CYCLES"; scene.cycles.device = "CPU"; scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True; scene.render.film_transparent = True
scene.render.resolution_x = int(2.6 * SCALE); scene.render.resolution_y = int(3.7 * SCALE)
scene.view_settings.view_transform = "Raw"; scene.render.image_settings.file_format = "PNG"; scene.render.image_settings.color_mode = "RGBA"
cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = 3.7
eye = bpy.data.objects.new("c", cam); bpy.context.collection.objects.link(eye); scene.camera = eye
eye.location = (0, -6, -0.25); eye.rotation_euler = (math.pi / 2, 0, 0)
world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
sky = world.node_tree.nodes["Background"]
def use(build):
    m = bpy.data.materials.new("m"); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    out = t.nodes.new("ShaderNodeOutputMaterial"); t.links.new(build(t), out.inputs["Surface"])
    bag.data.materials.clear(); bag.data.materials.append(m)
    for p in bag.data.polygons: p.material_index = 0
def shoot(name): scene.render.filepath = os.path.abspath(f"{OUT}/{KIND}-{name}.png"); bpy.ops.render.render(write_still=True)
def light(where, size, size_y, power, aim=(0, 0, 0)):
    from kit import softbox
    return softbox(where, aim, size, power, size_y=size_y)
def thick(t):
    g = t.nodes.new("ShaderNodeNewGeometry"); sp = t.nodes.new("ShaderNodeSeparateXYZ"); mul = t.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = -1.6
    e = t.nodes.new("ShaderNodeEmission"); t.links.new(g.outputs["Position"], sp.inputs[0]); t.links.new(sp.outputs["Y"], mul.inputs[0]); t.links.new(mul.outputs[0], e.inputs["Color"]); return e.outputs[0]
REACH = 0.25  # The farthest that a place of the foil moves, see WARP in paint.js
def moved(t):
    a = t.nodes.new("ShaderNodeAttribute"); a.attribute_name = "flat"; g = t.nodes.new("ShaderNodeNewGeometry")
    d = t.nodes.new("ShaderNodeVectorMath"); d.operation = "SUBTRACT"; t.links.new(a.outputs["Vector"], d.inputs[0]); t.links.new(g.outputs["Position"], d.inputs[1])
    m = t.nodes.new("ShaderNodeVectorMath"); m.operation = "MULTIPLY_ADD"; m.inputs[1].default_value = (0.5 / REACH,) * 3; m.inputs[2].default_value = (0.5,) * 3
    e = t.nodes.new("ShaderNodeEmission"); t.links.new(d.outputs[0], m.inputs[0]); t.links.new(m.outputs[0], e.inputs["Color"]); return e.outputs[0]
def gloss(t):
    g = t.nodes.new("ShaderNodeBsdfGlossy"); g.inputs["Roughness"].default_value = 0.16 if KIND == "full" else 0.2
    n = t.nodes.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = 90; n.inputs["Detail"].default_value = 3
    c = t.nodes.new("ShaderNodeTexCoord"); b = t.nodes.new("ShaderNodeBump"); b.inputs["Strength"].default_value = 0.035; b.inputs["Distance"].default_value = 0.01
    t.links.new(c.outputs["Object"], n.inputs["Vector"]); t.links.new(n.outputs["Fac"], b.inputs["Height"]); t.links.new(b.outputs["Normal"], g.inputs["Normal"])
    return g.outputs[0]
def clay(t):
    d = t.nodes.new("ShaderNodeBsdfDiffuse"); d.inputs["Color"].default_value = (0.8, 0.8, 0.8, 1); return d.outputs[0]
scene.cycles.samples = 16; sky.inputs["Strength"].default_value = 0
use(thick); shoot("thick")
scene.cycles.use_denoising = False; scene.render.image_settings.color_depth = "16"; use(moved); shoot("moved")
scene.cycles.use_denoising = True; scene.render.image_settings.color_depth = "8"
scene.cycles.samples = SAMPLES
use(gloss)
for name, dx in (("shine-a", -0.55), ("shine-b", 0.55)):
    lamps = [light((-4.2 + dx, -3.6, 2.6), 1.7, 5.5, 150), light((4.6 + dx, -2.2, 0.6), 0.6, 6, 70), light((dx, -2.5, 5.2), 5, 0.8, 60)]
    sky.inputs["Color"].default_value = (1, 1, 1, 1); sky.inputs["Strength"].default_value = 0.03
    shoot(name)
    for l in lamps: bpy.data.objects.remove(l)
use(clay); lamps = [light((-4, -5, 5), 3, 3, 330)]; sky.inputs["Strength"].default_value = 0.35; shoot("shade")
