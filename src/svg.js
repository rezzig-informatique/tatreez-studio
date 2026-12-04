/* SVG import: parse an SVG and sample its shapes into mm polylines.
 * Browser-only: uses DOMParser and the SVG geometry API. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  /* Returns {paths: [[pt..]..], widthMm, heightMm} with y up, centered. */
  function parse(svgText, designWidthMm, sampleStepMm) {
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const svgEl = doc.querySelector("svg");
    if (!svgEl) throw new Error("لا يوجد عنصر svg في الملف");
    // host it invisibly so getTotalLength/getPointAtLength work
    const host = document.createElement("div");
    host.style.cssText = "position:absolute;left:-99999px;top:0;width:1px;height:1px;overflow:hidden";
    document.body.appendChild(host);
    host.appendChild(document.importNode(svgEl, true));
    const live = host.querySelector("svg");

    let vb = live.viewBox && live.viewBox.baseVal;
    let w = vb && vb.width ? vb.width : parseFloat(live.getAttribute("width")) || 100;
    let h = vb && vb.height ? vb.height : parseFloat(live.getAttribute("height")) || 100;
    const scale = designWidthMm / w;
    const stepUnits = (sampleStepMm || 0.3) / scale;

    const paths = [];
    const shapes = live.querySelectorAll("path, polyline, polygon, line, rect, circle, ellipse");
    for (const el of shapes) {
      let L = 0;
      try { L = el.getTotalLength(); } catch (e) { continue; }
      if (!L || !isFinite(L)) continue;
      const n = Math.max(2, Math.ceil(L / stepUnits));
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const p = el.getPointAtLength((L * i) / n);
        pts.push([ (p.x - w / 2) * scale, (h / 2 - p.y) * scale ]);
      }
      // drop the duplicated closing point
      if (pts.length > 2) {
        const a = pts[0], b = pts[pts.length - 1];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop();
      }
      if (pts.length >= 2) paths.push(pts);
    }
    document.body.removeChild(host);
    return { paths, widthMm: w * scale, heightMm: h * scale };
  }

  EMB.svgimport = { parse };
})(typeof self !== "undefined" ? self : globalThis);
