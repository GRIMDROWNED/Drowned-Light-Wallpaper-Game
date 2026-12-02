"""Cut Robert's new Drowned creatures (2026-12-02, magenta key, one pose each) into pixel frames.
Sources: /mnt/project-files/art-prompts/returned/side-view/creatures/
  jade-hollow-three.png  (tall strip: crystal crab beast, crystal hart, crystal brute) -> the Jade Hollow, levels 61-70
  maze-three.png         (wide sheet: winged scorpion-moth, slug-maw / winged stinger slug) -> the maze levels 9, 19, 29...
Each creature becomes a folder assets/drowned/<name>/ like the other Drowned (right, side/walk1-4, side/windup, side/strike,
side/hurt, side/death, fliers side/fly1-4), all bent from the one pose (squash, lean, flap), packed into atlas.png, and its
atlas rectangles go into src/creatureart.js (DS.ATLAS, DS.PIXSCALE = 1: these frames are already pixel sized).
Usage: python3 tools/cut_creatures.py [/path/to/returned/side-view/creatures]"""
import sys, os, json
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cut_side import key_mask, keep_main
from cut_boss import splits

SRC = sys.argv[1] if len(sys.argv) > 1 else "/mnt/project-files/art-prompts/returned/side-view/creatures"
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
# sheet -> layout (creatures per row) and, in reading order, (folder, height in pixel px, flier?)
SHEETS = {
    "jade-hollow-three.png": ([1, 1, 1], [("shardcrab", 34, False), ("glasshart", 46, False), ("geodebrute", 50, False)]),
    "maze-three.png": ([2, 1], [("stingmoth", 36, True), ("mawslug", 27, False), ("stingslug", 38, False)]),
}

def pixelize(im, scale, colors=14, outline=(10, 14, 12)):
    w, h = im.size; nw, nh = max(1, round(w * scale)), max(1, round(h * scale))
    small = im.resize((nw, nh), Image.LANCZOS)
    a = small.split()[3].point(lambda v: 255 if v > 120 else 0)
    rgb = small.convert("RGB").filter(ImageFilter.UnsharpMask(1, 120, 2))
    rgb = ImageEnhance.Contrast(rgb).enhance(1.15); rgb = ImageEnhance.Color(rgb).enhance(1.15)
    tmp = Image.new("RGB", rgb.size); tmp.paste(rgb, (0, 0), a)
    q = tmp.quantize(colors=colors + 1, method=Image.Quantize.MAXCOVERAGE, kmeans=4, dither=Image.Dither.NONE).convert("RGB")
    out = Image.new("RGBA", (nw + 2, nh + 2), (0, 0, 0, 0))
    body = Image.new("RGBA", (nw, nh), (0, 0, 0, 0)); body.paste(q, (0, 0), a)
    A = Image.new("L", out.size, 0); A.paste(a, (1, 1))
    out.paste(Image.new("RGBA", out.size, outline + (255,)), (0, 0), A.filter(ImageFilter.MaxFilter(3)))
    out.paste(body, (1, 1), a)
    return out

# Spit poses drawn with the shot still on the stinger or in the mouth (Robert 2026-12-02: the shot should fly on its own):
# sheet -> boxes (x0, y0, x1, y1, sheet px) blanked to the key colour before cutting. The shot is cut out on its own (GLOBS).
CLEAN = {"stingmoth.png": [(922, 600, 1060, 735)], "mawslug.png": [(352, 725, 500, 803), (390, 803, 500, 850)]}
# each spitter's shot, drawn by src/render.js as fx/<name>: (source, box or None for the whole picture, width in pixel px)
GLOBS = {"mothGlob": ("venom-glob.png", None, 16), "slugGlob": ("mawslug.png", (352, 725, 500, 806), 18)}

def cut(path, layout):
    im = np.array(Image.open(path).convert("RGB")).astype(int)
    for x0, y0, x1, y1 in CLEAN.get(os.path.basename(path), []): im[y0:y1, x0:x1] = im[2, 2]
    fg = ~key_mask(im, 120)
    fg &= ~(np.abs(im - im[2:12, 2:12].reshape(-1, 3).mean(0)).sum(-1) < 160)  # key-coloured fringe
    ys = splits(fg.sum(1).astype(float), len(layout))
    for r, cols in enumerate(layout):
        band = fg[ys[r]:ys[r + 1]]
        xs = splits(band.sum(0).astype(float), cols) if cols > 1 else [0, band.shape[1]]
        for c in range(cols):
            m = keep_main(band[:, xs[c]:xs[c + 1]], keep=0.05)
            a = np.dstack([im[ys[r]:ys[r + 1], xs[c]:xs[c + 1]], np.where(m, 255, 0)]).astype(np.uint8)
            yy, xx = np.nonzero(a[..., 3]); yield Image.fromarray(a[yy.min():yy.max() + 1, xx.min():xx.max() + 1], "RGBA")

def bend(im, sx=1.0, sy=1.0, rot=0.0, shear=0.0, lift=0, dark=1.0):
    """The one pose squashed, leaned or sheared about its feet (bottom middle), on a canvas big enough to hold it;
    lift = transparent rows under it, so it floats that much higher."""
    w, h = im.size; pad = int(max(w, h) * 0.35)
    c = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0)); c.paste(im, (pad, pad))
    fx, fy = pad + w / 2, pad + h  # the feet
    # output -> input map (PIL affine): about the feet, undo the scale, shear and turn
    t = np.radians(rot); co, si = np.cos(t), np.sin(t)
    M = np.array([[sx * co, -sx * si + shear * 0, 0], [sy * si, sy * co, 0], [0, 0, 1]])
    M[0, 1] += shear
    inv = np.linalg.inv(M)
    T = np.array([[1, 0, fx], [0, 1, fy], [0, 0, 1]]) @ inv @ np.array([[1, 0, -fx], [0, 1, -fy], [0, 0, 1]])
    out = c.transform(c.size, Image.AFFINE, tuple(T[:2].flatten()), Image.BICUBIC)
    if dark != 1.0:
        r, g, b, a = out.split(); rgb = ImageEnhance.Brightness(Image.merge("RGB", (r, g, b))).enhance(dark); out = Image.merge("RGBA", (*rgb.split(), a))
    bb = out.getbbox(); out = out.crop(bb)
    if lift:
        o2 = Image.new("RGBA", (out.width, out.height + lift), (0, 0, 0, 0)); o2.paste(out, (0, 0)); out = o2
    return out

def poses(im, flier, scale):
    L = round(3 / scale)  # source px for 3 pixel px of lift
    P = {"right": bend(im),
         "side/walk1": bend(im), "side/walk2": bend(im, 1.03, 0.95, shear=0.04), "side/walk3": bend(im, 1.0, 1.0, shear=-0.02),
         "side/walk4": bend(im, 0.97, 1.04, shear=-0.05),
         "side/windup": bend(im, 0.96, 1.02, rot=8), "side/strike": bend(im, 1.1, 0.94, rot=-7),
         "side/hurt": bend(im, 0.97, 0.97, rot=12), "side/death": bend(im, 1.05, 0.5, rot=4, dark=0.6)}
    if flier:  # wings beat: the body squashes on the downstroke and rises
        P.update({"side/fly1": bend(im, lift=L), "side/fly2": bend(im, 1.02, 0.9, lift=2 * L), "side/fly3": bend(im, 1.03, 0.84, lift=3 * L),
                  "side/fly4": bend(im, 1.01, 0.93, lift=2 * L)})
    return P

def pack(d):
    import glob
    fs = sorted(f for f in glob.glob(d + "/**/*.png", recursive=True) if not f.endswith("/atlas.png"))
    ims = [(os.path.relpath(f, d)[:-4], Image.open(f).convert("RGBA")) for f in fs]
    W = 512; x = y = row = 0; rects = {}
    for rel, im in ims:
        if x + im.width > W: x, y, row = 0, y + row + 1, 0
        rects[rel] = [x, y, im.width, im.height]; x += im.width + 1; row = max(row, im.height)
    sheet = Image.new("RGBA", (W, y + row), (0, 0, 0, 0))
    for rel, im in ims: sheet.paste(im, tuple(rects[rel][:2]))
    sheet.save(d + "/atlas.png", optimize=True)
    return rects

# Robert's pose sheets (creature-prompts.md, 3 across x 2 down), when one is back: <name>.png -> frame per pose.
# Two walk poses make the 4-step walk (1, 2, 1 squashed, 2 squashed); pose 1 also stands still.
POSES = {"shardcrab": ["walk", "walk", "block", "strike", "hurt", "death"],
         "glasshart": ["walk", "walk", "windup", "strike", "hurt", "death"],
         "geodebrute": ["walk", "walk", "windup", "strike", "hurt", "death"],
         "stingmoth": ["fly", "fly", "fly", "windup", "strike", "hurt"],   # three wing beats; its fall is the folded pose turned over
         "mawslug": ["walk", "walk", "windup", "strike", "hurt", "death"],
         "stingslug": ["walk", "walk", "windup", "strike", "hurt", "death"]}
WINDUP = {"shardcrab": "block"}  # the crab braces behind its shell, then stomps

def sheet_poses(name, path):
    cells = list(cut(path, [3, 3]))
    a, b = cells[0], cells[1]
    if name == "stingmoth":
        P = {"right": bend(b), **{"side/fly%d" % (i + 1): bend(cells[k]) for i, k in enumerate([0, 1, 2, 1])},
             **{"side/walk%d" % (i + 1): bend(b) for i in range(4)}, "side/windup": bend(cells[3]), "side/strike": bend(cells[4]),
             "side/hurt": bend(cells[5]), "side/death": bend(cells[5].transpose(Image.FLIP_TOP_BOTTOM), dark=0.6)}
        return P
    P = {"right": bend(a), "side/walk1": bend(a), "side/walk2": bend(b), "side/walk3": bend(a, 1.02, 0.97), "side/walk4": bend(b, 1.02, 0.97)}
    for role, im in zip(POSES[name][2:], cells[2:]): P["side/" + role] = bend(im)
    if name in WINDUP: P["side/windup"] = P["side/" + WINDUP[name]]
    return P

atlas = {}
for sheet, (layout, who) in SHEETS.items():
    for src, (name, top, flier) in zip(cut(os.path.join(SRC, sheet), layout), who):
        own = os.path.join(SRC, name + ".png")
        d = os.path.join(ROOT, "assets", "drowned", name); os.makedirs(d + "/side", exist_ok=True)
        for f in __import__("glob").glob(d + "/**/*.png", recursive=True): os.remove(f)
        if os.path.exists(own) and name in POSES:
            P = sheet_poses(name, own); scale = top / (P["right"].height if name != "stingmoth" else P["side/fly2"].height)
        else:
            scale = top / src.height; P = poses(src, flier, scale)
        for rel, im in P.items():
            pixelize(im, scale).save(os.path.join(d, rel + ".png"))
        atlas["drowned/" + name] = pack(d)
        print(name, src.size, "->", round(scale, 3), Image.open(d + "/right.png").size)
for gname, (f, box, wpx) in GLOBS.items():
    im = np.array(Image.open(os.path.join(SRC, f)).convert("RGB")).astype(int)
    if box: x0, y0, x1, y1 = box; im = im[y0:y1, x0:x1]
    fg = ~key_mask(im, 120) & ~(np.abs(im - im[2:6, 2:6].reshape(-1, 3).mean(0)).sum(-1) < 200)
    fg = keep_main(fg, keep=0.02)
    a = np.dstack([im, np.where(fg, 255, 0)]).astype(np.uint8); yy, xx = np.nonzero(a[..., 3])
    g = Image.fromarray(a[yy.min():yy.max() + 1, xx.min():xx.max() + 1], "RGBA")
    px = pixelize(g, wpx / g.width, colors=8)
    px.resize((px.width * 2, px.height * 2), Image.NEAREST).save(os.path.join(ROOT, "assets", "fx", gname + ".png"))  # fx are in world units
    print(gname, px.size)
open(os.path.join(ROOT, "src", "creatureart.js"), "w").write(
    "/* Generated by tools/cut_creatures.py: Robert's new creatures (2026-12-02), already pixel sized. */\n"
    '"use strict";\nwindow.DS = window.DS || {};\n'
    "Object.assign(DS.PIXSCALE = DS.PIXSCALE || {}, " + json.dumps({k: 1 for k in atlas}) + ");\n"
    "Object.assign(DS.ATLAS = DS.ATLAS || {}, " + json.dumps(atlas, separators=(",", ":")) + ");\n")
import runfeet; runfeet.write()
