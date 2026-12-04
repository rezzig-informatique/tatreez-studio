/* Stitch generation: running stitch, fill (tatami), satin columns,
 * underlay and pull compensation. Pure functions, no DOM. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  const G = () => EMB.geom;
  const M = () => EMB.model;

  const DEFAULTS = {
    density: 0.4,        // mm between fill rows / satin zigzag lines
    stitchLength: 3.0,   // max mm per fill/run stitch
    minStitch: 0.4,      // mm, shorter stitches are merged
    fillAngle: 45,       // degrees
    pullComp: 0.2,       // mm outward compensation
    underlay: true,      // edge walk + light zigzag/parallel layer
    trimAt: 5.0,         // mm jump length that earns a trim command
    satinMax: 12.0,      // mm max single satin stitch before splitting
    motif: "none",       // none | wave | zigzag | scallop | diamond (patterned fill rows)
    cell: 2.2,           // mm cross-stitch cell size
    appliqueWidth: 2.5,  // mm applique cover border width
  };

  /* Fabric presets (starting points; tune per design). */
  const PRESETS = {
    cotton:  { density: 0.45, pullComp: 0.20, underlay: true,  stitchLength: 3.0 },
    denim:   { density: 0.50, pullComp: 0.30, underlay: true,  stitchLength: 3.5 },
    terry:   { density: 0.40, pullComp: 0.35, underlay: true,  stitchLength: 3.0 },
    leather: { density: 0.60, pullComp: 0.15, underlay: false, stitchLength: 3.5 },
    silk:    { density: 0.40, pullComp: 0.25, underlay: true,  stitchLength: 2.5 },
  };

  function opts(o) { return Object.assign({}, DEFAULTS, o || {}); }

  /* --- Running stitch along a polyline --- */
  function emitRun(p, pts, o) {
    o = opts(o);
    const g = G(), m = M();
    const rs = g.resample(pts, o.stitchLength);
    if (rs.length < 2) return;
    m.travel(p, rs[0][0], rs[0][1], o.trimAt);
    for (let i = 1; i < rs.length; i++) m.stitch(p, rs[i][0], rs[i][1]);
  }

  /* --- Edge-walk underlay: stitch the ring offset slightly inward --- */
  function emitEdgeWalk(p, ring, o, inset) {
    const g = G();
    const inner = g.offsetRing(ring, -(inset == null ? 0.8 : inset));
    if (inner.length < 3 || Math.abs(g.polygonArea(inner)) < 0.5) return;
    const closed = inner.concat([inner[0]]);
    emitRun(p, closed, o);
  }

  /* --- Fill (tatami): scanline rows across a ring at angle, alternating --- */
  function emitFill(p, ring, o) {
    o = opts(o);
    const g = G(), m = M();
    const work = o.pullComp ? g.offsetRing(ring, o.pullComp) : ring;
    if (work.length < 3) return;
    const ang = (o.fillAngle * Math.PI) / 180;
    const r = g.rotatePoly(work, -ang);
    const b = g.ringBounds(r);
    const rot = (pt) => g.rotate(pt, ang);

    if (o.underlay) {
      // light perpendicular underlay at ~2.5x spacing, no travel trims inside
      emitScanRows(p, r, rot, b, o.density * 2.5, o, true);
      emitEdgeWalk(p, work, o);
    }
    emitScanRows(p, r, rot, b, o.density, o, false);
  }

  function emitScanRows(p, rotatedRing, rot, b, spacing, o, isUnderlay) {
    const g = G(), m = M();
    let y = b[1] + spacing / 2;
    let row = 0;
    let prevExit = null;
    while (y <= b[3]) {
      const xs = g.scanlineIntersections(rotatedRing, y);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        let a = [xs[i], y], c = [xs[i + 1], y];
        if (row % 2 === 1) { const t = a; a = c; c = t; }
        const A = rot(a), B = rot(c);
        // subdivide the span (straight or motif)
        const L = g.dist(A, B);
        if (L < o.minStitch) continue;
        let pts;
        if (o.motif && o.motif !== "none") {
          pts = motifPoints(A, B, o, row);
        } else {
          const n = Math.max(1, Math.ceil(L / o.stitchLength));
          pts = [];
          for (let k = 0; k <= n; k++) pts.push([A[0] + ((B[0] - A[0]) * k) / n, A[1] + ((B[1] - A[1]) * k) / n]);
        }
        if (prevExit && !isUnderlay) {
          // walk along the boundary from the last exit to this entry
          const walkPts = g.boundaryWalk(rotatedRing, prevExit[0], a, Math.max(o.stitchLength, 1.2));
          for (const w of walkPts) { const q = rot(w); m.stitch(p, q[0], q[1]); }
        } else {
          m.travel(p, pts[0][0], pts[0][1], o.trimAt);
        }
        for (const q of pts) m.stitch(p, q[0], q[1]);
        prevExit = [c, y];
      }
      y += spacing;
      row++;
    }
  }

  /* Patterned fill rows: offset the span points perpendicular to the row.
   * rowIdx lets lattice motifs alternate phase per row. */
  function motifPoints(A, B, o, rowIdx) {
    const g = G();
    const L = g.dist(A, B);
    const dir = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
    const nrm = [-dir[1], dir[0]];
    const amp = Math.min(o.density * 0.7, 1.2);
    const P = Math.max(o.density * 4, 2.5); // motif period mm
    const pts = [A.slice()];
    if (o.motif === "wave") {
      const dl = P / 8;
      for (let d = dl; d < L - 1e-9; d += dl) {
        const off = amp * Math.sin((d / P) * 2 * Math.PI);
        pts.push([A[0] + dir[0] * d + nrm[0] * off, A[1] + dir[1] * d + nrm[1] * off]);
      }
    } else if (o.motif === "scallop") {
      // repeated humps, alternating side each hump
      const dl = P / 8;
      for (let d = dl; d < L - 1e-9; d += dl) {
        const hump = Math.floor(d / P);
        const t = (d - hump * P) / P;
        const off = amp * Math.sin(Math.PI * t) * (hump % 2 === 0 ? 1 : -1);
        pts.push([A[0] + dir[0] * d + nrm[0] * off, A[1] + dir[1] * d + nrm[1] * off]);
      }
    } else if (o.motif === "diamond") {
      // zigzag with phase alternated per row -> diamond lattice across rows
      const dl = P / 2;
      const flip = rowIdx % 2 === 0 ? 1 : -1;
      let k = 1;
      for (let d = dl; d < L - 1e-9; d += dl, k++) {
        const off = (k % 2 === 1 ? amp : -amp) * flip;
        pts.push([A[0] + dir[0] * d + nrm[0] * off, A[1] + dir[1] * d + nrm[1] * off]);
      }
    } else { // zigzag
      const dl = P / 2;
      let k = 1;
      for (let d = dl; d < L - 1e-9; d += dl, k++) {
        const off = k % 2 === 1 ? amp : -amp;
        pts.push([A[0] + dir[0] * d + nrm[0] * off, A[1] + dir[1] * d + nrm[1] * off]);
      }
    }
    pts.push(B.slice());
    return pts;
  }

  /* --- Cross-stitch fill: X cells on a square grid inside the ring --- */
  function emitCross(p, ring, o) {
    o = opts(o);
    const g = G(), m = M();
    const work = o.pullComp ? g.offsetRing(ring, o.pullComp) : ring;
    if (work.length < 3) return;
    const b = g.ringBounds(work);
    const cell = Math.max(0.8, o.cell || 2.2);
    const half = cell / 2;
    let started = false;
    for (let yc = Math.ceil(b[1] / cell) * cell + half; yc <= b[3] - half + 1e-9; yc += cell) {
      const xs = g.scanlineIntersections(work, yc);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const x0 = xs[i], x1 = xs[i + 1];
        let spanStarted = false;
        for (let cx = Math.ceil((x0 + half) / cell) * cell; cx + half <= x1 + 1e-9; cx += cell) {
          // X: bottom-left -> top-right -> top-left -> bottom-right
          const bl = [cx - half, yc - half], tr = [cx + half, yc + half];
          const tl = [cx - half, yc + half], br = [cx + half, yc - half];
          if (!started || !spanStarted) { m.travel(p, bl[0], bl[1], o.trimAt); started = true; spanStarted = true; }
          else m.stitch(p, bl[0], bl[1]);
          m.stitch(p, tr[0], tr[1]);
          m.stitch(p, tl[0], tl[1]);
          m.stitch(p, br[0], br[1]);
        }
      }
    }
  }

  /* --- Applique: placement run, stop, tackdown run, stop, satin cover --- */
  function emitApplique(p, ring, o) {
    o = opts(o);
    const g = G(), m = M();
    if (ring.length < 3) return;
    const w = Math.max(1, o.appliqueWidth || 2.5);
    // 1) placement line (shows where the fabric piece goes)
    emitRun(p, ring.concat([ring[0]]), o);
    m.stop(p); // machine stops: place the fabric
    // 2) tackdown line slightly inside
    const tack = g.offsetRing(ring, -0.3);
    if (tack.length >= 3) emitRun(p, tack.concat([tack[0]]), o);
    m.stop(p); // machine stops: trim the fabric
    // 3) cover border: satin band straddling the edge
    const outer = g.offsetRing(ring, w / 2), inner = g.offsetRing(ring, -w / 2);
    if (outer.length >= 3 && inner.length >= 3) {
      emitSatin(p, outer.concat([outer[0]]), inner.concat([inner[0]]), o);
    }
  }

  /* --- Satin column from two rails (polylines, either direction) --- */
  function emitSatin(p, railA, railB, o) {
    o = opts(o);
    const g = G(), m = M();
    // orient rails so they run the same direction
    const a0 = railA[0], b0 = railB[0], bN = railB[railB.length - 1];
    let B = g.dist(a0, bN) < g.dist(a0, b0) ? railB.slice().reverse() : railB;
    const la = g.polylineLength(railA), lb = g.polylineLength(B);
    const len = Math.min(la, lb);
    if (len < o.density) return;
    const count0 = Math.max(2, Math.round(len / o.density));
    const A = g.resample(railA, len / count0);
    B = g.resample(B, len / count0);
    // resample can return unequal lengths by one point; align them
    const count = Math.min(A.length, B.length) - 1;
    if (count < 1) return;
    A.length = count + 1;
    B.length = count + 1;

    if (o.underlay) {
      // center walk
      const center = A.map((pt, i) => [(pt[0] + B[i][0]) / 2, (pt[1] + B[i][1]) / 2]);
      emitRun(p, center, o);
      // zigzag underlay at 2x spacing, inset from the rails
      const half = Math.max(2, Math.floor(count / 2));
      m.travel(p, A[0][0], A[0][1], o.trimAt);
      for (let i = 0; i <= half; i++) {
        const ia = Math.round((i * count) / half), ib = Math.round((i * count) / half);
        const pa = inset(A[ia], B[ib], 0.25), pb = inset(B[ib], A[ia], 0.25);
        m.stitch(p, pa[0], pa[1]);
        m.stitch(p, pb[0], pb[1]);
      }
    }

    // main zigzag with pull compensation widening
    const pc = o.pullComp || 0;
    m.travel(p, A[0][0], A[0][1], o.trimAt);
    let side = 0;
    for (let i = 0; i <= count; i++) {
      const ia = Math.min(i, A.length - 1), ib = Math.min(i, B.length - 1);
      const pa = widen(A[ia], B[ib], pc), pb = widen(B[ib], A[ia], pc);
      const target = side === 0 ? pa : pb;
      emitSatinLine(p, target, o);
      side = 1 - side;
      const other = side === 0 ? pa : pb;
      emitSatinLine(p, other, o);
    }
  }

  function inset(p, toward, frac) {
    return [p[0] + (toward[0] - p[0]) * frac, p[1] + (toward[1] - p[1]) * frac];
  }
  function widen(p, awayFrom, d) {
    if (!d) return p;
    const dx = p[0] - awayFrom[0], dy = p[1] - awayFrom[1];
    const L = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / L) * d, p[1] + (dy / L) * d];
  }
  function emitSatinLine(p, pt, o) {
    const m = M();
    const cur = m.pos(p);
    const L = Math.hypot(pt[0] - cur[0], pt[1] - cur[1]);
    if (L > o.satinMax) {
      const n = Math.ceil(L / o.satinMax);
      for (let k = 1; k <= n; k++) {
        m.stitch(p, cur[0] + ((pt[0] - cur[0]) * k) / n, cur[1] + ((pt[1] - cur[1]) * k) / n);
      }
    } else {
      m.stitch(p, pt[0], pt[1]);
    }
  }

  /* --- Outline (running stitch around a ring, with pull comp outward) --- */
  function emitOutline(p, ring, o) {
    o = opts(o);
    const g = G();
    const work = o.pullComp ? g.offsetRing(ring, o.pullComp) : ring;
    emitRun(p, work.concat([work[0]]), o);
  }

  EMB.stitchgen = { DEFAULTS, PRESETS, opts, emitRun, emitFill, emitSatin, emitOutline, emitEdgeWalk, motifPoints, emitCross, emitApplique };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.stitchgen;
})(typeof self !== "undefined" ? self : globalThis);
