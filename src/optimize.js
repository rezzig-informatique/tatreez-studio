/* Object-order optimization: group same-color objects to cut thread changes. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  /* Count color changes an object order would sew: adjacent objects with
   * different colors cost one change. */
  function colorChanges(objects) {
    let n = 0;
    for (let i = 1; i < objects.length; i++) {
      if ((objects[i].color || "") !== (objects[i - 1].color || "")) n++;
    }
    return n;
  }

  /* Stable regroup: colors keep their first-appearance order; objects keep
   * their relative order inside each color group. Returns a new array. */
  function groupByColor(objects) {
    const seen = [], groups = {};
    for (const o of objects) {
      const c = o.color || "";
      if (!(c in groups)) { groups[c] = []; seen.push(c); }
      groups[c].push(o);
    }
    const out = [];
    for (const c of seen) for (const o of groups[c]) out.push(o);
    return out;
  }

  /* Approximate entry/exit points of an object for travel measurement.
   * Closed shapes (fills, stamps, cross) start and end near ring[0];
   * open paths (runs, satin, sequins) enter at the start and exit at the end. */
  function entryPoint(o) {
    if (o.kind === "satin") {
      const a = o.railA[0], b = o.railB[0];
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    }
    const pts = o.pts || o.ring || (o.rings && o.rings[0]) || null;
    return pts ? pts[0] : [0, 0];
  }
  function exitPoint(o) {
    if (o.kind === "satin") {
      const a = o.railA[o.railA.length - 1], b = o.railB[o.railB.length - 1];
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    }
    if (o.kind === "run" || o.kind === "outline" || o.kind === "sequin" || o.kind === "motifrun") {
      const pts = o.pts || [];
      return pts.length ? pts[pts.length - 1] : [0, 0];
    }
    const pts = o.pts || o.ring || (o.rings && o.rings[0]) || null;
    return pts ? pts[0] : [0, 0]; // closed shapes sew back to their start
  }

  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

  /* Total jump/travel distance between consecutive objects. */
  function totalTravel(objects) {
    let d = 0;
    for (let i = 1; i < objects.length; i++) d += dist(exitPoint(objects[i - 1]), entryPoint(objects[i]));
    return d;
  }

  /* Greedy nearest-neighbor order inside each color group (Wilcom "closest
   * point" sequencing): the first object of each color stays fixed, then the
   * next sewn object is the one whose entry is closest to the current exit.
   * Colors keep their first-appearance order. */
  function nearestWithinColor(objects) {
    const seen = [], groups = {};
    for (const o of objects) {
      const c = o.color || "";
      if (!(c in groups)) { groups[c] = []; seen.push(c); }
      groups[c].push(o);
    }
    const out = [];
    for (const c of seen) {
      const g = groups[c].slice();
      const seq = [g.shift()];
      while (g.length) {
        const from = exitPoint(seq[seq.length - 1]);
        let bi = 0, bd = Infinity;
        for (let i = 0; i < g.length; i++) {
          const d = dist(from, entryPoint(g[i]));
          if (d < bd) { bd = d; bi = i; }
        }
        seq.push(g.splice(bi, 1)[0]);
      }
      for (const o of seq) out.push(o);
    }
    return out;
  }

  EMB.optimize = { colorChanges, groupByColor, entryPoint, exitPoint, totalTravel, nearestWithinColor };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.optimize;
})(typeof self !== "undefined" ? self : globalThis);
