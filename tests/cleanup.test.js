// Short-stitch cleanup for imported patterns.
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");
const M = EMB.model, C = M.CMD, S = EMB.stitchgen;

test("stitches shorter than the limit are dropped, commands preserved", () => {
  const p = M.pattern("t");
  M.addThread(p, 0, 0, 0, "Black");
  M.stitch(p, 0, 0);
  M.stitch(p, 0.1, 0);   // 0.1 mm: dropped
  M.stitch(p, 0.15, 0);  // 0.05 mm from last kept: dropped
  M.stitch(p, 3, 0);     // kept
  M.jump(p, 10, 0);
  M.stitch(p, 10.1, 0);  // 0.1 mm after jump: dropped
  M.stitch(p, 14, 0);    // kept
  M.trim(p);
  M.end(p);
  const removed = S.removeShortStitches(p, 0.4);
  assert.equal(removed, 3);
  const st = p.stitches;
  assert.equal(st.filter((s) => s.cmd === C.STITCH).length, 3);
  assert.ok(st.some((s) => s.cmd === C.JUMP));
  assert.ok(st.some((s) => s.cmd === C.TRIM));
  assert.ok(st.some((s) => s.cmd === C.END));
});

test("ties (0.6 mm) survive the default 0.4 mm cleanup", () => {
  const p = M.pattern("ties");
  M.addThread(p, 192, 57, 43, "Red");
  M.addThread(p, 47, 163, 107, "Green");
  S.emitRun(p, [[0, 0], [30, 0]], { stitchLength: 3 });
  M.colorChange(p);
  S.emitRun(p, [[0, 10], [30, 10]], { stitchLength: 3 });
  M.end(p);
  S.applyTies(p, {});
  const before = p.stitches.length;
  const removed = S.removeShortStitches(p, 0.4);
  assert.equal(removed, 0);
  assert.equal(p.stitches.length, before);
});

test("zero-length stitches are removed", () => {
  const p = M.pattern("z");
  M.addThread(p, 0, 0, 0, "Black");
  M.stitch(p, 5, 5);
  M.stitch(p, 5, 5);
  M.stitch(p, 9, 5);
  M.end(p);
  assert.equal(S.removeShortStitches(p, 0.4), 1);
});
