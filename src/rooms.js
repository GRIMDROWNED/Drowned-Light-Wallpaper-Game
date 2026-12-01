/* Layered levels (Robert 2026-11-30: "make the maps more dimensional ... more routes to choose from ... a feeling of
   exploration instead of just following a straight line"). He picked hand-made rooms joined at random.

   A layered level has three floors:
     upper (UP)  rooftops and ruins on planks: harder foes, more loot, reached by stairs of planks
     main (MAIN) the old floor: the quick way through, ambush after ambush
     lower (LOW) caves under the ground: the Hollow Mist, its wells and the relic caches, reached down shafts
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
  const UP = 440, MAIN = 860, CEIL = 1000, LOW = 1340, RW = 1200;
  // the maps with layered levels so far (Robert 2026-11-30: start with the Mire). ?rooms=all or ?rooms=off for testers
  const LAYERED = ["mire"];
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
  // Lower rooms (caves between CEIL and LOW): s = rock [x, y, w, h], p = ledges [x, y, w], perch = loot spots, flat =
  // room for a Mist Well and its keepers.
  const LOWER = {
    tunnel:  { s: [[300, 1290, 140, 50], [780, 1300, 160, 40]] },
    fangs:   { s: [[200, 1000, 120, 130], [640, 1000, 160, 110], [1000, 1000, 100, 140], [420, 1300, 120, 40]] },
    shelves: { s: [[100, 1250, 300, 90], [560, 1290, 120, 50], [700, 1240, 340, 100]] },
    ledges:  { p: [[300, 1235, 200], [650, 1150, 220], [950, 1235, 160]], perch: [[760, 1150]] },
    pillars: { s: [[350, 1000, 90, 180], [800, 1000, 90, 180], [560, 1300, 100, 40]] },
    hollow:  { s: [[60, 1310, 80, 30], [1060, 1310, 80, 30]], flat: true },
    roots:   { s: [[500, 1270, 200, 70]], roots: true },
  };
  const UP_KEYS = Object.keys(UPPER), LOW_KEYS = Object.keys(LOWER);
  const NO_GAPS = UP_KEYS.filter((k) => !UPPER[k].gaps);
  const SHAFT = 220; // a shaft's width; its ledges are 90 wide on alternate sides, 105 apart (a jump is ~120)
  const STAIR = 370; // three planks rising 105 each, 120 apart

  const R = DS.Rooms = { UP, MAIN, CEIL, LOW, RW, SHAFT };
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
    if (first) kind = "plain";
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
    else {
      const k = kind === "fork" ? 3 : 2 + (r() < 0.4 ? 1 : 0);
      const up = kind === "upper" || kind === "fork", low = kind === "lower" || kind === "fork";
      // the route the knight takes on its own: a fork must go up or down; a loop half the time
      const go = kind === "fork" ? (r() < 0.5 ? 0 : 2) : r() < 0.55 ? (up ? 0 : 2) : 1;
      let span = null;
      if (low) { // the cave: from the first shaft's left side to the last shaft's right side; its well in the middle
        const a = x + (up ? 720 : 250), b = x + (k - 1) * RW + (up ? 250 : 730) + SHAFT;
        span = { a, b, well: Math.round((a + b) / 2) };
        lay.caves.push(span);
      }
      for (let j = 0; j < k; j++) {
        const c = col(j, { go, kind });
        if (up) { c.up = kind === "fork" || (j === 1 && k === 3 && r() < 0.5) ? pick(r, NO_GAPS) : pick(r, UP_KEYS); c.upStart = j === 0; c.upEnd = j === k - 1; }
        if (low) {
          c.low = pick(r, LOW_KEYS); c.lowStart = j === 0; c.lowEnd = j === k - 1; c.span = span;
          if (span.well >= c.x0 && span.well < c.x0 + RW) c.low = "hollow"; // the well's room is open ground
        }
        if (kind === "fork" && j === 1) c.blocked = true;
        cols.push(c);
      }
      if (up) gen.hadUp = true;
      if (low) gen.hadLow = true;
    }
    gen.queue.push(...cols);
    gen.x += cols.length * RW; gen.i += cols.length;
  };

  // ---------------- one column ----------------
  // Builds the column's ground, rooms, stairs and shafts into solids/plats and its ambushes, route and spots into lay.
  // pool(i, tier) gives the Drowned for an ambush (src/world.js).
  R.column = function (c, r, solids, plats, lay, pool) {
    const x0 = c.x0, X = (lx) => x0 + lx, encs = [];
    // where the connectors sit (local x)
    const stairUp = c.upStart ? 150 : null, upFrom = c.upStart ? 510 : 0;
    const upTo = c.upEnd ? 700 : RW, stairDown = c.upEnd ? 700 : null;
    let shaftA = null, shaftB = null, caveLo = 0, caveHi = RW;
    if (c.low) {
      if (c.lowStart) { shaftA = c.up ? 720 : 250; caveLo = shaftA; }
      if (c.lowEnd) { shaftB = c.up ? 250 : 730; caveHi = shaftB + SHAFT; }
    }
    if (c.nook === "cellar") { shaftA = 500; caveLo = 380; caveHi = 900; }
    const holes = [shaftA, shaftB].filter((h) => h != null);
    const reserved = []; // main-floor spans kept clear of stones and planks
    const keep = (a, b) => reserved.push([a, b]);

    // the ground: solid earth down to the cave floor, or a crust over the cave with holes for its shafts
    const cave = c.low || c.nook === "cellar";
    if (!cave) solids.push({ x: x0, y: MAIN, w: RW, h: LOW - MAIN, kind: "earth" });
    else {
      let at = 0;
      for (const h of holes.slice().sort((a, b) => a - b)) { if (h > at) solids.push({ x: X(at), y: MAIN, w: h - at, h: CEIL - MAIN, kind: "earth" }); at = h + SHAFT; }
      if (at < RW) solids.push({ x: X(at), y: MAIN, w: RW - at, h: CEIL - MAIN, kind: "earth" });
      if (caveLo > 0) solids.push({ x: x0, y: CEIL, w: caveLo, h: LOW - CEIL, kind: "earth", under: true }); // (under the crust: no grass)
      if (caveHi < RW) solids.push({ x: X(caveHi), y: CEIL, w: RW - caveHi, h: LOW - CEIL, kind: "earth", under: true });
    }
    // shafts: a trapdoor over the hole, ledges zig-zagging down the sides
    for (const h of holes) {
      plats.push({ x: X(h), y: MAIN, w: SHAFT, trap: true });
      plats.push({ x: X(h), y: 1235, w: 90 }, { x: X(h + 130), y: 1130, w: 90 }, { x: X(h), y: 1025, w: 90 }, { x: X(h + 130), y: 920, w: 90 });
      lay.conns.push({ kind: "shaft", x0: X(h), x1: X(h + SHAFT), cx: X(h + SHAFT / 2) });
      keep(h - 60, h + SHAFT + 60);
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
    // the cave room, cut to fit between its shafts
    const lowSpots = [];
    if (cave) {
      const P = c.low ? LOWER[c.low] : {};
      const clear = (sx, sw) => sx >= caveLo && sx + sw <= caveHi && !holes.some((h) => sx < h + SHAFT + 60 && sx + sw > h - 60)
        && !(c.span && Math.abs(X(sx + sw / 2) - c.span.well) < sw / 2 + 140);
      for (const [sx, sy, sw, sh] of P.s || []) if (clear(sx, sw)) solids.push({ x: X(sx), y: sy, w: sw, h: sh, kind: "rock" });
      for (const [px, py, pw] of P.p || []) if (clear(px, pw)) plats.push({ x: X(px), y: py, w: pw });
      for (const [px, py] of P.perch || []) if (clear(px - 40, 80)) lowSpots.push({ x: X(px), y: py, high: true });
      if (c.nook === "cellar") { lay.spots.push({ kind: "secret", x: X(820), y: LOW }); lay.spots.push({ kind: "cellar", x: X(440), y: LOW }); }
      if (P.roots) lay.spots.push({ kind: "roots", x: X(500), y: CEIL });
      lay.cells.push({ x0: X(caveLo), x1: X(caveHi), t: 2, nook: c.nook === "cellar" });
      // cave props (Robert's art, src/world.js): stalactites and roots from the roof, fungus, bones and stalagmites on the
      // floor. Their own seed from the column's x, so they don't change the layout's dice.
      let h = (x0 * 2654435761) >>> 0; const d = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
      const free = (lx, pad) => lx > caveLo + pad && lx < caveHi - pad && !holes.some((o) => lx > o - pad && lx < o + SHAFT + pad)
        && !(c.span && Math.abs(X(lx) - c.span.well) < 170);
      for (let lx = caveLo + 60 + d() * 120; lx < caveHi; lx += 110 + d() * 200) if (free(lx, 40)) lay.deco.push({ x: X(lx), y: CEIL, hang: true, k: d() * 3 | 0 });
      for (let lx = caveLo + 100 + d() * 160; lx < caveHi; lx += 180 + d() * 260) if (free(lx, 60)) lay.deco.push({ x: X(lx), y: LOW, hang: false, k: d() * 5 | 0 });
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
    if (c.low && !(c.span && c.low === "hollow")) amb(2, -2, [[caveLo + (shaftA != null ? SHAFT + 40 : 0), caveHi - (shaftB != null ? SHAFT + 40 : 0)]], CEIL + 10);

    // the route for the knight on its own, and spots for the mist and pickups
    const seg = (a, b, t) => lay.route.push({ x0: X(a), x1: X(b), t });
    if (c.go === 0) { if (c.upStart) { seg(0, 100, 1); seg(100, RW, 0); } else if (c.upEnd) { seg(0, upTo, 0); seg(upTo, RW, 1); } else seg(0, RW, 0); }
    else if (c.go === 2) { if (c.lowStart) { seg(0, shaftA, 1); seg(shaftA, RW, 2); } else if (c.lowEnd) { seg(0, shaftB, 2); seg(shaftB, RW, 1); } else seg(0, RW, 2); }
    else seg(0, RW, 1);
    for (const s of upSpots) lay.spots.push(Object.assign({ kind: s.high ? "perch" : "upper" }, s));
    for (const s of lowSpots) lay.spots.push(Object.assign({ kind: "ledge" }, s));
    return encs;
  };
})(window.DS = window.DS || {});
