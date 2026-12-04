const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const M = EMB.model, C = M.CMD, S = EMB.stitchgen;

function fillPattern(ring, extra) {
  const p = M.pattern("t");
  M.addThread(p, 200, 30, 30, "Red");
  S.emitFill(p, ring, Object.assign({ density: 0.5, fillAngle: 90, underlay: false, pullComp: 0 }, extra));
  M.end(p);
  return p;
}

function countWhere(p, fn) {
  let n = 0;
  for (const s of p.stitches) if (s.cmd === C.STITCH && fn(s)) n++;
  return n;
}

const WEDGE = [[-30, -15], [-30, 15], [30, 0]];   // triangle, vertical rows (fillAngle 90), tip at x=30
const WIDE  = [[-30, -15], [-30, 15], [30, 15], [30, -15]];  // 60x30 rectangle, no narrow rows

test("narrow tip gets fewer penetrations with short stitching on", () => {
  const on = fillPattern(WEDGE, { shortStitching: true });
  const off = fillPattern(WEDGE, { shortStitching: false });
  const tipOn = countWhere(on, (s) => s.x > 18);
  const tipOff = countWhere(off, (s) => s.x > 18);
  assert.ok(tipOn < tipOff, `tip on=${tipOn} off=${tipOff}`);
  assert.ok(tipOn >= 0.25 * tipOff, `tip emptied too far: on=${tipOn} off=${tipOff}`);
});

test("wide rows are unchanged by short stitching", () => {
  const on = fillPattern(WIDE, { shortStitching: true });
  const off = fillPattern(WIDE, { shortStitching: false });
  assert.strictEqual(countWhere(on, () => true), countWhere(off, () => true));
});

test("short stitching defaults on and underlay is unaffected", () => {
  const def = fillPattern(WEDGE, {}); // default: on
  const expl = fillPattern(WEDGE, { shortStitching: true });
  assert.strictEqual(countWhere(def, () => true), countWhere(expl, () => true));
  const uOn = fillPattern(WEDGE, { underlay: true, shortStitching: true });
  const uOff = fillPattern(WEDGE, { underlay: true, shortStitching: false });
  // same row set: difference comes only from the top layer tip
  assert.ok(countWhere(uOn, () => true) < countWhere(uOff, () => true));
});

test("no stitch exceeds 2.5x the nominal length after short stitching", () => {
  const p = fillPattern(WEDGE, { shortStitching: true, stitchLength: 3 });
  let prev = null, maxLen = 0;
  for (const s of p.stitches) {
    if (s.cmd !== C.STITCH) { prev = null; continue; }
    if (prev) maxLen = Math.max(maxLen, Math.hypot(s.x - prev.x, s.y - prev.y));
    prev = s;
  }
  assert.ok(maxLen <= 7.5 + 1e-6, `max stitch ${maxLen}`);
});
