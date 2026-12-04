/* Color-change optimizer: groupByColor, colorChanges. */
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");
const O = EMB.optimize;

test("colorChanges counts adjacent color switches", () => {
  assert.equal(O.colorChanges([]), 0);
  assert.equal(O.colorChanges([{ color: "#a" }]), 0);
  assert.equal(O.colorChanges([{ color: "#a" }, { color: "#b" }, { color: "#a" }]), 2);
  assert.equal(O.colorChanges([{ color: "#a" }, { color: "#a" }, { color: "#b" }]), 1);
});

test("groupByColor groups stably and preserves first-appearance color order", () => {
  const objs = [
    { color: "#red", id: 1 }, { color: "#grn", id: 2 }, { color: "#red", id: 3 },
    { color: "#blu", id: 4 }, { color: "#grn", id: 5 },
  ];
  const g = O.groupByColor(objs);
  assert.deepEqual(g.map((o) => o.id), [1, 3, 2, 5, 4]);
  assert.equal(O.colorChanges(g), 2);
  assert.equal(g.length, objs.length);
});

test("groupByColor on already-optimal order is a no-op order", () => {
  const objs = [{ color: "#a", id: 1 }, { color: "#a", id: 2 }, { color: "#b", id: 3 }];
  const g = O.groupByColor(objs);
  assert.deepEqual(g.map((o) => o.id), [1, 2, 3]);
});

test("missing colors group together", () => {
  const objs = [{ id: 1 }, { color: "#a", id: 2 }, { id: 3 }];
  const g = O.groupByColor(objs);
  assert.deepEqual(g.map((o) => o.id), [1, 3, 2]);
});
