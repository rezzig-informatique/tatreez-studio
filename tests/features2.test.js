/* Auto-satin, holes, and motif fill tests. */
const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const M = EMB.model, G = EMB.geom, S = EMB.stitchgen, A = EMB.autodigitize, SA = EMB.satinauto, C = M.CMD;

test("auto-satin rungs cross a stroke-like ring within width limits", () => {
  // a 40x6 mm rounded-ish bar as a polygon
  const ring = [];
  for (let i = 0; i <= 20; i++) ring.push([-20 + i * 2, -3 + 0.3 * Math.sin(i)]);
  for (let i = 20; i >= 0; i--) ring.push([-20 + i * 2, 3 - 0.3 * Math.sin(i)]);
  const rungs = SA.buildRungs(ring, { spacing: 0.4, maxWidth: 10 });
  assert.ok(rungs.length > 50, "many rungs along the bar");
  for (const r of rungs) {
    assert.ok(r.width > 0.3 && r.width <= 10 + 1e-9, "rung width within limits");
  }
});

test("auto-satin emits zigzag stitches inside the ring bounds", () => {
  const ring = [];
  for (let i = 0; i <= 10; i++) ring.push([-20 + i * 4, -3]);
  for (let i = 10; i >= 0; i--) ring.push([-20 + i * 4, 3]);
  const p = M.pattern("s");
  const n = SA.emitAutoSatin(p, ring, { density: 0.5, underlay: false, pullComp: 0 });
  assert.ok(n > 100);
  const b = M.bounds(p);
  assert.ok(b[0] >= -20.01 && b[2] <= 20.01 && b[1] >= -3.01 && b[3] <= 3.01);
});

test("findHoles detects a donut hole", () => {
  const w = 30, h = 30;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - 15, y - 15);
    if (d < 12 && d > 5) mask[y * w + x] = 1;
  }
  const holes = A.findHoles(mask, w, h);
  assert.equal(holes.length, 1);
  let holeArea = 0;
  for (const v of holes[0]) holeArea += v;
  assert.ok(holeArea > 60 && holeArea < 100, "hole about pi*25 px");
});

test("analyze reports hole rings for a donut image", () => {
  const w = 60, h = 60;
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = 255; data[i * 4 + 1] = 255; data[i * 4 + 2] = 255; data[i * 4 + 3] = 255; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - 30, y - 30);
    if (d < 22 && d > 10) {
      const o = (y * w + x) * 4;
      data[o] = 200; data[o + 1] = 40; data[o + 2] = 40;
    }
  }
  const regions = A.analyze(data, w, h, 60, 1, true);
  assert.equal(regions.length, 1);
  assert.equal(regions[0].holes.length, 1);
  const hb = G.ringBounds(regions[0].holes[0]);
  assert.ok(Math.abs((hb[2] - hb[0]) - 20) < 4, "hole ring about 20 mm wide");
});

test("motif fill produces patterned rows with more stitches", () => {
  const square = [[0, 0], [20, 0], [20, 20], [0, 20]];
  const plain = M.pattern("p");
  S.emitFill(plain, square, S.opts({ underlay: false, pullComp: 0, motif: "none" }));
  const wave = M.pattern("w");
  S.emitFill(wave, square, S.opts({ underlay: false, pullComp: 0, motif: "wave" }));
  const zig = M.pattern("z");
  S.emitFill(zig, square, S.opts({ underlay: false, pullComp: 0, motif: "zigzag" }));
  assert.ok(M.countStitches(wave) > M.countStitches(plain));
  assert.ok(M.countStitches(zig) > M.countStitches(plain));
  // motif stitches stay near the square (amplitude <= 1.2 mm outside)
  const b = M.bounds(wave);
  assert.ok(b[0] >= -1.3 && b[2] <= 21.3 && b[1] >= -1.3 && b[3] <= 21.3);
});

test("fabric presets exist and differ honestly", () => {
  assert.ok(S.PRESETS.cotton && S.PRESETS.leather);
  assert.ok(S.PRESETS.leather.density > S.PRESETS.cotton.density, "leather sews sparser");
  assert.equal(S.PRESETS.leather.underlay, false);
});
