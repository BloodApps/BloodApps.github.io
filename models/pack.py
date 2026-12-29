"""Puts the pictures of the models together for the website: python pack.py <folder with pictures> <site/img>"""
import sys
import numpy as np
from PIL import Image, ImageFilter

source, target = sys.argv[1:3]
W, H = 480, 683
sheet = np.zeros((2 * H, 4 * W), np.float32)
for row, kind in enumerate(("full", "empty")):
    for column, name in enumerate(("thick", "shine-a", "shine-b", "shade")):
        picture = Image.open(f"{source}/{kind}-{name}.png").convert("RGBA")
        if name == "shade":  # The weld leaves a few dark spots.
            alpha = picture.getchannel("A")
            picture = picture.convert("RGB").filter(ImageFilter.MedianFilter(9))
            picture.putalpha(alpha)
        picture = picture.resize((W, H), Image.LANCZOS)
        values = np.asarray(picture, np.float32) / 255
        grey, alpha = values[..., :3].mean(-1), values[..., 3]
        if name == "shade":
            inside = grey[alpha > 0.99]
            low, high = np.percentile(inside, [1, 99.5])
            print(kind, "shade", low, high)
            grey = 0.3 + 0.7 * np.clip((grey - low) / (high - low), 0, 1)
        sheet[row * H : (row + 1) * H, column * W : (column + 1) * W] = grey * alpha
Image.fromarray((sheet * 255 + 0.5).astype(np.uint8)).convert("RGB").save(f"{target}/bags.webp", quality=84, method=6)
# A little darker and cooler, so that the cells fade into the red of the page.
red = np.asarray(Image.open(f"{source}/cells.png"), np.float32)
red = np.stack([red[..., 0] * 0.95, red[..., 1], red[..., 2] + red[..., 0] * 0.07, red[..., 3]], -1)
cells = Image.fromarray(np.clip(red, 0, 255).astype(np.uint8))
cells.save(f"{target}/cells.webp", quality=86, alpha_quality=90, method=6)
for name in ("hook", "tip"):
    Image.open(f"{source}/{name}.png").resize((120, 234), Image.LANCZOS).save(f"{target}/{name}.webp", quality=92, method=6)
