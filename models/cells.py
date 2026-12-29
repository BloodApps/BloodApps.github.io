"""Draws one tumbling red blood cell in 32 pictures, side by side in 8 columns and 4 rows.
See README.md in this folder."""
from kit import *

size = argument("size", 112)
scene = new_scene(size * 8, size * 4, argument("samples", 48))
studio(2.2, 0.36)
softbox((0, -30, 6), (0, 0, 0), 26, 3000, "#ffe9e0")
mat = blood_cell_material()
shape = cell_mesh(28, 72, 0.016, 5)
shape.materials.append(mat)
tumble = Vector((0.93, 0.15, 0.34)).normalized()
start = Vector((0.12, -0.9, 0.42)).to_track_quat("Z", "Y").to_matrix().to_4x4()
for k in range(32):
    cell = bpy.data.objects.new("cell", shape)
    bpy.context.collection.objects.link(cell)
    place = Matrix.Translation(((k % 8 - 3.5) * 2.3, 0, (1.5 - k // 8) * 2.3))
    cell.matrix_world = place @ Matrix.Rotation(2 * math.pi * k / 32, 4, tumble) @ start
eye = camera((0, -40, 0), (0, 0, 0))
eye.data.type = "ORTHO"
eye.data.ortho_scale = 8 * 2.3
render(argument("out", "cells.png"))
