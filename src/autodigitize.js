/* Auto-digitizing: image pixels -> color regions -> stitch objects.
 * Pure JS (works on a plain {data,width,height} RGBA buffer), so the same
 * code runs in the browser and in Node tests. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  /* k-means color quantization. Returns {palette:[[r,g,b]..], index:Uint8Array}. */
  function quantize(data, nPix, k, bg) {
    const samples = [];
    const step = Math.max(1, Math.floor(nPix / 20000));
    for (let i = 0; i < nPix; i += step) {
      const o = i * 4;
      if (data[o + 3] < 128) continue; // transparent
      const r = data[o], g = data[o + 1], b = data[o + 2];
      if (bg && bg.skip) {
        // skip near-background (default: near-white)
        const br = bg.r == null ? 255 : bg.r, bgcG = bg.g == null ? 255 : bg.g, bb = bg.b == null ? 255 : bg.b;
        const tol = bg.tolerance == null ? 24 : bg.tolerance;
        if (Math.abs(r - br) < tol && Math.abs(g - bgcG) < tol && Math.abs(b - bb) < tol) continue;
      }
      samples.push([r, g, b]);
    }
    if (samples.length === 0) return { palette: [], index: new Uint8Array(nPix) };
    k = Math.max(1, Math.min(k, samples.length));
    // init: pick k spread samples
    const centers = [samples[0].slice()];
    while (centers.length < k) {
      let best = null, bd = -1;
      for (const s of samples) {
        let d = Infinity;
        for (const c of centers) d = Math.min(d, sq(s, c));
        if (d > bd) { bd = d; best = s; }
      }
      centers.push(best.slice());
    }
    for (let iter = 0; iter < 12; iter++) {
      const sums = centers.map(() => [0, 0, 0, 0]);
      for (const s of samples) {
        let bi = 0, bd = Infinity;
        for (let i = 0; i < centers.length; i++) {
          const d = sq(s, centers[i]);
          if (d < bd) { bd = d; bi = i; }
        }
        const acc = sums[bi];
        acc[0] += s[0]; acc[1] += s[1]; acc[2] += s[2]; acc[3]++;
      }
      for (let i = 0; i < centers.length; i++) {
        if (sums[i][3] > 0) centers[i] = [sums[i][0] / sums[i][3], sums[i][1] / sums[i][3], sums[i][2] / sums[i][3]];
      }
    }
    // classify every pixel
    const index = new Uint8Array(nPix).fill(255);
    for (let i = 0; i < nPix; i++) {
      const o = i * 4;
      if (data[o + 3] < 128) continue;
      const s = [data[o], data[o + 1], data[o + 2]];
      let bi = 0, bd = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = sq(s, centers[c]);
        if (d < bd) { bd = d; bi = c; }
      }
      if (bg && bg.skip) {
        const tol = bg.tolerance == null ? 24 : bg.tolerance;
        const br = bg.r == null ? 255 : bg.r, bgcG = bg.g == null ? 255 : bg.g, bb = bg.b == null ? 255 : bg.b;
        if (Math.abs(s[0] - br) < tol && Math.abs(s[1] - bgcG) < tol && Math.abs(s[2] - bb) < tol) continue;
      }
      index[i] = bi;
    }
    return { palette: centers.map((c) => [Math.round(c[0]), Math.round(c[1]), Math.round(c[2])]), index };
  }
  function sq(a, b) { const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return x * x + y * y + z * z; }

  /* Connected components (4-neighbour) of one color index. */
  function components(index, w, h, colorIdx) {
    const seen = new Uint8Array(w * h);
    const out = [];
    for (let i = 0; i < w * h; i++) {
      if (index[i] !== colorIdx || seen[i]) continue;
      const stack = [i];
      seen[i] = 1;
      const pix = [];
      while (stack.length) {
        const c = stack.pop();
        pix.push(c);
        const x = c % w, y = (c / w) | 0;
        if (x > 0 && index[c - 1] === colorIdx && !seen[c - 1]) { seen[c - 1] = 1; stack.push(c - 1); }
        if (x < w - 1 && index[c + 1] === colorIdx && !seen[c + 1]) { seen[c + 1] = 1; stack.push(c + 1); }
        if (y > 0 && index[c - w] === colorIdx && !seen[c - w]) { seen[c - w] = 1; stack.push(c - w); }
        if (y < h - 1 && index[c + w] === colorIdx && !seen[c + w]) { seen[c + w] = 1; stack.push(c + w); }
      }
      out.push(pix);
    }
    return out;
  }

  function maskFromComponent(pix, w, h) {
    const m = new Uint8Array(w * h);
    for (const i of pix) m[i] = 1;
    return m;
  }

  /* Moore-neighbour boundary tracing: returns the outer ring (pixel coords).
   * Clockwise examination, stops on Jacob's criterion (re-entering the start
   * pixel towards the same pixel as the first move). */
  function traceMask(mask, w, h) {
    let start = -1;
    for (let i = 0; i < w * h; i++) if (mask[i]) { start = i; break; }
    if (start < 0) return [];
    const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]; // clockwise, y-down
    const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
    const sx = start % w, sy = (start / w) | 0;
    const ring = [[sx, sy]];
    let cx = sx, cy = sy;
    let back = 4; // the scan reached the start from the west
    let firstNext = null;
    const maxSteps = (w * h + 16) * 8;
    for (let step = 0; step < maxSteps; step++) {
      let moved = false;
      for (let i = 0; i < 8; i++) {
        const nd = (back + 1 + i) % 8;
        const nx = cx + dirs[nd][0], ny = cy + dirs[nd][1];
        if (at(nx, ny)) {
          if (cx === sx && cy === sy && firstNext && nx === firstNext[0] && ny === firstNext[1]) {
            return ring;
          }
          if (!firstNext) firstNext = [nx, ny];
          ring.push([nx, ny]);
          cx = nx; cy = ny;
          back = (nd + 4) % 8; // direction from the new pixel back to the old one
          moved = true;
          break;
        }
      }
      if (!moved) break; // isolated pixel
    }
    return ring;
  }

  /* Douglas-Peucker simplification; handles closed rings by splitting them
   * into two arcs at the farthest point from the start. */
  function simplify(pts, eps) {
    if (pts.length < 3) return pts;
    const d2 = (a, b) => (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]);
    const first = pts[0], last = pts[pts.length - 1];
    const closed = d2(first, last) < 1e-12;
    if (!closed) return simplifyOpen(pts, eps);
    const ring = pts.slice(0, -1);
    let k = 0, kd = -1;
    for (let i = 1; i < ring.length; i++) {
      const d = d2(ring[0], ring[i]);
      if (d > kd) { kd = d; k = i; }
    }
    const arc1 = simplifyOpen(ring.slice(0, k + 1), eps);
    const arc2 = simplifyOpen(ring.slice(k).concat([ring[0]]), eps);
    return arc1.concat(arc2.slice(1, -1));
  }

  function simplifyOpen(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let dmax = 0, idx = -1;
      const A = pts[a], B = pts[b];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((B[0] - A[0]) * (A[1] - pts[i][1]) - (A[0] - pts[i][0]) * (B[1] - A[1])) / L;
        if (d > dmax) { dmax = d; idx = i; }
      }
      if (dmax > eps && idx > 0) {
        keep[idx] = 1;
        stack.push([a, idx], [idx, b]);
      }
    }
    return pts.filter((_, i) => keep[i]);
  }

  /* Principal axis angle (radians) of a pixel set. */
  function pcaAngle(pix, w) {
    let mx = 0, my = 0;
    for (const i of pix) { mx += i % w; my += (i / w) | 0; }
    mx /= pix.length; my /= pix.length;
    let sxx = 0, syy = 0, sxy = 0;
    for (const i of pix) {
      const x = (i % w) - mx, y = ((i / w) | 0) - my;
      sxx += x * x; syy += y * y; sxy += x * y;
    }
    return 0.5 * Math.atan2(2 * sxy, sxx - syy);
  }

  /* Fill stitches straight from a bitmap mask, at any angle.
   * Returns a list of stitch polylines (mm, y up, origin = image center). */
  function maskFill(mask, w, h, pxPerMm, spacingMm, angleRad, maxStitchMm, phaseMm) {
    const g = EMB.geom;
    const rows = [];
    const wMm = w / pxPerMm, hMm = h / pxPerMm;
    const R = Math.hypot(wMm, hMm) / 2 + 1;
    const ca = Math.cos(angleRad), sa = Math.sin(angleRad);
    const sample = (xMm, yMm) => {
      // mm (y up, centered) -> pixel
      const px = Math.round(xMm * pxPerMm + w / 2);
      const py = Math.round(h / 2 - yMm * pxPerMm);
      return px >= 0 && py >= 0 && px < w && py < h && mask[py * w + px];
    };
    for (let v = -R + (phaseMm || 0); v <= R; v += spacingMm) {
      // line perpendicular direction (normal) = (-sa, ca); line direction = (ca, sa)
      let runStart = null;
      const fine = Math.min(0.2, spacingMm / 2);
      for (let u = -R; u <= R; u += fine) {
        const x = u * ca - v * sa, y = u * sa + v * ca;
        if (sample(x, y)) {
          if (runStart === null) runStart = u;
        } else if (runStart !== null) {
          rows.push(seg(runStart, u - fine, v, ca, sa));
          runStart = null;
        }
      }
      if (runStart !== null) rows.push(seg(runStart, R, v, ca, sa));
    }
    function seg(u0, u1, v, ca, sa) {
      const pts = [];
      const L = u1 - u0;
      const n = Math.max(1, Math.ceil(L / (maxStitchMm || 3)));
      for (let k = 0; k <= n; k++) {
        const u = u0 + (L * k) / n;
        pts.push([u * ca - v * sa, u * sa + v * ca]);
      }
      return pts;
    }
    return rows;
  }

  /* Holes of a component mask: background pockets not reachable from the
   * mask bounding box border. Returns array of hole masks (Uint8Array). */
  function findHoles(mask, w, h) {
    // bounding box of the shape
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return [];
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const sub = new Uint8Array(bw * bh); // 1 = shape
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) sub[y * bw + x] = mask[(y0 + y) * w + (x0 + x)];
    // flood background from border
    const reach = new Uint8Array(bw * bh);
    const stack = [];
    for (let x = 0; x < bw; x++) { if (!sub[x]) { reach[x] = 1; stack.push(x); } if (!sub[(bh - 1) * bw + x]) { reach[(bh - 1) * bw + x] = 1; stack.push((bh - 1) * bw + x); } }
    for (let y = 0; y < bh; y++) { if (!sub[y * bw]) { reach[y * bw] = 1; stack.push(y * bw); } if (!sub[y * bw + bw - 1]) { reach[y * bw + bw - 1] = 1; stack.push(y * bw + bw - 1); } }
    while (stack.length) {
      const c = stack.pop();
      const x = c % bw, y = (c / bw) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, ni = ny * bw + nx;
        if (nx >= 0 && ny >= 0 && nx < bw && ny < bh && !sub[ni] && !reach[ni]) { reach[ni] = 1; stack.push(ni); }
      }
    }
    // unreachable background = holes; group them into components
    const seen = new Uint8Array(bw * bh);
    const holes = [];
    for (let i = 0; i < bw * bh; i++) {
      if (sub[i] || reach[i] || seen[i]) continue;
      const q = [i]; seen[i] = 1; const hm = new Uint8Array(w * h);
      while (q.length) {
        const c = q.pop();
        hm[(y0 + ((c / bw) | 0)) * w + (x0 + (c % bw))] = 1;
        const x = c % bw, y = (c / bw) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy, ni = ny * bw + nx;
          if (nx >= 0 && ny >= 0 && nx < bw && ny < bh && !sub[ni] && !reach[ni] && !seen[ni]) { seen[ni] = 1; q.push(ni); }
        }
      }
      holes.push(hm);
    }
    return holes;
  }

  /* Full pipeline: RGBA buffer -> region descriptors with traced rings (mm). */
  function analyze(data, w, h, designWidthMm, kColors, skipBg, opts2) {
    const photo = !!(opts2 && opts2.photo);
    const minArea = photo ? 0.5 : 2;   // photos keep small detail regions
    const minHole = photo ? 0.5 : 1;
    const q = quantize(data, w * h, kColors, skipBg ? { skip: true } : null);
    const pxPerMm = w / designWidthMm;
    const regions = [];
    for (let c = 0; c < q.palette.length; c++) {
      const comps = components(q.index, w, h, c);
      for (const pix of comps) {
        const areaMm2 = pix.length / (pxPerMm * pxPerMm);
        if (areaMm2 < minArea) continue; // ignore specks
        const mask = maskFromComponent(pix, w, h);
        let ring = traceMask(mask, w, h);
        if (ring.length < 4) continue; // sub-pixel specks never trace to a usable outline
        const rawRing = ring;
        ring = simplify(ring, Math.max(1, pxPerMm * 0.25));
        if (ring.length < 4) ring = rawRing; // never let simplify collapse a tiny region
        if (ring.length < 4) continue;
        const ringMm = ring.map((pt) => [(pt[0] - w / 2) / pxPerMm, (h / 2 - pt[1]) / pxPerMm]);
        const ang = pcaAngle(pix, w);
        const per = EMB.geom.polygonPerimeter(ringMm);
        const strokeWidth = per > 0 ? (2 * areaMm2) / per : 99;
        const holeMasks = findHoles(mask, w, h);
        const holeRings = [];
        for (const hm of holeMasks) {
          const hpix = [];
          for (let k = 0; k < w * h; k++) if (hm[k]) hpix.push(k);
          if (hpix.length / (pxPerMm * pxPerMm) < minHole) continue; // tiny holes ignored
          const hr = simplify(traceMask(hm, w, h), Math.max(1, pxPerMm * 0.25));
          if (hr.length >= 4) holeRings.push(hr.map((pt) => [(pt[0] - w / 2) / pxPerMm, (h / 2 - pt[1]) / pxPerMm]));
        }
        regions.push({
          color: q.palette[c],
          ring: ringMm,
          holes: holeRings,
          mask, w, h, pxPerMm,
          areaMm2,
          angleDeg: (ang * 180) / Math.PI,
          // thin shapes fill better along rows perpendicular to the long axis
          suggestedFillAngle: (ang * 180) / Math.PI + 90,
          thin: strokeWidth < 8,
        });
      }
    }
    if (photo) {
      // photostitch layering: light colors sew first, dark details last
      const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      regions.sort((a, b) => lum(b.color) - lum(a.color));
    } else {
      regions.sort((a, b) => b.areaMm2 - a.areaMm2);
    }
    return regions;
  }

  EMB.autodigitize = { quantize, components, maskFromComponent, traceMask, simplify, pcaAngle, maskFill, analyze, findHoles };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.autodigitize;
})(typeof self !== "undefined" ? self : globalThis);
