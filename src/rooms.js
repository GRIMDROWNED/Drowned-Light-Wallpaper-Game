/* Layered levels (Robert 2026-11-30: "make the maps more dimensional ... more routes to choose from ... a feeling of
   exploration instead of just following a straight line"). He picked hand-made rooms joined at random.

   A layered level has three floors:
     upper (UP)  rooftops and ruins on planks: harder foes, more loot, reached by stairs of planks
     main (MAIN) the old floor: the quick way through, ambush after ambush
     lower (LOW) caves under the ground: the Hollow Mist, its wells and the relic caches, reached down shafts
   Since 2026-12-01 (Robert's sketch: tunnels winding down and back under the surface) the caves are warrens: a grid
   of tunnels D rows deep, CW wide a cell, joined by a winding path from an entrance shaft to an exit shaft with U-turns,
   dead ends (secrets at their tips) and the odd loop. Going down a row is a trapdoor drop, going up a climb of ledges.
   The level is still read left to right in 1200-wide columns, but each column can hold a room on each floor. Rooms
   come from the hand-made pieces below and are joined in sections: an upper loop, a lower loop, a fork (main floor
   blocked: up or down), a dead-end nook with a secret, or plain main floor. Every route ends at the boss on the right.

   Shafts: a trapdoor of planks over a hole in the ground (Down + Jump drops through it), with ledges down one side and
   up the other, so a shaft can be climbed back up. Stairs: three planks rising to the upper floor. Both work both ways.

   Each section also picks a route for the knight fighting on its own (portrait and the wallpaper): World.lay.route
   says which floor to be on at each x, World.lay.conns where the stairs and shafts are (game.js autopilot).
   World.generates columns through DS.Rooms.plan / DS.Rooms.column; src/explore.js places the mist and pickups from
   World.lay.caves / spots. */
"use strict";
(function (DS) {
  const UP = 440, MAIN = 860, CEIL = 1000, LOW = 1280, RW = 1200;
  // the warrens: D rows of tunnels 280 tall, PITCH apart (a shaft's ledges every 105), cells CW wide (3 to a column)
  const D = 5, PITCH = 420, CW = 400, TUN = LOW - CEIL, BOTTOM = LOW + (D - 1) * PITCH;
  // the maps with layered levels (Robert 2026-11-30: the Mire first; 2026-12-02: every map). ?rooms=off for testers
  const LAYERED = ["mire", "reaches", "abyss", "spires", "mines", "throne", "jade", "shallows"];
  const q = typeof location !== "undefined" ? location.search : "";
  const force = /[?&]rooms=all/.test(q) ? "all" : /[?&]rooms=off/.test(q) ? "off" : null;

  // ---------------- the hand-made rooms ----------------
  // Upper rooms: p = planks [x, y offset from UP, width], s = stone [x, y offset, w, h], perch = loot spots [x, y offset].
  // A room without gaps can sit over a blocked main floor (the knight on its own never has to jump a gap there).
  const UPPER = {
    roofs:  { gaps: true, p: [[0, 0, 360], [450, 0, 330], [860, 0, 340]] },                 // rooftops with gaps to leap
    broken: { gaps: true, p: [[0, 0, 420], [560, 60, 120], [780, 0, 420]] },                // a fallen span, one step down
    bridge: { p: [[0, 0, 1200]], s: [[420, -80, 100, 80]] },                                 // a long bridge, rubble on it
    roost:  { p: [[0, 0, 1200], [250, -105, 200], [800, -105, 200]], perch: [[350, -105], [900, -105]], archers: true }, // archers' perches
    tower:  { p: [[0, 0, 380], [820, 0, 380]], s: [[380, 0, 440, 160]] },                    // a ruined tower top
    nest:   { p: [[0, 0, 1200], [450, -105, 300], [520, -210, 160]], perch: [[600, -210]] }, // a high nest, loot on top
  };
  const UP_KEYS = Object.keys(UPPER);
  const NO_GAPS = UP_KEYS.filter((k) => !UPPER[k].gaps);
  /* Each map's level 9 maze has its own shape (Robert 2026-12-02: "a unique layout for each maze"): n warrens of k columns
     side by side; vert > 1 winds up and down more, < 1 runs in long galleries; loops = side links (more ways round),
     ends = dead ends per warren, len = how much of the grid its true path fills. */
  const MAZES = {
    mire:    { name: "Sunken Warrens",   n: 4, k: 4, vert: 1,   loops: 0.45, ends: [4, 5], len: [0.5, 0.75] },  // the first: twisty, loopy
    reaches: { name: "Wind Shafts",      n: 5, k: 3, vert: 2.2, loops: 0.25, ends: [3, 4], len: [0.5, 0.75] },  // deep drops and climbs
    abyss:   { name: "Abyssal Coils",    n: 3, k: 6, vert: 1.3, loops: 0.15, ends: [6, 8], len: [0.6, 0.85] },  // few, very long, many blind ends
    spires:  { name: "Rift Halls",       n: 4, k: 4, vert: 0.7, loops: 0.7,  ends: [2, 3], len: [0.45, 0.7] },  // wide halls, ways round everywhere
    mines:   { name: "Mine Galleries",   n: 6, k: 3, vert: 0.45, loops: 0.35, ends: [4, 5], len: [0.5, 0.7] },  // long level galleries, short drops
    throne:  { name: "Throne Catacombs", n: 4, k: 4, vert: 1,   loops: 0.1,  ends: [7, 9], len: [0.55, 0.8] },  // a true labyrinth: one way, many blind
    jade:    { name: "Crystal Veins",    n: 3, k: 5, vert: 1.7, loops: 0.5,  ends: [5, 6], len: [0.55, 0.8] },  // veins that twist through the deep
  };
  const SHAFT = 220; // a shaft's width; its ledges are 90 wide on alternate sides, 105 apart (a jump is ~120)
  const STAIR = 370; // three planks rising 105 each, 120 apart

  const R = DS.Rooms = { UP, MAIN, CEIL, LOW, RW, SHAFT, D, PITCH, CW, BOTTOM };
  R.MAZES = MAZES; R.maze = (theme) => MAZES[theme] || MAZES.mire;
  R.mazeCols = (theme) => { const m = R.maze(theme); return m.n * m.k; };
  R.on = (theme) => force === "all" || (force !== "off" && LAYERED.includes(theme));
  // which floor a height belongs to: 0 upper, 1 main (shaft tops count), 2 lower
  R.tierOf = (y) => (y < 600 ? 0 : y <= CEIL + 5 ? 1 : 2);
  R.floorY = [UP, MAIN, LOW];

  // ---------------- sections ----------------
  // plan(gen) lines up the next section's columns on gen.queue (each with its x), with its caves, wells and route.
  function pick(r, list) { return list[r() * list.length | 0]; }
  R.plan = function (gen, lay) {
    const r = gen.r, x = gen.x, first = gen.i === 0;
    let kind;
    if (gen.maze) kind = first || gen.last === "maze" ? "plain" : "maze"; // level 9: the maze, a breather between
    else if (first) kind = "plain";
    else if (gen.played && !gen.hadLow && gen.i >= 3) kind = r() < 0.5 ? "lower" : "fork"; // every played level has
    else if (gen.played && !gen.hadUp && gen.i >= 4) kind = "upper";                       // both an up and a down
    else {
      const w = [["plain", 0.14], ["upper", 0.25], ["lower", 0.25], ["fork", 0.18], ["nook", 0.18]];
      let roll = r() * w.reduce((s, a) => s + a[1], 0);
      kind = w.find((a) => (roll -= a[1]) < 0)[0];
      if (kind === gen.last && kind !== "plain") kind = gen.last === "upper" ? "lower" : "upper"; // no two alike in a row
    }
    gen.last = kind;
    const cols = [];
    const col = (j, extra) => Object.assign({ x0: x + j * RW, i: gen.i + j }, extra);
    if (kind === "plain") cols.push(col(0, {}));
    else if (kind === "nook") cols.push(col(0, { nook: r() < 0.5 ? "attic" : "cellar" }));
    else if (kind === "maze") {
      // Level 9 (Robert 2026-12-02: "completely underground ... plenty of mist wells making direction difficult ... heavy
      // in traps ... larger than any other map"): its map's warrens (MAZES) joined side by side underground, down a shaft
      // in the first (rubble on the surface just past it) and up a shaft at the far end of the last. Twistier than the
      // caves: more dead ends and loops; no other ways up.
      let row = null;
      const S = R.maze(gen.theme);
      for (let m = 0; m < S.n; m++) {
        const k = S.k, W = k * 3, x0 = x + m * k * RW, last = m === S.n - 1;
        const out = last ? null : 1 + (r() * (D - 1) | 0);
        const g = R.warren(r, W, D, 0, W - 1, { inRow: row == null ? undefined : row, outRow: out == null ? undefined : out, noTops: true,
          ends: S.ends[0] + (r() * (S.ends[1] - S.ends[0] + 1) | 0), loops: S.loops, minL: S.len[0], maxL: S.len[1], vert: S.vert });
        const span = R.describe({ x0, W, g, entry: 0, exit: W - 1 });
        span.maze = true; lay.caves.push(span);
        for (let j = 0; j < k; j++) cols.push(Object.assign({ x0: x0 + j * RW, i: gen.i + m * k + j }, { go: 2, kind, span, lowStart: j === 0, lowEnd: j === k - 1, blocked: m === 0 && j === 0 }));
        row = out;
      }
    }
    else {
      const k = kind === "fork" ? 3 : kind === "lower" ? 3 + (r() < 0.4 ? 1 : 0) : 2 + (r() < 0.4 ? 1 : 0);
      const up = kind === "upper" || kind === "fork", low = kind === "lower" || kind === "fork";
      // the route the knight takes on its own: a fork must go up or down; a loop half the time
      const go = kind === "fork" ? (r() < 0.5 ? 0 : 2) : r() < 0.55 ? (up ? 0 : 2) : 1;
      let span = null;
      if (low) { // the warren under the section's columns (cells 3 to a column)
        const W = k * 3;
        // its ways in and out, clear of a fork's stairs and rubble (cell 2 in, cell 6 out; side ways only at 3 and 5)
        const entry = up ? 2 : r() * 2 | 0, exit = up ? 6 : W - 1 - (r() * 2 | 0);
        const g = R.warren(r, W, D, entry, exit, { tops: up ? (cl) => cl === 3 || cl === 5 : () => true });
        span = R.describe({ x0: x, W, g, entry, exit });
        lay.caves.push(span);
      }
      for (let j = 0; j < k; j++) {
        const c = col(j, { go, kind });
        if (up) { c.up = kind === "fork" || (j === 1 && k === 3 && r() < 0.5) ? pick(r, NO_GAPS) : pick(r, UP_KEYS); c.upStart = j === 0; c.upEnd = j === k - 1; }
        if (low) { c.span = span; c.lowStart = j === 0; c.lowEnd = j === k - 1; }
        if (kind === "fork" && j === 1) c.blocked = true;
        cols.push(c);
      }
      if (up) gen.hadUp = true;
      if (low) gen.hadLow = true;
    }
    gen.queue.push(...cols);
    gen.x += cols.length * RW; gen.i += cols.length;
  };

  // ---------------- the warrens (Robert's sketch 2026-12-01) ----------------
  // a shaft at hx from the floor above (top) down to the floor below: a trapdoor over the hole, ledges zig-zagging
  // down one side and the other every 105, so it can be climbed back up
  function shaft(plats, lay, hx, top, bottom, w) {
    plats.push({ x: hx, y: top, w: SHAFT, trap: true });
    for (let k = 1, y = bottom - 105; y > top + 60; k++, y -= 105) plats.push({ x: k % 2 ? hx : hx + 130, y, w: 90 });
    lay.conns.push({ kind: "shaft", x0: hx, x1: hx + SHAFT, cx: hx + SHAFT / 2, y0: top, y1: bottom, w });
  }
  // cave props along a stretch of tunnel (Robert's art, src/world.js): stalactites and roots from its roof, fungus,
  // bones and stalagmites on its floor, kept off the shafts. Their own seed from the place, so the layout's dice don't change.
  function decorate(lay, xa, xb, ceilY, floorY, above, below) {
    let h = ((xa * 2654435761) ^ (floorY * 40503)) >>> 0; const d = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
    const free = (x, pad, holes) => x > xa + pad && x < xb - pad && !holes.some(([a, b]) => x > a - pad && x < b + pad);
    for (let x = xa + 40 + d() * 120; x < xb; x += 110 + d() * 200) if (free(x, 30, above)) lay.deco.push({ x, y: ceilY, hang: true, k: d() * 3 | 0 });
    for (let x = xa + 60 + d() * 160; x < xb; x += 170 + d() * 240) if (free(x, 50, below)) lay.deco.push({ x, y: floorY, hang: false, k: d() * 5 | 0 });
  }
  // The layout: a winding path through a W x D grid from the entrance (row 0, column entry) to the exit (row 0, column
  // exit), found by a randomised search that likes turns and U-turns and must reach the bottom row; then dead ends off it
  // and the odd break-through between neighbouring tunnels; tops = the columns with a shaft up to the surface.
  // Cells are numbered row * W + col; links are "a:b" with a < b.
  R.warren = function (r, W, Dn, entry, exit, opts) {
    const id = (row, col) => row * W + col, rowOf = (k) => (k / W) | 0, colOf = (k) => k % W;
    // (a maze's warrens join side by side: opts.inRow / outRow = a way in from the left / out to the right on that row,
    // instead of a shaft from / to the surface)
    const o = opts || {}, k0 = id(o.inRow == null ? 0 : o.inRow, entry), kE = id(o.outRow == null ? 0 : o.outRow, exit);
    const minL = Math.round(W * Dn * (o.minL || 0.42)), maxL = Math.round(W * Dn * (o.maxL || 0.68));
    let best = null;
    for (let attempt = 0; attempt < 12 && !best; attempt++) {
      let budget = 30000;
      const seen = new Set([k0]), path = [k0];
      const dfs = (k, dir, deepest) => {
        if (--budget < 0) return false;
        const row = rowOf(k), col = colOf(k);
        if (k === kE && path.length > 1) return path.length >= minL && deepest >= Dn - 1;
        if (path.length >= maxL) return false;
        const opt = [], h = dir === "l" || dir === "r";
        const add = (nr, nc, w, dd) => { if (w > 0 && nr >= 0 && nr < Dn && nc >= 0 && nc < W && !seen.has(id(nr, nc))) opt.push({ k: id(nr, nc), w: w * (0.2 + r()), d: dd }); };
        add(row, col + 1, dir === "r" ? 1.2 : h ? 0 : 1.6, "r");
        add(row, col - 1, dir === "l" ? 1.2 : h ? 0 : 1.6, "l");
        const v = o.vert || 1; // (a map's maze can wind up and down more or less)
        add(row + 1, col, row < Dn - 1 ? (h ? 1.3 : 0.6) * v : 0, "d");
        add(row - 1, col, (h ? 1 : 0.4) * v, "u");
        opt.sort((a, b) => b.w - a.w);
        for (const o of opt) {
          seen.add(o.k); path.push(o.k);
          if (dfs(o.k, o.d, Math.max(deepest, rowOf(o.k)))) return true;
          seen.delete(o.k); path.pop();
        }
        return false;
      };
      if (dfs(k0, "d", rowOf(k0))) best = path.slice();
    }
    if (!best) { // (never seen, but just in case) a plain U: down, along the bottom, up
      best = [k0];
      for (let row = rowOf(k0) + 1; row < Dn; row++) best.push(id(row, entry));
      for (let col = entry; col !== exit;) { col += Math.sign(exit - col); best.push(id(Dn - 1, col)); }
      for (let row = Dn - 2; row >= rowOf(kE); row--) best.push(id(row, exit));
    }
    const cells = new Set(best), links = new Set();
    const link = (a, b) => links.add(a < b ? a + ":" + b : b + ":" + a);
    for (let i = 1; i < best.length; i++) link(best[i - 1], best[i]);
    const ends = [], nB = o.ends || 1 + (r() < 0.6 ? 1 : 0) + (W > 9 && r() < 0.5 ? 1 : 0);
    for (let t = 0; t < nB * 6 && ends.length < nB; t++) {
      let k = best[1 + (r() * (best.length - 2) | 0)], made = 0;
      const len = 1 + (r() * 3 | 0), dir = r() < 0.5 ? 1 : -1;
      for (let s = 0; s < len; s++) {
        const row = rowOf(k), col = colOf(k);
        const tries = [[row, col + dir], [row, col - dir], [row + 1, col]].filter(([a, b]) => a >= 0 && a < Dn && b >= 0 && b < W && !cells.has(id(a, b)));
        if (!tries.length) break;
        const [a, b] = s === 0 || r() < 0.75 ? tries[0] : tries[tries.length - 1];
        const n = id(a, b); cells.add(n); link(k, n); k = n; made++;
      }
      if (made) ends.push(k);
    }
    for (const k of cells) {
      const row = rowOf(k), col = colOf(k);
      if (col + 1 < W && cells.has(id(row, col + 1)) && r() < (o.loops || 0.3)) link(k, id(row, col + 1));
      if (row + 1 < Dn && cells.has(id(row + 1, col)) && r() < (o.loops || 0.3) * 0.4) link(k, id(row + 1, col));
    }
    const tops = [];
    if (o.inRow == null) tops.push(entry);
    if (o.outRow == null) tops.push(exit);
    if (!o.noTops) for (const k of best) { const col = colOf(k); if (rowOf(k) === 0 && tops.every((t) => Math.abs(t - col) > 2) && (!o.tops || o.tops(col)) && r() < 0.35) tops.push(col); }
    return { W, D: Dn, path: best, cells: [...cells], links: [...links], ends, tops, inRow: o.inRow, outRow: o.outRow };
  };
  // where everything in a warren sits in the world, and which way leads out from each cell (for the knight on its own)
  R.describe = function ({ x0, W, g, entry, exit }) {
    const cells = new Set(g.cells), links = new Set(g.links), id = (row, col) => row * W + col;
    const CX = (col) => x0 + col * CW, hx = (col) => CX(col) + 90;
    const linked = (a, b) => links.has(a < b ? a + ":" + b : b + ":" + a);
    const near = (k) => { // the linked neighbours
      const row = (k / W) | 0, col = k % W, out = [];
      for (const [a, b] of [[row, col - 1], [row, col + 1], [row - 1, col], [row + 1, col]]) if (a >= 0 && a < D && b >= 0 && b < W && linked(k, id(a, b))) out.push(id(a, b));
      return out;
    };
    const exitCell = id(g.outRow == null ? 0 : g.outRow, exit);
    const dist = new Map([[exitCell, 0]]), q = [exitCell]; // steps to the exit from each cell
    while (q.length) { const k = q.shift(); for (const n of near(k)) if (!dist.has(n)) { dist.set(n, dist.get(k) + 1); q.push(n); } }
    const at = (k, side) => ({ x: CX(k % W) + (side ? 330 : 70), y: LOW + ((k / W) | 0) * PITCH }); // a floor spot off the shaft
    const deepest = g.path.reduce((b, k, i) => ((k / W) | 0) > ((g.path[b] / W) | 0) || ((k / W) | 0) === ((g.path[b] / W) | 0) && Math.abs(i - g.path.length / 2) < Math.abs(b - g.path.length / 2) ? i : b, 0);
    const wk = g.path[deepest], well = at(wk, 1);
    let lo = wk, hi = wk; // the stretch of tunnel the well stands in (its keepers rise along it)
    while (lo % W > 0 && linked(lo, lo - 1)) lo--;
    while (hi % W < W - 1 && linked(hi, hi + 1)) hi++;
    return {
      x0, W, a: x0, b: CX(W), cells, links, path: g.path, ends: g.ends, dist, near, linked, at, wellIdx: deepest,
      tops: g.tops.map((col) => ({ col, x0: hx(col), x1: hx(col) + SHAFT })), inX: g.inRow == null ? hx(entry) : null, outX: g.outRow == null ? hx(exit) : null, exitCell,
      inRow: g.inRow, outRow: g.outRow,
      well: well.x, wy: well.y, wlo: CX(lo % W) + 30, whi: CX(hi % W + 1) - 30,
      run: (k) => { let a = k, b = k; while (a % W > 0 && linked(a, a - 1)) a--; while (b % W < W - 1 && linked(b, b + 1)) b++; return [CX(a % W) + 30, CX(b % W + 1) - 30]; }, pts: g.path.map((k, i) => at(k, i & 1)), cellAt: (x, y) => { // the cell at a point (or -1)
        const col = Math.floor((x - x0) / CW), row = Math.ceil((y - LOW - 5) / PITCH); // (a row's own floor, up to the floor above it)
        return col >= 0 && col < W && row >= 0 && row < D && cells.has(id(row, col)) ? id(row, col) : -1;
      },
    };
  };
  // dig a warren: the earth round its tunnels, its shafts, walls between tunnels that don't join, props, the map's cells,
  // spots for secrets and loot, and its ambushes (each springs when the knight comes near on its row)
  R.dig = function (sp, solids, plats, lay, pool, ci) {
    const { x0, W } = sp, id = (row, col) => row * W + col, CX = (col) => x0 + col * CW, xb = CX(W);
    const has = (row, col) => sp.cells.has(id(row, col)), ceil = (row) => CEIL + row * PITCH, floor = (row) => LOW + row * PITCH;
    const down = (row, col) => row < 0 ? sp.tops.some((t) => t.col === col) : has(row, col) && has(row + 1, col) && sp.linked(id(row, col), id(row + 1, col));
    const hole = (col) => [CX(col) + 90, CX(col) + 90 + SHAFT];
    for (let s = 0; s < D; s++) { // the earth over each row (the crust over row 0), holes where a shaft comes down
      const top = s ? floor(s - 1) : MAIN;
      let at = x0;
      for (let col = 0; col < W; col++) {
        if (!down(s - 1, col)) continue;
        const [a, b] = hole(col);
        if (a > at) solids.push({ x: at, y: top, w: a - at, h: ceil(s) - top, kind: "earth" });
        at = b; shaft(plats, lay, a, top, floor(s), sp);
      }
      if (at < xb) solids.push({ x: at, y: top, w: xb - at, h: ceil(s) - top, kind: "earth" });
    }
    for (let row = 0; row < D; row++) { // solid earth where no tunnel runs, a wall between tunnels that don't join
      for (let col = 0; col < W;) {
        if (has(row, col)) {
          if (col + 1 < W && has(row, col + 1) && !sp.linked(id(row, col), id(row, col + 1))) solids.push({ x: CX(col + 1) - 20, y: ceil(row), w: 40, h: TUN, kind: "earth" });
          col++; continue;
        }
        let e = col; while (e < W && !has(row, e)) e++;
        solids.push({ x: CX(col), y: ceil(row), w: CX(e) - CX(col), h: TUN, kind: "earth" });
        col = e;
      }
    }
    for (let row = 0; row < D; row++) { // its two ends shut (but where a maze's next warren joins on)
      if (has(row, 0) && row !== sp.inRow) solids.push({ x: x0, y: ceil(row), w: 20, h: TUN, kind: "earth" });
      if (has(row, W - 1) && row !== sp.outRow) solids.push({ x: xb - 20, y: ceil(row), w: 20, h: TUN, kind: "earth" });
    }
    for (const k of sp.cells) { // the map's cells and the props
      const row = (k / W) | 0, col = k % W;
      lay.cells.push({ x0: CX(col), x1: CX(col) + CW, t: 2, fy: floor(row) });
      decorate(lay, CX(col) + (col && !sp.linked(k, k - 1) ? 20 : 0), CX(col + 1) - (col + 1 < W && !sp.linked(k, k + 1) ? 20 : 0), ceil(row), floor(row),
        down(row - 1, col) ? [hole(col)] : [], down(row, col) ? [hole(col)] : []);
    }
    // secrets at the dead ends; loot on a few cells along the way
    for (const k of sp.ends) lay.spots.push(Object.assign({ kind: "secret" }, sp.at(k, (k % W) > 0 && sp.linked(k, k - 1) ? 1 : 0)));
    for (let i = 4; i < sp.path.length - 2; i += 7) lay.spots.push(Object.assign({ kind: "ledge" }, sp.pts[i]));
    // ambushes along the path, lighter than up top (the well has its keepers)
    const encs = [];
    for (let i = 3; i < sp.path.length - 1; i += 5) {
      if (Math.abs(i - sp.wellIdx) <= 2) continue;
      const k = sp.path[i], row = (k / W) | 0, run = [k];
      for (const dir of [-1, 1]) for (let c = k, n = 0; n < 2; n++) { const nx = c + dir; if ((nx % W + W) % W !== (c % W) + dir || !sp.cells.has(nx) || !sp.linked(c, nx)) break; run.push(nx); c = nx; }
      const foes = pool(ci + Math.floor(i / 6), 2, -2), spot = sp.at(k, 0);
      encs.push({ x: spot.x, fy: floor(row), near: true, tier: 2, top: ceil(row) + 10, foes,
        at: foes.map((_, j) => sp.at(run[j % run.length], j & 1).x), cp: { x: spot.x, y: floor(row), any: true } });
    }
    return encs;
  };

  // ---------------- one column ----------------
  // Builds the column's ground, rooms, stairs and shafts into solids/plats and its ambushes, route and spots into lay.
  // pool(i, tier) gives the Drowned for an ambush (src/world.js).
  R.column = function (c, r, solids, plats, lay, pool) {
    const x0 = c.x0, X = (lx) => x0 + lx, encs = [];
    // where the connectors sit (local x)
    const stairUp = c.upStart ? 150 : null, upFrom = c.upStart ? 510 : 0;
    const upTo = c.upEnd ? 700 : RW, stairDown = c.upEnd ? 700 : null;
    const reserved = []; // main-floor spans kept clear of stones and planks
    const keep = (a, b) => reserved.push([a, b]);
    const cellar = c.nook === "cellar", caveLo = 380, caveHi = 900;

    // the ground: solid earth down to the bottom; a warren's columns are dug by R.dig (with the section's first column)
    if (c.span) {
      if (c.lowStart) encs.push(...R.dig(c.span, solids, plats, lay, pool, c.i));
      for (const t of c.span.tops) if (t.x0 >= x0 && t.x0 < x0 + RW) keep(t.x0 - x0 - 60, t.x1 - x0 + 60);
    } else if (!cellar) solids.push({ x: x0, y: MAIN, w: RW, h: BOTTOM - MAIN, kind: "earth" });
    else { // a cellar: one cave under the crust, down a shaft at 500
      solids.push({ x: x0, y: MAIN, w: 500, h: CEIL - MAIN, kind: "earth" }, { x: X(500 + SHAFT), y: MAIN, w: RW - 500 - SHAFT, h: CEIL - MAIN, kind: "earth" });
      solids.push({ x: x0, y: CEIL, w: caveLo, h: TUN, kind: "earth", under: true }, { x: X(caveHi), y: CEIL, w: RW - caveHi, h: TUN, kind: "earth", under: true });
      solids.push({ x: x0, y: LOW, w: RW, h: BOTTOM - LOW, kind: "earth" });
      shaft(plats, lay, X(500), MAIN, LOW);
      keep(440, 500 + SHAFT + 60);
    }
    // stairs of planks up to the upper floor (and down from it at its far end)
    const stair = (sx, dir) => {
      const ys = dir > 0 ? [755, 650, 545] : [545, 650, 755];
      ys.forEach((y, k) => plats.push({ x: X(sx + k * 120), y, w: 130 }));
      lay.conns.push({ kind: "stair", x0: X(sx), x1: X(sx + STAIR) });
      keep(sx - 40, sx + STAIR + 40);
    };
    if (stairUp != null) stair(stairUp, 1);
    if (stairDown != null) stair(stairDown, -1);

    // the blocked main floor of a fork: a wall of rubble too high to jump (go over it or under it)
    if (c.blocked) { solids.push({ x: X(500), y: 560, w: 240, h: MAIN - 560, kind: "stone", rubble: 1 + (c.i & 1) }); keep(440, 760); } // (Robert's rubble piles)

    // the upper room, cut to fit between its stairs
    const upSpots = [], upFloor = [];
    if (c.up) {
      const P = UPPER[c.up];
      for (const [px, dy, pw] of P.p) {
        const a = Math.max(px, upFrom), b = Math.min(px + pw, upTo);
        if (b - a >= 60) { plats.push({ x: X(a), y: UP + dy, w: b - a }); if (dy === 0) upFloor.push([a, b]); }
      }
      for (const [sx, dy, sw, sh] of P.s || []) if (sx >= upFrom && sx + sw <= upTo) { solids.push({ x: X(sx), y: UP + dy, w: sw, h: sh, kind: "stone" }); if (dy === 0) upFloor.push([sx, sx + sw]); }
      for (const [px, dy] of P.perch || []) if (px > upFrom && px < upTo) upSpots.push({ x: X(px), y: UP + dy, high: true });
      for (const [a, b] of upFloor) if (b - a > 200) upSpots.push({ x: X((a + b) / 2), y: UP });
      lay.cells.push({ x0: X(upFrom), x1: X(upTo), t: 0 });
    }
    // the nook up top: a stair to a short dead-end plank with a secret on a perch above it
    if (c.nook === "attic") {
      stair(200, 1);
      plats.push({ x: X(560), y: UP, w: 360 }, { x: X(760), y: UP - 105, w: 140 });
      upFloor.push([560, 920]);
      lay.spots.push({ kind: "secret", x: X(830), y: UP - 105 });
      lay.cells.push({ x0: X(560), x1: X(920), t: 0, nook: true });
    }
    // the cellar's cave: a secret at its far end, props from its roof and on its floor
    if (cellar) {
      lay.spots.push({ kind: "secret", x: X(820), y: LOW }); lay.spots.push({ kind: "cellar", x: X(440), y: LOW });
      lay.cells.push({ x0: X(caveLo), x1: X(caveHi), t: 2, fy: LOW, nook: true });
      decorate(lay, X(caveLo), X(caveHi), CEIL, LOW, [[X(500), X(500 + SHAFT)]], []);
    }
    lay.cells.push({ x0, x1: x0 + RW, t: 1 });

    // the main floor's stones and planks (the old generator's four slots of 300, kept off the stairs and shafts)
    for (let k = 0; k < 4; k++) {
      const sx = k * 300 + 30, roll = r();
      if (reserved.some(([a, b]) => sx < b && sx + 300 > a)) continue;
      if (roll < 0.22) continue;
      if (roll < 0.42) { const sw = 120 + (r() * 3 | 0) * 40, sh = [60, 80, 80][r() * 3 | 0]; solids.push({ x: X(sx + 20), y: MAIN - sh, w: sw, h: sh, kind: "stone" }); }
      else if (roll < 0.52) solids.push({ x: X(sx), y: MAIN - 60, w: 100, h: 60, kind: "stone" }, { x: X(sx + 100), y: MAIN - 120, w: 120, h: 120, kind: "stone" });
      else if (roll < 0.78) { plats.push({ x: X(sx), y: r() < 0.5 ? 755 : 745, w: 200 + (r() * 3 | 0) * 20 }); if (r() < 0.5) plats.push({ x: X(sx + 40), y: 645, w: 180 }); }
      else { plats.push({ x: X(sx), y: 655, w: 220 }); if (r() < 0.6 && !c.up) plats.push({ x: X(sx + 20), y: 545, w: 200 }); } // (no plank up to an upper room: that's what its stairs are for)
    }

    // ambushes: the main floor always; the upper room harder; the cave lighter (its well has keepers)
    const mainFloor = c.blocked ? [[0, 440], [760, RW]] : [[0, RW]];
    const spotIn = (ranges, lo) => { // a spot on one of a floor's stretches
      const ok = ranges.filter(([a, b]) => b - a > 160);
      if (!ok.length) return null;
      const [a, b] = ok[r() * ok.length | 0];
      return X(Math.max(a + 60, lo || 0) + r() * Math.max(10, b - Math.max(a + 60, lo || 0) - 60));
    };
    const amb = (tier, n, ranges, top) => {
      const foes = pool(c.i, tier, n), at = [];
      for (let j = 0; j < foes.length; j++) at.push(spotIn(ranges, 300) || X(600));
      const cpx = spotIn(ranges.map(([a, b]) => [a, Math.min(b, a + 400)])) || X(100);
      encs.push({ x: X(Math.max(ranges[0][0], 0)), foes, at, tier, top, cp: { x: cpx, y: R.floorY[tier] } });
    };
    amb(1, null, mainFloor, UP + 20);
    if (c.up && upFloor.length && (c.upStart || r() < 0.5)) amb(0, -1, upFloor, UP - 260);

    // the route for the knight on its own, and spots for the mist and pickups
    const seg = (a, b, t) => lay.route.push(Object.assign({ x0: X(a), x1: X(b), t }, t === 2 ? { w: c.span } : null));
    const inX = c.span && c.span.inX != null ? c.span.inX - x0 : null, outX = c.span && c.span.outX != null ? c.span.outX - x0 : null;
    if (c.go === 0) { if (c.upStart) { seg(0, 100, 1); seg(100, RW, 0); } else if (c.upEnd) { seg(0, upTo, 0); seg(upTo, RW, 1); } else seg(0, RW, 0); }
    else if (c.go === 2) { if (c.lowStart && inX != null) { seg(0, inX, 1); seg(inX, RW, 2); } else if (c.lowEnd && outX != null) { seg(0, outX, 2); seg(outX, RW, 1); } else seg(0, RW, 2); }
    else seg(0, RW, 1);
    for (const s of upSpots) lay.spots.push(Object.assign({ kind: s.high ? "perch" : "upper" }, s));
    return encs;
  };
})(window.DS = window.DS || {});
