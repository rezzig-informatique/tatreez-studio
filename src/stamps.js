/* Stamp library: procedurally generated shape rings (star, heart, crescent,
 * flower, polygon, drop). Pure geometry — testable in node. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  /* All functions return a closed-able ring (array of [x,y] mm) centered on 0,0
   * fitting inside sizeMm. */
  const SHAPES = {
    star: { ar: "نجمة", gen: (s) => star(s, 5) },
    heart: { ar: "قلب", gen: heart },
    crescent: { ar: "هلال", gen: crescent },
    flower: { ar: "زهرة", gen: (s) => flower(s, 6) },
    polygon: { ar: "مضلع", gen: (s) => polygon(s, 6) },
    drop: { ar: "قطرة", gen: drop },
  };

  function star(size, points) {
    const R = size / 2, r = R * 0.42, ring = [];
    for (let i = 0; i < points * 2; i++) {
      const a = (Math.PI * i) / points - Math.PI / 2;
      const rad = i % 2 ? r : R;
      ring.push([rad * Math.cos(a), rad * Math.sin(a)]);
    }
    return ring;
  }

  function heart(size) {
    // classic parametric heart, scaled to size
    const k = size / 34, ring = [];
    for (let i = 0; i < 48; i++) {
      const t = (Math.PI * 2 * i) / 48;
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      ring.push([x * k, y * k]); // y up
    }
    return ring;
  }

  function crescent(size) {
    const R = size / 2, ring = [];
    // outer arc (bulging right), endpoints at angle ±0.62π
    const a0 = Math.PI * 0.62;
    for (let i = 0; i <= 24; i++) {
      const a = -a0 + (2 * a0 * i) / 24;
      ring.push([R * Math.cos(a), R * Math.sin(a)]);
    }
    // inner curve: quadratic bezier from the top endpoint back to the bottom one,
    // control point near (0.55R, 0) so the crescent keeps its tips
    const top = [R * Math.cos(a0), R * Math.sin(a0)];
    const bot = [R * Math.cos(a0), -R * Math.sin(a0)];
    const ctl = [R * 0.55, 0];
    for (let i = 1; i < 24; i++) {
      const t = i / 24, u = 1 - t;
      ring.push([
        u * u * top[0] + 2 * u * t * ctl[0] + t * t * bot[0],
        u * u * top[1] + 2 * u * t * ctl[1] + t * t * bot[1],
      ]);
    }
    return ring;
  }

  function flower(size, petals) {
    const R = size / 2, ring = [];
    const n = petals * 12;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n;
      const r = R * (0.68 + 0.32 * Math.cos(petals * a));
      ring.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    return ring;
  }

  function polygon(size, sides) {
    const R = size / 2, ring = [];
    for (let i = 0; i < sides; i++) {
      const a = (Math.PI * 2 * i) / sides - Math.PI / 2;
      ring.push([R * Math.cos(a), R * Math.sin(a)]);
    }
    return ring;
  }

  function drop(size) {
    // teardrop: wide rounded bottom narrowing to a soft point at top
    const R = size / 2, ring = [];
    for (let i = 0; i < 40; i++) {
      const a = (Math.PI * 2 * i) / 40;
      const w = Math.sin(a) * (0.55 + 0.45 * (1 + Math.cos(a)) / 2);
      ring.push([R * w, -R * Math.cos(a)]);
    }
    return ring;
  }

  function ring(name, sizeMm) {
    const s = SHAPES[name];
    if (!s) throw new Error("unknown shape " + name);
    return s.gen(Math.max(4, sizeMm || 30));
  }

  EMB.stamps = { SHAPES, ring };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.stamps;
})(typeof self !== "undefined" ? self : globalThis);
