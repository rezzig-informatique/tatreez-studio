// Outline run styles: single, backstitch, triple (bean).
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");

const M = EMB.model, S = EMB.stitchgen, C = M.CMD;

function count(pts, o) {
  const p = M.pattern("t");
  S.emitRun(p, pts, o);
  return p.stitches.filter((s) => s.cmd === C.STITCH).length;
}

const LINE = [[0, 0], [30, 0]]; // 30mm line, 3mm stitch length -> 10 stitches single

test("runStyle single is the default straight run", () => {
  const n = count(LINE, { stitchLength: 3 });
  assert.ok(n >= 10 && n <= 12, "single stitches " + n);
});

test("runStyle triple sews roughly 3x the stitches", () => {
  const one = count(LINE, { stitchLength: 3 });
  const three = count(LINE, { stitchLength: 3, runStyle: "triple" });
  assert.ok(three / one > 2.4 && three / one < 3.2, "ratio " + (three / one).toFixed(2));
});

test("runStyle back sews more than single but much less than triple", () => {
  const one = count(LINE, { stitchLength: 3 });
  const back = count(LINE, { stitchLength: 3, runStyle: "back" });
  assert.ok(back > one, "back " + back + " vs single " + one);
  assert.ok(back < one * 2.2, "back not too heavy: " + back);
});

test("runStyle styles end at the end of the path", () => {
  for (const style of ["single", "back", "triple"]) {
    const p = M.pattern("t");
    S.emitRun(p, LINE, { stitchLength: 3, runStyle: style });
    const last = p.stitches.filter((s) => s.cmd === C.STITCH).pop();
    assert.equal(last.x, 30, style);
    assert.equal(last.y, 0, style);
  }
});

test("motif run sews a decorative pattern along the path", () => {
  const plain = count(LINE, { stitchLength: 3 });
  const wave = count(LINE, { stitchLength: 3, motif: "wave" });
  assert.ok(wave > plain * 2, "wave " + wave + " vs plain " + plain);
  // ends at the path end
  const p = M.pattern("t");
  S.emitRun(p, LINE, { stitchLength: 3, motif: "wave" });
  const last = p.stitches.filter((s) => s.cmd === C.STITCH).pop();
  assert.equal(last.x, 30);
  assert.equal(last.y, 0);
});

test("motif run amplitude stays within the path band", () => {
  const p = M.pattern("t");
  S.emitRun(p, LINE, { stitchLength: 3, motif: "wave" });
  const ys = p.stitches.filter((s) => s.cmd === C.STITCH).map((s) => Math.abs(s.y));
  assert.ok(Math.max(...ys) <= 1.3, "max |y| " + Math.max(...ys).toFixed(2));
});

test("motif run ignores zero-length segments", () => {
  const p = M.pattern("t");
  S.emitRun(p, [[0, 0], [0, 0], [30, 0]], { stitchLength: 3, motif: "wave" });
  const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
  assert.ok(pts.length > 10);
  assert.ok(pts.every((s) => Number.isFinite(s.x) && Number.isFinite(s.y)));
});
