"""Shared parts of the 3D models: light, camera, materials, blood cells and rendering.
A smaller copy of the kit that also draws the models on the website of BloodRunner."""

import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector


def linear(color):
    """'#rrggbb' to linear RGBA, the color space that Cycles works in."""
    values = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values) + (1.0,)

def new_scene(width, height, samples=64, transparent=True, exposure=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    c = scene.cycles
    c.device = "CPU"
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.02
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.max_bounces = 10
    c.diffuse_bounces = 3
    c.glossy_bounces = 5
    c.transmission_bounces = 8
    c.transparent_max_bounces = 12
    c.caustics_reflective = False
    c.caustics_refractive = False
    c.sample_clamp_indirect = 6.0
    c.film_transparent_glass = transparent
    scene.render.film_transparent = transparent
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.use_persistent_data = True
    threads = int(os.environ.get("KIT_THREADS", 0))
    if threads:
        scene.render.threads_mode = "FIXED"
        scene.render.threads = threads
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.view_settings.exposure = exposure
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.render.fps = 24
    return scene

def render(path, frame=None):
    scene = bpy.context.scene
    if frame is not None:
        scene.frame_set(frame)
    scene.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)

def camera(position, target, lens=60, focus=None, fstop=None):
    data = bpy.data.cameras.new("camera")
    data.lens = lens
    if fstop:
        data.dof.use_dof = True
        data.dof.aperture_fstop = fstop
        data.dof.focus_distance = (Vector(focus or target) - Vector(position)).length
    cam = bpy.data.objects.new("camera", data)
    bpy.context.collection.objects.link(cam)
    aim(cam, position, target)
    bpy.context.scene.camera = cam
    return cam

def aim(obj, position, target):
    """Puts a camera or light at a position and turns it to the target. Z is up."""
    obj.location = position
    obj.rotation_euler = (Vector(target) - Vector(position)).to_track_quat("-Z", "Y").to_euler()

def softbox(position, target, size, power, color="#ffffff", size_y=None, spread=180):
    data = bpy.data.lights.new("softbox", "AREA")
    data.shape = "RECTANGLE"
    data.size = size
    data.size_y = size_y or size
    data.energy = power
    data.color = linear(color)[:3]
    data.spread = math.radians(spread)
    obj = bpy.data.objects.new("softbox", data)
    bpy.context.collection.objects.link(obj)
    aim(obj, position, target)
    return obj

def studio(scale=1.0, power=1.0, target=(0, 0, 0)):
    """The same light for every model: a large soft light from the top left, a red one from
    behind and thin strips that draw bright lines on edges. scale is the size of the model."""
    s, t = scale, Vector(target)
    k = power * s * s
    at = lambda x, y, z: t + s * Vector((x, y, z))
    softbox(at(-3.0, -2.2, 5.0), t, 3.6 * s, 640 * k, "#fff1e6")
    softbox(at(1.5, 4.6, 3.4), t, 5.0 * s, 90 * k, "#ffdccb", size_y=0.3 * s)
    softbox(at(4.4, 1.6, 2.0), t, 1.0 * s, 620 * k, "#ff2a3c", size_y=4.5 * s)
    softbox(at(-4.6, 2.4, 1.2), t, 0.5 * s, 260 * k, "#ffd9c2", size_y=4.5 * s)
    softbox(at(2.6, -4.8, 1.2), t, 3.0 * s, 130 * k, "#ffb9a8")
    # A dark red room that is brighter at the top, so that metal has something to reflect.
    world = bpy.data.worlds.new("world")
    bpy.context.scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    where = tree.nodes.new("ShaderNodeTexCoord")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = linear("#1a0308")
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = linear("#a8565a")
    shift = tree.nodes.new("ShaderNodeMapRange")
    shift.inputs["From Min"].default_value = -1.0
    tree.links.new(where.outputs["Generated"], split.inputs["Vector"])
    tree.links.new(split.outputs["Z"], shift.inputs["Value"])
    tree.links.new(shift.outputs["Result"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], tree.nodes["Background"].inputs["Color"])
    tree.nodes["Background"].inputs["Strength"].default_value = 0.8

def material(name, color="#808080", roughness=0.5, metallic=0.0, **inputs):
    """A Principled material. More inputs by name, with _ for spaces: coat_weight=0.5"""
    found = bpy.data.materials.get(name)
    if found:
        return found
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = linear(color) if isinstance(color, str) else color
    p.inputs["Roughness"].default_value = roughness
    p.inputs["Metallic"].default_value = metallic
    for key, value in inputs.items():
        key = key.replace("_", " ").title().replace("Ior", "IOR")
        p.inputs[key].default_value = linear(value) if isinstance(value, str) else value
    return m

def blood_cell_material(name="cell", size=1.0, detail=True):
    """Light goes into the cell, is scattered and comes out red. The membrane is matte and grainy,
    with a thin wet film on top. detail=False is faster and enough for cells of a few pixels."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = material(
        name, "#b80a20", 0.46,
        subsurface_weight=1.0, subsurface_radius=(1.0, 0.11, 0.08), subsurface_scale=0.3 * size,
        coat_weight=0.28, coat_roughness=0.2, coat_ior=1.36, specular_ior_level=0.35,
        sheen_weight=0.25, sheen_roughness=0.35, sheen_tint="#ff6a6a",
    )
    if not detail:
        return m
    tree, p = m.node_tree, m.node_tree.nodes["Principled BSDF"]
    new, link = tree.nodes.new, tree.links.new
    where = new("ShaderNodeTexCoord")
    # The middle is thin and lets less color through, and every cell has its own shade.
    length = new("ShaderNodeVectorMath")
    length.operation = "LENGTH"
    link(where.outputs["Object"], length.inputs[0])
    ramp = new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = linear("#7d0415")
    ramp.color_ramp.elements[0].position = 0.1
    ramp.color_ramp.elements[1].color = linear("#cf1029")
    ramp.color_ramp.elements[1].position = 0.85
    link(length.outputs["Value"], ramp.inputs["Fac"])
    own = new("ShaderNodeObjectInfo")
    shade = new("ShaderNodeHueSaturation")
    link(ramp.outputs["Color"], shade.inputs["Color"])
    spread = new("ShaderNodeMapRange")
    spread.inputs["To Min"].default_value = 0.72
    spread.inputs["To Max"].default_value = 1.12
    link(own.outputs["Random"], spread.inputs["Value"])
    link(spread.outputs["Result"], shade.inputs["Value"])
    link(shade.outputs["Color"], p.inputs["Base Color"])
    # Large dents, then fine grain.
    previous = None
    for scale, strength, distance, octaves in ((2.6, 0.35, 0.12, 2), (26, 0.3, 0.012, 6)):
        noise = new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = scale
        noise.inputs["Detail"].default_value = octaves
        bump = new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = strength
        bump.inputs["Distance"].default_value = distance * size
        link(where.outputs["Object"], noise.inputs["Vector"])
        link(noise.outputs["Fac"], bump.inputs["Height"])
        if previous:
            link(previous.outputs["Normal"], bump.inputs["Normal"])
        previous = bump
    link(previous.outputs["Normal"], p.inputs["Normal"])
    return m

def add(mesh_or_curve, name="part", mat=None, parent=None, matrix=None):
    obj = bpy.data.objects.new(name, mesh_or_curve)
    bpy.context.collection.objects.link(obj)
    if mat:
        mesh_or_curve.materials.append(mat)
    if parent:
        obj.parent = parent
    if matrix is not None:
        obj.matrix_local = matrix
    return obj

def mesh(name, vertices, faces, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in vertices], [], [tuple(f) for f in faces])
    data.update()
    if smooth:
        data.shade_smooth()
    return data

def cylinder(radius, depth, position=(0, 0, 0), mat=None, bevel=0.01, sides=64, parent=None, axis="Z", name="cylinder"):
    ring = [(radius * math.cos(2 * math.pi * i / sides), radius * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    vertices = [(x, y, z) for z in (-depth / 2, depth / 2) for x, y in ring]
    faces = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)]
    faces += [tuple(reversed(range(sides))), tuple(range(sides, 2 * sides))]
    obj = add(mesh(name, vertices, faces), name, mat, parent)
    obj.location = position
    if axis == "X":
        obj.rotation_euler = (0, math.pi / 2, 0)
    if axis == "Y":
        obj.rotation_euler = (math.pi / 2, 0, 0)
    if bevel:
        b = obj.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = 3
        b.limit_method = "ANGLE"
        b.harden_normals = True
    return obj

def cell_height(r):
    """Half the thickness of a red blood cell at the distance r from its middle (0 to 1).
    The numbers are the average shape that Evans and Fung measured in 1972."""
    return 0.5 * math.sqrt(max(0.0, 1 - r * r)) * (0.207 + 2.003 * r * r - 1.123 * r**4) / 1.0

def cell_mesh(rings=18, sides=40, wobble=0.0, seed=1, name="cell"):
    """A red blood cell with radius 1 that lies flat. wobble makes it slightly uneven."""
    rnd = random.Random(seed)
    waves = [(rnd.randint(2, 4), rnd.uniform(0, 6.28), rnd.uniform(0.4, 1.0)) for _ in range(3)]
    radii = [math.sin(math.pi / 2 * i / rings) for i in range(1, rings + 1)]
    vertices, faces = [(0, 0, cell_height(0))], []

    def ring(r, side):
        for j in range(sides):
            a = 2 * math.pi * j / sides
            w = 1 + wobble * r * sum(h * math.sin(n * a + p) for n, p, h in waves)
            lift = wobble * 0.7 * r * math.sin(2 * a + waves[0][1])
            vertices.append((r * w * math.cos(a), r * w * math.sin(a), side * cell_height(r) + lift))

    for r in radii:
        ring(r, 1)
    for r in reversed(radii[:-1]):
        ring(r, -1)
    vertices.append((0, 0, -cell_height(0)))
    total = 2 * rings - 1
    for j in range(sides):
        k = (j + 1) % sides
        faces.append((0, 1 + j, 1 + k))
        for i in range(total - 1):
            a, b = 1 + i * sides, 1 + (i + 1) * sides
            faces.append((a + j, b + j, b + k, a + k))
        last = 1 + (total - 1) * sides
        faces.append((last + j, len(vertices) - 1, last + k))
    return mesh(name, vertices, faces)

def argument(name, default):
    """--name value after the script name"""
    flag = f"--{name}"
    if flag in sys.argv:
        value = sys.argv[sys.argv.index(flag) + 1]
        return type(default)(value) if default is not None else value
    return default
