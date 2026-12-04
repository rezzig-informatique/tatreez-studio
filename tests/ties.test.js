// Automatic tie-in/tie-off lock stitches.
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");
const M = EMB.model, C = M.CMD, S = EMB.stitchgen;

function twoBlockPattern() {
  const p = M.pattern("ties");
  M.addThread(p, 192, 57, 43, "Red");
  M.addThread(p, 47, 163, 107, "Green");
  S.emitRun(p, [[0, 0], [30, 0]], { stitchLength: 3 });
  M.colorChange(p);
  S.emitRun(p, [[0, 10], [30, 10]], { stitchLength: 3 });
  M.end(p);
  return p;
}

test("ties are added at every color-block boundary", () => {
  const p = twoBlockPattern();
  const base = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  S.applyTies(p, {});
  const tied = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  assert.equal(tied - base, 14); // 4-in + 3-off per block, 2 blocks
});

test("tie stitches are short and land on the segment endpoints", () => {
  const p = twoBlockPattern();
  S.applyTies(p, { tieLen: 0.6 });
  // first stitches of the pattern: the tie-in group, each move <= 0.6 + eps
  let prev = [0, 0];
  for (let k = 0; k < 4; k++) {
    const s = p.stitches[k];
    assert.equal(s.cmd, C.STITCH);
    const d = Math.hypot(s.x - prev[0], s.y - prev[1]);
    assert.ok(d <= 0.6001, "tie stitch too long: " + d);
    prev = [s.x, s.y];
  }
});

test("tieInOut:false leaves the pattern untouched", () => {
  const p = twoBlockPattern();
  const before = p.stitches.length;
  S.applyTies(p, { tieInOut: false });
  assert.equal(p.stitches.length, before);
});

test("jump-joined segments (thread not cut) get no interior ties", () => {
  const p = M.pattern("j");
  M.addThread(p, 0, 0, 0, "Black");
  S.emitRun(p, [[0, 0], [30, 0]], { stitchLength: 3 });
  M.jump(p, 33, 0); // 3 mm: below trimAt, no trim
  S.emitRun(p, [[33, 0], [63, 0]], { stitchLength: 3 });
  M.end(p);
  const base = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  S.applyTies(p, {});
  const tied = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  assert.equal(tied - base, 7); // one tie-in at start, one tie-off at end only
});

test("a trim between segments earns fresh ties", () => {
  const p = M.pattern("t");
  M.addThread(p, 0, 0, 0, "Black");
  S.emitRun(p, [[0, 0], [30, 0]], { stitchLength: 3 });
  M.trim(p);
  M.jump(p, 60, 0);
  S.emitRun(p, [[60, 0], [90, 0]], { stitchLength: 3 });
  M.end(p);
  const base = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  S.applyTies(p, {});
  const tied = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  assert.equal(tied - base, 14); // both segments treated as block boundaries
});

test("sequin tacking is not riddled with ties", () => {
  const p = M.pattern("seq");
  M.addThread(p, 231, 185, 28, "Gold");
  S.emitSequin(p, [[2, 0], [30, 0]], { sequinSize: 5, seqSpacing: 4, seqFix: "cross" });
  M.end(p);
  const base = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  S.applyTies(p, {});
  const tied = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  assert.equal(tied - base, 3); // a single tie-off before END, nothing between sequins
});
