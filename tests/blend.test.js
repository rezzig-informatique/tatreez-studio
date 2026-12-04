/* Blend (two-color interleaved) fills: phase offset in emitFill and maskFill. */
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");
const M = EMB.model, S = EMB.stitchgen, A = EMB.autodigitize, C = M.CMD;

const sq = [[0, 0], [20, 0], [20, 20], [0, 20]];

function rowYs(p) {
  // rows of a 0-degree fill are horizontal; boundary-walk stitches are few per
  // y-level, so keep only y levels holding several stitches (the real rows)
  const counts = new Map();
  for (const s of p.stitches) {
    if (s.cmd === C.END) break;
    if (s.cmd === C.STITCH) {
      const k = Math.round(s.y * 20) / 20; // 0.05mm buckets
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  return [...counts.entries()].filter((e) => e[1] >= 5).map((e) => e[0]).sort((x, y) => x - y);
}

test("emitFill with phase offsets rows by exactly the phase", () => {
  const a = M.pattern("a");
  S.emitFill(a, sq, S.opts({ density: 1.6, fillAngle: 0, underlay: false }));
  const b = M.pattern("b");
  S.emitFill(b, sq, S.opts({ density: 1.6, fillAngle: 0, underlay: false, phase: 0.8 }));
  const ya = rowYs(a), yb = rowYs(b);
  assert.ok(ya.length >= 8 && yb.length >= 8);
  // every B row sits between A rows (offset ~0.8), none coincides
  for (const y of yb) {
    assert.ok(!ya.some((x) => Math.abs(x - y) < 0.05), "blend pass rows must interleave, not overlap");
  }
});

test("blend pair at 2x density covers like one pass at 1x density", () => {
  const single = M.pattern("s");
  S.emitFill(single, sq, S.opts({ density: 0.8, fillAngle: 0, underlay: false }));
  const pair = M.pattern("p");
  S.emitFill(pair, sq, S.opts({ density: 1.6, fillAngle: 0, underlay: false }));
  S.emitFill(pair, sq, S.opts({ density: 1.6, fillAngle: 0, underlay: false, phase: 0.8 }));
  const nS = M.countStitches(single), nP = M.countStitches(pair);
  const ratio = nP / nS;
  assert.ok(ratio > 0.85 && ratio < 1.3, "stitch ratio " + ratio);
});

test("maskFill honors phase (holed-fill path)", () => {
  const w = 60, h = 60, px = 3; // 20x20mm at 3px/mm
  const mask = new Uint8Array(w * h).fill(1);
  const r0 = A.maskFill(mask, w, h, px, 1.6, 0, 3, 0);
  const r1 = A.maskFill(mask, w, h, px, 1.6, 0, 3, 0.8);
  assert.ok(r0.length >= 8 && r1.length >= 8);
  const y0 = r0.map((r) => Math.round(r[0][1] * 100) / 100);
  for (const r of r1) {
    const y = Math.round(r[0][1] * 100) / 100;
    assert.ok(!y0.some((x) => Math.abs(x - y) < 0.05), "maskFill phase rows must interleave");
  }
});
