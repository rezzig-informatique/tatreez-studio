/* Lettering: text (Arabic fully shaped by the canvas engine) -> stitches.
 * Browser-only: needs canvas for glyph rasterisation. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  const FONTS = [
    "Traditional Arabic", "Simplified Arabic", "Noto Naskh Arabic", "Amiri",
    "Segoe UI", "Tahoma", "Arial", "Times New Roman",
  ];

  /* Render text to a binary mask. Returns {mask,w,h,pxPerMm}.
   * spacingMm = extra letter spacing (uses canvas letterSpacing). */
  function renderMask(text, font, sizeMm, bold, pxPerMm, spacingMm) {
    pxPerMm = pxPerMm || 8;
    const px = Math.max(8, Math.round(sizeMm * pxPerMm));
    const c = document.createElement("canvas");
    let ctx = c.getContext("2d");
    ctx.font = (bold ? "bold " : "") + px + 'px "' + font + '"';
    if (spacingMm) { try { ctx.letterSpacing = (spacingMm * pxPerMm) + "px"; } catch (e) {} }
    const m = ctx.measureText(text);
    const w = Math.ceil(m.width + px * 0.6 + (spacingMm ? spacingMm * pxPerMm : 0));
    const h = Math.ceil(px * 1.8);
    c.width = w; c.height = h;
    ctx = c.getContext("2d");
    ctx.font = (bold ? "bold " : "") + px + 'px "' + font + '"';
    if (spacingMm) { try { ctx.letterSpacing = (spacingMm * pxPerMm) + "px"; } catch (e) {} }
    ctx.fillStyle = "#000";
    ctx.textBaseline = "middle";
    ctx.fillText(text, px * 0.3, h / 2);
    const img = ctx.getImageData(0, 0, w, h).data;
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) mask[i] = img[i * 4 + 3] > 100 ? 1 : 0;
    return { mask, w, h, pxPerMm };
  }

  /* Pure helper: extract connected components of a binary mask (4-neighbour).
   * Returns an array of pixel-index arrays. Testable in node (no canvas). */
  function components(mask, w, h) {
    const seen = new Uint8Array(w * h);
    const comps = [];
    for (let i = 0; i < w * h; i++) {
      if (!mask[i] || seen[i]) continue;
      const stack = [i]; seen[i] = 1; const pix = [];
      while (stack.length) {
        const cc = stack.pop(); pix.push(cc);
        const x = cc % w, y = (cc / w) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy, ni = ny * w + nx;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && mask[ni] && !seen[ni]) { seen[ni] = 1; stack.push(ni); }
        }
      }
      comps.push(pix);
    }
    return comps;
  }

  /* Trace every component of a rendered mask into mm rings centered on the text. */
  function componentRings(rm) {
    const A = EMB.autodigitize;
    const rings = [];
    for (const pix of components(rm.mask, rm.w, rm.h)) {
      const mask = A.maskFromComponent(pix, rm.w, rm.h);
      const ring = A.simplify(A.traceMask(mask, rm.w, rm.h), Math.max(1, rm.pxPerMm * 0.2));
      if (ring.length < 3) continue;
      rings.push(ring.map((pt) => [(pt[0] - rm.w / 2) / rm.pxPerMm, (rm.h / 2 - pt[1]) / rm.pxPerMm]));
    }
    return rings;
  }

  /* Build stitch objects for the text. type: "fill" | "run" | "satin".
   * Returns an array of objects the app can add to the project. */
  function toObjects(text, font, sizeMm, o) {
    o = o || {};
    const A = EMB.autodigitize;
    let rm = renderMask(text, font, sizeMm, o.bold, o.pxPerMm || 8, o.spacingMm || 0);
    if (o.baseline && o.baseline !== "none") rm = warpMask(rm, o.baseline, o.baselineAmp != null ? o.baselineAmp : sizeMm * 0.35);
    const objects = [];
    if (o.type === "run") {
      for (const ringMm of componentRings(rm)) objects.push({ kind: "outline", ring: ringMm });
    } else if (o.type === "satin") {
      // per-glyph satin: each connected component becomes an autosatin column object
      for (const ringMm of componentRings(rm)) objects.push({ kind: "autosatin", ring: ringMm, density: o.density || 0.35 });
    } else {
      const rows = A.maskFill(rm.mask, rm.w, rm.h, rm.pxPerMm, o.density || 0.4, ((o.angleDeg || 0) * Math.PI) / 180, o.stitchLength || 3);
      objects.push({ kind: "fillrows", rows });
    }
    return { objects, widthMm: rm.w / rm.pxPerMm, heightMm: rm.h / rm.pxPerMm };
  }

  /* Pure: warp a rendered mask along a baseline shape (Wilcom baseline
   * transforms). shape: "arcup" | "arcdown" | "wave". ampMm in mm.
   * Returns a new {mask,w,h,pxPerMm}; the mask grows vertically by 2*amp. */
  function warpMask(rm, shape, ampMm) {
    const ampPx = Math.round(ampMm * rm.pxPerMm);
    if (!ampPx || shape === "none") return rm;
    const h2 = rm.h + ampPx * 2;
    const mask = new Uint8Array(rm.w * h2);
    for (let x = 0; x < rm.w; x++) {
      const t = rm.w > 1 ? x / (rm.w - 1) : 0; // 0..1 across the text
      let shift = 0;
      if (shape === "arcup") shift = -ampPx * (1 - Math.pow(2 * t - 1, 2));
      else if (shape === "arcdown") shift = ampPx * (1 - Math.pow(2 * t - 1, 2));
      else if (shape === "wave") shift = -ampPx * Math.sin(2 * Math.PI * t);
      const yoff = Math.round(shift) + ampPx;
      for (let y = 0; y < rm.h; y++) {
        if (rm.mask[y * rm.w + x]) mask[(y + yoff) * rm.w + x] = 1;
      }
    }
    return { mask, w: rm.w, h: h2, pxPerMm: rm.pxPerMm };
  }

  EMB.lettering = { FONTS, renderMask, components, componentRings, toObjects, warpMask };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.lettering;
})(typeof self !== "undefined" ? self : globalThis);
