/* Geometry helpers. All coordinates are in millimetres, y up. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  function dist(a, b) { const dx = b[0] - a[0], dy = b[1] - a[1]; return Math.hypot(dx, dy); }

  function polylineLength(pts) {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
    return L;
  }

  /* Resample a polyline to points spaced ~step mm apart (keeps the ends). */
  function resample(pts, step) {
    if (pts.length < 2 || step <= 0) return pts.slice();
    const out = [pts[0].slice()];
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      let a = pts[i - 1], b = pts[i];
      let seg = dist(a, b);
      if (seg === 0) continue;
      let t = step - carry;
      let pushed = false;
      while (t <= seg) {
        const p = [a[0] + (b[0] - a[0]) * (t / seg), a[1] + (b[1] - a[1]) * (t / seg)];
        out.push(p);
        a = p;
        seg -= t;
        t = step;
        pushed = true;
      }
      carry = pushed ? seg : carry + seg;
    }
    const last = pts[pts.length - 1];
    if (dist(out[out.length - 1], last) > 1e-6) out.push(last.slice());
    return out;
  }

  function rotate(p, ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    return [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
  }

  function rotatePoly(pts, ang) { return pts.map((p) => rotate(p, ang)); }

  function polygonArea(ring) {
    let a = 0;
    for (let i = 0, n = ring.length; i < n; i++) {
      const p = ring[i], q = ring[(i + 1) % n];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  }

  function polygonPerimeter(ring) {
    let L = 0;
    for (let i = 0, n = ring.length; i < n; i++) L += dist(ring[i], ring[(i + 1) % n]);
    return L;
  }

  function ringBounds(ring) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of ring) {
      if (p[0] < x0) x0 = p[0];
      if (p[1] < y0) y0 = p[1];
      if (p[0] > x1) x1 = p[0];
      if (p[1] > y1) y1 = p[1];
    }
    return [x0, y0, x1, y1];
  }

  /* Even-odd point in polygon. */
  function pointInRing(p, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) &&
          p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  }

  /* Intersections of horizontal line y with ring; returns sorted xs. */
  function scanlineIntersections(ring, y) {
    const xs = [];
    for (let i = 0, n = ring.length; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
    }
    xs.sort((p, q) => p - q);
    return xs;
  }

  /* Offset a closed ring outward by d mm (miter-ish, clamped). */
  function offsetRing(ring, d, bevel) {
    const n = ring.length;
    if (n < 3 || d === 0) return ring.map((p) => p.slice());
    const ccw = polygonArea(ring) > 0 ? 1 : -1;
    const out = [];
    for (let i = 0; i < n; i++) {
      const p0 = ring[(i - 1 + n) % n], p1 = ring[i], p2 = ring[(i + 1) % n];
      let e1 = [p1[0] - p0[0], p1[1] - p0[1]];
      let e2 = [p2[0] - p1[0], p2[1] - p1[1]];
      const l1 = Math.hypot(e1[0], e1[1]) || 1, l2 = Math.hypot(e2[0], e2[1]) || 1;
      e1 = [e1[0] / l1, e1[1] / l1];
      e2 = [e2[0] / l2, e2[1] / l2];
      let n1 = [e1[1] * ccw, -e1[0] * ccw];
      let n2 = [e2[1] * ccw, -e2[0] * ccw];
      if (bevel) {
        // bevel join: both edge endpoints — no miter spikes at concave notches
        out.push([p1[0] + n1[0] * d, p1[1] + n1[1] * d]);
        const dot = e1[0] * e2[0] + e1[1] * e2[1];
        if (dot < 0.999) out.push([p1[0] + n2[0] * d, p1[1] + n2[1] * d]);
        continue;
      }
      let m = [n1[0] + n2[0], n1[1] + n2[1]];
      let ml = Math.hypot(m[0], m[1]);
      if (ml < 1e-6) m = n1; else { m = [m[0] / ml, m[1] / ml]; }
      const dot = m[0] * n1[0] + m[1] * n1[1];
      const scale = 1 / Math.max(dot, 0.35); // clamp miter spikes
      out.push([p1[0] + m[0] * d * scale, p1[1] + m[1] * d * scale]);
    }
    return out;
  }

  /* Walk the ring from point a to point b along the boundary (shortest way),
   * emitting stitches every <= step mm. a and b must lie on the ring. */
  function boundaryWalk(ring, a, b, step) {
    // project a and b onto ring edges to get arclength positions
    function arclenOf(pt) {
      let best = { s: 0, d: Infinity };
      let s = 0;
      for (let i = 0, n = ring.length; i < n; i++) {
        const p = ring[i], q = ring[(i + 1) % n];
        const seg = dist(p, q);
        if (seg > 0) {
          let t = ((pt[0] - p[0]) * (q[0] - p[0]) + (pt[1] - p[1]) * (q[1] - p[1])) / (seg * seg);
          t = Math.max(0, Math.min(1, t));
          const proj = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
          const d = dist(pt, proj);
          if (d < best.d) best = { s: s + t * seg, d };
        }
        s += seg;
      }
      return best.s;
    }
    const total = polygonPerimeter(ring);
    let sa = arclenOf(a), sb = arclenOf(b);
    let fwd = (sb - sa + total) % total;
    if (fwd > total / 2) fwd -= total; // go the short way
    function at(s) {
      s = ((s % total) + total) % total;
      for (let i = 0, n = ring.length; i < n; i++) {
        const p = ring[i], q = ring[(i + 1) % n];
        const seg = dist(p, q);
        if (s <= seg) {
          const t = seg === 0 ? 0 : s / seg;
          return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        }
        s -= seg;
      }
      return ring[0].slice();
    }
    const pts = [];
    const steps = Math.max(1, Math.ceil(Math.abs(fwd) / step));
    for (let i = 1; i <= steps; i++) pts.push(at(sa + (fwd * i) / steps));
    return pts;
  }

  EMB.geom = {
    dist, polylineLength, resample, rotate, rotatePoly, polygonArea,
    polygonPerimeter, ringBounds, pointInRing, scanlineIntersections,
    offsetRing, boundaryWalk,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.geom;
})(typeof self !== "undefined" ? self : globalThis);
