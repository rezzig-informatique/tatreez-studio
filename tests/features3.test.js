/* Features v3: motif library, cross-stitch fill, applique sequence. */
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");
const M = EMB.model, S = EMB.stitchgen, C = M.CMD;

const sq = [[0, 0], [20, 0], [20, 20], [0, 20]];

test("scallop motif generates humps inside the row span", () => {
  const o = S.opts({ density: 0.5, motif: "scallop" });
  const pts = S.motifPoints([0, 0], [30, 0], o, 0);
  assert.ok(pts.length > 8);
  for (const pt of pts) {
    assert.ok(pt[0] >= -1e-6 && pt[0] <= 30 + 1e-6);
    assert.ok(Math.abs(pt[1]) <= 1.3);
  }
});

test("diamond motif alternates phase by row", () => {
  const o = S.opts({ density: 0.5, motif: "diamond" });
  const even = S.motifPoints([0, 0], [30, 0], o, 0);
  const odd = S.motifPoints([0, 0], [30, 0], o, 1);
  assert.equal(even.length, odd.length);
  assert.ok(Math.abs(even[1][1] + odd[1][1]) < 1e-9, "first interior point flips sign");
});

test("fill with scallop motif emits stitches within ring bounds", () => {
  const p = M.pattern("t");
  M.addThread(p, 1, 2, 3, "a");
  S.emitFill(p, sq, S.opts({ motif: "scallop", density: 0.5, underlay: false }));
  assert.ok(M.countStitches(p) > 100);
  const b = M.bounds(p);
  assert.ok(b[0] >= -2 && b[2] <= 22 && b[1] >= -2 && b[3] <= 22);
});

test("cross-stitch fill covers the square with X cells", () => {
  const p = M.pattern("t");
  M.addThread(p, 1, 2, 3, "a");
  S.emitCross(p, sq, S.opts({ cell: 2.2, underlay: false, pullComp: 0 }));
  // ~9 cells per side -> ~81 cells -> >= 81*3 stitch points
  assert.ok(M.countStitches(p) >= 200, "got " + M.countStitches(p));
  const b = M.bounds(p);
  assert.ok(b[0] >= -0.01 && b[1] >= -0.01 && b[2] <= 20.01 && b[3] <= 20.01);
});

test("cross-stitch cell size scales coverage", () => {
  const p1 = M.pattern("a"), p2 = M.pattern("b");
  M.addThread(p1, 1, 2, 3, "a"); M.addThread(p2, 1, 2, 3, "a");
  S.emitCross(p1, sq, S.opts({ cell: 4 }));
  S.emitCross(p2, sq, S.opts({ cell: 1.5 }));
  assert.ok(M.countStitches(p2) > M.countStitches(p1) * 2);
});

test("cross-stitch rows connect with jumps, not long stitches", () => {
  const p = M.pattern("t");
  M.addThread(p, 1, 2, 3, "a");
  S.emitCross(p, sq, S.opts({ cell: 2.2 }));
  let prev = [0, 0];
  for (const s of p.stitches) {
    if (s.cmd === C.STITCH) {
      const d = Math.hypot(s.x - prev[0], s.y - prev[1]);
      assert.ok(d <= 2.2 * 1.5 + 1e-9, "stitch too long: " + d);
      prev = [s.x, s.y];
    } else if (s.cmd === C.JUMP || s.cmd === C.TRIM) prev = [s.x, s.y];
  }
  // and the whole composite (fill+satin+cross+applique) round-trips exactly in DST
  const p2 = M.pattern("t2");
  M.addThread(p2, 200, 30, 30, "a");
  S.emitFill(p2, sq, S.opts({ underlay: false }));
  M.colorChange(p2); M.addThread(p2, 30, 200, 30, "b");
  S.emitCross(p2, sq, S.opts({ cell: 2.2 }));
  M.colorChange(p2); M.addThread(p2, 30, 30, 200, "c");
  S.emitApplique(p2, sq, S.opts({}));
  M.end(p2);
  const q2 = EMB.dst.read(EMB.dst.write(p2));
  assert.equal(M.countStitches(q2), M.countStitches(p2));
});

test("applique emits placement, stop, tackdown, stop, cover", () => {
  const p = M.pattern("t");
  M.addThread(p, 1, 2, 3, "a");
  S.emitApplique(p, sq, S.opts({ appliqueWidth: 2.5, underlay: false }));
  const stops = p.stitches.filter((s) => s.cmd === C.STOP).length;
  assert.equal(stops, 2);
  assert.equal(p.stitches.filter((s) => s.cmd === C.COLOR_CHANGE).length, 0);
  assert.ok(M.countStitches(p) > 40);
  // cover satin stays near the ring band (within 2mm of the square edge area)
  const b = M.bounds(p);
  assert.ok(b[0] >= -2 && b[2] <= 22 && b[1] >= -2 && b[3] <= 22);
});

test("PES round-trips exactly when the design marks the first graphics byte", () => {
  // regression: writer must emit the two-byte 0xFF 0x00 end marker; a single
  // 0xFF followed by non-zero graphics bits used to misalign the reader.
  const p = M.pattern("t");
  M.addThread(p, 10, 20, 30, "a");
  // wide dense fill forces pixels into the first bytes of the preview graphics
  const sq2 = [[-40, -40], [40, -40], [40, 40], [-40, 40]];
  S.emitFill(p, sq2, S.opts({ density: 0.5, underlay: false }));
  M.end(p);
  for (const [w, r] of [[EMB.pec.writePes, EMB.pec.read], [EMB.pec.writePes6, EMB.pec.read], [EMB.pec.write, EMB.pec.read]]) {
    const q = r(w(p));
    assert.equal(M.countStitches(q), M.countStitches(p));
  }
});

test("applique round-trips through DST with its stops", () => {
  const p = M.pattern("t");
  M.addThread(p, 200, 30, 30, "red");
  M.addThread(p, 30, 200, 30, "green");
  M.addThread(p, 30, 30, 200, "blue");
  S.emitApplique(p, sq, S.opts({}));
  M.end(p);
  const q = EMB.dst.read(EMB.dst.write(p));
  assert.equal(M.countStitches(q), M.countStitches(p));
  const stops = q.stitches.filter((s) => s.cmd === C.COLOR_CHANGE).length;
  assert.equal(stops, 2);
});
