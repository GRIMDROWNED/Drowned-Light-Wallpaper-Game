"""Blink frames for the eyes in a map's background (Robert 2026-12-03: "the big eyes in the background to blink").
Reads the cut scenery (assets/scenery/<map>/sky.png, atlas.png, made by cut_scenery.py) and writes <name>-b0..2.png,
each with every third eye shut: a lid of the colour round it with a dark lash line across. The game (world.js,
theme blink) swaps one in for a moment, like the cave eyes (cut_caves.py). Boxes [x, y, w, h] are in game pixels.
Run again after cut_scenery.py recuts a map.
Usage: python3 tools/blink_scenery.py"""
import os
import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
BLINKS = 3
EYES = {"jade": {
    "sky.png": [[56, 63, 9, 10], [286, 33, 9, 10], [316, 91, 8, 9], [42, 99, 8, 8], [553, 63, 9, 10], [345, 35, 7, 8], [540, 99, 8, 8]],
    "atlas.png": [[134, 38, 8, 9], [491, 2, 8, 8]],  # jroot, jeye
}}


def shut(a, x, y, w, h):
    H, W = a.shape[:2]
    p = 3
    ring = a[max(0, y - p):min(H, y + h + p), max(0, x - p):min(W, x + w + p)].reshape(-1, a.shape[2])
    rgb = ring[:, :3].astype(float); lum = rgb.mean(1)
    ok = (lum > 12) & (lum < 120) & ~((rgb[:, 1] > rgb[:, 0] + 50) & (rgb[:, 1] > 120))  # the flesh, not the glow
    if a.shape[2] == 4: ok &= ring[:, 3] > 0
    lid = np.median(rgb[ok], 0) if ok.any() else np.array([40, 25, 22.0])
    cx, cy, rx, ry = x + w / 2 - 0.5, y + h / 2 - 0.5, w / 2, h / 2
    for yy in range(max(0, y), min(H, y + h)):
        for xx in range(max(0, x), min(W, x + w)):
            if ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 > 1: continue
            if a.shape[2] == 4 and a[yy, xx, 3] == 0: continue
            col = lid * 0.4 if abs(yy - cy) < 0.75 else lid * (1.15 if yy < cy else 0.8)
            a[yy, xx, :3] = np.clip(col, 0, 255)


for mp, files in EYES.items():
    d = os.path.join(ROOT, "assets", "scenery", mp)
    for f, boxes in files.items():
        src = Image.open(os.path.join(d, f)); mode = src.mode
        for k in range(BLINKS):
            a = np.asarray(src).copy()
            for i, b in enumerate(boxes):
                if i % BLINKS == k: shut(a, *b)
            Image.fromarray(a, mode).save(os.path.join(d, f.replace(".png", "-b%d.png" % k)))
    print(mp, {f: len(b) for f, b in files.items()})
