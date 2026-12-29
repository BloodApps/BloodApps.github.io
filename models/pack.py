"""Puts the pictures of the models together for the website: python pack.py <folder with pictures> <site/img>"""
import sys
import cv2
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
# How far each place of the foil has moved, red to the side and green up and down. Beyond the bag it goes on evenly.
w, h = 240, 342
moved = np.zeros((2 * h, w, 3), np.uint8)
for row, kind in enumerate(("full", "empty")):
    values = np.asarray(cv2.imread(f"{source}/{kind}-moved.png", cv2.IMREAD_UNCHANGED), np.float32)[..., ::-1] / 65535  # Alpha, blue, green, red
    alpha = cv2.erode((values[..., 0] > 0.99).astype(np.float32), np.ones((5, 5)))
    for channel, way in ((0, 1), (1, 3)):
        total, weight = values[..., way] * alpha, alpha
        result = np.where(alpha > 0, values[..., way], 0)
        for size in (3, 6, 12, 25, 50, 100, 200):  # Fills what is empty from farther and farther away.
            near = cv2.GaussianBlur(weight, (0, 0), size)
            result = np.where((result == 0) & (near > 0.02), cv2.GaussianBlur(total, (0, 0), size) / np.maximum(near, 1e-6), result)
        result = cv2.GaussianBlur(np.where(result == 0, 0.5, result), (0, 0), 7)  # A label is stiffer than the foil.
        moved[row * h : (row + 1) * h, :, channel] = np.clip(cv2.resize(result, (w, h), interpolation=cv2.INTER_AREA) * 255 + 0.5, 0, 255)
Image.fromarray(moved).save(f"{target}/moved.webp", lossless=True, method=6)
# The ports, side by side. Their upper end fades out inside the bag.
ports = [Image.open(f"{source}/port-{name}.png").convert("RGBA").resize((192, 368), Image.LANCZOS) for name in ("open", "cap", "dry")]
strip = Image.new("RGBA", (3 * 192, 368))
for i, port in enumerate(ports):
    values = np.asarray(port).copy()
    values[..., 3] = values[..., 3] * np.clip((np.arange(368) - 26) / 70, 0, 1)[:, None]
    strip.paste(Image.fromarray(values), (i * 192, 0))
strip.save(f"{target}/ports.webp", quality=90, method=6)
for name in ("hook", "tip"):
    Image.open(f"{source}/{name}.png").resize((120, 234), Image.LANCZOS).save(f"{target}/{name}.webp", quality=92, method=6)
