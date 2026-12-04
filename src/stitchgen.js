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
    motif: "none",       // none | wave | zigzag | scallop | diamond | chevron | rope
    fillStyle: "tatami", // tatami | contour | gradient
    fillAngleEnd: 135,   // gradient fill: row angle at the far side
    runStyle: "single",  // single | back | triple (bean) — outline stitch styles
    cell: 2.2,           // mm cross-stitch cell size
    appliqueWidth: 2.5,  // mm applique cover border width
    sequinSize: 5,       // mm sequin diameter
    seqSpacing: 6,       // mm between sequin centers along the path
    seqFix: "cross",     // none | cross | star — thread tacking over each sequin
    tieInOut: true,      // automatic lock stitches at sew-segment boundaries
    tieLen: 0.6,         // mm length of each lock stitch
    smartCorners: true,  // mitre sharp satin bends (fan into the inner corner)
    cornerAngle: 40,     // degrees of bend that counts as a corner
    shortStitching: true, // space out fill stitches in narrow areas (Wilcom short stitching)
    shortWidth: 6.0,     // mm: fill rows narrower than this get longer stitches
    fillOffset: 0.5,     // fraction of stitch length that alternate fill rows shift (0 disables)
  };

  /* Fabric presets (starting points; tune per design). */
  const PRESETS = {
    cotton:  { density: 0.45, pullComp: 0.20, underlay: true,  stitchLength: 3.0 },
    denim:   { density: 0.50, pullComp: 0.30, underlay: true,  stitchLength: 3.5 },
    terry:   { density: 0.40, pullComp: 0.35, underlay: true,  stitchLength: 3.0 },
    leather: { density: 0.60, pullComp: 0.15, underlay: false, stitchLength: 3.5 },
    silk:    { density: 0.40, pullComp: 0.25, underlay: true,  stitchLength: 2.5 },
  };

  /* Standard hoop sizes (mm). */
  const HOOPS = [
    { name: "١٠٠×١٠٠", w: 100, h: 100 },
    { name: "١٣٠×١٨٠", w: 130, h: 180 },
    { name: "٢٠٠×٢٠٠", w: 200, h: 200 },
    { name: "٢٠٠×٣٠٠", w: 200, h: 300 },
  ];

  /* Design health analysis: stitch lengths, jumps, trims, time estimate. */
  function analyzePattern(p, speedSpm) {
    const m = M();
    const C = m.CMD;
    let prev = null;
    let minLen = Infinity, maxLen = 0, sumLen = 0, nSt = 0, shortCount = 0;
    let jumps = 0, trims = 0, changes = 0, stops = 0, sequins = 0;
    for (const s of p.stitches) {
      if (s.cmd === C.SEQ_EJECT) { sequins++; prev = [s.x, s.y]; continue; }
      if (s.cmd === C.SEQ_MODE) continue;
      if (s.cmd === C.STITCH) {
        if (prev) {
          const d = Math.hypot(s.x - prev[0], s.y - prev[1]);
          if (d < minLen) minLen = d;
          if (d > maxLen) maxLen = d;
          sumLen += d;
          nSt++;
          if (d < 0.5) shortCount++;
        }
        prev = [s.x, s.y];
      } else if (s.cmd === C.JUMP) { jumps++; prev = [s.x, s.y]; }
      else if (s.cmd === C.TRIM) { trims++; prev = null; }
      else if (s.cmd === C.COLOR_CHANGE) { changes++; prev = null; }
      else if (s.cmd === C.STOP) { stops++; prev = null; }
      else if (s.cmd === C.END) break;
    }
    const speed = speedSpm || 600;
    // sew time: stitches / speed + ~6s per trim or color change or stop
    const sec = (m.countStitches(p) / speed) * 60 + (trims + changes + stops) * 6;
    return {
      stitches: m.countStitches(p),
      minLen: nSt ? minLen : 0,
      maxLen,
      avgLen: nSt ? sumLen / nSt : 0,
      shortCount,
      jumps, trims, changes, stops, sequins,
      seconds: Math.round(sec),
    };
  }

  function opts(o) { return Object.assign({}, DEFAULTS, o || {}); }

  /* --- Running stitch along a polyline --- */
  function emitRun(p, pts, o) {
    o = opts(o);
    const g = G(), m = M();
    // motif run: a decorative pattern (wave, scallop, ...) sewn along the path
    if (o.motif && o.motif !== "none" && (o.runStyle || "single") === "single") {
      const o2 = Object.assign({}, o, { density: Math.max(o.density, 1.5) }); // visible amplitude
      m.travel(p, pts[0][0], pts[0][1], o.trimAt);
      for (let i = 0; i < pts.length - 1; i++) {
        if (G().dist(pts[i], pts[i + 1]) < 1e-9) continue;
        const mp = motifPoints(pts[i], pts[i + 1], o2, i);
        for (const q of mp) m.stitch(p, q[0], q[1]);
        m.stitch(p, pts[i + 1][0], pts[i + 1][1]);
      }
      return;
    }
    const rs = g.resample(pts, o.stitchLength);
    if (rs.length < 2) return;
    m.travel(p, rs[0][0], rs[0][1], o.trimAt);
    if (o.runStyle === "triple") {
      // bean stitch: every segment sewn three times (bold outline)
      for (let i = 1; i < rs.length; i++) {
        m.stitch(p, rs[i][0], rs[i][1]);
        m.stitch(p, rs[i - 1][0], rs[i - 1][1]);
        m.stitch(p, rs[i][0], rs[i][1]);
      }
    } else if (o.runStyle === "back") {
      // backstitch: two steps forward, one back — overlapping classic look
      if (rs.length < 3) { for (let i = 1; i < rs.length; i++) m.stitch(p, rs[i][0], rs[i][1]); return; }
      m.stitch(p, rs[2][0], rs[2][1]);
      for (let i = 1; i < rs.length; i++) {
        m.stitch(p, rs[i][0], rs[i][1]);
        if (i + 2 < rs.length) m.stitch(p, rs[i + 2][0], rs[i + 2][1]);
      }
    } else {
      for (let i = 1; i < rs.length; i++) m.stitch(p, rs[i][0], rs[i][1]);
    }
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
    if (o.fillStyle === "contour") {
      if (o.underlay) emitEdgeWalk(p, work, o);
      return emitContour(p, work, o);
    }
    if (o.fillStyle === "gradient") {
      if (o.underlay) {
        const ang0 = (o.fillAngle * Math.PI) / 180;
        const r0 = g.rotatePoly(work, -ang0);
        emitScanRows(p, r0, (pt) => g.rotate(pt, ang0), g.ringBounds(r0), o.density * 2.5, o, true);
        emitEdgeWalk(p, work, o);
      }
      return emitGradient(p, work, o);
    }
    if (o.fillStyle === "radial") {
      if (o.underlay) emitEdgeWalk(p, work, o);
      return emitRadial(p, work, o);
    }
    if (o.fillStyle === "spiral") {
      if (o.underlay) emitEdgeWalk(p, work, o);
      return emitSpiral(p, work, o);
    }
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
    let y = b[1] + spacing / 2 + (o.phase || 0);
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
          // Short stitching: in narrow parts of the fill, lengthen stitches
          // (up to 2.5x at a point) so penetrations do not bunch at the ends;
          // round() here lets a narrow row collapse to fewer, longer stitches.
          const narrow = !isUnderlay && o.shortStitching && L < o.shortWidth;
          const effLen = narrow ? o.stitchLength * Math.min(2.5, 2 - L / o.shortWidth) : o.stitchLength;
          const n = Math.max(1, narrow ? Math.round(L / effLen) : Math.ceil(L / effLen));
          // Offset fraction: alternate rows shift their interior penetrations by a
          // fraction of the stitch spacing so rows interleave instead of aligning
          // into visible columns (Wilcom tatami offset fraction).
          const f = (!isUnderlay && o.fillOffset && row % 2 === 1) ? o.fillOffset : 0;
          const seg = L / n;
          pts = [];
          for (let k = 0; k <= n; k++) {
            let d = seg * k;
            if (f && k > 0 && k < n) d = Math.min(seg * (k + f), L);
            pts.push([A[0] + ((B[0] - A[0]) * d) / L, A[1] + ((B[1] - A[1]) * d) / L]);
          }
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
    } else if (o.motif === "chevron") {
      // row-synchronized zigzag: peaks align across rows -> chevron columns
      const dl = P / 2;
      let k = 1;
      for (let d = dl; d < L - 1e-9; d += dl, k++) {
        // phase from absolute position so adjacent rows share the lattice
        const abs = (A[0] * dir[0] + A[1] * dir[1]) + d;
        const ph = Math.floor(abs / (P / 2));
        const off = (ph % 2 === 0 ? amp : -amp);
        pts.push([A[0] + dir[0] * d + nrm[0] * off, A[1] + dir[1] * d + nrm[1] * off]);
      }
    } else if (o.motif === "rope") {
      // two interleaved waves -> rope/cord look
      const dl = P / 10;
      for (let d = dl; d < L - 1e-9; d += dl) {
        const off = amp * Math.sin((d / P) * 2 * Math.PI) + amp * 0.35 * Math.sin((d / P) * 4 * Math.PI + Math.PI / 2);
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
    let Aw = A.map((pt, i) => widen(pt, B[i], pc));
    let Bw = B.map((pt, i) => widen(pt, A[i], pc));
    // smart corners: mitre sharp bends so the inner rail fans into one point
    if (o.smartCorners !== false && EMB.smartcorner) {
      const center = A.map((pt, i) => [(pt[0] + B[i][0]) / 2, (pt[1] + B[i][1]) / 2]);
      const corners = EMB.smartcorner.detectCorners(center, o.cornerAngle || 40);
      for (const c of corners) {
        const r = EMB.smartcorner.mitreColumn(Aw, Bw, center, c, o.density);
        Aw = r.A; Bw = r.B;
      }
    }
    m.travel(p, Aw[0][0], Aw[0][1], o.trimAt);
    let side = 0;
    for (let i = 0; i <= count; i++) {
      const ia = Math.min(i, Aw.length - 1), ib = Math.min(i, Bw.length - 1);
      const pa = Aw[ia], pb = Bw[ib];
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
    if (L < 1e-9) return; // never sew in place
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

  /* Contour fill: nested offset rings following the outline inward.
   * Stops when the ring collapses or stops shrinking (concave shapes). */
  function emitContour(p, ring, o) {
    o = opts(Object.assign({}, o, { motif: "none", runStyle: "single", underlay: false }));
    const g = G();
    const step = Math.max(o.density, 0.25);
    let cur = ring;
    let area = Math.abs(g.polygonArea(ring));
    for (let guard = 0; guard < 500 && cur && cur.length >= 3; guard++) {
      emitRun(p, cur.concat([cur[0]]), o);
      const next = g.offsetRing(cur, -step);
      const a = Math.abs(g.polygonArea(next));
      if (!(a < area - 1e-9) || a < step * step) break;
      area = a;
      cur = next;
    }
  }

  /* Gradient fill: row angle sweeps from fillAngle to fillAngleEnd across the
   * shape (measured along the mid-angle normal), in K bands. */
  function emitGradient(p, ring, o) {
    o = opts(o);
    const g = G(), m = M();
    const a1 = (o.fillAngle * Math.PI) / 180;
    const endDeg = o.fillAngleEnd != null ? o.fillAngleEnd : o.fillAngle + 90;
    const a2 = (endDeg * Math.PI) / 180;
    const amid = (a1 + a2) / 2;
    const nrm = [-Math.sin(amid), Math.cos(amid)];
    const b = g.ringBounds(ring);
    const cs = [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].map((pt) => pt[0] * nrm[0] + pt[1] * nrm[1]);
    const tmin = Math.min.apply(null, cs), tmax = Math.max.apply(null, cs);
    if (!(tmax > tmin)) return;
    const K = Math.max(4, Math.min(24, Math.round((tmax - tmin) / (o.density * 8))));
    for (let j = 0; j < K; j++) {
      const t0 = tmin + ((tmax - tmin) * j) / K, t1 = tmin + ((tmax - tmin) * (j + 1)) / K;
      const ang = a1 + ((a2 - a1) * (j + 0.5)) / K;
      const r = g.rotatePoly(ring, -ang);
      const rot = (pt) => g.rotate(pt, ang);
      const rb = g.ringBounds(r);
      let y = rb[1] + o.density / 2, row = 0;
      while (y <= rb[3]) {
        const xs = g.scanlineIntersections(r, y);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          let a = [xs[i], y], c = [xs[i + 1], y];
          if (row % 2 === 1) { const t = a; a = c; c = t; }
          const A = rot(a), B = rot(c);
          const t = ((A[0] + B[0]) / 2) * nrm[0] + ((A[1] + B[1]) / 2) * nrm[1];
          if (t < t0 || t >= t1) continue;
          const L = g.dist(A, B);
          if (L < o.minStitch) continue;
          const n2 = Math.max(1, Math.ceil(L / o.stitchLength));
          m.travel(p, A[0], A[1], o.trimAt);
          for (let k = 0; k <= n2; k++) m.stitch(p, A[0] + ((B[0] - A[0]) * k) / n2, A[1] + ((B[1] - A[1]) * k) / n2);
        }
        y += o.density;
        row++;
      }
    }
  }

  /* Radial fill: rays stitched from the centroid outward, one per angular step,
   * alternating direction so consecutive rays join near the rim. */
  function emitRadial(p, ring, o) {
    o = opts(o);
    const g = G(), m = M();
    const b = g.ringBounds(ring);
    const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const rMax = Math.max(b[2] - b[0], b[3] - b[1]) / 2;
    if (!(rMax > 0)) return;
    const centered = ring.map((pt) => [pt[0] - c[0], pt[1] - c[1]]);
    const N = Math.max(12, Math.min(400, Math.round((Math.PI * rMax) / Math.max(o.density, 0.25))));
    let prev = null;
    for (let i = 0; i < 2 * N; i++) {
      const a = (Math.PI * i) / N;
      const r = g.rotatePoly(centered, -a);
      const xs = g.scanlineIntersections(r, 0);
      // the span crossing the axis with a positive extent (center must be inside)
      let s1 = -1;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        if (xs[k] <= 0 && xs[k + 1] > o.minStitch) { s1 = xs[k + 1]; break; }
      }
      if (s1 < 0) continue;
      const rot = (pt) => [pt[0] * Math.cos(a) - pt[1] * Math.sin(a) + c[0], pt[0] * Math.sin(a) + pt[1] * Math.cos(a) + c[1]];
      const rim = rot([s1, 0]), ctr = c;
      const from = i % 2 === 0 ? ctr : rim, to = i % 2 === 0 ? rim : ctr;
      if (!prev || g.dist(prev, from) > Math.max(o.stitchLength, 1.2)) m.travel(p, from[0], from[1], o.trimAt);
      const L = g.dist(from, to);
      const n2 = Math.max(1, Math.ceil(L / o.stitchLength));
      for (let k2 = 0; k2 <= n2; k2++) m.stitch(p, from[0] + ((to[0] - from[0]) * k2) / n2, from[1] + ((to[1] - from[1]) * k2) / n2);
      prev = to;
    }
  }

  /* Spiral fill: nested offset rings like contour, but sewn as ONE continuous
   * path — ring i forward, short radial connector, ring i+1 reversed. */
  function emitSpiral(p, ring, o) {
    o = opts(Object.assign({}, o, { motif: "none", runStyle: "single", underlay: false }));
    const g = G(), m = M();
    const step = Math.max(o.density, 0.25);
    const rings = [ring];
    let area = Math.abs(g.polygonArea(ring));
    for (let guard = 0; guard < 500; guard++) {
      const next = g.offsetRing(rings[rings.length - 1], -step);
      if (next.length < 3) break;
      const a = Math.abs(g.polygonArea(next));
      if (!(a < area - 1e-9) || a < step * step) break;
      area = a;
      rings.push(next);
    }
    // stitch outermost ring closed, then serpentine inward
    const VERTS = 200; // uniform vertex count so connectors stay radial and short
    let first = true;
    for (let i = 0; i < rings.length; i++) {
      const closed = rings[i].concat([rings[i][0]]);
      const per = g.polygonPerimeter(closed);
      if (per < 1e-6) continue;
      let pts = g.resample(closed, per / VERTS);
      if (i % 2 === 1) pts = pts.slice().reverse();
      if (i > 0) pts = pts.slice(1); // drop duplicate of the previous connector end
      const rs = g.resample(pts, o.stitchLength);
      if (rs.length < 2) continue;
      if (first) { m.travel(p, rs[0][0], rs[0][1], o.trimAt); first = false; }
      for (let k = 1; k < rs.length; k++) m.stitch(p, rs[k][0], rs[k][1]);
    }
  }

  /* Sequin run: drop sequins at regular intervals along a path.
   * Per sequin: jump to its center, SEQ_MODE on, SEQ_EJECT, SEQ_MODE off,
   * then an optional thread tacking (cross or star) over the sequin.
   * Only Tajima DST carries the sequin commands; other formats convert the
   * eject to a jump (same contingency as pyembroidery) and the tacking
   * stitches still secure the spot. */
  function emitSequin(p, pts, o) {
    o = opts(o);
    const g = G(), m = M();
    if (!pts || pts.length < 2) return;
    const size = Math.max(2, o.sequinSize || 5);
    const step = Math.max(size, o.seqSpacing || size * 1.2);
    const rs = g.resample(pts, step);
    if (!rs.length) return;
    const fix = o.seqFix || "cross";
    const r = size / 2;
    m.travel(p, rs[0][0], rs[0][1], o.trimAt);
    for (let i = 0; i < rs.length; i++) {
      const x = rs[i][0], y = rs[i][1];
      if (i > 0) m.jump(p, x, y); // keep the needle clear between drops
      m.seqMode(p);
      m.seqEject(p, x, y);
      m.seqMode(p);
      if (fix === "cross") {
        m.stitch(p, x - r, y); m.stitch(p, x + r, y); m.stitch(p, x, y);
        m.stitch(p, x, y - r); m.stitch(p, x, y + r); m.stitch(p, x, y);
      } else if (fix === "star") {
        for (let k = 0; k < 3; k++) {
          const a = (Math.PI * k) / 3;
          const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
          m.stitch(p, x - dx, y - dy); m.stitch(p, x + dx, y + dy); m.stitch(p, x, y);
        }
      }
    }
  }

  /* Automatic tie-in / tie-off lock stitches (Wilcom-style).
   * A "sew segment" is a maximal run of STITCH commands. A segment earns a
   * 3-stitch tie-in when it starts a color block (pattern start, after a
   * color change, stop or trim) and a tie-off when the block ends there
   * (before a trim, color change, stop or end). Segments separated only by
   * plain jumps — like sequin tacking — are left alone so we don't add
   * knots where the thread was never cut. Mutates and returns p. */
  function applyTies(p, o) {
    o = opts(o || {});
    if (o.tieInOut === false) return p;
    const C = M().CMD;
    const L = Math.max(0.3, o.tieLen || 0.6);
    const st = p.stitches;
    const out = [];
    // anchorCmd: last command that cuts or changes thread (TRIM/COLOR/STOP),
    // ignoring plain jumps and sequin-mode toggles; needle: true needle position.
    let anchorCmd = null;
    let needle = [0, 0];
    let i = 0;
    const unit = (ax, ay, bx, by) => {
      const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
      return d > 1e-9 ? [dx / d, dy / d] : null;
    };
    while (i < st.length) {
      const s = st[i];
      if (s.cmd !== C.STITCH) {
        out.push(s);
        if (s.cmd === C.JUMP) { needle = [s.x, s.y]; }
        else if (s.cmd === C.SEQ_MODE) { /* invisible to anchoring */ }
        else { anchorCmd = s.cmd; needle = [s.x, s.y]; }
        i++;
        continue;
      }
      let j = i;
      let segLen = Math.hypot(st[i].x - needle[0], st[i].y - needle[1]); // entry move is sewn too
      while (j < st.length && st[j].cmd === C.STITCH) {
        if (j > i) segLen += Math.hypot(st[j].x - st[j - 1].x, st[j].y - st[j - 1].y);
        j++;
      }
      const nextCmd = j < st.length ? st[j].cmd : null;
      const blockStart = anchorCmd === null || anchorCmd === C.TRIM || anchorCmd === C.COLOR_CHANGE || anchorCmd === C.STOP;
      const blockEnd = nextCmd === null || nextCmd === C.TRIM || nextCmd === C.COLOR_CHANGE || nextCmd === C.STOP || nextCmd === C.END;
      const first = st[i], last = st[j - 1];
      if (blockStart && segLen >= 2) {
        // anchor at the needle when the entry move is real, else at the first stitch
        let ax = needle[0], ay = needle[1];
        let u = unit(ax, ay, first.x, first.y);
        if (!u && j - i >= 2) { ax = first.x; ay = first.y; u = unit(first.x, first.y, st[i + 1].x, st[i + 1].y); }
        if (u) {
          out.push({ x: ax + u[0] * L, y: ay + u[1] * L, cmd: C.STITCH });
          out.push({ x: ax, y: ay, cmd: C.STITCH });
          out.push({ x: ax + u[0] * L, y: ay + u[1] * L, cmd: C.STITCH });
          out.push({ x: ax, y: ay, cmd: C.STITCH });
        }
      }
      for (let k = i; k < j; k++) out.push(st[k]);
      if (blockEnd && segLen >= 2) {
        const u = j - i >= 2 ? unit(st[j - 2].x, st[j - 2].y, last.x, last.y) : unit(needle[0], needle[1], last.x, last.y);
        if (u) {
          out.push({ x: last.x - u[0] * L, y: last.y - u[1] * L, cmd: C.STITCH });
          out.push({ x: last.x, y: last.y, cmd: C.STITCH });
          out.push({ x: last.x - u[0] * L, y: last.y - u[1] * L, cmd: C.STITCH });
        }
      }
      anchorCmd = C.STITCH;
      needle = [last.x, last.y];
      i = j;
    }
    p.stitches = out;
    return p;
  }

  /* Remove stitches shorter than minLen from a pattern (stitch cleanup for
   * imported files; our generators already merge at minStitch). A stitch
   * closer than minLen to the previous kept position is dropped — the needle
   * simply does not move for it. All commands are preserved. Returns the
   * number of stitches removed. */
  function removeShortStitches(p, minLen) {
    const C = M().CMD;
    const L = Math.max(0.1, minLen || 0.4);
    const out = [];
    let prev = null;
    let removed = 0;
    for (const s of p.stitches) {
      if (s.cmd === C.STITCH) {
        if (prev && Math.hypot(s.x - prev[0], s.y - prev[1]) < L) { removed++; continue; }
        prev = [s.x, s.y];
        out.push(s);
      } else {
        out.push(s);
        if (s.cmd === C.JUMP || s.cmd === C.SEQ_EJECT || s.cmd === C.TRIM || s.cmd === C.COLOR_CHANGE || s.cmd === C.STOP) prev = [s.x, s.y];
      }
    }
    p.stitches = out;
    return removed;
  }

  /* Remove lower-layer stitches hidden under later (top) closed-ring objects,
   * Wilcom "remove overlap" style. ranges: [{start,end,ring}] stitch-index
   * spans per object. Dropped runs are converted to jumps (trim past trimAt)
   * so no long stitch ever spans a removed region. Returns removed count. */
  function removeOverlaps(p, ranges, o) {
    o = o || {};
    const inset = o.overlapInset != null ? o.overlapInset : 0.8;
    const trimAt = o.trimAt || 5.0;
    const g = G();
    const ST = 0; // model.CMD.STITCH
    const tops = ranges.map((r) => (r.ring && r.ring.length >= 3 ? g.offsetRing(r.ring, -inset) : null));
    const boxes = tops.map((t) => (t ? g.ringBounds(t) : null));
    const remove = new Uint8Array(p.stitches.length);
    let removed = 0;
    for (let i = 0; i < ranges.length; i++) {
      for (let j = i + 1; j < ranges.length; j++) {
        if (!tops[j]) continue;
        const bb = boxes[j];
        for (let k = ranges[i].start; k < ranges[i].end && k < p.stitches.length; k++) {
          const st = p.stitches[k];
          if (st.cmd !== ST || remove[k]) continue;
          if (st.x < bb[0] || st.x > bb[2] || st.y < bb[1] || st.y > bb[3]) continue;
          if (g.pointInRing([st.x, st.y], tops[j])) { remove[k] = 1; removed++; }
        }
      }
    }
    if (!removed) return 0;
    const out = [];
    let lastKept = null, gap = false;
    for (let k = 0; k < p.stitches.length; k++) {
      const st = p.stitches[k];
      if (st.cmd === ST && remove[k]) { gap = true; continue; }
      if (st.cmd === ST && gap && lastKept) {
        const d = Math.hypot(st.x - lastKept[0], st.y - lastKept[1]);
        if (d > 1e-9) {
          if (d >= trimAt) out.push({ cmd: 2 }); // TRIM
          out.push({ cmd: 1, x: st.x, y: st.y }); // JUMP to the next kept stitch
        }
      }
      if (st.cmd === ST) { lastKept = [st.x, st.y]; gap = false; }
      out.push(st);
    }
    p.stitches = out;
    return removed;
  }

  EMB.stitchgen = { DEFAULTS, PRESETS, HOOPS, opts, emitRun, emitFill, emitGradient, emitRadial, emitSpiral, emitContour, emitSatin, emitOutline, emitEdgeWalk, motifPoints, emitCross, emitApplique, emitSequin, applyTies, removeShortStitches, analyzePattern, removeOverlaps };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.stitchgen;
})(typeof self !== "undefined" ? self : globalThis);
