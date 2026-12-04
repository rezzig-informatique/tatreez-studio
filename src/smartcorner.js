/* Smart corners for satin columns (Wilcom "Smart Corners" parity) — pure
 * geometry, no DOM. Not yet wired into emitSatin; covered by its own tests.
 *
 * A satin column is two rails resampled into paired penetration points
 * A[i] (rail A) and B[i] (rail B); the zigzag sews A[i] -> B[i] -> A[i+1].
 * At a sharp bend the zigzag stitches overlap on the inner side (bulge,
 * thread breaks). A mitred corner collapses the inner-rail points near the
 * bend onto the single inner corner point, so every outer-rail penetration
 * sews to that one point: the stitches fan out of the corner exactly how a
 * mitred satin corner sews. No pair is skipped and no zero-length stitch is
 * created, because outer points alternate with the pin.
 */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  /* Turn angle (degrees, 0 = straight) between segments a->b and b->c. */
  function turnAngle3(a, b, c) {
    const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
    if (l1 < 1e-9 || l2 < 1e-9) return 0;
    const dot = (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2);
    return (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
  }

  /* Turn angle (degrees, 0 = straight) of the polyline at index i. */
  function turnAngle(pts, i) {
    return turnAngle3(pts[i - 1], pts[i], pts[i + 1]);
  }

  /* Indices of the centerline where the column bends more than minAngleDeg.
   * The angle is measured across a window (windowMm of arc, default 3 mm),
   * not between neighboring samples, so finely resampled rails still show
   * their bend. Only the sharpest point per bend is returned. */
  function detectCorners(center, minAngleDeg, windowMm) {
    const lim = minAngleDeg == null ? 40 : minAngleDeg;
    const win = windowMm || 3;
    let total = 0;
    for (let i = 1; i < center.length; i++) total += Math.hypot(center[i][0] - center[i - 1][0], center[i][1] - center[i - 1][1]);
    const avgStep = total / Math.max(1, center.length - 1);
    const k = Math.max(1, Math.round(win / Math.max(0.05, avgStep)));
    const out = [];
    for (let i = k; i < center.length - k; i++) {
      const ang = turnAngle3(center[i - k], center[i], center[i + k]);
      if (ang < lim) continue;
      const last = out[out.length - 1];
      if (last != null && i - last <= 2 * k) {
        const lang = turnAngle3(center[last - k], center[last], center[last + k]);
        if (ang > lang) out[out.length - 1] = i;
        continue;
      }
      out.push(i);
    }
    return out;
  }

  /* Mitre one column at corner index c (index into the paired arrays).
   * A, B: paired penetration arrays (same length). center: centerline points
   * (same indexing). density: nominal mm between penetrations along a rail.
   * Returns { A, B } — new arrays. The inner rail is the one whose arc
   * spacing shrinks more at the bend; its points around the corner converge
   * onto the inner corner point. The window size follows the column width
   * at the corner (like a real mitre) and extends while inner-rail spacing
   * stays compressed below 70% of the nominal density. */
  function mitreColumn(A, B, center, c, density) {
    const n = A.length;
    const A2 = A.map((p) => p.slice()), B2 = B.map((p) => p.slice());
    if (c < 1 || c >= n - 1 || c >= center.length - 1) return { A: A2, B: B2 };
    const arc = (R, i) => Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]);
    const shrinkA = arc(A, c) + (c + 1 < n ? arc(A, c + 1) : 0);
    const shrinkB = arc(B, c) + (c + 1 < n ? arc(B, c + 1) : 0);
    const innerIsA = shrinkA <= shrinkB;
    const inner = innerIsA ? A2 : B2;
    const innerSrc = innerIsA ? A : B;
    const pin = innerSrc[c].slice(); // the inner corner point
    // Window: the fan region. Base size from the column width at the corner
    // (like a real mitre), extended further while the inner rail's spacing
    // stays compressed below 70% of the nominal density.
    const width = Math.hypot(A[c][0] - B[c][0], A[c][1] - B[c][1]);
    const winMm = Math.max(2 * (density || 0.4), width * 0.6);
    const lim = Math.max(0.3, (density || 0.4) * 0.7);
    let lo = c, hi = c, acc = 0;
    while (lo > 0) {
      const d = Math.hypot(innerSrc[lo][0] - innerSrc[lo - 1][0], innerSrc[lo][1] - innerSrc[lo - 1][1]);
      if (acc + d > winMm && d >= lim) break;
      acc += d; lo--;
    }
    acc = 0;
    while (hi < n - 1) {
      const d = Math.hypot(innerSrc[hi + 1][0] - innerSrc[hi][0], innerSrc[hi + 1][1] - innerSrc[hi][1]);
      if (acc + d > winMm && d >= lim) break;
      acc += d; hi++;
    }
    for (let i = lo; i <= hi; i++) inner[i] = pin.slice();
    return { A: A2, B: B2 };
  }

  EMB.smartcorner = { turnAngle, turnAngle3, detectCorners, mitreColumn };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.smartcorner;
})(typeof self !== "undefined" ? self : globalThis);
