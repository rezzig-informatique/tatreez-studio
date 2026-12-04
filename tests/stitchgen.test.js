/* Stitch-generation tests: fill, satin, run, pull compensation, underlay. */
const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const M = EMB.model, G = EMB.geom, S = EMB.stitchgen, C = M.CMD;

const square = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

function stitchPts(p) { return p.stitches.filter((s) => s.cmd === C.STITCH); }

test("fill covers the shape with rows about `density` apart", () => {
  const p = M.pattern("f");
  const o = S.opts({ density: 0.5, fillAngle: 0, underlay: false, pullComp: 0 });
  S.emitFill(p, square(0, 0, 20), o);
  const pts = stitchPts(p);
  assert.ok(pts.length > 100, "enough stitches");
  // all stitches inside (or on) the square
  for (const s of pts) {
    assert.ok(s.x >= -0.01 && s.x <= 20.01 && s.y >= -0.01 && s.y <= 20.01, "inside bounds");
  }
  // row spacing: collect distinct y values of row interiors
  const ys = new Set(pts.map((s) => Math.round(s.y * 10) / 10));
  assert.ok(ys.size >= 35, "about 20mm / 0.5mm = 40 rows");
});

test("fill with pull compensation reaches beyond the original ring", () => {
  const p1 = M.pattern("a");
  S.emitFill(p1, square(0, 0, 20), S.opts({ underlay: false, pullComp: 0 }));
  const p2 = M.pattern("b");
  S.emitFill(p2, square(0, 0, 20), S.opts({ underlay: false, pullComp: 0.4 }));
  const b1 = M.bounds(p1), b2 = M.bounds(p2);
  assert.ok(b2[0] < b1[0] - 0.2 && b2[2] > b1[2] + 0.2, "compensated fill is wider");
});

test("underlay adds stitches before the fill", () => {
  const plain = M.pattern("p");
  S.emitFill(plain, square(0, 0, 20), S.opts({ underlay: false, pullComp: 0 }));
  const withU = M.pattern("u");
  S.emitFill(withU, square(0, 0, 20), S.opts({ underlay: true, pullComp: 0 }));
  assert.ok(M.countStitches(withU) > M.countStitches(plain));
});

test("satin zigzags between two rails with density spacing", () => {
  const p = M.pattern("s");
  const railA = [[0, 0], [10, 0]];
  const railB = [[0, 4], [10, 4]];
  S.emitSatin(p, railA, railB, S.opts({ density: 0.5, underlay: false, pullComp: 0 }));
  const pts = stitchPts(p);
  assert.ok(pts.length >= 40, "10mm / 0.5mm * 2 sides");
  // stitches touch both rails alternately
  let topCount = 0, botCount = 0;
  for (const s of pts) {
    if (Math.abs(s.y - 4) < 0.01) topCount++;
    if (Math.abs(s.y - 0) < 0.01) botCount++;
  }
  assert.ok(topCount > 10 && botCount > 10);
});

test("satin pull compensation widens the column", () => {
  const p = M.pattern("s");
  S.emitSatin(p, [[0, 0], [10, 0]], [[0, 4], [10, 4]], S.opts({ density: 1, underlay: false, pullComp: 0.3 }));
  const ys = stitchPts(p).map((s) => s.y);
  assert.ok(Math.min(...ys) < -0.29 && Math.max(...ys) > 4.29);
});

test("long satin stitches are split at satinMax", () => {
  const p = M.pattern("s");
  S.emitSatin(p, [[0, 0], [1, 0]], [[0, 30], [1, 30]], S.opts({ density: 2, underlay: false, pullComp: 0, satinMax: 10 }));
  const pts = stitchPts(p);
  for (let i = 1; i < pts.length; i++) {
    const d = G.dist([pts[i - 1].x, pts[i - 1].y], [pts[i].x, pts[i].y]);
    assert.ok(d <= 10 + 1e-9, "no stitch longer than satinMax");
  }
});

test("run resamples to stitch length", () => {
  const p = M.pattern("r");
  S.emitRun(p, [[0, 0], [9, 0]], S.opts({ stitchLength: 3 }));
  const pts = stitchPts(p);
  assert.equal(pts.length, 3); // entry at 0, stitches to 3, 6, 9
  assert.equal(pts[2].x, 9);
});

test("offsetRing grows a square roughly by d on each side", () => {
  const out = G.offsetRing(square(0, 0, 10), 1);
  const b = G.ringBounds(out);
  assert.ok(b[0] < -0.8 && b[2] > 10.8 && b[1] < -0.8 && b[3] > 10.8);
});
