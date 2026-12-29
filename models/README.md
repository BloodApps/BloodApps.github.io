# 3D models

The bags, the hook and the red blood cells of the website are modelled in code and drawn with Cycles, the path tracer of Blender. You need this folder only to change their shape or light. The website itself uses the finished pictures in `site/img/`.

```
pip install bpy numpy pillow      # Blender as a Python module, needs Python 3.13
mkdir pictures
python bag.py --kind full --out pictures
python bag.py --kind empty --out pictures
python cells.py --out pictures/cells.png
python hook.py --out pictures
python pack.py pictures ../site/img
```

| File | What it makes |
|---|---|
| `bag.py` | Two foils, welded at the edge and filled, as a cloth simulation. The result is not a picture of a bag but four maps: thickness, reflections from two sides, and shade. `site/paint.js` adds the blood, so that it can move |
| `cells.py` | One red blood cell in 32 positions of a tumble |
| `hook.py` | The steel hook, and its tip that comes out through the slit of the bag |
| `pack.py` | Puts everything together as WebP |
| `kit.py` | Light, materials and helpers |
