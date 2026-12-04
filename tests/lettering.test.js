// Tests for the pure mask-component helper used by lettering (satin/run types).
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../src/lettering.js");

test("components: empty mask yields nothing", () => {
  assert.deepEqual(L.components(new Uint8Array(16), 4, 4), []);
});

test("components: two separated blobs yield two components", () => {
  // 8x4 mask: blob at (0,0)-(1,1), blob at (5,2)-(6,3)
  const m = new Uint8Array(8 * 4);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1], [5, 2], [6, 2], [5, 3], [6, 3]]) m[y * 8 + x] = 1;
  const comps = L.components(m, 8, 4);
  assert.equal(comps.length, 2);
  assert.deepEqual(comps.map((c) => c.length).sort(), [4, 4]);
});

test("components: diagonally touching pixels stay separate (4-neighbour)", () => {
  const m = new Uint8Array(4 * 4);
  m[0 * 4 + 0] = 1; // (0,0)
  m[1 * 4 + 1] = 1; // (1,1) diagonal only
  assert.equal(L.components(m, 4, 4).length, 2);
});

test("components: orthogonally connected pixels merge", () => {
  const m = new Uint8Array(4 * 4);
  m[0 * 4 + 0] = 1; m[0 * 4 + 1] = 1; m[1 * 4 + 1] = 1;
  const comps = L.components(m, 4, 4);
  assert.equal(comps.length, 1);
  assert.equal(comps[0].length, 3);
});
