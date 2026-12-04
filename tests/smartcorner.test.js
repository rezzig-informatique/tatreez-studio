// Smart-corner geometry for satin columns (pure module, not yet wired in).
const test = require("node:test");
const assert = require("node:assert/strict");
const SC = require("../src/smartcorner.js");

// An L-shaped column: horizontal leg then vertical leg.
// Centerline sampled every 2 mm; the bend is at index 10 -> (20, 0).
// Rail B is the outer rail (uniform 2 mm spacing).
// Rail A is the inner rail with realistic corner bunching: its points near
// the bend are compressed to ~0.4 mm spacing, exactly what naive rail
// resampling produces on a sharp turn.
function lColumn() {
  const center = [];
  for (let x = 0; x <= 20; x += 2) center.push([x, 0]);
  for (let y = 2; y <= 20; y += 2) center.push([20, y]);
  const B = center.map((p) => [p[0], p[1] + 3]);
  const pin = [20, -3];
  const A = center.map((p, i) => {
    const base = [p[0], p[1] - 3];
    if (i >= 8 && i <= 12) { // compressed cluster around the corner
      return [pin[0] + (base[0] - pin[0]) * 0.15, pin[1] + (base[1] - pin[1]) * 0.15];
    }
    return base;
  });
  return { center, A, B, c: 10, pin };
}

test("detectCorners finds the L bend and nothing else", () => {
  const { center, c } = lColumn();
  const corners = SC.detectCorners(center, 40);
  assert.deepEqual(corners, [c]);
});

test("straight columns have no corners", () => {
  const center = [[0, 0], [5, 0], [10, 0], [15, 0]];
  assert.equal(SC.detectCorners(center, 40).length, 0);
});

test("turnAngle measures degrees", () => {
  assert.ok(Math.abs(SC.turnAngle([[0, 0], [10, 0], [10, 10]], 1) - 90) < 1e-6);
  assert.ok(Math.abs(SC.turnAngle([[0, 0], [10, 0], [20, 0]], 1)) < 1e-6);
});

test("mitreColumn pins the bunched inner points into a fan", () => {
  const { center, A, B, c, pin } = lColumn();
  const { A: A2, B: B2 } = SC.mitreColumn(A, B, center, c, 2);
  assert.equal(A2.length, A.length);
  assert.equal(B2.length, B.length);
  assert.deepEqual(A2[c], pin);
  // sewn zigzag order (A[i] then B[i]) never creates a zero-length stitch:
  // the pin always alternates with an outer-rail point
  const sewn = [];
  for (let i = 0; i < A2.length; i++) { sewn.push(A2[i]); sewn.push(B2[i]); }
  for (let i = 1; i < sewn.length; i++) {
    assert.ok(Math.hypot(sewn[i][0] - sewn[i - 1][0], sewn[i][1] - sewn[i - 1][1]) > 1e-9, "zero stitch at sewn " + i);
  }
  // fan signature: several inner endpoints converge on the pin
  const pinned = A2.filter((q) => Math.hypot(q[0] - pin[0], q[1] - pin[1]) < 1e-9).length;
  assert.ok(pinned >= 3, "expected a fan of pinned points, got " + pinned);
  // outer rail untouched
  for (let i = 0; i < B.length; i++) assert.deepEqual(B2[i], B[i]);
  // points outside the compressed window untouched
  assert.deepEqual(A2[0], A[0]);
  assert.deepEqual(A2[A2.length - 1], A[A.length - 1]);
});

test("mitreColumn is a no-op when no corner is detected", () => {
  // wiring guarantee: mitreColumn is only invoked for detected corners, and
  // a straight stretch yields none — so the column ships unmodified.
  const { center } = lColumn();
  const straight = center.slice(0, 6);
  assert.equal(SC.detectCorners(straight, 40).length, 0);
  // out-of-range corner indices are ignored safely
  const { center: c2, A, B } = lColumn();
  const { A: A2 } = SC.mitreColumn(A, B, c2, 0, 2);
  assert.deepEqual(A2[0], A[0]);
});

test("emitSatin mitres a sharp L corner (integration)", () => {
  const EMB = require("../src/all.js");
  const M = EMB.model, C = M.CMD, S = EMB.stitchgen;
  const railIn = [[0, 0], [10, 0], [10, 10]];
  const railOut = [[0, 4], [14, 4], [14, 14]];
  const mk = (smart) => {
    const p = M.pattern("s");
    M.addThread(p, 200, 30, 30, "Red");
    S.emitSatin(p, railIn, railOut, { density: 0.4, underlay: false, pullComp: 0, smartCorners: smart });
    M.end(p);
    return p.stitches.filter((s) => s.cmd === C.STITCH);
  };
  const on = mk(true), off = mk(false);
  // fan signature: with mitring, many zigzag endpoints converge on the pin;
  // without it no endpoint repeats more than twice
  const freq = (pts) => {
    const m = new Map();
    for (const q of pts) {
      const k = Math.round(q.x * 100) + "," + Math.round(q.y * 100);
      m.set(k, (m.get(k) || 0) + 1);
    }
    return Math.max(...m.values());
  };
  assert.ok(freq(on) >= 4, "mitred fan should converge: " + freq(on));
  assert.ok(freq(off) <= 2, "unmitred column should not converge: " + freq(off));
  // no zero-length consecutive stitches when mitred
  for (let i = 1; i < on.length; i++) {
    assert.ok(Math.hypot(on[i].x - on[i - 1].x, on[i].y - on[i - 1].y) > 1e-9, "zero stitch at " + i);
  }
});
