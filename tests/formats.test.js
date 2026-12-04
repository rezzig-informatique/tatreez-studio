/* Round-trip tests: write a pattern, read it back, compare. */
const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const M = EMB.model, C = M.CMD;

function samplePattern() {
  const p = M.pattern("TestDesign");
  M.addThread(p, 237, 23, 31, "Red");
  M.addThread(p, 10, 85, 163, "Blue");
  // color 1: small triangle
  M.stitch(p, 0, 0);
  M.stitch(p, 10, 0);
  M.stitch(p, 10, 10);
  M.stitch(p, 0, 0);
  M.colorChange(p);
  // color 2: second triangle offset, with a jump and a trim
  M.trim(p);
  M.jump(p, 30, 30);
  M.stitch(p, 40, 30);
  M.stitch(p, 40, 40);
  M.stitch(p, 30, 30);
  M.end(p);
  return p;
}

function normalize(p) {
  // STITCH points plus jump targets (consecutive jumps collapse to their
  // final point, so format-specific jump splitting and trim dances compare
  // equal), quantized to 0.1 mm.
  const out = [];
  let jumpTarget = null;
  for (const s of p.stitches) {
    if (s.cmd === C.JUMP || s.cmd === C.TRIM) {
      if (s.cmd === C.JUMP) jumpTarget = [Math.round(s.x * 10), Math.round(s.y * 10)];
      continue;
    }
    if (jumpTarget) { out.push([jumpTarget[0], jumpTarget[1], C.JUMP]); jumpTarget = null; }
    if (s.cmd === C.STITCH) out.push([Math.round(s.x * 10), Math.round(s.y * 10), C.STITCH]);
  }
  return out;
}

test("DST write -> read round-trips stitches, jumps and colors", () => {
  const p = samplePattern();
  const bytes = EMB.dst.write(p);
  assert.equal(bytes.length % 3, 512 % 3); // 512 header + 3-byte records
  const q = EMB.dst.read(bytes);
  assert.equal(M.countStitches(q), M.countStitches(p));
  assert.equal(M.countColorChanges(q), M.countColorChanges(p));
  assert.deepEqual(normalize(q), normalize(p));
});

test("DST header carries stitch count and extents", () => {
  const p = samplePattern();
  const head = Buffer.from(EMB.dst.write(p).slice(0, 512)).toString("latin1");
  assert.match(head, /LA:TestDesign/);
  assert.match(head, /ST:\s+7/);
  assert.match(head, /CO:\s+1/);
});

test("EXP write -> read round-trips", () => {
  const p = samplePattern();
  const q = EMB.exp.read(EMB.exp.write(p));
  assert.equal(M.countStitches(q), M.countStitches(p));
  assert.deepEqual(normalize(q), normalize(p));
});

test("JEF write -> read round-trips with hoop and palette", () => {
  const p = samplePattern();
  const bytes = EMB.jef.write(p);
  const q = EMB.jef.read(bytes);
  assert.equal(M.countStitches(q), M.countStitches(p));
  assert.equal(q.threads.length, 2);
  // nearest JEF color to (237,23,31) should be a red
  assert.ok(q.threads[0].r > 150 && q.threads[0].g < 120, "first thread is red-ish");
  assert.deepEqual(normalize(q), normalize(p));
});

test("PEC write -> read round-trips", () => {
  const p = samplePattern();
  const q = EMB.pec.read(EMB.pec.write(p));
  assert.equal(M.countStitches(q), M.countStitches(p));
  assert.deepEqual(normalize(q), normalize(p));
});

test("PES v1 (embedded PEC) write -> read round-trips", () => {
  const p = samplePattern();
  const bytes = EMB.pec.writePes(p);
  const sig = Buffer.from(bytes.slice(0, 8)).toString("latin1");
  assert.equal(sig, "#PES0001");
  const q = EMB.pec.read(bytes);
  assert.equal(M.countStitches(q), M.countStitches(p));
  assert.deepEqual(normalize(q), normalize(p));
});

test("long moves are split within the format limit (DST 12.1 mm)", () => {
  const p = M.pattern("LongJump");
  M.addThread(p, 0, 0, 0, "Black");
  M.stitch(p, 0, 0);
  M.jump(p, 50, 0); // 500 units, must be chained
  M.stitch(p, 60, 0);
  M.end(p);
  const q = EMB.dst.read(EMB.dst.write(p));
  assert.deepEqual(normalize(q), normalize(p));
  // every encoded delta within 12.1mm
  let prev = null;
  for (const s of q.stitches) {
    if (s.cmd === C.STITCH || s.cmd === C.JUMP) {
      if (prev) {
        assert.ok(Math.abs(s.x - prev[0]) <= 12.1 + 1e-9, "dx within limit");
        assert.ok(Math.abs(s.y - prev[1]) <= 12.1 + 1e-9, "dy within limit");
      }
      prev = [s.x, s.y];
    } else if (s.cmd === C.TRIM || s.cmd === C.COLOR_CHANGE) {
      // position unchanged
    }
  }
});
