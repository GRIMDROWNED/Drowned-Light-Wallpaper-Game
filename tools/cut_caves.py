"""Cut Robert's cave art for the layered levels (2026-12-01) into the game's pixel size.
Sources: /mnt/project-files/art-prompts/returned/side-view/levels/<map>/
  cave-wall.png  seamless tile: the caves' back wall          -> assets/scenery/<map>/cave/wall.png
  earth.png      seamless tile: the earth between the floors  -> assets/scenery/<map>/cave/earth.png
  cave-roof.png  strip on magenta: the cave roof's underside  -> assets/scenery/<map>/cave/roof.png
  trapdoor.png   closed + open hatch on magenta               -> atlas: trap, trapOpen
  rubble.png     two piles on magenta (a fork's blocked floor) -> atlas: rubble1, rubble2
  cave-props.png 8 decorations on magenta (3 hang, 5 stand)   -> atlas: hang1-3, stand1-5
Writes assets/scenery/<map>/cave/atlas.png and src/caveart.js (DS.CAVEART: rects + sizes).
Sizes are in low-res pixels (1 px = 2 world units; a knight stands ~37 px).
Usage: python3 tools/cut_caves.py [/path/to/returned/side-view/levels]"""
import sys, os, json
import numpy as np
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else "/mnt/project-files/art-prompts/returned/side-view/levels"
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MAPS = ["mire", "reaches", "abyss", "spires", "mines", "throne", "jade"]  # (cut only the maps whose pictures are back)
TILE = 192      # the two seamless tiles, px square
ROOF_H = 56     # the roof strip's height, px
TOP_H = 22      # the ground edge's depth under its walking line, px (about half a knight)
TRAP_W = 110    # a shaft is 220 world units wide
RUBBLE_H = 150  # a fork's rubble wall is 300 world units tall
PROP_H = 34     # the tallest cave prop


PURPLE = {"spires"}  # maps drawn in purple/magenta: key only the flat backdrop and keep their colours (no pink clean-up)
soft = False


def key(im):
    a = np.asarray(im.convert("RGB")).astype(int)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    if soft:
        mag = (g < 45) & (r > 205) & (b > 205)
        return np.dstack([a.astype(np.uint8), np.where(mag, 0, 255).astype(np.uint8)])
    mag = (r > 150) & (b > 150) & (g < 110) & (abs(r - b) < 90)
    spill = (r > g + 40) & (b > g + 40) & ~mag
    a[spill, 0] = np.minimum(r[spill], g[spill] + 30); a[spill, 2] = np.minimum(b[spill], g[spill] + 30)
    return np.dstack([a.astype(np.uint8), np.where(mag, 0, 255).astype(np.uint8)])


def runs(alpha, gap=24, minw=12):
    cols = (alpha > 0).sum(0) > 1
    out, x, n = [], 0, len(cols)
    while x < n:
        if not cols[x]: x += 1; continue
        x0 = x; empty = 0
        while x < n and empty < gap:
            empty = 0 if cols[x] else empty + 1; x += 1
        if x - empty - x0 >= minw: out.append((x0, x - empty))
    return out


def shrink(rgba, scale):
    im = Image.fromarray(rgba, "RGBA")
    nw, nh = max(1, round(im.width * scale)), max(1, round(im.height * scale))
    arr = np.asarray(im).astype(float); al = arr[..., 3:4] / 255
    pm = Image.fromarray(np.dstack([arr[..., :3] * al, arr[..., 3:]]).astype(np.uint8), "RGBA").resize((nw, nh), Image.BOX)
    p = np.asarray(pm).astype(float); A = p[..., 3:4] / 255
    rgb = np.where(A > 0, p[..., :3] / np.maximum(A, 1e-6), 0)
    pink = (rgb[..., 0] - rgb[..., 1] > 14) & (rgb[..., 2] - rgb[..., 1] > 14) & (not soft)
    m = rgb[..., 1][pink]; rgb[pink] = np.stack([m * 1.05, m, m * 0.85], -1)
    out = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.where(p[..., 3] > 110, 255, 0)]).astype(np.uint8), "RGBA")
    q = out.convert("RGB").quantize(colors=40, method=Image.Quantize.MAXCOVERAGE, dither=Image.Dither.NONE).convert("RGB")
    res = Image.new("RGBA", out.size, (0, 0, 0, 0)); res.paste(q, (0, 0), out.split()[3])
    return res.crop(res.getbbox())


def pieces(path, want=None):
    rgba = key(Image.open(path))
    out = []
    spans = runs(rgba[..., 3])
    for gap in (12, 6, 3, 1):  # pieces drawn nearly touching (a drip almost reaching the next one): split on narrower gaps
        if want is None or len(spans) >= want: break
        spans = runs(rgba[..., 3], gap=gap)
    for x0, x1 in spans:
        sub = rgba[:, x0:x1]
        parts = blobs(sub) if want is not None and len(spans) < want else [sub]  # still short: two pieces overlap side by side
        if len(parts) > 1: spans = spans + [None] * (len(parts) - 1)
        for sub in parts:
            rows = np.where((sub[..., 3] > 0).sum(1) > 0)[0]; cols = np.where((sub[..., 3] > 0).sum(0) > 0)[0]
            out.append(sub[rows[0]:rows[-1] + 1, cols[0]:cols[-1] + 1])
    return out


def blobs(sub, big=0.08):
    """Split a span into its separate shapes (the Abyss roots hang over the crystals' left edge): label connected pixels,
    keep the big shapes as pieces, give each crumb to the nearest piece, order them left to right."""
    on = sub[..., 3] > 0; h, w = on.shape; lab = np.zeros((h, w), int); n = 0; sizes = [0]
    for y, x in zip(*np.nonzero(on)):
        if lab[y, x]: continue
        n += 1; lab[y, x] = n; st = [(y, x)]; c = 0
        while st:
            cy, cx = st.pop(); c += 1
            for yy in (cy - 1, cy, cy + 1):
                for xx in (cx - 1, cx, cx + 1):
                    if 0 <= yy < h and 0 <= xx < w and on[yy, xx] and not lab[yy, xx]: lab[yy, xx] = n; st.append((yy, xx))
        sizes.append(c)
    keep = [i for i in range(1, n + 1) if sizes[i] >= big * max(sizes)]
    if len(keep) < 2: return [sub]
    cen = {i: np.argwhere(lab == i).mean(0) for i in range(1, n + 1)}
    owner = {i: (i if i in keep else min(keep, key=lambda k: ((cen[k] - cen[i]) ** 2).sum())) for i in range(1, n + 1)}
    keep.sort(key=lambda k: np.argwhere(lab == k)[:, 1].min())
    res = []
    for k in keep:
        m = np.isin(lab, [i for i in owner if owner[i] == k]); piece = sub.copy(); piece[~m] = 0; res.append(piece)
    return res


def tile(path, size, dim=1.0):
    im = Image.open(path).convert("RGB").resize((size, size), Image.BOX)
    if dim != 1.0: im = Image.fromarray((np.asarray(im).astype(float) * dim).astype(np.uint8))
    return im.quantize(colors=32, method=Image.Quantize.MAXCOVERAGE, dither=Image.Dither.NONE).convert("RGB")


def pack(items):
    W = 512; x = y = row = 0; rects = {}
    for name, im in items:
        if x + im.width > W: x, y, row = 0, y + row + 1, 0
        rects[name] = (x, y, im.width, im.height); x += im.width + 1; row = max(row, im.height)
    atlas = Image.new("RGBA", (W, y + row + 1), (0, 0, 0, 0))
    for name, im in items: atlas.paste(im, rects[name][:2])
    return atlas, rects


data = {}
for mp in MAPS:
    soft = mp in PURPLE
    src, out = os.path.join(SRC, mp), os.path.join(ROOT, "assets", "scenery", mp, "cave")
    if not os.path.exists(os.path.join(src, "cave-wall.png")): continue  # not drawn yet: that map keeps the code rock
    os.makedirs(out, exist_ok=True)
    tile(os.path.join(src, "cave-wall.png"), TILE).save(os.path.join(out, "wall.png"))
    tile(os.path.join(src, "earth.png"), TILE).save(os.path.join(out, "earth.png"))
    has = lambda f: os.path.exists(os.path.join(src, f))
    data[mp] = {"tile": TILE}
    if has("cave-roof.png"):  # (each picture is used as soon as it's back; the rest stays code-drawn)
        roof = key(Image.open(os.path.join(src, "cave-roof.png")))
        rows = np.where((roof[..., 3] > 0).sum(1) > 0)[0]; roof = roof[rows[0]:rows[-1] + 1]
        rim = shrink(roof, ROOF_H / roof.shape[0])
        # keep the full strip width (a tile) even if its ends were trimmed
        strip = Image.new("RGBA", (round(roof.shape[1] * ROOF_H / roof.shape[0]), ROOF_H), (0, 0, 0, 0)); strip.paste(rim, (0, 0))
        strip.save(os.path.join(out, "roof.png")); data[mp]["roof"] = list(strip.size)
    if has("ground-top.png"):  # C7: the ground's top edge, laid over the earth along every open surface (2026-12-03)
        top = key(Image.open(os.path.join(src, "ground-top.png")))
        on = top[..., 3] > 0; rows = np.where(on.sum(1) > 0)[0]; top = top[rows[0]:rows[-1] + 1]; on = on[rows[0]:rows[-1] + 1]
        surf = int(np.argmax(on.sum(1) > on.shape[1] * 0.9))  # the walking line: the first row the strip runs nearly all the way across
        s = TOP_H / (on.shape[0] - surf)
        im = shrink(top, s)
        data[mp]["top"] = [im.width, im.height, round(surf * s)]
        im.save(os.path.join(out, "top.png"))
    items = []
    if has("trapdoor.png"):
        trap = pieces(os.path.join(src, "trapdoor.png"), 2)
        if len(trap) != 2: raise SystemExit(f"trapdoor: {len(trap)} pieces")
        s = TRAP_W / trap[0].shape[1]
        items += [("trap", shrink(trap[0], s)), ("trapOpen", shrink(trap[1], s))]
    if has("rubble.png"):
        rub = pieces(os.path.join(src, "rubble.png"), 2)
        if len(rub) != 2: raise SystemExit(f"rubble: {len(rub)} pieces")
        s = RUBBLE_H / max(r.shape[0] for r in rub)
        items += [("rubble1", shrink(rub[0], s)), ("rubble2", shrink(rub[1], s))]
    if has("cave-props.png"):
        props = pieces(os.path.join(src, "cave-props.png"), 8)
        if len(props) != 8: raise SystemExit(f"cave-props: {len(props)} pieces")
        s = PROP_H / max(p.shape[0] for p in props)
        names = ["hang1", "hang2", "hang3", "stand1", "stand2", "stand3", "stand4", "stand5"]
        items += [(n, shrink(p, s)) for n, p in zip(names, props)]
    rects = {}
    if items:
        atlas, rects = pack(items)
        atlas.save(os.path.join(out, "atlas.png")); data[mp]["atlas"] = rects
    print(mp, {k: v[2:] for k, v in rects.items()}, "roof", data[mp].get("roof"))

with open(os.path.join(ROOT, "src", "caveart.js"), "w") as f:
    f.write("/* Cave art for the layered levels, cut by tools/cut_caves.py from Robert's pictures: atlas rects [x, y, w, h]. */\n")
    f.write("window.DS = window.DS || {};\nDS.CAVEART = " + json.dumps(data, separators=(",", ":")) + ";\n")
