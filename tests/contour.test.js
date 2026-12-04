// Contour fills: nested rings following the outline inward.
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");

const M = EMB.model, G = EMB.geom, S = EMB.stitchgen, C = M.CMD;
const square = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

test("contour fill stays inside the shape and terminates", () => {
  const p = M.pattern("t");
  S.emitFill(p, square(0, 0, 20), { density: 1.0, fillStyle: "contour", underlay: false, pullComp: 0 });
  const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
  assert.ok(pts.length > 40, "stitches " + pts.length);
  assert.ok(pts.length < 5000, "must terminate: " + pts.length);
  for (const q of pts) {
    assert.ok(q.x > -1.2 && q.x < 21.2 && q.y > -1.2 && q.y < 21.2, "outside: " + q.x + "," + q.y);
  }
});

test("contour rings nest: each loop is smaller than the previous", () => {
  const p = M.pattern("t");
  S.emitFill(p, square(0, 0, 20), { density: 1.0, fillStyle: "contour", underlay: false, pullComp: 0, trimAt: 0.2 });
  // split stitches into loops at travel boundaries (JUMP/TRIM commands)
  const loops = [[]];
  for (const s of p.stitches) {
    if (s.cmd === C.STITCH) loops[loops.length - 1].push([s.x, s.y]);
    else if (s.cmd === C.JUMP || s.cmd === C.TRIM) loops.push([]);
  }
  const sizes = loops.filter((l) => l.length > 3).map((l) => {
    const b = G.ringBounds(l);
    return (b[2] - b[0]) * (b[3] - b[1]);
  });
  assert.ok(sizes.length >= 5, "loops " + sizes.length);
  for (let i = 1; i < sizes.length; i++) assert.ok(sizes[i] <= sizes[i - 1] + 1e-6, "loop " + i + " grew");
});

test("contour fill on a concave ring does not explode", () => {
  const p = M.pattern("t");
  const L = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]]; // L-shape
  S.emitFill(p, L, { density: 1.2, fillStyle: "contour", underlay: false, pullComp: 0 });
  const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
  assert.ok(pts.length > 10);
  assert.ok(pts.length < 20000);
  assert.ok(pts.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)));
});

test("tatami remains the default fill style", () => {
  const p = M.pattern("t");
  S.emitFill(p, square(0, 0, 20), { density: 1.0, underlay: false, pullComp: 0, fillAngle: 0 });
  const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
  // tatami rows are horizontal: many distinct y values near the top edge y=0
  assert.ok(pts.some((q) => Math.abs(q.y) < 0.6), "no row near top edge");
});

test("offsetRing outward grows the ring monotonically (echo basis)", () => {
  const sq = square(0, 0, 10);
  let prev = Math.abs(G.polygonArea(sq));
  for (let i = 1; i <= 5; i++) {
    const off = G.offsetRing(sq, i * 2);
    const a = Math.abs(G.polygonArea(off));
    assert.ok(a > prev, "step " + i);
    prev = a;
  }
});
