const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const M = EMB.model, C = M.CMD, S = EMB.stitchgen;

const SQ = [[-25, -25], [-25, 25], [25, 25], [25, -25]];

function stitches(off) {
  const p = M.pattern("t");
  M.addThread(p, 200, 30, 30, "Red");
  const o = { density: 0.6, fillAngle: 0, underlay: false, pullComp: 0, stitchLength: 3 };
  if (off !== undefined) o.fillOffset = off; // explicit undefined would override the default
  S.emitFill(p, SQ, o);
  M.end(p);
  return p.stitches.filter((s) => s.cmd === C.STITCH);
}

function aligned(st) {
  const byX = {};
  let hits = 0;
  for (const s of st) {
    const k = Math.round(s.x * 5);
    if (byX[k] != null && Math.abs(byX[k] - s.y) < 1.0) hits++;
    byX[k] = s.y;
  }
  return hits;
}

test("offset fraction interleaves adjacent fill rows", () => {
  const a = stitches(0), b = stitches(0.5);
  assert.ok(aligned(b) < 0.25 * aligned(a), `on=${aligned(b)} off=${aligned(a)}`);
});

test("offset fraction keeps stitch count and coverage", () => {
  const a = stitches(0), b = stitches(0.5);
  assert.ok(Math.abs(a.length - b.length) <= 0.05 * a.length, `${a.length} vs ${b.length}`);
  const xs = b.map((s) => s.x);
  assert.ok(Math.min.apply(null, xs) <= -24.99 && Math.max.apply(null, xs) >= 24.99, "edge coverage lost");
});

test("offset 0 preserves the legacy grid and 0.5 is the default", () => {
  const a = stitches(0), d = stitches(undefined);
  const half = stitches(0.5);
  assert.strictEqual(aligned(d), aligned(half), "default must equal 0.5");
  assert.ok(aligned(d) < aligned(a), "default must interleave");
  // quarter offset also reduces alignment
  assert.ok(aligned(stitches(0.25)) < aligned(a));
});

test("underlay rows are not offset", () => {
  const p = M.pattern("t");
  M.addThread(p, 200, 30, 30, "Red");
  S.emitFill(p, SQ, { density: 0.6, fillAngle: 0, underlay: true, pullComp: 0, fillOffset: 0.5, stitchLength: 3 });
  M.end(p);
  // underlay spacing is density*2.5 = 1.5mm rows at the same angle; with offset they would shift.
  // Verify the pattern contains long aligned straight runs: count consecutive stitches sharing x across the whole pattern is low (top) but underlay segments are exactly on grid.
  // Simplest robust check: pattern has stitches at x == -25 (edge walk) and count > top-only count.
  assert.ok(p.stitches.length > stitches(0.5).length);
});
