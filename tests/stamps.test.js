// Stamp library: every shape produces a valid, finite, sizable ring.
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");

const G = EMB.geom, ST = EMB.stamps;

test("every stamp shape yields a valid ring inside its size", () => {
  for (const name of Object.keys(ST.SHAPES)) {
    const r = ST.ring(name, 40);
    assert.ok(r.length >= 6, name + " points " + r.length);
    assert.ok(r.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), name + " finite");
    const b = G.ringBounds(r);
    assert.ok(b[2] - b[0] <= 40.5 && b[3] - b[1] <= 40.5, name + " bounds");
    assert.ok(Math.abs(G.polygonArea(r)) > 20, name + " area");
  }
});

test("stamp rings stitch up as fills without escaping their bounds", () => {
  const M = EMB.model, S = EMB.stitchgen, C = M.CMD;
  for (const name of Object.keys(ST.SHAPES)) {
    const r = ST.ring(name, 30);
    const p = M.pattern("t");
    S.emitFill(p, r, { density: 0.8, underlay: false, pullComp: 0 });
    const pts = p.stitches.filter((s) => s.cmd === C.STITCH);
    assert.ok(pts.length > 50, name + " stitches " + pts.length);
    assert.ok(pts.every((q) => q.x > -16.5 && q.x < 16.5 && q.y > -16.5 && q.y < 16.5), name + " escaped");
  }
});

test("unknown shape throws", () => {
  assert.throws(() => ST.ring("nope", 30));
});
