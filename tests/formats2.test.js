/* Round-trip tests for VP3, XXX and PES v6. */
const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const M = EMB.model, C = M.CMD;

function samplePattern() {
  const p = M.pattern("Round2");
  M.addThread(p, 237, 23, 31, "Red");
  M.addThread(p, 10, 85, 163, "Blue");
  M.stitch(p, 0, 0);
  M.stitch(p, 10, 0);
  M.stitch(p, 10, 10);
  M.stitch(p, 0, 0);
  M.colorChange(p);
  M.trim(p);
  M.jump(p, 30, 30);
  M.stitch(p, 40, 30);
  M.stitch(p, 40, 40);
  M.stitch(p, 30, 30);
  M.end(p);
  return p;
}

function stitchPts(p) {
  return p.stitches.filter((s) => s.cmd === C.STITCH).map((s) => [Math.round(s.x * 10), Math.round(s.y * 10)]);
}

test("VP3 write -> read round-trips stitches and colors", () => {
  const p = samplePattern();
  const bytes = EMB.vp3.write(p);
  const magic = Buffer.from(bytes.slice(0, 5)).toString("latin1");
  assert.equal(magic, "%vsm%");
  const q = EMB.vp3.read(bytes);
  assert.equal(M.countStitches(q), M.countStitches(p));
  assert.equal(q.threads.length, 2);
  assert.deepEqual(stitchPts(q), stitchPts(p));
});

test("XXX write -> read round-trips stitches, jumps and colors", () => {
  const p = samplePattern();
  const bytes = EMB.xxx.write(p);
  const q = EMB.xxx.read(bytes);
  assert.equal(M.countStitches(q), M.countStitches(p));
  assert.equal(q.threads.length, 2);
  assert.deepEqual(stitchPts(q), stitchPts(p));
});

test("PES v6 write -> read verifies through the embedded PEC block", () => {
  const p = samplePattern();
  const bytes = EMB.pec.writePes6(p);
  const sig = Buffer.from(bytes.slice(0, 8)).toString("latin1");
  assert.equal(sig, "#PES0060");
  // carries the CEmbOne / CSewSeg sections for software
  const asText = Buffer.from(bytes).toString("latin1");
  assert.ok(asText.includes("CEmbOne"));
  assert.ok(asText.includes("CSewSeg"));
  const q = EMB.pec.read(bytes);
  assert.equal(M.countStitches(q), M.countStitches(p));
  assert.deepEqual(stitchPts(q), stitchPts(p));
});

test("VP3 handles long stitches via the 16-bit form", () => {
  const p = M.pattern("Long");
  M.addThread(p, 0, 0, 0, "Black");
  M.stitch(p, 0, 0);
  M.stitch(p, 20, 0); // 200 units > 127
  M.end(p);
  const q = EMB.vp3.read(EMB.vp3.write(p));
  assert.deepEqual(stitchPts(q), stitchPts(p));
});
