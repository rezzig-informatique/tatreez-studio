// Sequin mode: generation, DST encoding, round trip, contingency formats.
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");
const M = EMB.model, C = M.CMD, S = EMB.stitchgen;

function seqPattern(opts) {
  const p = M.pattern("seq");
  M.addThread(p, 231, 185, 28, "Gold");
  S.emitSequin(p, [[0, 0], [30, 0]], Object.assign({ sequinSize: 5, seqSpacing: 6, seqFix: "cross" }, opts || {}));
  M.end(p);
  return p;
}

test("sequin run drops sequins at spacing along the path", () => {
  const p = seqPattern();
  const ejects = p.stitches.filter((s) => s.cmd === C.SEQ_EJECT);
  assert.equal(ejects.length, 6); // 0,6,12,18,24,30
  const modes = p.stitches.filter((s) => s.cmd === C.SEQ_MODE).length;
  assert.equal(modes, ejects.length * 2); // on/off per sequin
  // cross tacking: 6 stitches per sequin
  const st = p.stitches.filter((s) => s.cmd === C.STITCH).length;
  assert.equal(st, 6 * 6);
});

test("seqFix none leaves no tacking stitches", () => {
  const p = seqPattern({ seqFix: "none" });
  assert.equal(p.stitches.filter((s) => s.cmd === C.STITCH).length, 0);
  assert.ok(p.stitches.filter((s) => s.cmd === C.SEQ_EJECT).length > 0);
});

test("DST writes sequin mode records and ejects as jumps", () => {
  const p = seqPattern();
  const dst = EMB.dst.write(p);
  let modeRecords = 0;
  for (let i = 512; i + 2 < dst.length; i += 3) {
    if (dst[i] === 0 && dst[i + 1] === 0 && dst[i + 2] === 0x43) modeRecords++;
  }
  assert.equal(modeRecords, 12); // 6 sequins x on/off
});

test("DST round trip preserves ejects and mode pairs", () => {
  const p = seqPattern();
  const back = EMB.dst.read(EMB.dst.write(p));
  const e1 = p.stitches.filter((s) => s.cmd === C.SEQ_EJECT).length;
  const e2 = back.stitches.filter((s) => s.cmd === C.SEQ_EJECT).length;
  assert.equal(e2, e1);
  const m2 = back.stitches.filter((s) => s.cmd === C.SEQ_MODE).length;
  assert.equal(m2, e1 * 2);
});

test("plain designs are unaffected by sequin support", () => {
  const p = M.pattern("plain");
  M.addThread(p, 0, 0, 0, "Black");
  S.emitRun(p, [[0, 0], [20, 0]], { stitchLength: 3 });
  M.end(p);
  const back = EMB.dst.read(EMB.dst.write(p));
  assert.equal(back.stitches.filter((s) => s.cmd === C.SEQ_EJECT).length, 0);
  assert.equal(back.stitches.filter((s) => s.cmd === C.SEQ_MODE).length, 0);
  assert.ok(back.stitches.filter((s) => s.cmd === C.STITCH).length >= 6);
});

test("contingency formats export sequin patterns without throwing", () => {
  const p = seqPattern();
  const writers = { exp: EMB.exp.write, jef: EMB.jef.write, pec: EMB.pec.write, pes: EMB.pec.writePes, pes6: EMB.pec.writePes6, xxx: EMB.xxx.write, vp3: EMB.vp3.write };
  for (const f of Object.keys(writers)) {
    const out = writers[f](p);
    assert.ok(out.length > 100, f);
  }
});

test("analyzePattern counts sequins", () => {
  const p = seqPattern();
  const a = S.analyzePattern(p, 600);
  assert.equal(a.sequins, 6);
});
