const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const M = EMB.model, C = M.CMD, S = EMB.stitchgen, G = EMB.geom;

function twoSquares() {
  const p = M.pattern("t");
  M.addThread(p, 200, 30, 30, "Red");
  const s0 = p.stitches.length;
  S.emitFill(p, [[-20, -15], [-20, 15], [5, 15], [5, -15]], { density: 0.6, fillAngle: 0, underlay: false, pullComp: 0 });
  const s1 = p.stitches.length;
  S.emitFill(p, [[-5, -15], [-5, 15], [20, 15], [20, -15]], { density: 0.6, fillAngle: 90, underlay: false, pullComp: 0 });
  M.end(p);
  return { p, ranges: [{ start: s0, end: s1, ring: [[-20, -15], [-20, 15], [5, 15], [5, -15]] }, { start: s1, end: p.stitches.length, ring: [[-5, -15], [-5, 15], [20, 15], [20, -15]] }] };
}

test("lower stitches hidden under the top square are removed", () => {
  const { p, ranges } = twoSquares();
  const before = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  const removed = S.removeOverlaps(p, ranges, { overlapInset: 0.8, trimAt: 5 });
  const after = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  assert.ok(removed > 50, `removed ${removed}`);
  assert.strictEqual(before - after, removed);
});

test("no kept lower stitch sits inside the inset top ring, and gaps become jumps", () => {
  const { p, ranges } = twoSquares();
  S.removeOverlaps(p, ranges, { overlapInset: 0.8, trimAt: 5 });
  const topInset = G.offsetRing([[-5, -15], [-5, 15], [20, 15], [20, -15]], -0.8);
  // baseline: how many stitches does the top square alone put inside its inset ring?
  const topOnly = M.pattern("u");
  M.addThread(topOnly, 30, 30, 200, "Blue");
  S.emitFill(topOnly, [[-5, -15], [-5, 15], [20, 15], [20, -15]], { density: 0.6, fillAngle: 90, underlay: false, pullComp: 0 });
  M.end(topOnly);
  const inArea = (pp) => pp.stitches.filter((s) => s.cmd === C.STITCH && G.pointInRing([s.x, s.y], topInset)).length;
  const expected = inArea(topOnly);
  assert.strictEqual(inArea(p), expected, `lower-layer stitches leaked: got ${inArea(p)} want ${expected}`);
  let prev = null, maxLen = 0;
  for (const s of p.stitches) {
    if (s.cmd !== C.STITCH) { prev = null; continue; }
    if (prev) maxLen = Math.max(maxLen, Math.hypot(s.x - prev.x, s.y - prev.y));
    prev = s;
  }
  assert.ok(maxLen <= 7.6, `long stitch across a removed region: ${maxLen}`);
});

test("disjoint shapes remove nothing", () => {
  const p = M.pattern("t");
  M.addThread(p, 200, 30, 30, "Red");
  const s0 = p.stitches.length;
  S.emitFill(p, [[-40, -10], [-40, 10], [-20, 10], [-20, -10]], { density: 0.6, underlay: false, pullComp: 0 });
  const s1 = p.stitches.length;
  S.emitFill(p, [[20, -10], [20, 10], [40, 10], [40, -10]], { density: 0.6, underlay: false, pullComp: 0 });
  M.end(p);
  const removed = S.removeOverlaps(p, [
    { start: s0, end: s1, ring: [[-40, -10], [-40, 10], [-20, 10], [-20, -10]] },
    { start: s1, end: p.stitches.length, ring: [[20, -10], [20, 10], [40, 10], [40, -10]] },
  ], { overlapInset: 0.8, trimAt: 5 });
  assert.strictEqual(removed, 0);
});
