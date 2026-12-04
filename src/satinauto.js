/* Auto-satin: turn a thin closed ring into a satin column by shooting
 * rungs across the shape (point -> nearest opposite boundary), then
 * zigzagging through the rung ends. Pure JS, testable in Node. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  const G = () => EMB.geom;
  const M = () => EMB.model;

  /* Ray/segment intersection of p + t*n (t in [tMin, tMax]) with ring edges.
   * Returns {t, pt} of the nearest hit, or null. */
  function shootRung(p, n, ring, tMin, tMax) {
    let best = null;
    for (let i = 0, len = ring.length; i < len; i++) {
      const a = ring[i], b = ring[(i + 1) % len];
      const ex = b[0] - a[0], ey = b[1] - a[1];
      const denom = n[0] * ey - n[1] * ex;
      if (Math.abs(denom) < 1e-12) continue;
      const dx = a[0] - p[0], dy = a[1] - p[1];
      const t = (dx * ey - dy * ex) / denom;
      const s = (dx * n[1] - dy * n[0]) / -denom;
      if (t >= tMin && t <= tMax && s >= 0 && s <= 1) {
        if (!best || t < best.t) best = { t, pt: [p[0] + n[0] * t, p[1] + n[1] * t] };
      }
    }
    return best;
  }

  /* Build rungs for a closed ring (mm). Returns array of {a, b, width}. */
  function buildRungs(ring, o) {
    o = o || {};
    const g = G();
    const spacing = o.spacing || 0.4;
    const maxWidth = o.maxWidth || 10;
    const minWidth = o.minWidth || 0.4;
    const ccw = g.polygonArea(ring) > 0 ? 1 : -1;
    const total = g.polygonPerimeter(ring);
    const steps = Math.max(4, Math.round(total / spacing));
    // arclength-uniform base points
    const base = g.resample(ring.concat([ring[0]]), total / steps);
    const rungs = [];
    for (let i = 0; i < base.length - 1; i++) {
      const p = base[i];
      const q = base[i + 1];
      let tx = q[0] - p[0], ty = q[1] - p[1];
      const L = Math.hypot(tx, ty);
      if (L < 1e-9) continue;
      tx /= L; ty /= L;
      // inward normal (interior is left of travel for CCW rings)
      const n = [-ty * ccw, tx * ccw];
      const hit = shootRung(p, n, ring, minWidth, maxWidth);
      if (!hit) continue;
      // midpoint must be inside the shape (filters chords across bays)
      const mid = [(p[0] + hit.pt[0]) / 2, (p[1] + hit.pt[1]) / 2];
      if (!g.pointInRing(mid, ring)) continue;
      rungs.push({ a: p, b: hit.pt, width: hit.t });
    }
    // drop rungs whose direction flips wildly from their predecessor (corners)
    const clean = [];
    for (const r of rungs) {
      const prev = clean[clean.length - 1];
      if (prev) {
        const d1 = [r.b[0] - r.a[0], r.b[1] - r.a[1]];
        const d0 = [prev.b[0] - prev.a[0], prev.b[1] - prev.a[1]];
        if (d1[0] * d0[0] + d1[1] * d0[1] < -0.2 * r.width * prev.width) continue;
      }
      clean.push(r);
    }
    return clean;
  }

  /* Emit the satin into pattern p. Travel jumps inserted by caller context. */
  function emitAutoSatin(p, ring, o) {
    o = o || {};
    const g = G(), m = M();
    const rungs = buildRungs(ring, { spacing: o.density || 0.4, maxWidth: o.maxWidth || 10, minWidth: o.minWidth || 0.4 });
    if (rungs.length < 2) return 0;
    const sg = EMB.stitchgen;
    const op = sg.opts(o);
    if (op.underlay) {
      const center = rungs.map((r) => [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2]);
      sg.emitRun(p, center, op);
    }
    const pc = op.pullComp || 0;
    m.travel(p, rungs[0].a[0], rungs[0].a[1], op.trimAt);
    let count = 0;
    for (let i = 0; i < rungs.length; i++) {
      const r = rungs[i];
      const a = widen(r.a, r.b, pc), b = widen(r.b, r.a, pc);
      if (i === 0) { stitch(p, a, op); count++; }
      stitch(p, b, op); count++;
      if (i + 1 < rungs.length) {
        const nb = widen(rungs[i + 1].b, rungs[i + 1].a, pc);
        const na = widen(rungs[i + 1].a, rungs[i + 1].b, pc);
        stitch(p, nb, op); count++;
        stitch(p, na, op); count++;
      }
    }
    return count;
  }

  function widen(pt, awayFrom, d) {
    if (!d) return pt;
    const dx = pt[0] - awayFrom[0], dy = pt[1] - awayFrom[1];
    const L = Math.hypot(dx, dy) || 1;
    return [pt[0] + (dx / L) * d, pt[1] + (dy / L) * d];
  }

  function stitch(p, pt, op) {
    const m = M();
    const cur = m.pos(p);
    const L = Math.hypot(pt[0] - cur[0], pt[1] - cur[1]);
    if (L > op.satinMax) {
      const n = Math.ceil(L / op.satinMax);
      for (let k = 1; k <= n; k++) m.stitch(p, cur[0] + ((pt[0] - cur[0]) * k) / n, cur[1] + ((pt[1] - cur[1]) * k) / n);
    } else {
      m.stitch(p, pt[0], pt[1]);
    }
  }

  EMB.satinauto = { buildRungs, emitAutoSatin };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.satinauto;
})(typeof self !== "undefined" ? self : globalThis);
