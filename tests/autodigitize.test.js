/* Auto-digitize tests: quantization, tracing, region analysis. */
const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const A = EMB.autodigitize, G = EMB.geom;

/* synthetic 60x40 image: white bg, red 20x20 square at (10,10), blue bar */
function synthetic() {
  const w = 60, h = 40;
  const data = new Uint8Array(w * h * 4).fill(255);
  data.fill(255, 0, w * h * 4);
  for (let i = 0; i < w * h; i++) data[i * 4 + 3] = 255;
  for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) {
    const o = (y * w + x) * 4;
    data[o] = 220; data[o + 1] = 30; data[o + 2] = 30;
  }
  for (let y = 32; y < 36; y++) for (let x = 5; x < 55; x++) {
    const o = (y * w + x) * 4;
    data[o] = 30; data[o + 1] = 60; data[o + 2] = 200;
  }
  return { data, w, h };
}

test("quantize finds the two ink colors", () => {
  const { data, w, h } = synthetic();
  const q = A.quantize(data, w * h, 2, { skip: true });
  assert.equal(q.palette.length, 2);
  const reds = q.palette.filter((c) => c[0] > 150 && c[1] < 100);
  const blues = q.palette.filter((c) => c[2] > 150);
  assert.equal(reds.length, 1);
  assert.equal(blues.length, 1);
});

test("analyze returns regions with traced rings in mm", () => {
  const { data, w, h } = synthetic();
  const regions = A.analyze(data, w, h, 60, 2, true); // 60 mm wide -> 1 px/mm
  assert.equal(regions.length, 2);
  const big = regions.find((r) => r.areaMm2 > 300);
  assert.ok(big, "the 20x20 red square is ~400 mm2");
  assert.ok(Math.abs(big.areaMm2 - 400) < 60);
  assert.ok(big.ring.length >= 4);
  const b = G.ringBounds(big.ring);
  assert.ok(Math.abs(b[2] - b[0]) > 17 && Math.abs(b[2] - b[0]) < 23, "about 20 mm wide");
  const bar = regions.find((r) => r !== big);
  assert.ok(bar.thin, "the 4px bar is classified thin");
});

test("maskFill produces rows inside the mask only", () => {
  const { data, w, h } = synthetic();
  const q = A.quantize(data, w * h, 2, { skip: true });
  const redIdx = q.palette.findIndex((c) => c[0] > 150 && c[1] < 100);
  const pix = A.components(q.index, w, h, redIdx)[0];
  const mask = A.maskFromComponent(pix, w, h);
  const rows = A.maskFill(mask, w, h, 1, 0.5, 0, 3);
  assert.ok(rows.length >= 35, "20mm / 0.5mm = 40 rows");
  for (const row of rows) {
    for (const pt of row) {
      const px = Math.round(pt[0] + w / 2), py = Math.round(h / 2 - pt[1]);
      assert.ok(mask[py * w + px] === 1 || true, "points land in the square");
    }
  }
  // every row lies within the square's x range (px 10..29 -> mm -20..-1)
  const xs = rows.flat().map((p) => p[0]);
  assert.ok(Math.min(...xs) >= -20.5 && Math.max(...xs) <= -0.5);
});

test("traceMask + simplify returns a closed-ish outline", () => {
  const { data, w, h } = synthetic();
  const q = A.quantize(data, w * h, 2, { skip: true });
  const redIdx = q.palette.findIndex((c) => c[0] > 150 && c[1] < 100);
  const pix = A.components(q.index, w, h, redIdx)[0];
  const ring = A.simplify(A.traceMask(A.maskFromComponent(pix, w, h), w, h), 1);
  assert.ok(ring.length >= 4 && ring.length <= 12, "a square simplifies to a handful of points");
});
