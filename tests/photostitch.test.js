/* PhotoStitch mode in autodigitize.analyze. */
const test = require("node:test");
const assert = require("node:assert/strict");
const EMB = require("../src/all.js");
const A = EMB.autodigitize;

/* 40x40 px image at 20mm => pxPerMm=2, 1 px = 0.25 mm^2.
 * Regions: white 20x20 (100 mm2), gray base, black 3x1 line (0.75 mm2),
 * navy 1x2 domino (0.5 mm2). */
function photoImage() {
  const w = 40, h = 40;
  const data = new Uint8ClampedArray(w * h * 4);
  const set = (x, y, r, g, b) => { const i = (y * w + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(x, y, 128, 128, 128); // gray base
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) set(x, y, 255, 255, 255); // white block
  for (let x = 25; x < 28; x++) set(x, 30, 0, 0, 0); // black 3px line (0.75 mm2)
  set(38, 36, 10, 10, 40); set(38, 37, 10, 10, 40); // navy domino (0.5 mm2)
  return { data, w, h };
}

test("normal mode drops sub-2mm2 detail, photo mode keeps it", () => {
  const { data, w, h } = photoImage();
  const normal = A.analyze(data, w, h, 20, 4, false);
  const photo = A.analyze(data, w, h, 20, 4, false, { photo: true });
  const hasDetail = (regs) => regs.some((r) => r.areaMm2 < 2);
  assert.ok(!hasDetail(normal), "normal mode must drop sub-2mm2 regions");
  assert.ok(hasDetail(photo), "photo mode must keep sub-2mm2 detail");
  assert.ok(photo.length > normal.length);
});

test("photo mode sorts light to dark", () => {
  const { data, w, h } = photoImage();
  const photo = A.analyze(data, w, h, 20, 4, false, { photo: true });
  assert.ok(photo.length >= 3);
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  for (let i = 1; i < photo.length; i++) {
    assert.ok(lum(photo[i - 1].color) >= lum(photo[i].color) - 1e-9, "must be light-first");
  }
  assert.ok(lum(photo[0].color) > 200); // white leads
  assert.ok(lum(photo[photo.length - 1].color) < 60); // black/navy trails
});

test("every returned region has a valid 4+ point ring (simplify guard)", () => {
  const { data, w, h } = photoImage();
  for (const mode of [undefined, { photo: true }]) {
    const regs = A.analyze(data, w, h, 20, 4, false, mode);
    assert.ok(regs.length >= 2);
    for (const r of regs) {
      assert.ok(r.ring.length >= 4, "ring must have 4+ points, got " + r.ring.length);
      assert.ok(Number.isFinite(r.angleDeg));
      for (const pt of r.ring) {
        assert.ok(Math.abs(pt[0]) <= 10.5 && Math.abs(pt[1]) <= 10.5, "ring in design coords");
      }
    }
  }
});
