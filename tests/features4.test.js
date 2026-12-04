/* Features v4: design health analysis, hoop list, chevron/rope motifs. */
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");
const M = EMB.model, S = EMB.stitchgen, C = M.CMD;

test("analyzePattern counts stitches, jumps, trims, changes on a real pattern", () => {
  const o = S.opts({ density: 0.45 });
  const m = M.pattern("t");
  S.emitFill(m, [[0, 0], [30, 0], [30, 30], [0, 30]], o);
  M.trim(m); M.jump(m, 60, 60);
  S.emitRun(m, [[60, 60], [70, 60], [70, 70]], o);
  M.colorChange(m);
  S.emitOutline(m, [[80, 80], [95, 80], [95, 95], [80, 95]], o);
  const a = S.analyzePattern(m, 600);
  assert.equal(a.stitches, M.countStitches(m));
  assert.ok(a.jumps >= 1, "jumps recorded");
  assert.ok(a.trims >= 1, "trims recorded");
  assert.equal(a.changes, 1);
  assert.ok(a.maxLen > 0 && a.avgLen > 0 && a.minLen >= 0);
  assert.ok(a.minLen <= a.avgLen && a.avgLen <= a.maxLen);
  assert.ok(a.seconds > 0);
});

test("analyzePattern empty pattern is safe", () => {
  const m = M.pattern("t");
  const a = S.analyzePattern(m, 600);
  assert.equal(a.stitches, 0);
  assert.equal(a.maxLen, 0);
  assert.equal(a.avgLen, 0);
});

test("analyzePattern time estimate scales with speed and penalties", () => {
  const o = S.opts({ density: 0.4 });
  const m = M.pattern("t");
  S.emitFill(m, [[0, 0], [40, 0], [40, 40], [0, 40]], o);
  const slow = S.analyzePattern(m, 300), fast = S.analyzePattern(m, 1200);
  assert.ok(slow.seconds > fast.seconds);
  const m2 = M.pattern("t2");
  S.emitFill(m2, [[0, 0], [40, 0], [40, 40], [0, 40]], o);
  M.trim(m2); M.colorChange(m2);
  const withOps = S.analyzePattern(m2, 600), plain = S.analyzePattern(m, 600);
  assert.ok(withOps.seconds > plain.seconds);
});

test("HOOPS list has 4 sizes with positive dimensions", () => {
  assert.equal(S.HOOPS.length, 4);
  for (const h of S.HOOPS) {
    assert.ok(h.w > 0 && h.h > 0 && h.name.length > 0);
  }
});

test("chevron motif produces alternating peaks within row span", () => {
  const o = S.opts({ density: 0.5, motif: "chevron" });
  const pts = S.motifPoints([0, 0], [40, 0], o, 0);
  assert.ok(pts.length > 6);
  for (const pt of pts) {
    assert.ok(pt[0] >= -1e-6 && pt[0] <= 40 + 1e-6);
    assert.ok(Math.abs(pt[1]) <= 1.35);
  }
  // alternating sign on y offsets of interior points
  const ys = pts.slice(1, -1).map((p) => p[1]).filter((y) => Math.abs(y) > 0.1);
  assert.ok(ys.length >= 4);
  for (let i = 1; i < ys.length; i++) assert.ok(ys[i] * ys[i - 1] < 0, "peaks must alternate");
});

test("rope motif stays bounded and has many points (smooth wave)", () => {
  const o = S.opts({ density: 0.5, motif: "rope" });
  const pts = S.motifPoints([0, 0], [40, 0], o, 0);
  assert.ok(pts.length > 20);
  for (const pt of pts) assert.ok(Math.abs(pt[1]) <= 1.45);
});

test("chevron/rope motifs work inside a fill (end-to-end)", () => {
  for (const motif of ["chevron", "rope"]) {
    const o = S.opts({ density: 0.5, motif });
    const m = M.pattern("t");
    S.emitFill(m, [[0, 0], [25, 0], [25, 25], [0, 25]], o);
    assert.ok(M.countStitches(m) > 50, motif + " fill should generate stitches");
    const b = M.bounds(m);
    assert.ok(b[0] >= -2 && b[1] >= -2 && b[2] <= 27 && b[3] <= 27, motif + " stays near shape");
  }
});
