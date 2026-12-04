const test = require("node:test");
const assert = require("node:assert");
const EMB = require("../src/all.js");
const O = EMB.optimize;

function sq(x, y, color) { return { kind: "fill", ring: [[x, y], [x, y + 10], [x + 10, y + 10], [x + 10, y]], color }; }
function run(x1, y1, x2, y2, color) { return { kind: "run", pts: [[x1, y1], [x2, y2]], color }; }

test("nearest-neighbor sequencing cuts inter-object travel", () => {
  // three same-color squares in a shuffled spatial order: 0mm, 100mm, 10mm
  const objs = [sq(0, 0, "red"), sq(100, 0, "red"), sq(10, 0, "red")];
  const before = O.totalTravel(objs);
  const seq = O.nearestWithinColor(objs);
  const after = O.totalTravel(seq);
  assert.ok(after < before * 0.6, `before=${before} after=${after}`);
  assert.strictEqual(Math.round(after), 100, "optimal here is 10 + 90 mm");
  assert.strictEqual(seq[0], objs[0], "first object of the color group stays fixed");
});

test("color groups keep first-appearance order and open paths use their real exit", () => {
  const a = run(0, 0, 50, 0, "red");     // exits at (50,0)
  const b = run(55, 0, 60, 0, "red");    // entry near a's exit
  const c = sq(500, 500, "blue");
  const d = run(0, 100, 5, 100, "red");  // far from a's exit
  const seq = O.nearestWithinColor([a, d, c, b]);
  // red group: a first, then b (entry 5mm from a's exit) before d (entry ~50mm away)
  assert.deepStrictEqual(seq.map((o) => o.color), ["red", "red", "red", "blue"]);
  assert.strictEqual(seq[1], b);
  assert.strictEqual(seq[2], d);
  assert.strictEqual(seq[3], c);
});

test("satin entry/exit use rail-pair midpoints", () => {
  const sat = { kind: "satin", railA: [[0, 0], [10, 0]], railB: [[0, 4], [10, 4]], color: "red" };
  assert.deepStrictEqual(O.entryPoint(sat), [0, 2]);
  assert.deepStrictEqual(O.exitPoint(sat), [10, 2]);
});

test("sequencing never changes color change count beyond grouping", () => {
  const objs = [sq(0, 0, "red"), sq(200, 0, "blue"), sq(10, 0, "red"), sq(210, 0, "blue"), sq(20, 0, "red")];
  const seq = O.nearestWithinColor(O.groupByColor(objs));
  assert.strictEqual(O.colorChanges(seq), 1);
  assert.ok(O.totalTravel(seq) <= O.totalTravel(O.groupByColor(objs)));
});

test("trimAt threshold controls trim vs jump between objects", () => {
  const M = EMB.model, C = M.CMD, S = EMB.stitchgen;
  function build(trimAt) {
    const p = M.pattern("t");
    M.addThread(p, 200, 30, 30, "Red");
    S.emitFill(p, [[0, 0], [0, 10], [10, 10], [10, 0]], { density: 1.0, fillAngle: 0, underlay: false, pullComp: 0, trimAt });
    S.emitFill(p, [[60, 0], [60, 10], [70, 10], [70, 0]], { density: 1.0, fillAngle: 0, underlay: false, pullComp: 0, trimAt });
    M.end(p);
    return p.stitches.filter((s) => s.cmd === C.TRIM).length;
  }
  assert.strictEqual(build(999), 0, "huge threshold: jumps stay jumps");
  assert.ok(build(2) >= 1, "small threshold: long travel earns a trim");
});
