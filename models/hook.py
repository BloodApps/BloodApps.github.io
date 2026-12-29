"""The steel hook between rail and bag. One unit is one CSS pixel at three pixels each.
hook.png is all that is seen above the bag, tip.png is the end that comes out of the slit."""
from kit import *

LONG = 60  # From the middle of the rail to the lowest point of the rod
R, RAIL, ROD = 9.8, 6.4, 3.1
turn = math.radians(48)
path = []
for a in np.linspace(math.radians(205), math.radians(8), 26): path.append((R * math.cos(a), R * math.sin(a)))
for t in np.linspace(0.12, 1, 10): path.append((R - (R - 3) * (3 * t * t - 2 * t**3), R * math.sin(math.radians(8)) - 22 * t))
low = -LONG + 8
path.append((3, low))
cut = None
for a in np.linspace(0, -200, 30):
    path.append((-5 + 8 * math.cos(math.radians(a)), low + 8 * math.sin(math.radians(a))))
    if cut is None and a <= -90: cut = len(path) - 1
path = [(u * math.sin(turn), u * math.cos(turn), z) for u, z in path]

W, H = 40, 78  # Picture: the rail is in the middle, 14 below the upper edge
for name, points in (("hook", path), ("tip", path[cut:])):
    scene = new_scene(W * 6, H * 6, argument("samples", 64))
    studio(26, 0.9)
    world = bpy.context.scene.world.node_tree
    ramp = next(n for n in world.nodes if n.type == "VALTORGB").color_ramp
    ramp.elements[0].color = linear("#4a4038"); ramp.elements[1].color = linear("#fff8ee")
    for lamp in [o for o in bpy.data.objects if o.type == "LIGHT"]: lamp.data.color = (1, 0.97, 0.93)
    steel = material("steel", "#c9c6c2", 0.17, 1.0)
    curve = bpy.data.curves.new("rod", "CURVE"); curve.dimensions = "3D"; curve.bevel_depth = ROD; curve.bevel_resolution = 10; curve.use_fill_caps = True
    line = curve.splines.new("POLY"); line.points.add(len(points) - 1); line.use_smooth = True
    for p, q in zip(line.points, points): p.co = (*q, 1)
    rod = bpy.data.objects.new("rod", curve); bpy.context.collection.objects.link(rod); curve.materials.append(steel)
    for end in ([points[0], points[-1]] if name == "hook" else [points[-1]]):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=ROD, location=end, segments=32, ring_count=16)
        ball = bpy.context.object; ball.data.materials.append(steel); ball.data.shade_smooth()
    rail = cylinder(RAIL, 400, (0, 0, 0), None, 0.0, 64, axis="X")
    rail.is_holdout = True
    eye = camera((0, -300, 14 - H / 2), (0, 0, 14 - H / 2))
    eye.data.type = "ORTHO"; eye.data.ortho_scale = H; eye.data.clip_end = 1000
    render(f"{argument('out', '.')}/{name}.png")
