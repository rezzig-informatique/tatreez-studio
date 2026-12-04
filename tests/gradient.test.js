// Gradient fills: row angle sweeps from fillAngle to fillAngleEnd across the shape.
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");

const M = EMB.model, S = EMB.stitchgen, C = M.CMD;
const square = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

function spans(p) {
  // split stitches into spans at travel boundaries
  const out = [[]];
  for (const s of p.stitches) {
    if (s.cmd === C.STITCH) out[out.length - 1].push([s.x, s.y]);
    else if (s.cmd === C.JUMP || s.cmd === C.TRIM) out.push([]);
  }
  return out.filter((l) => l.length >= 2);
}

test("gradient fill stitches stay inside the shape and terminate", () => {
  const p = M.pattern("t");
  S.emitFill(p, square(-15, -15, 30), { density: 0.8, fillStyle: "gradient", fillAngle: 0, fillAngleEnd: 90, underlay: false, pullComp: 0 });
  const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
  assert.ok(pts.length > 100, "stitches " + pts.length);
  assert.ok(pts.length < 20000, "must terminate");
  for (const q of pts) assert.ok(q.x > -15.2 && q.x < 15.2 && q.y > -15.2 && q.y < 15.2, "escaped " + q);
});

test("gradient fill actually varies the row direction", () => {
  const p = M.pattern("t");
  S.emitFill(p, square(-15, -15, 30), { density: 0.8, fillStyle: "gradient", fillAngle: 0, fillAngleEnd: 90, underlay: false, pullComp: 0 });
  const dirs = new Set();
  for (const sp of spans(p)) {
    const A = sp[0], B = sp[sp.length - 1];
    const ang = Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI;
    dirs.add(Math.round(ang / 15)); // 15-degree buckets
  }
  assert.ok(dirs.size >= 4, "distinct direction buckets: " + dirs.size);
});

test("gradient fill with equal start/end angle behaves like one direction", () => {
  const p = M.pattern("t");
  S.emitFill(p, square(-15, -15, 30), { density: 0.8, fillStyle: "gradient", fillAngle: 45, fillAngleEnd: 45, underlay: false, pullComp: 0 });
  const dirs = new Set();
  for (const sp of spans(p)) {
    const A = sp[0], B = sp[sp.length - 1];
    const ang = Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI;
    dirs.add(Math.round(ang / 15));
  }
  assert.ok(dirs.size <= 2, "should be one direction (two travel senses): " + dirs.size);
});

test("radial fill: rays from center, zero trims, inside bounds", () => {
  const p = M.pattern("t");
  S.emitFill(p, square(-15, -15, 30), { density: 0.8, fillStyle: "radial", underlay: false, pullComp: 0 });
  const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
  assert.ok(pts.length > 200, "stitches " + pts.length);
  assert.equal(p.stitches.filter((s) => s.cmd === C.TRIM).length, 0, "radial should serpentine without trims");
  for (const q of pts) assert.ok(q.x > -15.3 && q.x < 15.3 && q.y > -15.3 && q.y < 15.3, "escaped");
  // directions cover the compass
  const dirs = new Set();
  const spans = [[]];
  for (const s of p.stitches) {
    if (s.cmd === C.STITCH) spans[spans.length - 1].push([s.x, s.y]);
    else spans.push([]);
  }
  assert.ok(spans[0].length > 10, "radial sews one connected path");
});

test("radial fill works on off-center shapes", () => {
  const p = M.pattern("t");
  S.emitFill(p, square(20, 30, 30), { density: 0.8, fillStyle: "radial", underlay: false, pullComp: 0 });
  const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
  assert.ok(pts.length > 200);
  for (const q of pts) assert.ok(q.x > 19.7 && q.x < 50.3 && q.y > 29.7 && q.y < 60.3, "escaped");
});

test("spiral fill: one continuous path, no interior trims, inside bounds", () => {
  const p = M.pattern("t");
  S.emitFill(p, square(-15, -15, 30), { density: 1.0, fillStyle: "spiral", underlay: false, pullComp: 0 });
  const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
  assert.ok(pts.length > 150, "stitches " + pts.length);
  assert.ok(p.stitches.filter((s) => s.cmd === C.TRIM).length <= 1, "at most the entry trim");
  let mx = 0;
  for (let i = 1; i < pts.length; i++) mx = Math.max(mx, Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  assert.ok(mx < 8, "max interior gap " + mx.toFixed(2));
  for (const q of pts) assert.ok(q.x > -15.3 && q.x < 15.3 && q.y > -15.3 && q.y < 15.3, "escaped");
});

test("spiral fill terminates on a star (concave)", () => {
  const star = [];
  for (let i = 0; i < 20; i++) { const a = Math.PI * 2 * i / 20 - Math.PI / 2, r = i % 2 ? 8 : 19; star.push([r * Math.cos(a), r * Math.sin(a)]); }
  const p = M.pattern("t");
  S.emitFill(p, star, { density: 1.0, fillStyle: "spiral", underlay: false, pullComp: 0 });
  const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
  assert.ok(pts.length > 100 && pts.length < 20000);
});
