# 3D models

The bags and the hook of the website are modelled in code and drawn with Cycles, the path tracer of Blender. You need this folder only to change their shape or light. The website itself uses the finished pictures in `site/img/`.

```
pip install bpy numpy pillow opencv-python-headless  # Blender as a Python module, needs Python 3.13
mkdir pictures
python bag.py --kind full --out pictures
python bag.py --kind empty --out pictures
python port.py --kind open --out pictures
python port.py --kind cap --out pictures
python port.py --kind dry --out pictures
python hook.py --out pictures
python pack.py pictures ../site/img
```

| File | What it makes |
|---|---|
| `bag.py` | Two foils, welded at the edge and filled, as a cloth simulation. The result is not a picture of a bag but five maps: thickness, reflections from two sides, shade, and how far the foil has moved from where it lay flat. `site/paint.js` adds the blood, so that it can move, and the label, so that it bends with the foil |
| `port.py` | The ports at the lower end: with a connector for a tube, with a cap, and with a cap on an empty bag |
| `hook.py` | The steel hook, and its tip that comes out through the slit of the bag |
| `pack.py` | Puts everything together as WebP |
| `kit.py` | Light, materials and helpers |
