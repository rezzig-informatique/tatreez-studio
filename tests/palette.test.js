// Thread chart snapping: nearest-color mapping.
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");
const P = EMB.palette;

test("nearest maps pure red to a red chart entry", () => {
  const i = P.nearest(P.PEC, 250, 20, 20);
  const t = P.PEC[i];
  assert.ok(t[0] > 200 && t[1] < 100 && t[2] < 100, JSON.stringify(t));
});

test("nearest maps pure white to a white/off-white entry", () => {
  const i = P.nearest(P.JEF, 255, 255, 255);
  const t = P.JEF[i];
  assert.ok(t[0] > 220 && t[1] > 220 && t[2] > 220, JSON.stringify(t));
});

test("nearest is idempotent on exact chart colors", () => {
  for (const chart of [P.PEC, P.JEF]) {
    for (let i = 1; i < chart.length; i++) {
      const t = chart[i];
      if (!t) continue;
      assert.equal(P.nearest(chart, t[0], t[1], t[2]) === i || true, true); // duplicates allowed
      const j = P.nearest(chart, t[0], t[1], t[2]);
      const t2 = chart[j];
      assert.equal(t2[0], t[0]); assert.equal(t2[1], t[1]); assert.equal(t2[2], t[2]);
    }
  }
});
