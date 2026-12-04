const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const L = EMB.lettering;

function flatMask(w, h) {
  // solid 2px-high bar in the middle
  const mask = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) { mask[(h / 2) * w + x] = 1; mask[(h / 2 + 1) * w + x] = 1; }
  return { mask, w, h, pxPerMm: 2 };
}

function barYs(rm, x) {
  const ys = [];
  for (let y = 0; y < rm.h; y++) if (rm.mask[y * rm.w + x]) ys.push(y);
  return ys;
}

test("arcup lifts the center and keeps the edges", () => {
  const rm = L.warpMask(flatMask(21, 12), "arcup", 4); // amp 4mm -> 8px
  const edge = barYs(rm, 0), mid = barYs(rm, 10);
  assert.strictEqual(mid.length, 2);
  assert.ok(edge[0] - mid[0] >= 7, `center should rise ~8px: edge=${edge[0]} mid=${mid[0]}`);
});

test("arcdown is the mirror of arcup", () => {
  const rm = L.warpMask(flatMask(21, 12), "arcdown", 4);
  const edge = barYs(rm, 0), mid = barYs(rm, 10);
  assert.ok(mid[0] - edge[0] >= 7, `center should sink ~8px: edge=${edge[0]} mid=${mid[0]}`);
});

test("wave crosses zero at the ends and peaks at the quarters", () => {
  const rm = L.warpMask(flatMask(41, 12), "wave", 4);
  const q1 = barYs(rm, 10), q3 = barYs(rm, 30), end = barYs(rm, 0);
  assert.ok(q1[0] < end[0] - 5, "first quarter rises");
  assert.ok(q3[0] > end[0] + 5, "third quarter sinks");
});

test("none and zero amplitude return the mask untouched", () => {
  const rm = flatMask(10, 6);
  assert.strictEqual(L.warpMask(rm, "none", 5), rm);
  assert.strictEqual(L.warpMask(rm, "arcup", 0), rm);
  const grown = L.warpMask(rm, "arcup", 5);
  assert.strictEqual(grown.h, rm.h + 20, "height grows by 2*ampPx");
});
