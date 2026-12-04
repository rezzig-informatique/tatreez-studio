/* Tatreez Studio - application UI. Arabic RTL, fully offline. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  const M = EMB.model, G = EMB.geom, S = EMB.stitchgen, C = M.CMD;
  const $ = (id) => document.getElementById(id);

  const state = {
    objects: [],       // design objects
    selected: -1,
    tool: "select",
    draft: [],         // points being drawn
    draftRail: 0,      // 0 = rail A, 1 = rail B (satin)
    railA: null,
    img: null,         // {data,w,h} downscaled RGBA
    regions: null,
    view: { scale: 6, ox: 0, oy: 0 }, // px per mm, offset px (screen center + offset = origin)
    pattern: null,
    dirty: true,
    sim: { playing: false, idx: Infinity, timer: null },
  };

  const KIND_AR = {
    fill: "تعبئة", outline: "حدود", run: "غرزة مستقيمة", satin: "ساتان",
    fillrows: "تعبئة نص", stitchfile: "ملف غرز", autosatin: "ساتان تلقائي",
    cross: "تطريز صليبي", applique: "أبليكيه", rawstitches: "غرز خام", sequin: "ترتر",
  };

  /* ---------- pattern building ---------- */
  function hexToRgb(hx) {
    return [parseInt(hx.slice(1, 3), 16), parseInt(hx.slice(3, 5), 16), parseInt(hx.slice(5, 7), 16)];
  }

  function objParams(o) {
    return S.opts({
      density: o.density != null ? o.density : num("density"),
      stitchLength: o.stitchLength != null ? o.stitchLength : num("stitchlen"),
      fillAngle: o.fillAngle != null ? o.fillAngle : num("fillangle"),
      fillAngleEnd: o.fillAngleEnd != null ? o.fillAngleEnd : num("fillangleend"),
      pullComp: o.pullComp != null ? o.pullComp : num("pullcomp"),
      underlay: o.underlay != null ? o.underlay : $("underlay").checked,
      motif: o.motif != null ? o.motif : $("motif").value,
      fillStyle: o.fillStyle != null ? o.fillStyle : $("fillstyle").value,
      runStyle: o.runStyle != null ? o.runStyle : $("runstyle").value,
      cell: o.cell != null ? o.cell : num("cellsize"),
      appliqueWidth: o.appliqueWidth != null ? o.appliqueWidth : num("appwidth"),
      sequinSize: o.sequinSize != null ? o.sequinSize : num("seqsize"),
      seqSpacing: o.seqSpacing != null ? o.seqSpacing : num("seqspacing"),
      seqFix: o.seqFix != null ? o.seqFix : $("seqfix").value,
      smartCorners: o.smartCorners != null ? o.smartCorners : ($("smartcorners") ? $("smartcorners").checked : true),
      shortStitching: o.shortStitching != null ? o.shortStitching : ($("shortstitch") ? $("shortstitch").checked : true),
      fillOffset: o.fillOffset != null ? o.fillOffset : ($("filloffset") ? parseFloat($("filloffset").value) : 0.5),
      trimAt: o.trimAt != null ? o.trimAt : ($("trimat") ? num("trimat") : 5.0),
    });
  }

  /* Fill a ring that has holes: rasterize (even-odd) then scanline the mask.
   * Returns fill rows in design mm coordinates. */
  function rasterFillRows(ring, holes, op) {
    const g = EMB.geom;
    const pxPerMm = 6;
    const outer = op.pullComp ? g.offsetRing(ring, op.pullComp) : ring;
    const inners = (holes || []).map((h) => (op.pullComp ? g.offsetRing(h, -op.pullComp) : h));
    const all = outer.concat.apply(outer, inners);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const pt of all) { x0 = Math.min(x0, pt[0]); y0 = Math.min(y0, pt[1]); x1 = Math.max(x1, pt[0]); y1 = Math.max(y1, pt[1]); }
    const mrg = 2;
    const wPx = Math.max(8, Math.ceil((x1 - x0 + 2 * mrg) * pxPerMm));
    const hPx = Math.max(8, Math.ceil((y1 - y0 + 2 * mrg) * pxPerMm));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const c = document.createElement("canvas");
    c.width = wPx; c.height = hPx;
    const c2 = c.getContext("2d");
    const map = (pt) => [(pt[0] - cx) * pxPerMm + wPx / 2, (cy - pt[1]) * pxPerMm + hPx / 2];
    c2.beginPath();
    const trace = (r) => r.forEach((pt, k) => { const q = map(pt); k ? c2.lineTo(q[0], q[1]) : c2.moveTo(q[0], q[1]); });
    trace(outer); c2.closePath();
    for (const h of inners) { trace(h); c2.closePath(); }
    c2.fillStyle = "#fff";
    c2.fill("evenodd");
    const img = c2.getImageData(0, 0, wPx, hPx).data;
    const mask = new Uint8Array(wPx * hPx);
    for (let i = 0; i < wPx * hPx; i++) mask[i] = img[i * 4 + 3] > 100 ? 1 : 0;
    const rows = EMB.autodigitize.maskFill(mask, wPx, hPx, pxPerMm, op.density, (op.fillAngle * Math.PI) / 180, op.stitchLength, op.phase || 0);
    // maskFill rows are centered on the image center; shift back to design coords
    return rows.map((row) => row.map((pt) => [pt[0] + cx, pt[1] + cy]));
  }

  /* Emit one object into a fresh pattern, with a per-object cache so only
   * changed objects regenerate their stitches (performance on big designs). */
  function objStitches(o) {
    const op = objParams(o);
    let key;
    try { key = JSON.stringify([o.kind, o.ring, o.holes, o.pts, o.railA, o.railB, o.rows, o.color, o.blend, o.blendColor, op]); }
    catch (e) { key = null; }
    if (key && o._cache && o._cache.key === key) return o._cache.stitches;
    const tp = M.pattern("tmp");
    emitObject(tp, o, op);
    if (key) o._cache = { key, stitches: tp.stitches };
    return tp.stitches;
  }

  function emitObject(tp, o, op) {
    if (o.kind === "stitchfile") {
      for (const s of o.pattern.stitches) {
        if (s.cmd === C.STITCH) M.stitch(tp, s.x, s.y);
        else if (s.cmd === C.JUMP) M.jump(tp, s.x, s.y);
        else if (s.cmd === C.TRIM) M.trim(tp);
      }
      return;
    }
    if (o.kind === "fill") {
      const blend = !!(o.blend && o.blendColor && o.blendColor !== o.color);
      const opA = blend ? Object.assign({}, op, { density: op.density * 2 }) : op;
      const opB = blend ? Object.assign({}, op, { density: op.density * 2, phase: op.density, underlay: false, motif: "none" }) : null;
      if (o.holes && o.holes.length) {
        const emitRows2 = (rows) => {
          for (const row of rows) {
            M.travel(tp, row[0][0], row[0][1], op.trimAt);
            for (const q of row) M.stitch(tp, q[0], q[1]);
          }
        };
        emitRows2(rasterFillRows(o.ring, o.holes, opA));
        if (blend) { M.colorChange(tp); emitRows2(rasterFillRows(o.ring, o.holes, opB)); }
      } else {
        S.emitFill(tp, o.ring, opA);
        if (blend) { M.colorChange(tp); S.emitFill(tp, o.ring, opB); }
      }
    }
    else if (o.kind === "outline") {
      S.emitOutline(tp, o.ring, op);
      for (const h of o.holes || []) S.emitOutline(tp, h, op);
    }
    else if (o.kind === "run") S.emitRun(tp, o.pts, op);
    else if (o.kind === "satin") S.emitSatin(tp, o.railA, o.railB, op);
    else if (o.kind === "autosatin") EMB.satinauto.emitAutoSatin(tp, o.ring, op);
    else if (o.kind === "cross") S.emitCross(tp, o.ring, op);
    else if (o.kind === "applique") S.emitApplique(tp, o.ring, op);
    else if (o.kind === "sequin") S.emitSequin(tp, o.pts, op);
    else if (o.kind === "rawstitches") {
      for (const seg of o.segs) {
        if (!seg.length) continue;
        M.travel(tp, seg[0][0], seg[0][1], op.trimAt);
        for (const q of seg) M.stitch(tp, q[0], q[1]);
      }
    }
    else if (o.kind === "fillrows") {
      for (const row of o.rows) {
        M.travel(tp, row[0][0], row[0][1], op.trimAt);
        for (const q of row) M.stitch(tp, q[0], q[1]);
      }
    }
  }

  function appendCmds(p, cmds) {
    for (const s of cmds) {
      if (s.cmd === C.STITCH) M.stitch(p, s.x, s.y);
      else if (s.cmd === C.JUMP) M.jump(p, s.x, s.y);
      else if (s.cmd === C.TRIM) M.trim(p);
      else if (s.cmd === C.COLOR_CHANGE) M.colorChange(p);
      else if (s.cmd === C.STOP) M.stop(p);
      else if (s.cmd === C.SEQ_MODE) M.seqMode(p);
      else if (s.cmd === C.SEQ_EJECT) M.seqEject(p, s.x, s.y);
    }
  }

  function buildPattern() {
    const p = M.pattern($("projname") ? $("projname").value : "Tatreez");
    let curThread = -1;
    function threadFor(color) {
      const [r, g, b] = hexToRgb(color);
      let idx = p.threads.findIndex((t) => t.r === r && t.g === g && t.b === b);
      if (idx < 0) idx = M.addThread(p, r, g, b, color);
      if (curThread !== idx) {
        if (curThread >= 0 || p.stitches.length > 0) M.colorChange(p);
        curThread = idx;
      }
    }
    try {
      const ranges = [];
      for (const o of state.objects) {
        threadFor(o.kind === "stitchfile" ? (o.color || "#888888") : o.color);
        const s0 = p.stitches.length;
        appendCmds(p, objStitches(o));
        ranges.push({ start: s0, end: p.stitches.length, ring: o.ring || null });
        if (o.kind === "fill" && o.blend && o.blendColor && o.blendColor !== o.color) {
          // the blend pass switched threads inside the object; keep the tracker honest
          const [r2, g2, b2] = hexToRgb(o.blendColor);
          let idx = p.threads.findIndex((t) => t.r === r2 && t.g === g2 && t.b === b2);
          if (idx < 0) idx = M.addThread(p, r2, g2, b2, o.blendColor);
          curThread = idx;
        }
      }
      if ($("rmoverlap") && $("rmoverlap").checked) {
        S.removeOverlaps(p, ranges, { overlapInset: 0.8, trimAt: $("trimat") ? num("trimat") : 5.0 });
      }
      M.end(p);
      S.applyTies(p, { tieInOut: $("ties") ? $("ties").checked : true });
      state.pattern = p;
    } catch (err) {
      state.pattern = null;
      toast("تعذّر توليد الغرز: " + err.message, 6000);
    }
    state.dirty = false;
    updateStats();
    return p;
  }

  function num(id) {
    const v = parseFloat($(id).value);
    return isFinite(v) ? v : 0;
  }

  function updateStats() {
    const p = state.pattern;
    if (!p) { $("stats").textContent = ""; return; }
    const b = M.bounds(p);
    $("stats").textContent =
      M.countStitches(p) + " غرزة · " + p.threads.length + " لون · " +
      (b[2] - b[0]).toFixed(1) + "×" + (b[3] - b[1]).toFixed(1) + " مم";
    const max = p.stitches.length;
    $("simprogress").max = Math.max(1, max);
    if (state.sim.idx === Infinity) $("simprogress").value = max;
    $("health").innerHTML = healthHtml();
  }

  /* ---------- rendering ---------- */
  const cv = $("cv"), ctx = cv.getContext("2d");
  function resize() {
    const r = cv.parentElement.getBoundingClientRect();
    cv.width = r.width * (window.devicePixelRatio || 1);
    cv.height = r.height * (window.devicePixelRatio || 1);
    draw();
  }
  function toScreen(x, y) {
    const dpr = window.devicePixelRatio || 1;
    return [cv.width / 2 + (x * state.view.scale + state.view.ox) * dpr,
            cv.height / 2 + (-y * state.view.scale + state.view.oy) * dpr];
  }
  function toMm(sx, sy) {
    const dpr = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    const px = (sx - r.left) * dpr, py = (sy - r.top) * dpr;
    return [(px - cv.width / 2) / dpr / state.view.scale - state.view.ox / state.view.scale,
            -((py - cv.height / 2) / dpr / state.view.scale - state.view.oy / state.view.scale)];
  }

  function draw() {
    if (state.dirty && state.objects.length) buildPattern();
    if (state.dirty && !state.objects.length) { state.dirty = false; }
    ctx.fillStyle = "#10141a";
    ctx.fillRect(0, 0, cv.width, cv.height);
    drawGrid();
    if ($("showstitches").checked && state.pattern) drawStitches(state.pattern);
    else drawShapes();
    drawDraft();
  }

  function drawGrid() {
    const dpr = window.devicePixelRatio || 1;
    ctx.strokeStyle = "#1c2530";
    ctx.lineWidth = 1;
    const step = 10 * state.view.scale * dpr; // 10mm grid
    if (step > 4) {
      const cx = cv.width / 2 + state.view.ox * dpr, cy = cv.height / 2 + state.view.oy * dpr;
      for (let x = cx % step; x < cv.width; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cv.height); ctx.stroke(); }
      for (let y = cy % step; y < cv.height; y += step) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cv.width, y); ctx.stroke(); }
    }
    // hoop (selectable size) + overflow warning
    const hw = (state.hoop ? state.hoop.w : 100) / 2, hh = (state.hoop ? state.hoop.h : 100) / 2;
    const a = toScreen(-hw, -hh), b = toScreen(hw, hh);
    const over = state.pattern && (() => { const bb = M.bounds(state.pattern); return bb[0] < -hw || bb[2] > hw || bb[1] < -hh || bb[3] > hh; })();
    ctx.strokeStyle = over ? "#c05a3a" : "#3a4a5e";
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    ctx.setLineDash([]);
    ctx.fillStyle = over ? "#c05a3a" : "#3a4a5e";
    ctx.font = (11 * dpr) + "px sans-serif";
    ctx.fillText(state.hoop ? state.hoop.name : "100×100", a[0] + 4 * dpr, a[1] + 13 * dpr);
    // rulers (mm) along bottom and left edges
    const stepMm = state.view.scale * dpr >= 6 ? 10 : state.view.scale * dpr >= 2.4 ? 50 : 100;
    if (state.view.scale * dpr >= 1.2) {
      ctx.strokeStyle = "#2c3a4a"; ctx.fillStyle = "#4a5c72";
      ctx.font = (9 * dpr) + "px sans-serif";
      const mmAtPx = (px, py) => [(px - cv.width / 2) / dpr / state.view.scale - state.view.ox / state.view.scale,
                                  -((py - cv.height / 2) / dpr / state.view.scale - state.view.oy / state.view.scale)];
      const mmL = mmAtPx(0, 0)[0], mmR = mmAtPx(cv.width, 0)[0];
      const mmT = mmAtPx(0, 0)[1], mmB = mmAtPx(0, cv.height)[1];
      for (let x = Math.ceil(mmL / stepMm) * stepMm; x <= mmR; x += stepMm) {
        const sxp = toScreen(x, 0)[0];
        ctx.beginPath(); ctx.moveTo(sxp, cv.height); ctx.lineTo(sxp, cv.height - 6 * dpr); ctx.stroke();
        ctx.fillText(String(x), sxp + 2 * dpr, cv.height - 8 * dpr);
      }
      for (let y = Math.ceil(mmB / stepMm) * stepMm; y <= mmT; y += stepMm) {
        const syp = toScreen(0, y)[1];
        ctx.beginPath(); ctx.moveTo(0, syp); ctx.lineTo(6 * dpr, syp); ctx.stroke();
        ctx.fillText(String(y), 8 * dpr, syp - 2 * dpr);
      }
    }
  }

  function drawStitches(p) {
    const upto = Math.min($("simprogress").valueAsNumber || p.stitches.length, p.stitches.length);
    let ti = 0;
    let prev = null;
    ctx.lineWidth = Math.max(1, state.view.scale * 0.18);
    for (let i = 0; i < upto; i++) {
      const s = p.stitches[i];
      const col = p.threads[ti] || { r: 200, g: 200, b: 200 };
      if (s.cmd === C.COLOR_CHANGE) { ti = Math.min(ti + 1, p.threads.length - 1); prev = null; continue; }
      if (s.cmd === C.STOP) { prev = null; continue; }
      if (s.cmd === C.TRIM) { prev = null; continue; }
      if (s.cmd === C.SEQ_MODE) { continue; }
      if (s.cmd === C.END) break;
      const pt = toScreen(s.x, s.y);
      if (s.cmd === C.SEQ_EJECT) {
        // draw a sequin disc (nominal 5 mm) at the drop point
        ctx.strokeStyle = "rgb(" + col.r + "," + col.g + "," + col.b + ")";
        ctx.fillStyle = "rgba(" + col.r + "," + col.g + "," + col.b + ",0.35)";
        ctx.beginPath(); ctx.arc(pt[0], pt[1], Math.max(2, state.view.scale * 2.5), 0, 6.3);
        ctx.fill(); ctx.stroke();
        prev = pt;
        continue;
      }
      if (s.cmd === C.JUMP) {
        if (prev) {
          ctx.strokeStyle = "#5a6a7d66";
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(pt[0], pt[1]); ctx.stroke();
          ctx.setLineDash([]);
        }
        prev = pt;
        continue;
      }
      ctx.strokeStyle = "rgb(" + col.r + "," + col.g + "," + col.b + ")";
      ctx.beginPath();
      if (prev) ctx.moveTo(prev[0], prev[1]); else ctx.moveTo(pt[0], pt[1]);
      ctx.lineTo(pt[0], pt[1]);
      ctx.stroke();
      prev = pt;
    }
    $("simlabel").textContent = upto + " / " + p.stitches.length;
  }

  function drawShapes() {
    for (let i = 0; i < state.objects.length; i++) {
      const o = state.objects[i];
      ctx.strokeStyle = o.color || "#ccc";
      ctx.lineWidth = i === state.selected ? 3 : 1.5;
      const poly = (pts, close) => {
        ctx.beginPath();
        pts.forEach((pt, k) => { const q = toScreen(pt[0], pt[1]); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
        if (close) ctx.closePath();
        ctx.stroke();
      };
      if (o.kind === "fill" || o.kind === "outline" || o.kind === "cross" || o.kind === "applique") {
        poly(o.ring, true);
        if (o.holes) { ctx.setLineDash([4, 3]); for (const h of o.holes) poly(h, true); ctx.setLineDash([]); }
        if (o.kind === "applique") {
          // dashed preview of the cover border
          const g2 = EMB.geom, w2 = (o.appliqueWidth != null ? o.appliqueWidth : num("appwidth")) / 2;
          ctx.setLineDash([3, 3]);
          poly(g2.offsetRing(o.ring, w2), true);
          poly(g2.offsetRing(o.ring, -w2), true);
          ctx.setLineDash([]);
        }
      }
      else if (o.kind === "autosatin") poly(o.ring, true);
      else if (o.kind === "run") poly(o.pts, false);
      else if (o.kind === "sequin") {
        poly(o.pts, false);
        // exact sequin discs at each drop point
        const g2 = EMB.geom, op2 = objParams(o);
        const size = Math.max(2, op2.sequinSize || 5);
        const step = Math.max(size, op2.seqSpacing || size * 1.2);
        if (o.pts && o.pts.length >= 2) {
          for (const q of g2.resample(o.pts, step)) {
            const s = toScreen(q[0], q[1]);
            ctx.beginPath(); ctx.arc(s[0], s[1], (size / 2) * state.view.scale, 0, 6.3);
            ctx.stroke();
          }
        }
      }
      else if (o.kind === "rawstitches") {
        ctx.lineWidth = 1;
        for (const seg of o.segs) poly(seg, false);
        ctx.lineWidth = i === state.selected ? 3 : 1.5;
      }
      else if (o.kind === "satin") { poly(o.railA, false); poly(o.railB, false); }
      else if (o.kind === "fillrows") {
        ctx.lineWidth = 1;
        for (const row of o.rows) poly(row, false);
      }
    }
    // vertex markers of the selected object in edit mode
    if (state.tool === "edit" && state.selected >= 0) {
      const o = state.objects[state.selected];
      if (o) {
        const parts = o.ring ? [o.ring].concat(o.holes || []) : o.railA ? [o.railA, o.railB] : o.pts ? [o.pts] : [];
        ctx.fillStyle = "#d9a441";
        for (const part of parts) for (const pt of part) {
          const q = toScreen(pt[0], pt[1]);
          ctx.fillRect(q[0] - 3, q[1] - 3, 6, 6);
        }
      }
    }
  }

  function drawDraft() {
    if (!state.draft.length) return;
    ctx.strokeStyle = "#d9a441";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    state.draft.forEach((pt, k) => { const q = toScreen(pt[0], pt[1]); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); });
    ctx.stroke();
    ctx.setLineDash([]);
    for (const pt of state.draft) {
      const q = toScreen(pt[0], pt[1]);
      ctx.fillStyle = "#d9a441";
      ctx.fillRect(q[0] - 3, q[1] - 3, 6, 6);
    }
  }

  /* ---------- interaction (pointer events: mouse + touch + pinch) ---------- */
  let panning = null;
  let dragVtx = null; // {part, idx} vertex being dragged in edit mode
  const pointers = new Map(); // active pointerId -> {x,y}
  let pinch = null; // {d, scale, cx, cy, ox, oy}
  let lastTap = { t: 0, x: 0, y: 0 };
  let lastTouchDbl = 0; // guard so a touch double-tap isn't also handled by dblclick

  function toolDown(pt, e) {
    if (state.tool === "pan") { panning = { x: e.clientX, y: e.clientY, ox: state.view.ox, oy: state.view.oy }; return; }
    if (state.tool === "zoom") { state.view.scale = Math.min(60, state.view.scale * 1.25); draw(); return; }
    if (["run", "fill", "satin", "cross", "applique", "sequin"].includes(state.tool)) {
      state.draft.push(snapPt(pt));
      draw();
    } else if (state.tool === "select") {
      selectAt(pt);
    } else if (state.tool === "edit") {
      state.lastEditPt = pt;
      dragVtx = findVertex(pt);
      if (dragVtx) snapshot();
      else selectAt(pt);
      draw();
    }
  }
  cv.addEventListener("pointerdown", (e) => {
    if (cv.setPointerCapture) try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [p1, p2] = [...pointers.values()];
      pinch = { d: Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y)), scale: state.view.scale,
                cx: (p1.x + p2.x) / 2, cy: (p1.y + p2.y) / 2, ox: state.view.ox, oy: state.view.oy };
      panning = null; dragVtx = null;
      return;
    }
    if (pointers.size > 1) return;
    if (e.pointerType === "touch") {
      const now = performance.now();
      if (now - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 28) {
        lastTap = { t: 0, x: 0, y: 0 };
        lastTouchDbl = now;
        pointers.delete(e.pointerId);
        if (state.tool === "edit") insertVertexAt(toMm(e.clientX, e.clientY));
        else finishDraft();
        return;
      }
      lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
    toolDown(toMm(e.clientX, e.clientY), e);
  });
  function findVertex(pt) {
    const o = state.objects[state.selected];
    if (!o) return null;
    const parts = o.ring ? [o.ring].concat(o.holes || []) : o.railA ? [o.railA, o.railB] : o.segs ? o.segs : o.pts ? [o.pts] : [];
    let best = null, bd = Math.max(1.2, 8 / state.view.scale); // mm tolerance
    for (const part of parts) {
      for (let i = 0; i < part.length; i++) {
        const d = Math.hypot(part[i][0] - pt[0], part[i][1] - pt[1]);
        if (d < bd) { bd = d; best = { part, idx: i }; }
      }
    }
    return best;
  }
  window.addEventListener("pointermove", (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const dpr = window.devicePixelRatio || 1;
      const [p1, p2] = [...pointers.values()];
      const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (d > 0) state.view.scale = Math.max(0.5, Math.min(60, pinch.scale * d / pinch.d));
      state.view.ox = pinch.ox + ((p1.x + p2.x) / 2 - pinch.cx) / dpr;
      state.view.oy = pinch.oy + ((p1.y + p2.y) / 2 - pinch.cy) / dpr;
      draw();
      return;
    }
    if (panning) {
      const dpr = window.devicePixelRatio || 1;
      state.view.ox = panning.ox + (e.clientX - panning.x) / dpr;
      state.view.oy = panning.oy + (e.clientY - panning.y) / dpr;
      draw();
    } else if (dragVtx) {
      const pt = toMm(e.clientX, e.clientY);
      dragVtx.part[dragVtx.idx] = pt;
      state.dirty = true;
      draw();
    }
  });
  function pointerEnd(e) {
    pointers.delete(e.pointerId);
    if (pinch && pointers.size < 2) pinch = null;
    panning = null; dragVtx = null;
  }
  window.addEventListener("pointerup", pointerEnd);
  window.addEventListener("pointercancel", pointerEnd);
  cv.addEventListener("dblclick", (e) => {
    if (performance.now() - lastTouchDbl < 500) return; // already handled as touch double-tap
    if (state.tool === "edit") { insertVertexAt(toMm(e.clientX, e.clientY)); return; }
    finishDraft();
  });
  cv.addEventListener("wheel", (e) => {
    e.preventDefault();
    state.view.scale = Math.max(0.5, Math.min(60, state.view.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
    draw();
  }, { passive: false });
  /* Insert a vertex into the nearest edge of the selected object (edit mode). */
  function insertVertexAt(pt) {
    const o = state.objects[state.selected];
    if (!o) return;
    const parts = o.ring ? [o.ring].concat(o.holes || []) : o.railA ? [o.railA, o.railB] : o.segs ? o.segs : o.pts ? [o.pts] : [];
    const tol = Math.max(1.5, 10 / state.view.scale);
    let best = null, bd = tol;
    for (const part of parts) {
      for (let i = 0; i < part.length - 1; i++) {
        const a = part[i], b = part[i + 1];
        const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
        if (L2 < 1e-9) continue;
        let t = ((pt[0] - a[0]) * (b[0] - a[0]) + (pt[1] - a[1]) * (b[1] - a[1])) / L2;
        t = Math.max(0, Math.min(1, t));
        const px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t;
        const d = Math.hypot(px - pt[0], py - pt[1]);
        if (d < bd) { bd = d; best = { part, idx: i + 1 }; }
      }
    }
    if (best) {
      snapshot();
      best.part.splice(best.idx, 0, pt);
      state.dirty = true;
      draw();
      toast("أُضيفت نقطة — اسحبها لمكانها");
    }
  }

  /* Delete the vertex nearest the last edit click (edit mode, Delete key). */
  function deleteVertexNear() {
    const o = state.objects[state.selected];
    if (!o || !state.lastEditPt) return;
    const minLen = (part) => (o.railA || o.segs ? 2 : o.pts && !o.ring ? 2 : 3);
    const v = findVertex(state.lastEditPt);
    if (!v) return;
    if (v.part.length <= minLen(v.part)) { toast("لا يمكن حذف المزيد — الشكل يحتاج " + minLen(v.part) + " نقاط على الأقل"); return; }
    snapshot();
    v.part.splice(v.idx, 1);
    state.dirty = true;
    draw();
  }

  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA")) return;
    if (e.key === "Enter") finishDraft();
    if (e.key === "Escape") { state.draft = []; state.railA = null; state.draftRail = 0; draw(); }
    if ((e.key === "Delete" || e.key === "Backspace") && state.tool === "edit") { deleteVertexNear(); return; }
    if (e.key === "Delete" && state.selected >= 0) { snapshot(); state.objects.splice(state.selected, 1); state.selected = -1; refresh(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); redo(); }
    if (!e.ctrlKey && !e.metaKey) {
      const map = { v: "select", e: "edit", r: "run", s: "satin", f: "fill", x: "cross", a: "applique", t: "sequin" };
      const t = map[e.key.toLowerCase()];
      if (t) {
        const btn = document.querySelector('#tools [data-tool="' + t + '"]');
        if (btn) btn.click();
      }
    }
  });

  function finishDraft() {
    if (state.tool === "run" && state.draft.length >= 2) {
      snapshot();
      state.objects.push({ kind: "run", pts: state.draft.slice(), color: $("curcolor").value });
      state.draft = [];
    } else if (state.tool === "sequin" && state.draft.length >= 2) {
      snapshot();
      state.objects.push({ kind: "sequin", pts: state.draft.slice(), color: $("curcolor").value });
      state.draft = [];
    } else if (["fill", "cross", "applique"].includes(state.tool) && state.draft.length >= 3) {
      snapshot();
      state.objects.push({ kind: state.tool, ring: state.draft.slice(), color: $("curcolor").value, fillAngle: 45 });
      state.draft = [];
    } else if (state.tool === "satin") {
      if (state.draftRail === 0 && state.draft.length >= 2) {
        state.railA = state.draft.slice();
        state.draft = [];
        state.draftRail = 1;
        toast("الآن ارسم الضلع الثاني ثم اضغط إدخال");
      } else if (state.draftRail === 1 && state.draft.length >= 2) {
        snapshot();
        state.objects.push({ kind: "satin", railA: state.railA, railB: state.draft.slice(), color: $("curcolor").value });
        state.draft = []; state.railA = null; state.draftRail = 0;
      }
    }
    refresh();
  }

  function selectAt(pt) {
    let best = -1, bd = 3; // mm tolerance
    for (let i = 0; i < state.objects.length; i++) {
      const o = state.objects[i];
      const pts = o.ring || o.pts || o.railA || (o.segs && o.segs[0]) || (o.rows && o.rows[0]) || [];
      for (const q of pts) {
        const d = Math.hypot(q[0] - pt[0], q[1] - pt[1]);
        if (d < bd) { bd = d; best = i; }
      }
    }
    state.selected = best;
    refreshObjList();
    syncParamsFromSelection();
    draw();
  }

  document.querySelectorAll("#tools [data-tool]").forEach((b) => {
    b.addEventListener("click", () => {
      document.querySelectorAll("#tools [data-tool]").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      state.tool = b.dataset.tool;
      state.draft = []; state.railA = null; state.draftRail = 0;
      cv.style.cursor = state.tool === "pan" ? "grab" : "crosshair";
      draw();
    });
  });

  /* ---------- side panel ---------- */
  function refreshObjList() {
    const el = $("objlist");
    el.innerHTML = "";
    state.objects.forEach((o, i) => {
      const d = document.createElement("div");
      d.className = "obj" + (i === state.selected ? " sel" : "");
      const sw = document.createElement("span");
      sw.className = "sw"; sw.style.background = o.color || "#888";
      const nm = document.createElement("span");
      nm.className = "nm";
      nm.textContent = (i + 1) + ". " + (KIND_AR[o.kind] || o.kind);
      const mk = (label, title, fn) => {
        const b = document.createElement("button");
        b.textContent = label; b.title = title;
        b.addEventListener("click", (ev) => { ev.stopPropagation(); fn(); });
        return b;
      };
      const up = mk("▲", "تقدّم في الترتيب (يُخاط أولًا)", () => {
        if (i <= 0) return;
        snapshot();
        [state.objects[i - 1], state.objects[i]] = [state.objects[i], state.objects[i - 1]];
        if (state.selected === i) state.selected = i - 1;
        refresh();
      });
      const down = mk("▼", "تأخّر في الترتيب", () => {
        if (i >= state.objects.length - 1) return;
        snapshot();
        [state.objects[i + 1], state.objects[i]] = [state.objects[i], state.objects[i + 1]];
        if (state.selected === i) state.selected = i + 1;
        refresh();
      });
      const dup = mk("⧉", "نسخة مكررة", () => {
        snapshot();
        const copy = JSON.parse(JSON.stringify(o, strip));
        const shift = (pts) => pts && pts.forEach((pt) => { pt[0] += 3; pt[1] += 3; });
        shift(copy.ring); shift(copy.pts); shift(copy.railA); shift(copy.railB);
        (copy.holes || []).forEach(shift);
        if (copy.rows) copy.rows.forEach(shift);
        state.objects.splice(i + 1, 0, copy);
        refresh();
      });
      const del = mk("حذف", "حذف العنصر", () => {
        snapshot();
        state.objects.splice(i, 1);
        if (state.selected >= i) state.selected--;
        refresh();
      });
      d.appendChild(sw); d.appendChild(nm); d.appendChild(up); d.appendChild(down); d.appendChild(dup); d.appendChild(del);
      d.addEventListener("click", () => { state.selected = i; refreshObjList(); syncParamsFromSelection(); draw(); });
      el.appendChild(d);
    });
  }

  function syncParamsFromSelection() {
    const o = state.objects[state.selected];
    if (!o) return;
    if (o.density != null) $("density").value = o.density;
    if (o.stitchLength != null) $("stitchlen").value = o.stitchLength;
    if (o.fillAngle != null) $("fillangle").value = o.fillAngle;
    if (o.fillAngleEnd != null) $("fillangleend").value = o.fillAngleEnd;
    if (o.pullComp != null) $("pullcomp").value = o.pullComp;
    if (o.underlay != null) $("underlay").checked = o.underlay;
    if (o.motif != null) $("motif").value = o.motif;
    if (o.runStyle != null) $("runstyle").value = o.runStyle;
    if (o.fillStyle != null) $("fillstyle").value = o.fillStyle;
    $("blendon").checked = !!o.blend;
    if (o.blendColor) $("blendcolor").value = o.blendColor;
    syncParamLabels();
  }

  function syncParamLabels() {
    $("densval").textContent = num("density");
    $("slenval").textContent = num("stitchlen");
    $("angval").textContent = num("fillangle");
    $("angendval").textContent = num("fillangleend");
    $("pcval").textContent = num("pullcomp");
  }

  ["density", "stitchlen", "fillangle", "fillangleend", "pullcomp", "underlay", "motif", "runstyle", "fillstyle"].forEach((id) => {
    $(id).addEventListener("input", () => {
      syncParamLabels();
      const o = state.objects[state.selected];
      if (o) {
        o.density = num("density");
        o.stitchLength = num("stitchlen");
        o.fillAngle = num("fillangle");
        o.fillAngleEnd = num("fillangleend");
        o.pullComp = num("pullcomp");
        o.underlay = $("underlay").checked;
        o.motif = $("motif").value;
        o.runStyle = $("runstyle").value;
        o.fillStyle = $("fillstyle").value;
        o._cache = null;
      }
      state.dirty = true;
      draw();
    });
  });
  ["blendon", "blendcolor"].forEach((id) => {
    $(id).addEventListener("input", () => {
      const o = state.objects[state.selected];
      if (o) {
        o.blend = $("blendon").checked;
        o.blendColor = $("blendcolor").value;
        o._cache = null;
      }
      state.dirty = true;
      draw();
    });
  });
  $("curcolor").addEventListener("input", () => {
    const o = state.objects[state.selected];
    if (o) { o.color = $("curcolor").value; refresh(); }
  });
  $("showstitches").addEventListener("input", draw);
  ["cellsize", "appwidth"].forEach((id) => {
    $(id).addEventListener("input", () => {
      const o = state.objects[state.selected];
      if (o) { o.cell = num("cellsize"); o.appliqueWidth = num("appwidth"); }
      state.dirty = true;
      draw();
    });
  });
  // snapshot pre-edit state for undo (throttled; focus/pointerdown fire before input)
  let lastSnap = 0;
  function snapshotPre() {
    const now = Date.now();
    if (now - lastSnap < 500) return;
    lastSnap = now;
    snapshot();
  }
  ["density", "stitchlen", "fillangle", "fillangleend", "pullcomp", "motif", "runstyle", "fillstyle", "underlay", "cellsize", "appwidth", "curcolor"].forEach((id) => {
    $(id).addEventListener("focus", snapshotPre);
    $(id).addEventListener("pointerdown", snapshotPre);
  });

  function refresh() { state.dirty = true; refreshObjList(); draw(); autosave(); }

  /* ---------- undo/redo + autosave ---------- */
  const undoStack = [], redoStack = [];
  const strip = (k, v) => (k === "_cache" ? undefined : v);
  function snapshot() {
    try {
      undoStack.push(JSON.stringify(state.objects, strip));
      if (undoStack.length > 50) undoStack.shift();
      redoStack.length = 0;
    } catch (e) { /* non-serializable object: skip undo for it */ }
  }
  function undo() {
    if (!undoStack.length) { toast("لا شيء للتراجع عنه"); return; }
    try {
      redoStack.push(JSON.stringify(state.objects, strip));
      state.objects = JSON.parse(undoStack.pop());
      state.selected = -1;
      refresh();
    } catch (e) { toast("تعذّر التراجع"); }
  }
  function redo() {
    if (!redoStack.length) { toast("لا شيء لإعادته"); return; }
    try {
      undoStack.push(JSON.stringify(state.objects, strip));
      state.objects = JSON.parse(redoStack.pop());
      state.selected = -1;
      refresh();
    } catch (e) { toast("تعذّرت الإعادة"); }
  }
  /* header/tool buttons (touch-friendly equivalents of keyboard shortcuts) */
  $("undobtn").addEventListener("click", undo);
  $("redobtn").addEventListener("click", redo);
  $("finishbtn").addEventListener("click", () => { finishDraft(); });
  $("delvtxbtn").addEventListener("click", () => {
    if (state.tool !== "edit") { toast("فعّل أداة «تحرير النقاط» ثم المس بجانب النقطة"); return; }
    if (!state.lastEditPt) { toast("المس بجانب النقطة التي تريد حذفها أولًا"); return; }
    deleteVertexNear();
  });
  $("sidebtn").addEventListener("click", () => $("side").classList.toggle("open"));
  function autosave() {
    clearTimeout(autosave.t);
    autosave.t = setTimeout(() => {
      try { localStorage.setItem("tatreez-autosave", JSON.stringify({ version: 1, objects: state.objects }, strip)); }
      catch (e) { /* storage full or blocked: ignore */ }
    }, 800);
  }
  function restoreAutosave() {
    try {
      const raw = localStorage.getItem("tatreez-autosave");
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data.objects || !data.objects.length) return false;
      state.objects = data.objects;
      refresh();
      toast("استُعيد آخر مشروع محفوظ تلقائيًا — احفظ نسخة JSON للأرشيف", 5000);
      return true;
    } catch (e) { return false; }
  }

  function toast(msg, ms) {
    const m = $("msg");
    m.classList.remove("hidden");
    m.querySelector("span").textContent = msg;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => m.classList.add("hidden"), ms || 3500);
  }

  /* ---------- image auto-digitize ---------- */
  $("imgfile").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      const maxW = 400;
      const scale = Math.min(1, maxW / img.width);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      state.img = { data: c.getContext("2d").getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      state.regions = null;
      $("regions").innerHTML = "";
      $("addregions").classList.add("hidden");
      $("imgopts").classList.remove("hidden");
      toast("تم تحميل الصورة — اضغط «تحليل الصورة»");
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(f);
  });

  $("analyze").addEventListener("click", () => {
    if (!state.img) return;
    const photoMode = $("imgphoto").checked;
    if (photoMode && (!$("imgcolors").value || num("imgcolors") < 5)) $("imgcolors").value = "8";
    const regions = EMB.autodigitize.analyze(
      state.img.data, state.img.w, state.img.h,
      Math.max(10, num("imgwidth") || 80),
      Math.max(1, Math.min(12, num("imgcolors") || 4)),
      $("imgskipbg").checked,
      { photo: photoMode }
    );
    state.regions = regions;
    const el = $("regions");
    el.innerHTML = "";
    if (!regions.length) { toast("لم تُوجد مناطق واضحة — جرّب زيادة عدد الألوان أو إلغاء تجاهل الخلفية"); return; }
    regions.forEach((r, i) => {
      const d = document.createElement("div");
      d.className = "region";
      const sw = document.createElement("span");
      sw.className = "sw"; sw.style.cssText = "width:16px;height:16px;border-radius:4px;display:inline-block;background:rgb(" + r.color.join(",") + ")";
      const sel = document.createElement("select");
      sel.innerHTML = '<option value="fill">تعبئة</option><option value="autosatin">ساتان تلقائي (رفيع)</option><option value="outline">حدود فقط</option><option value="none">تجاهل</option>';
      sel.value = ($("imgphoto").checked) ? "fill" : (r.thin ? "autosatin" : "fill");
      const info = document.createElement("span");
      info.textContent = r.areaMm2.toFixed(0) + " مم²" + (r.holes && r.holes.length ? " · " + r.holes.length + " ثقب" : "") + " · زاوية " + r.suggestedFillAngle.toFixed(0) + "°";
      d.appendChild(sw); d.appendChild(sel); d.appendChild(info);
      el.appendChild(d);
    });
    $("addregions").classList.remove("hidden");
    toast("وُجدت " + regions.length + " منطقة — راجع الأنواع ثم «أضف المناطق»" +
      ($("imgphoto").checked ? " · PhotoStitch: مرتّبة فاتح→غامق، كلها تعبئة" : ""));
  });

  $("addregions").addEventListener("click", () => {
    if (!state.regions) return;
    snapshot();
    const sels = $("regions").querySelectorAll("select");
    let added = 0;
    state.regions.forEach((r, i) => {
      const v = sels[i].value;
      if (v === "none") return;
      const color = "#" + r.color.map((x) => x.toString(16).padStart(2, "0")).join("");
      if (v === "fill") {
        state.objects.push({ kind: "fill", ring: r.ring, holes: r.holes && r.holes.length ? r.holes : null, color, fillAngle: r.thin ? r.suggestedFillAngle : 45 });
      } else if (v === "autosatin") {
        state.objects.push({ kind: "autosatin", ring: r.ring, color });
      } else {
        state.objects.push({ kind: "outline", ring: r.ring, holes: r.holes && r.holes.length ? r.holes : null, color });
      }
      added++;
    });
    refresh();
    toast("أُضيفت " + added + " منطقة للمشروع");
  });

  /* ---------- SVG import ---------- */
  $("svgfile").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const res = EMB.svgimport.parse(String(rd.result), 80, 0.3);
        snapshot();
        const color = $("curcolor").value;
        for (const pts of res.paths) state.objects.push({ kind: "run", pts, color });
        refresh();
        toast("استُوردت " + res.paths.length + " مسارات من SVG");
      } catch (err) { toast("تعذر قراءة SVG: " + err.message); }
    };
    rd.readAsText(f);
  });

  /* ---------- lettering ---------- */
  EMB.lettering.FONTS.forEach((f) => {
    const op = document.createElement("option");
    op.value = f; op.textContent = f;
    $("lfont").appendChild(op);
  });
  $("ladd").addEventListener("click", () => {
    const text = $("ltext").value.trim();
    if (!text) { toast("اكتب نصًا أولًا"); return; }
    try {
      const res = EMB.lettering.toObjects(text, $("lfont").value, Math.max(5, num("lsize") || 25), {
        type: $("ltype").value,
        bold: $("lbold").checked,
        spacingMm: num("lspacing") || 0,
        density: num("density"),
        stitchLength: num("stitchlen"),
        angleDeg: num("fillangle"),
        baseline: $("lbaseline") ? $("lbaseline").value : "none",
        baselineAmp: num("lbaseamp") || 8,
      });
      const color = $("curcolor").value;
      snapshot();
      for (const o of res.objects) { o.color = color; state.objects.push(o); }
      refresh();
      toast("أُضيف النص (" + res.objects.length + " عنصر، العرض " + res.widthMm.toFixed(0) + " مم)");
    } catch (err) { toast("تعذر توليد النص: " + err.message); }
  });

  /* ---------- stamps (shape library) ---------- */
  Object.keys(EMB.stamps.SHAPES).forEach((k) => {
    const op3 = document.createElement("option");
    op3.value = k; op3.textContent = EMB.stamps.SHAPES[k].ar;
    $("stampsel").appendChild(op3);
  });
  $("stampadd").addEventListener("click", () => {
    try {
      const ring = EMB.stamps.ring($("stampsel").value, num("stampsize") || 35);
      const kind = $("stampkind").value;
      const o = { kind: kind === "contour" ? "fill" : kind, ring, color: $("curcolor").value };
      if (kind === "contour") o.fillStyle = "contour";
      if (kind === "autosatin") o.density = 0.35;
      snapshot();
      state.objects.push(o);
      state.selected = state.objects.length - 1;
      refresh();
      const n = objStitches(o).filter((s) => s.cmd === C.STITCH).length;
      if (n === 0) {
        toast("⚠ الشكل أعرض من قدرة الساتان (~١٠ مم) — غيّر الأسلوب إلى تعبئة أو صغّر الحجم");
      } else {
        toast("أُضيف الشكل — عدّل إعداداته من لوحة الغرز");
      }
    } catch (err) { toast("تعذر توليد الشكل: " + err.message); }
  });

  /* ---------- hoop + health panel ---------- */
  S.HOOPS.forEach((h, i2) => {
    const op2 = document.createElement("option");
    op2.value = i2; op2.textContent = h.name + " مم";
    $("hoopsel").appendChild(op2);
  });
  state.hoop = S.HOOPS[0];
  $("hoopsel").addEventListener("change", () => { state.hoop = S.HOOPS[$("hoopsel").value | 0]; draw(); updateStats(); });
  $("machspeed").addEventListener("change", updateStats);

  function healthHtml() {
    const p = state.pattern;
    if (!p || !p.stitches.length) return "";
    const a = S.analyzePattern(p, parseInt($("machspeed").value, 10) || 600);
    const mm = Math.floor(a.seconds / 60), ss = a.seconds % 60;
    const rows = [
      "الغرز: " + a.stitches,
      "طول الغرزة: وسط " + a.avgLen.toFixed(2) + " · أقصر " + a.minLen.toFixed(2) + " · أطول " + a.maxLen.toFixed(2) + " مم",
      "قفزات: " + a.jumps + " · قصّات: " + a.trims + " · تبديلات لون: " + a.changes + (a.stops ? " · توقفات: " + a.stops : "") + (a.sequins ? " · ترتر: " + a.sequins : ""),
      "الزمن التقديري عند " + ($("machspeed").value) + " غ/د: " + mm + " د " + ss + " ث",
    ];
    const warn = [];
    if (a.maxLen > 12) warn.push("⚠ توجد غرز أطول من ١٢ مم — خطر شدّ الخيط؛ قسّمها أو زد الكثافة");
    if (a.shortCount > Math.max(20, a.stitches * 0.03)) warn.push("⚠ غرز قصيرة جدًا كثيرة (" + a.shortCount + ") — قد تثقب القماش أو تكسر الإبرة؛ زد الكثافة أو بسّط الشكل");
    const b = M.bounds(p), hw = state.hoop.w / 2, hh = state.hoop.h / 2;
    if (b[0] < -hw || b[2] > hw || b[1] < -hh || b[3] > hh) warn.push("⚠ التصميم يتجاوز الطوق المحدد (" + state.hoop.name + " مم)");
    if (a.changes > 8) warn.push("⚠ تبديلات لون كثيرة (" + a.changes + ") — فكّر بدمج عناصر نفس اللون");
    return rows.join("<br>") + (warn.length ? '<br><span style="color:#e8a03f">' + warn.join("<br>") + "</span>" : "");
  }

  /* ---------- explode to raw stitches ---------- */
  $("explode").addEventListener("click", () => {
    const o = state.objects[state.selected];
    if (!o) { toast("حدّد عنصرًا أولًا"); return; }
    if (o.kind === "rawstitches" || o.kind === "stitchfile") { toast("هذا العنصر غرز بالفعل"); return; }
    snapshot();
    const cmds = objStitches(o);
    const segs = [];
    let cur = null;
    for (const s of cmds) {
      if (s.cmd === C.STITCH) {
        if (!cur) { cur = []; segs.push(cur); }
        cur.push([s.x, s.y]);
      } else if (s.cmd === C.JUMP || s.cmd === C.TRIM || s.cmd === C.COLOR_CHANGE || s.cmd === C.STOP) {
        cur = null;
        if (s.cmd === C.JUMP && s.x != null) { cur = [[s.x, s.y]]; segs.push(cur); }
      }
    }
    const nPts = segs.reduce((a2, sg) => a2 + sg.length, 0);
    state.objects[state.selected] = { kind: "rawstitches", segs, color: o.color };
    refresh();
    toast("حُوّل إلى " + nPts + " نقطة غرزة في " + segs.length + " مقطع — عدّلها بأداة تحرير النقاط", 5000);
  });

  /* ---------- batch export ---------- */
  $("exp-all").addEventListener("click", () => {
    if (!state.objects.length) { toast("المشروع فارغ"); return; }
    const fmts = ["dst", "pes", "pes6", "jef", "exp", "vp3", "xxx"];
    const lines = [];
    for (const f of fmts) lines.push(exportFmt(f, true));
    $("verify").innerHTML = lines.join("<br>");
    toast("صُدّرت " + fmts.length + " ملفات — تحقق من تنزيلات المتصفح", 5000);
  });

  /* ---------- design transforms (selected object) ---------- */
  function pointLists(o) {
    const lists = [];
    if (o.ring) lists.push(o.ring);
    (o.holes || []).forEach((h) => lists.push(h));
    if (o.pts) lists.push(o.pts);
    if (o.railA) { lists.push(o.railA); lists.push(o.railB); }
    (o.rows || []).forEach((r) => lists.push(r));
    (o.segs || []).forEach((sg) => lists.push(sg));
    return lists;
  }
  function xformSelected(f) {
    const o = state.objects[state.selected];
    if (!o) { toast("حدّد عنصرًا أولًا"); return null; }
    snapshot();
    if (o.kind === "stitchfile") {
      for (const s of o.pattern.stitches) { if (s.x != null) { const q = f([s.x, s.y]); s.x = q[0]; s.y = q[1]; } }
    } else {
      for (const L of pointLists(o)) for (let i = 0; i < L.length; i++) L[i] = f(L[i]);
    }
    refresh();
    return o;
  }
  function objBounds(o) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const eat = (p) => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
    if (o.kind === "stitchfile") { for (const s of o.pattern.stitches) if (s.x != null) eat([s.x, s.y]); }
    else for (const L of pointLists(o)) for (const p of L) eat(p);
    return x0 === Infinity ? null : [x0, y0, x1, y1];
  }
  $("xscale").addEventListener("click", () => {
    const k = (parseFloat($("scalepct").value) || 100) / 100;
    if (k <= 0.05 || k > 10) { toast("نسبة غير معقولة"); return; }
    const o = xformSelected((p) => [p[0] * k, p[1] * k]);
    if (!o) return;
    if ((o.kind === "rawstitches" || o.kind === "stitchfile") && Math.abs(k - 1) > 0.08)
      toast("تنبيه: غرز خام/ملف غرز — الكثافة تغيّرت مع التكبير؛ الأفضل تكبير العناصر القابلة للإعداد قبل التحويل", 5000);
    else toast("كُبّر العنصر " + Math.round(k * 100) + "%");
  });
  $("xscaleall").addEventListener("click", () => {
    const k = (parseFloat($("scaleallpct").value) || 100) / 100;
    if (k <= 0.05 || k > 10) { toast("نسبة غير معقولة"); return; }
    if (!state.objects.length) { toast("المشروع فارغ"); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, any = false;
    for (const o of state.objects) {
      const b = objBounds(o);
      if (b) { any = true; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
    }
    if (!any) return;
    snapshot();
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const f = (p) => [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k];
    let rawWarn = false;
    for (const o of state.objects) {
      if (o.kind === "stitchfile") {
        for (const s of o.pattern.stitches) { if (s.x != null) { const q = f([s.x, s.y]); s.x = q[0]; s.y = q[1]; } }
        if (Math.abs(k - 1) > 0.08) rawWarn = true;
      } else {
        for (const L of pointLists(o)) for (let i = 0; i < L.length; i++) L[i] = f(L[i]);
        if (o.kind === "rawstitches" && Math.abs(k - 1) > 0.08) rawWarn = true;
      }
      o._cache = null;
    }
    refresh();
    toast(rawWarn
      ? "حُجّم التصميم كاملًا — تنبيه: العناصر الخام/ملفات الغرز تغيّرت كثافتها مع التحجيم"
      : "حُجّم التصميم كاملًا " + Math.round(k * 100) + "% وأُعيد توليد الغرز بنفس الكثافة");
  });
  $("xrot").addEventListener("click", () => {
    const deg = parseFloat($("rotdeg").value) || 0;
    const o0 = state.objects[state.selected];
    if (!o0) { toast("حدّد عنصرًا أولًا"); return; }
    const b = objBounds(o0); if (!b) return;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const a = (deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    xformSelected((p) => {
      const dx = p[0] - cx, dy = p[1] - cy;
      return [cx + dx * ca - dy * sa, cy + dx * sa + dy * ca];
    });
    toast("دُوّر العنصر " + deg + "°");
  });
  $("xmirrorh").addEventListener("click", () => {
    const o0 = state.objects[state.selected];
    if (!o0) { toast("حدّد عنصرًا أولًا"); return; }
    const b = objBounds(o0); if (!b) return;
    const cx = (b[0] + b[2]) / 2;
    xformSelected((p) => [2 * cx - p[0], p[1]]);
    toast("عُكس العنصر أفقيًا");
  });
  $("xmirrorv").addEventListener("click", () => {
    const o0 = state.objects[state.selected];
    if (!o0) { toast("حدّد عنصرًا أولًا"); return; }
    const b = objBounds(o0); if (!b) return;
    const cy = (b[1] + b[3]) / 2;
    xformSelected((p) => [p[0], 2 * cy - p[1]]);
    toast("عُكس العنصر عموديًا");
  });
  $("xcenter").addEventListener("click", () => {
    const o0 = state.objects[state.selected];
    if (!o0) { toast("حدّد عنصرًا أولًا"); return; }
    const b = objBounds(o0); if (!b) return;
    const dx = -(b[0] + b[2]) / 2, dy = -(b[1] + b[3]) / 2;
    xformSelected((p) => [p[0] + dx, p[1] + dy]);
    toast("وُسّط العنصر في الطوق");
  });
  $("echobtn").addEventListener("click", () => {
    const o = state.objects[state.selected];
    if (!o) { toast("حدّد عنصرًا أولًا"); return; }
    if (!o.ring) { toast("الأطياف تعمل على العناصر ذات المحيط (تعبئة/حدود/ساتان تلقائي/صليبي/أبليكيه)"); return; }
    const n = Math.max(1, Math.min(12, $("echocount").value | 0));
    const sp = Math.max(0.5, num("echospace") || 2);
    const g = EMB.geom;
    snapshot();
    let added = 0;
    for (let i = 1; i <= n; i++) {
      const off = g.offsetRing(o.ring, i * sp, true);
      if (off.length < 3 || !(Math.abs(g.polygonArea(off)) > Math.abs(g.polygonArea(o.ring)))) continue;
      state.objects.push({ kind: "outline", ring: off, color: o.color || $("curcolor").value });
      added++;
    }
    refresh();
    toast(added ? "أُضيفت " + added + " أطياف حول العنصر — تُخاط بعده بالترتيب" : "تعذر توليد الأطياف لهذا الشكل");
  });
  $("basting").addEventListener("click", () => {
    if (!state.objects.length) { toast("المشروع فارغ"); return; }
    const p = state.dirty ? buildPattern() : state.pattern;
    if (!p) return;
    const b = M.bounds(p), m2 = 3;
    snapshot();
    state.objects.push({
      kind: "run",
      pts: [[b[0] - m2, b[1] - m2], [b[2] + m2, b[1] - m2], [b[2] + m2, b[3] + m2], [b[0] - m2, b[3] + m2], [b[0] - m2, b[1] - m2]],
      color: "#7f8c9b", stitchLength: 5,
    });
    state.selected = state.objects.length - 1;
    refresh();
    toast("أُضيف إطار تثبيت بغرز ٥ مم — يُخاط أولًا إن بقي أول العناصر، انقله بالترتيب ▲▼");
  });
  // styled file pickers: show chosen name
  ["imgfile", "svgfile", "desfile"].forEach((id) => {
    const inp = $(id), nm = $(id + "-name");
    if (inp && nm) inp.addEventListener("change", () => { nm.textContent = inp.files[0] ? inp.files[0].name : ""; });
  });

  /* ---------- color-change optimizer + PNG preview + snap ---------- */
  $("optcolors").addEventListener("click", () => {
    if (state.objects.length < 2) { toast("أضف عنصرين على الأقل"); return; }
    const before = EMB.optimize.colorChanges(state.objects);
    const travelBefore = EMB.optimize.totalTravel(state.objects);
    const grouped = EMB.optimize.nearestWithinColor(EMB.optimize.groupByColor(state.objects));
    const after = EMB.optimize.colorChanges(grouped);
    const travelAfter = EMB.optimize.totalTravel(grouped);
    if (after === before && travelAfter >= travelBefore - 0.5) { toast("الترتيب الحالي مثالي بالفعل (" + before + " تبديل لون)"); return; }
    snapshot();
    state.objects = grouped;
    refresh();
    let msg = "أُعيد الترتيب: تبديلات اللون " + before + " ← " + after;
    if (travelAfter < travelBefore - 0.5) msg += " · مسار القفزات " + Math.round(travelBefore) + "مم ← " + Math.round(travelAfter) + "مم";
    toast(msg);
  });

  /* Render the pattern to an offscreen canvas (white fabric look) for previews. */
  function renderPreview(p, W, H) {
    const cv2 = document.createElement("canvas");
    cv2.width = W; cv2.height = H;
    const c2 = cv2.getContext("2d");
    c2.fillStyle = "#f4f1ea"; c2.fillRect(0, 0, W, H);
    const b = M.bounds(p);
    const dw = Math.max(1e-6, b[2] - b[0]), dh = Math.max(1e-6, b[3] - b[1]);
    const scale = Math.min((W - 60) / dw, (H - 60) / dh);
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    const P = (x, y) => [W / 2 + (x - cx) * scale, H / 2 - (y - cy) * scale];
    let ti = 0, prev = null;
    c2.lineWidth = Math.max(0.7, scale * 0.16);
    c2.lineCap = "round";
    for (const s of p.stitches) {
      if (s.cmd === C.COLOR_CHANGE) { ti = Math.min(ti + 1, p.threads.length - 1); prev = null; continue; }
      if (s.cmd === C.TRIM || s.cmd === C.STOP) { prev = null; continue; }
      if (s.cmd === C.END) break;
      if (s.cmd === C.JUMP) { prev = null; continue; }
      const t = p.threads[ti] || { r: 40, g: 40, b: 40 };
      const q = P(s.x, s.y);
      if (prev) {
        c2.strokeStyle = "rgb(" + t.r + "," + t.g + "," + t.b + ")";
        c2.beginPath(); c2.moveTo(prev[0], prev[1]); c2.lineTo(q[0], q[1]); c2.stroke();
      }
      prev = q;
    }
    return cv2;
  }
  $("exppng").addEventListener("click", () => {
    if (!state.objects.length) { toast("المشروع فارغ"); return; }
    const p = state.dirty ? buildPattern() : state.pattern;
    if (!p) return;
    const cv2 = renderPreview(p, 1200, 1200);
    cv2.toBlob((blob) => {
      const a2 = document.createElement("a");
      a2.href = URL.createObjectURL(blob);
      a2.download = "tatreez-preview.png";
      a2.click();
      setTimeout(() => URL.revokeObjectURL(a2.href), 4000);
      toast("صُدّرت معاينة PNG — أرسلها لزبونك قبل الخياطة");
    }, "image/png");
  });

  function snapPt(pt) {
    if (!$("snapgrid") || !$("snapgrid").checked) return pt;
    return [Math.round(pt[0]), Math.round(pt[1])];
  }

  /* ---------- production worksheet (print / PDF) ---------- */
  function fillWorksheet(p) {
    const a = S.analyzePattern(p, parseInt($("machspeed").value, 10) || 600);
    const b = M.bounds(p);
    const name = ($("projname") && $("projname").value) || "Tatreez";
    $("wmeta").textContent = "المشروع: " + name + " · التاريخ: " + new Date().toLocaleString("ar-DZ") +
      " · الطوق: " + state.hoop.name + " مم";
    $("wimg").src = renderPreview(p, 800, 800).toDataURL("image/png");
    const mm2 = Math.floor(a.seconds / 60), ss = a.seconds % 60;
    const rows = [
      ["الغرز", a.stitches], ["الألوان", p.threads.length],
      ["المقاس", (b[2] - b[0]).toFixed(1) + "×" + (b[3] - b[1]).toFixed(1) + " مم"],
      ["قفزات / قصّات", a.jumps + " / " + a.trims],
      ["تبديلات لون / توقفات", a.changes + " / " + a.stops],
      ["الزمن التقديري عند " + $("machspeed").value + " غ/د", mm2 + " د " + ss + " ث"],
    ];
    $("wstats").innerHTML = rows.map((r) => "<tr><th>" + r[0] + "</th><td>" + r[1] + "</td></tr>").join("");
    // stitch count per thread (in sew order)
    const counts = [];
    let ti = 0;
    for (const s of p.stitches) {
      if (s.cmd === C.COLOR_CHANGE) ti = Math.min(ti + 1, p.threads.length - 1);
      else if (s.cmd === C.STITCH) counts[ti] = (counts[ti] || 0) + 1;
      else if (s.cmd === C.END) break;
    }
    $("wcolors").innerHTML = p.threads.map((t, i) => {
      const hex = t.hex || ("#" + [t.r, t.g, t.b].map((v) => ("0" + (v | 0).toString(16)).slice(-2)).join(""));
      return "<tr><td>" + (i + 1) + "</td><td><span class='wsw' style='background:" + hex + "'></span><span dir='ltr'>" + hex + "</span></td><td>" +
        (counts[i] || 0) + " غرزة</td></tr>";
    }).join("");
  }
  $("worksheetbtn").addEventListener("click", () => {
    if (!state.objects.length) { toast("المشروع فارغ"); return; }
    const p = state.dirty ? buildPattern() : state.pattern;
    if (!p) return;
    fillWorksheet(p);
    toast("تُفتح نافذة الطباعة — اختر الطابعة أو «حفظ PDF»", 4000);
    setTimeout(() => window.print(), 300);
  });

  /* ---------- design file import ---------- */
  $("desfile").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const bytes = new Uint8Array(rd.result);
      try {
        let p;
        const ext = (f.name.split(".").pop() || "").toLowerCase();
        if (ext === "dst") p = EMB.dst.read(bytes);
        else if (ext === "exp") p = EMB.exp.read(bytes);
        else if (ext === "jef") p = EMB.jef.read(bytes);
        else if (ext === "pec" || ext === "pes") p = EMB.pec.read(bytes);
        else if (ext === "vp3") p = EMB.vp3.read(bytes);
        else if (ext === "xxx") p = EMB.xxx.read(bytes);
        else throw new Error("صيغة غير معروفة");
        const removed = S.removeShortStitches(p, 0.4);
        snapshot();
        state.objects.push({ kind: "stitchfile", pattern: p, color: "#8a9bb0" });
        refresh();
        toast("فُتح الملف: " + M.countStitches(p) + " غرزة، " + p.threads.length + " لون" + (removed ? " — حُذفت " + removed + " غرزة قصيرة خطرة" : ""));
      } catch (err) { toast("تعذر فتح الملف: " + err.message); }
    };
    rd.readAsArrayBuffer(f);
  });

  /* ---------- export with verify-by-reread ---------- */
  function exportFmt(fmt, quiet) {
    if (!state.objects.length) { toast("المشروع فارغ"); return ""; }
    const p = buildPattern();
    let bytes, reader, ext;
    if (fmt === "dst") { bytes = EMB.dst.write(p); reader = EMB.dst.read; ext = "dst"; }
    else if (fmt === "exp") { bytes = EMB.exp.write(p); reader = EMB.exp.read; ext = "exp"; }
    else if (fmt === "jef") { bytes = EMB.jef.write(p); reader = EMB.jef.read; ext = "jef"; }
    else if (fmt === "pes") { bytes = EMB.pec.writePes(p); reader = EMB.pec.read; ext = "pes"; }
    else if (fmt === "pes6") { bytes = EMB.pec.writePes6(p); reader = EMB.pec.read; ext = "pes"; }
    else if (fmt === "vp3") { bytes = EMB.vp3.write(p); reader = EMB.vp3.read; ext = "vp3"; }
    else if (fmt === "xxx") { bytes = EMB.xxx.write(p); reader = EMB.xxx.read; ext = "xxx"; }
    const back = reader(bytes);
    const ok = M.countStitches(back) === M.countStitches(p);
    const name = "tatreez-design." + ext;
    const blob = new Blob([bytes], { type: "application/octet-stream" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    const line = ok
      ? "✔ " + ext.toUpperCase() + ": كُتب وأُعيدت قراءته — " + M.countStitches(back) + " غرزة مطابقة، " + back.threads.length + " لون. (لم يُجرَّب على آلة حقيقية بعد)"
      : "⚠ " + ext.toUpperCase() + ": عدد الغرز بعد إعادة القراءة " + M.countStitches(back) + " ≠ " + M.countStitches(p);
    if (quiet) return line;
    $("verify").textContent = line;
    toast(ok ? "✔ صُدّر " + name + " وتحققنا منه بإعادة القراءة" : "⚠ صُدّر الملف لكن التحقق اختلف");
    return line;
  }
  ["dst", "pes", "pes6", "jef", "exp", "vp3", "xxx"].forEach((f) => $("exp-" + f).addEventListener("click", () => exportFmt(f)));

  /* ---------- fabric presets ---------- */
  document.querySelectorAll("[data-preset]").forEach((b) => {
    b.addEventListener("click", () => {
      const pr = S.PRESETS[b.dataset.preset];
      if (!pr) return;
      snapshot();
      $("density").value = pr.density;
      $("stitchlen").value = pr.stitchLength;
      $("pullcomp").value = pr.pullComp;
      $("underlay").checked = pr.underlay;
      const o = state.objects[state.selected];
      if (o) { o.density = pr.density; o.stitchLength = pr.stitchLength; o.pullComp = pr.pullComp; o.underlay = pr.underlay; }
      syncParamLabels();
      state.dirty = true;
      draw();
      toast("طُبّقت إعدادات «" + b.textContent + "»" + (o ? " على العنصر المحدد" : " — ستُستخدم للعناصر الجديدة"));
    });
  });

  /* ---------- thread charts ---------- */
  function renderChart() {
    const list = EMB.palette[$("chartsel").value] || [];
    const el = $("chart");
    el.innerHTML = "";
    list.forEach((e2) => {
      if (!e2) return;
      const r = e2[0], g2 = e2[1], b2 = e2[2], name = e2[3], code = e2[4];
      const s = document.createElement("div");
      s.className = "csw";
      s.style.background = "rgb(" + r + "," + g2 + "," + b2 + ")";
      s.title = name + " #" + code;
      s.addEventListener("click", () => {
        const hx = "#" + [r, g2, b2].map((x) => x.toString(16).padStart(2, "0")).join("");
        snapshot();
        $("curcolor").value = hx;
        const o = state.objects[state.selected];
        if (o) { o.color = hx; refresh(); }
        $("chartname").textContent = name + " #" + code;
      });
      el.appendChild(s);
    });
  }
  $("chartsel").addEventListener("change", renderChart);
  $("snapcolors").addEventListener("click", () => {
    if (!state.objects.length) { toast("المشروع فارغ"); return; }
    const list = EMB.palette[$("chartsel").value] || [];
    if (!list.length) return;
    snapshot();
    const seen = {};
    let changed = 0;
    for (const o of state.objects) {
      if (!o.color) continue;
      if (!(o.color in seen)) {
        const [r, g2, b2] = hexToRgb(o.color);
        const t = list[EMB.palette.nearest(list, r, g2, b2)];
        seen[o.color] = "#" + [t[0], t[1], t[2]].map((x) => x.toString(16).padStart(2, "0")).join("");
      }
      const nx = seen[o.color];
      if (nx.toLowerCase() !== o.color.toLowerCase()) { o.color = nx; o._cache = null; changed++; }
    }
    refresh();
    toast(changed ? "طُابقت " + changed + " عناصر مع أقرب لون في اللوحة (" + Object.keys(seen).length + " لونًا فريدًا)" : "كل الألوان مطابقة للوحة أصلًا");
  });
  renderChart();

  /* ---------- zoom fit + cursor readout + help ---------- */
  $("zoomfit").addEventListener("click", () => {
    const g2 = EMB.geom;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const feed = (pts) => pts && pts.forEach((pt) => { x0 = Math.min(x0, pt[0]); y0 = Math.min(y0, pt[1]); x1 = Math.max(x1, pt[0]); y1 = Math.max(y1, pt[1]); });
    for (const o of state.objects) {
      feed(o.ring); feed(o.pts); feed(o.railA); feed(o.railB);
      (o.holes || []).forEach(feed);
      if (o.rows) o.rows.forEach(feed);
      if (o.pattern) for (const s of o.pattern.stitches) if (s.x != null) feed([[s.x, s.y]]);
    }
    if (!isFinite(x0)) { toast("لا عناصر بعد"); return; }
    const dpr = window.devicePixelRatio || 1;
    const wMm = Math.max(10, x1 - x0 + 10), hMm = Math.max(10, y1 - y0 + 10);
    state.view.scale = Math.min(60, Math.max(0.5, Math.min(cv.width / dpr / wMm, cv.height / dpr / hMm)));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    state.view.ox = -cx * state.view.scale;
    state.view.oy = cy * state.view.scale;
    draw();
  });
  cv.addEventListener("mousemove", (e) => {
    const pt = toMm(e.clientX, e.clientY);
    $("cursorpos").textContent = pt[0].toFixed(1) + " ، " + pt[1].toFixed(1) + " مم";
  });
  $("helpbtn").addEventListener("click", () => $("help").classList.remove("hidden"));
  $("helpclose").addEventListener("click", () => $("help").classList.add("hidden"));
  $("help").addEventListener("click", (e) => { if (e.target === $("help")) $("help").classList.add("hidden"); });

  /* ---------- project save/load ---------- */
  $("saveproj").addEventListener("click", () => {
    const data = JSON.stringify({ version: 1, objects: state.objects.filter((o) => o.kind !== "stitchfile") }, null, 1);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    a.download = "tatreez-project.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
  $("loadproj").addEventListener("change", (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const data = JSON.parse(String(rd.result));
        snapshot();
        state.objects = data.objects || [];
        state.selected = -1;
        refresh();
        toast("فُتح المشروع: " + state.objects.length + " عنصر");
      } catch (err) { toast("تعذر فتح المشروع"); }
    };
    rd.readAsText(f);
  });

  /* ---------- simulation ---------- */
  $("simplay").addEventListener("click", () => {
    const sim = state.sim;
    if (sim.playing) { stopSim(); return; }
    if (!state.objects.length) { toast("المشروع فارغ"); return; }
    if (state.dirty) buildPattern();
    $("showstitches").checked = true;
    sim.playing = true;
    $("simplay").textContent = "⏸ إيقاف";
    $("simprogress").value = 0;
    const total = state.pattern.stitches.length;
    sim.timer = setInterval(() => {
      const step = Math.max(1, Math.round(num("simspeed")));
      $("simprogress").value = Math.min(total, ($("simprogress").valueAsNumber || 0) + step);
      draw();
      if ($("simprogress").valueAsNumber >= total) stopSim(true);
    }, 30);
  });
  function stopSim(done) {
    state.sim.playing = false;
    clearInterval(state.sim.timer);
    $("simplay").textContent = "▶ محاكاة";
    if (done) toast("انتهت المحاكاة");
  }
  $("simprogress").addEventListener("input", () => { $("showstitches").checked = true; draw(); });

  /* ---------- demo mode (for screenshots and first-run help) ---------- */
  function demo() {
    const star = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 30 : 13;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      star.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    state.objects.push({ kind: "fill", ring: star, color: "#e8552f", fillAngle: 45 });
    state.objects.push({ kind: "outline", ring: G.offsetRing(star, 2), color: "#d9a441" });
    // donut with a hole, wave motif fill
    const donut = [], hole = [];
    for (let i = 0; i < 48; i++) {
      const a = (Math.PI * 2 * i) / 48;
      donut.push([-62 + 17 * Math.cos(a), 26 + 17 * Math.sin(a)]);
      hole.push([-62 + 7 * Math.cos(a), 26 + 7 * Math.sin(a)]);
    }
    state.objects.push({ kind: "fill", ring: donut, holes: [hole], color: "#8e44ad", fillAngle: 0, motif: "wave" });
    // auto-satin crescent (thin curved shape)
    const cres = [];
    for (let i = 0; i <= 24; i++) { const a = Math.PI * 0.15 + (Math.PI * 0.7 * i) / 24; cres.push([58 + 16 * Math.cos(a), 18 + 16 * Math.sin(a)]); }
    for (let i = 24; i >= 0; i--) { const a = Math.PI * 0.15 + (Math.PI * 0.7 * i) / 24; cres.push([58 + 3 * Math.cos(a) + 10 * Math.cos(a) * 1.1, 18 + 3 * Math.sin(a) + 10 * Math.sin(a) * 1.1]); }
    state.objects.push({ kind: "autosatin", ring: cres, color: "#e7b91c", density: 0.35 });
    // cross-stitch heart-ish square + applique circle
    state.objects.push({ kind: "cross", ring: [[18, -30], [42, -30], [42, -8], [18, -8]], color: "#c0392b", cell: 2.2 });
    const appc = [];
    for (let i = 0; i < 40; i++) { const a = (Math.PI * 2 * i) / 40; appc.push([-68 + 11 * Math.cos(a), -32 + 11 * Math.sin(a)]); }
    state.objects.push({ kind: "applique", ring: appc, color: "#e67e22", appliqueWidth: 2.5 });
    state.objects.push({ kind: "satin", railA: [[-45, -38], [-15, -44], [15, -44], [45, -38]], railB: [[-45, -46], [-15, -52], [15, -52], [45, -46]], color: "#2fa36b", density: 0.5 });
    const res = EMB.lettering.toObjects("تطريز", "Noto Naskh Arabic", 16, { type: "fill", density: 0.45, angleDeg: 0 });
    for (const o of res.objects) {
      o.color = "#4a8fe7";
      const dy = 42;
      if (o.kind === "fillrows") o.rows = o.rows.map((row) => row.map((pt) => [pt[0], pt[1] + dy]));
      state.objects.push(o);
    }
    refresh();
    toast("مشروع تجريبي: نجمة + حلقة بثقب (موجة) + هلال ساتان تلقائي + ساتان + نص عربي");
  }

  window.addEventListener("resize", resize);
  syncParamLabels();
  const demoMode = /[?&]demo=1/.test(location.search);
  if (demoMode) demo();
  else restoreAutosave();
  if (/[?&]sim=1/.test(location.search)) { $("showstitches").checked = true; } // screenshot staging
  if (/[?&]shapes=1/.test(location.search)) { $("showstitches").checked = false; } // screenshot staging
  if (/[?&]satinL=1/.test(location.search)) { // screenshot staging: smart-corner satin
    state.objects.push({ kind: "satin", railA: [[-35, 15], [-8, 15], [-8, -15]], railB: [[-35, 22], [1, 22], [1, -15]], color: "#c0392b" });
    state.objects.push({ kind: "satin", railA: [[10, -5], [25, 15], [40, -5]], railB: [[10, -12], [25, 5], [40, -12]], color: "#4a8fe7" });
    fit();
  }
  if (/[?&]rmdemo=1/.test(location.search)) { // screenshot staging: overlap cleanup
    const circ = (cx, cy, r) => { const pts2 = []; for (let k = 0; k < 40; k++) { const t = (k / 40) * Math.PI * 2; pts2.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); } return pts2; };
    state.objects.push({ kind: "fill", ring: circ(-14, 0, 25), color: "#c0392b", fillAngle: 45, underlay: false, density: 0.6 });
    state.objects.push({ kind: "fill", ring: circ(14, 0, 25), color: "#4a8fe7", fillAngle: 135, underlay: false, density: 0.6 });
    $("showstitches").checked = true;
    fit();
  }
  if (/[?&]larc=1/.test(location.search)) { // screenshot staging: lettering baseline warp
    const r1 = EMB.lettering.toObjects("تطريز", "Noto Naskh Arabic", 20, { type: "fill", density: 0.45, bold: true });
    const r2 = EMB.lettering.toObjects("استوديو", "Noto Naskh Arabic", 20, { type: "fill", density: 0.45, bold: true, baseline: "arcup", baselineAmp: 9 });
    for (const o of r1.objects) { o.color = "#c0392b"; state.objects.push(o); }
    for (const o of r2.objects) {
      o.color = "#4a8fe7";
      if (o.rows) o.rows = o.rows.map((row) => row.map((pt) => [pt[0], pt[1] - 38]));
      state.objects.push(o);
    }
    $("showstitches").checked = false;
    fit();
  }
  if (/[?&]traveldemo=1/.test(location.search)) { // screenshot staging: nearest-point sequencing (after optimize)
    const mk = (x, y) => ({ kind: "fill", ring: [[x, y], [x, y + 14], [x + 14, y + 14], [x + 14, y]], color: "#c0392b", fillAngle: 45, underlay: false, density: 0.7, trimAt: 999 });
    state.objects.push(mk(-55, 8), mk(45, -18), mk(-48, -20), mk(38, 10));
    state.objects = EMB.optimize.nearestWithinColor(EMB.optimize.groupByColor(state.objects));
    $("showstitches").checked = true;
    fit();
  }
  if (/[?&]offsetdemo=1/.test(location.search)) { // screenshot staging: fill offset fraction
    state.objects.push({ kind: "fill", ring: [[-55, -20], [-55, 20], [-5, 20], [-5, -20]], color: "#c0392b", fillAngle: 0, underlay: false, density: 0.7, stitchLength: 3, fillOffset: 0 });
    state.objects.push({ kind: "fill", ring: [[5, -20], [5, 20], [55, 20], [55, -20]], color: "#4a8fe7", fillAngle: 0, underlay: false, density: 0.7, stitchLength: 3, fillOffset: 0.5 });
    $("showstitches").checked = true;
    fit();
  }
  if (/[?&]wedge=1/.test(location.search)) { // screenshot staging: short stitching at narrow fill ends
    state.objects.push({ kind: "fill", ring: [[-50, -22], [-50, 22], [30, 0]], color: "#c0392b", fillAngle: 90, underlay: false, density: 0.5 });
    state.objects.push({ kind: "fill", ring: [[35, -22], [35, 22], [95, 0]], color: "#4a8fe7", fillAngle: 90, underlay: false, density: 0.5 });
    $("showstitches").checked = true;
    fit();
  }
  if (/[?&]sequin=1/.test(location.search)) { // screenshot staging: sequin run
    const wave = [];
    for (let k = 0; k <= 24; k++) { const x = -40 + k * 3.4; wave.push([x, Math.sin(k / 3.5) * 12]); }
    state.objects.push({ kind: "sequin", pts: wave, color: "#e7b91c", sequinSize: 5, seqSpacing: 6, seqFix: "cross" });
    const wave2 = wave.map((q) => [q[0], q[1] - 25]);
    state.objects.push({ kind: "sequin", pts: wave2, color: "#4a8fe7", sequinSize: 3, seqSpacing: 4, seqFix: "star" });
    fit();
  }
  if (/[?&]chartdemo=1/.test(location.search)) { // screenshot staging: chart color snapping
    const mk = (pts, color) => { const o = { kind: "run", pts, color }; state.objects.push(o); };
    mk([[-30, 10], [-15, -10], [0, 10]], "#ff0000");
    mk([[10, 10], [20, -12], [30, 8]], "#0000ee");
    mk([[-30, -30], [0, -40], [30, -30]], "#00ff00");
    $("chartsel").value = "PEC"; renderChart();
    $("snapcolors").click();
    fit();
  }
  if (/[?&]spiral=1/.test(location.search)) { // screenshot staging: spiral fill
    const ring = EMB.stamps.ring("flower", 55);
    state.objects.push({ kind: "fill", ring, color: "#c0392b", fillStyle: "spiral", density: 1.0 });
    refresh();
  }
  if (/[?&]radial=1/.test(location.search)) { // screenshot staging: radial fill
    const ring = EMB.stamps.ring("flower", 55);
    state.objects.push({ kind: "fill", ring, color: "#d4a017", fillStyle: "radial", density: 0.7 });
    refresh();
  }
  if (/[?&]gradient=1/.test(location.search)) { // screenshot staging: gradient fill
    const ring = EMB.stamps.ring("drop", 45);
    state.objects.push({ kind: "fill", ring, color: "#b03a5b", fillStyle: "gradient", fillAngle: 0, fillAngleEnd: 170, density: 0.7 });
    refresh();
  }
  if (/[?&]echo=1/.test(location.search)) { // screenshot staging: echo outlines
    const ring = EMB.stamps.ring("heart", 30);
    state.objects.push({ kind: "fill", ring, color: "#c0392b" });
    state.selected = 0;
    $("echocount").value = 4; $("echospace").value = 2.5;
    $("echobtn").click();
  }
  if (/[?&]stamps=1/.test(location.search)) { // screenshot staging: stamp library
    const names = Object.keys(EMB.stamps.SHAPES);
    names.forEach((nm, i2) => {
      const ring = EMB.stamps.ring(nm, 26);
      const cx = -40 + (i2 % 3) * 40, cy = 18 - Math.floor(i2 / 3) * 40;
      const moved = ring.map((pt) => [pt[0] + cx, pt[1] + cy]);
      const kind = ["fill", "contour", "autosatin", "fill", "contour", "outline"][i2];
      const o = { kind: kind === "contour" ? "fill" : kind, ring: moved, color: ["#c0392b", "#8e44ad", "#2fa36b", "#e7b91c", "#4a8fe7", "#e67e22"][i2] };
      if (kind === "contour") o.fillStyle = "contour";
      if (kind === "autosatin") o.density = 0.35;
      state.objects.push(o);
    });
    refresh();
  }
  if (/[?&]contour=1/.test(location.search)) { // screenshot staging: contour fill
    const star = [];
    for (let i = 0; i < 20; i++) {
      const a = (Math.PI * 2 * i) / 20 - Math.PI / 2, r = i % 2 ? 16 : 38;
      star.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    state.objects.push({ kind: "fill", ring: star, color: "#8e44ad", fillStyle: "contour", density: 1.1 });
    refresh();
  }
  if (/[?&]motifrun=1/.test(location.search)) { // screenshot staging: motif runs
    const styles = ["wave", "scallop", "diamond", "rope"];
    styles.forEach((mf, i2) => {
      const y = 20 - i2 * 14;
      state.objects.push({ kind: "run", pts: [[-45, y], [-15, y + 6], [15, y - 6], [45, y]], color: ["#c0392b", "#2fa36b", "#4a8fe7", "#e7b91c"][i2], motif: mf, stitchLength: 3 });
    });
    refresh();
  }
  if (/[?&]lsatin=1/.test(location.search)) { // screenshot staging: satin lettering
    const res = EMB.lettering.toObjects("تطريز", "Noto Naskh Arabic", 30, { type: "satin", density: 0.35, bold: true });
    for (const o of res.objects) { o.color = "#1a5276"; state.objects.push(o); }
    refresh();
  }
  if (/[?&]panel=1/.test(location.search)) { $("side").classList.add("open"); $("health").scrollIntoView({ block: "center" }); } // mobile screenshot staging
  if (/[?&]ws=1/.test(location.search)) { const p = buildPattern(); if (p) fillWorksheet(p); } // worksheet staging
  resize();
  draw();

  /* Self-test mode (?selftest=1): exercises the app's own pipeline inside the
   * exact shipped file and reports via document.title. Used by CI screenshots
   * and manual checks; invisible in normal use. */
  if (/[?&]selftest=1/.test(location.search)) {
    const results = [];
    const t = (name, fn) => { try { fn(); results.push("OK:" + name); } catch (e) { results.push("FAIL:" + name + ":" + e.message); } };
    try { localStorage.removeItem("tatreez-autosave"); } catch (e) {}
    t("demo-builds", () => {
      demo();
      const p = buildPattern();
      if (!p || M.countStitches(p) < 1000) throw new Error("too few stitches");
    });
    t("all-7-exports-verify", () => {
      const p = buildPattern();
      const jobs = [
        ["dst", EMB.dst.write, EMB.dst.read], ["exp", EMB.exp.write, EMB.exp.read],
        ["jef", EMB.jef.write, EMB.jef.read], ["pes", EMB.pec.writePes, EMB.pec.read],
        ["pes6", EMB.pec.writePes6, EMB.pec.read], ["vp3", EMB.vp3.write, EMB.vp3.read],
        ["xxx", EMB.xxx.write, EMB.xxx.read],
      ];
      const bad = [];
      for (const [nm, w2, r2] of jobs) {
        const back = r2(w2(p));
        if (M.countStitches(back) !== M.countStitches(p))
          bad.push(nm + " " + M.countStitches(back) + "!=" + M.countStitches(p));
      }
      if (bad.length) {
        // bisect: find which object breaks the failing format
        const [nm, w2, r2] = jobs.find((j) => bad[0].startsWith(j[0]));
        let detail = "";
        for (let k = 1; k <= state.objects.length; k++) {
          const sub = M.pattern("sub");
          for (let i2 = 0; i2 < k; i2++) appendCmds(sub, objStitches(state.objects[i2]));
          M.end(sub);
          const got = M.countStitches(r2(w2(sub))), want = M.countStitches(sub);
          if (got !== want) { detail = " obj#" + (k - 1) + ":" + state.objects[k - 1].kind + " " + got + "!=" + want; break; }
        }
        throw new Error(bad.join(",") + detail);
      }
    });
    t("undo-redo", () => {
      const n = state.objects.length;
      snapshot();
      state.objects.pop();
      if (state.objects.length !== n - 1) throw new Error("pop failed");
      undo();
      if (state.objects.length !== n) throw new Error("undo failed");
      redo();
      if (state.objects.length !== n - 1) throw new Error("redo failed");
      undo();
    });
    t("vertex-edit", () => {
      state.selected = 0;
      const o = state.objects[0];
      const part = o.ring || o.pts;
      if (!part) throw new Error("no editable part");
      const before = part[0].slice();
      state.lastEditPt = before;
      part[0] = [before[0] + 2, before[1] + 2];
      state.dirty = true;
      buildPattern();
      part[0] = before;
      state.dirty = true;
      buildPattern();
    });
    t("param-presets", () => {
      const pr = S.PRESETS.denim;
      if (pr.density <= 0 || pr.pullComp < 0) throw new Error("bad preset");
    });
    t("autosave", () => {
      localStorage.setItem("tatreez-autosave", JSON.stringify({ version: 1, objects: state.objects }, strip));
      const raw = localStorage.getItem("tatreez-autosave");
      if (!raw || !JSON.parse(raw).objects.length) throw new Error("autosave empty");
      localStorage.removeItem("tatreez-autosave");
    });
    t("transforms", () => {
      state.selected = 0;
      const o = state.objects[0];
      const before = objBounds(o).slice();
      $("scalepct").value = "120";
      $("xscale").click();
      const after = objBounds(state.objects[0]);
      const rw = (after[2] - after[0]) / (before[2] - before[0]);
      if (Math.abs(rw - 1.2) > 0.02) throw new Error("scale ratio " + rw);
      $("xrot").value; $("rotdeg").value = "180";
      $("xrot").click();
      $("xmirrorh").click();
      $("xcenter").click();
      const c = objBounds(state.objects[0]);
      if (Math.abs((c[0] + c[2]) / 2) > 0.5 || Math.abs((c[1] + c[3]) / 2) > 0.5) throw new Error("not centered");
      undo(); undo(); undo(); undo();
      const back = objBounds(state.objects[0]);
      if (Math.abs((back[2] - back[0]) - (before[2] - before[0])) > 0.5) throw new Error("undo did not restore");
      $("basting").click();
      if (state.objects[state.objects.length - 1].kind !== "run") throw new Error("basting not added");
      undo();
    });
    t("optimize-png-snap", () => {
      const objs = [{ color: "#ff0000" }, { color: "#00ff00" }, { color: "#ff0000" }, { color: "#00ff00" }];
      if (EMB.optimize.colorChanges(objs) !== 3) throw new Error("count");
      const g = EMB.optimize.groupByColor(objs);
      if (EMB.optimize.colorChanges(g) !== 1) throw new Error("group");
      const p = buildPattern();
      const cv2 = renderPreview(p, 300, 300);
      if (cv2.toDataURL("image/png").length < 3000) throw new Error("preview empty");
      $("snapgrid").checked = true;
      const sp = snapPt([3.4, -2.6]);
      if (sp[0] !== 3 || sp[1] !== -3) throw new Error("snap");
      $("snapgrid").checked = false;
      fillWorksheet(p);
      if (!$("wstats").innerHTML.includes("الغرز")) throw new Error("worksheet stats");
      if (!$("wimg").src.startsWith("data:image/png")) throw new Error("worksheet image");
      if (($("wcolors").innerHTML.match(/<tr>/g) || []).length !== p.threads.length) throw new Error("worksheet colors");
    });
    t("photostitch", () => {
      const w2 = 20, h2 = 20;
      const d = new Uint8ClampedArray(w2 * h2 * 4);
      const set = (x, y, r2, g2, b2) => { const i2 = (y * w2 + x) * 4; d[i2] = r2; d[i2 + 1] = g2; d[i2 + 2] = b2; d[i2 + 3] = 255; };
      for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) set(x, y, 128, 128, 128);
      for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) set(x, y, 255, 255, 255);
      for (let x = 12; x < 15; x++) set(x, 15, 0, 0, 0);
      const norm = EMB.autodigitize.analyze(d, w2, h2, 10, 3, false);
      const pho = EMB.autodigitize.analyze(d, w2, h2, 10, 3, false, { photo: true });
      if (!(pho.length > norm.length)) throw new Error("photo keeps no extra detail");
      const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      if (lum(pho[0].color) < lum(pho[pho.length - 1].color)) throw new Error("not light-first");
    });
    t("blend-fill", () => {
      const before = state.objects.length;
      const ring = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
      const blendObj = { kind: "fill", ring, color: "#ff0000", blend: true, blendColor: "#0000ff", density: 0.8, underlay: false };
      state.objects.push(blendObj);
      const p = buildPattern();
      const t2 = p.threads.length;
      const nB = objStitches(blendObj).filter((s) => s.cmd === C.STITCH).length;
      state.objects.pop();
      const plainObj = { kind: "fill", ring, color: "#ff0000", density: 0.8, underlay: false };
      state.objects.push(plainObj);
      const p2 = buildPattern();
      const nP = objStitches(plainObj).filter((s) => s.cmd === C.STITCH).length;
      state.objects.pop();
      state.dirty = true; buildPattern();
      if (t2 !== p2.threads.length + 1) throw new Error("blend must add exactly one thread");
      // two interleaved passes at 2x density should cover like one pass at 1x
      const ratio = nB / nP;
      if (ratio < 0.8 || ratio > 1.4) throw new Error("blend coverage ratio " + ratio.toFixed(2));
      // and the blend object must contain an internal color change
      if (!objStitches(blendObj).some((s) => s.cmd === C.COLOR_CHANGE)) throw new Error("no internal color change");
      if (state.objects.length !== before) throw new Error("object leak");
    });
    t("lettering-satin", () => {
      const before = state.objects.length;
      const res = EMB.lettering.toObjects("تطريز", "Noto Naskh Arabic", 16, { type: "satin", density: 0.35 });
      if (!res.objects.length) throw new Error("satin lettering produced no objects");
      if (res.objects.some((o) => o.kind !== "autosatin")) throw new Error("wrong object kind");
      for (const o of res.objects) { o.color = "#333333"; state.objects.push(o); }
      const p = buildPattern();
      const n = p.stitches.filter((s) => s.cmd === C.STITCH).length;
      if (n < 100) throw new Error("too few satin stitches: " + n);
      state.objects.length = before;
      state.dirty = true; buildPattern();
    });
    t("run-styles", () => {
      const before = state.objects.length;
      const pts = [[-30, 0], [0, 8], [30, 0]];
      const counts = {};
      for (const style of ["single", "back", "triple"]) {
        const o = { kind: "run", pts, color: "#111", runStyle: style, stitchLength: 3 };
        state.objects.push(o);
        counts[style] = objStitches(o).filter((s) => s.cmd === C.STITCH).length;
        state.objects.pop();
      }
      if (!(counts.triple > counts.back && counts.back > counts.single)) throw new Error("style ordering " + JSON.stringify(counts));
      if (counts.triple < counts.single * 2.4) throw new Error("triple too light");
      if (state.objects.length !== before) throw new Error("object leak");
      state.dirty = true; buildPattern();
    });
    t("motif-run", () => {
      const before = state.objects.length;
      const pts = [[-30, 0], [0, 8], [30, 0]];
      const plain = { kind: "run", pts, color: "#111", stitchLength: 3 };
      const wave = { kind: "run", pts, color: "#111", stitchLength: 3, motif: "wave" };
      state.objects.push(plain);
      const nP = objStitches(plain).filter((s) => s.cmd === C.STITCH).length;
      state.objects.pop();
      state.objects.push(wave);
      const nW = objStitches(wave).filter((s) => s.cmd === C.STITCH).length;
      state.objects.pop();
      if (nW < nP * 2) throw new Error("motif run too light " + nW + " vs " + nP);
      const last = objStitches(wave).filter((s) => s.cmd === C.STITCH).pop();
      if (last.x !== 30) throw new Error("motif run must end at path end");
      if (state.objects.length !== before) throw new Error("object leak");
      state.dirty = true; buildPattern();
    });
    t("contour-fill", () => {
      const before = state.objects.length;
      const ring = [[-12, -12], [12, -12], [12, 12], [-12, 12]];
      const o = { kind: "fill", ring, color: "#7d3c98", fillStyle: "contour", density: 1.0, underlay: false };
      state.objects.push(o);
      const pts = objStitches(o).filter((s) => s.cmd === C.STITCH);
      if (pts.length < 60) throw new Error("contour too light: " + pts.length);
      if (pts.length > 8000) throw new Error("contour did not terminate");
      for (const q of pts) {
        if (q.x < -13.2 || q.x > 13.2 || q.y < -13.2 || q.y > 13.2) throw new Error("contour escaped shape");
      }
      state.objects.pop();
      if (state.objects.length !== before) throw new Error("object leak");
      state.dirty = true; buildPattern();
    });
    t("stamps", () => {
      const before = state.objects.length;
      for (const name of Object.keys(EMB.stamps.SHAPES)) {
        const ring = EMB.stamps.ring(name, 25);
        if (ring.length < 6) throw new Error(name + " ring too small");
        state.objects.push({ kind: "fill", ring, color: "#21618c" });
      }
      const p = buildPattern();
      if (p.stitches.filter((s) => s.cmd === C.STITCH).length < 500) throw new Error("stamps too light");
      state.objects.length = before;
      state.dirty = true; buildPattern();
    });
    t("echo", () => {
      const before = state.objects.length;
      const ring = [];
      for (let i = 0; i < 24; i++) { const a = (Math.PI * 2 * i) / 24; ring.push([8 * Math.cos(a), 8 * Math.sin(a)]); }
      state.objects.push({ kind: "fill", ring, color: "#16a085" });
      state.selected = state.objects.length - 1;
      $("echocount").value = 3; $("echospace").value = 2;
      $("echobtn").click();
      if (state.objects.length !== before + 4) throw new Error("echo added " + (state.objects.length - before - 1));
      const echos = state.objects.slice(before + 1);
      if (!echos.every((o) => o.kind === "outline")) throw new Error("echo kind");
      const areas = echos.map((o) => Math.abs(EMB.geom.polygonArea(o.ring)));
      for (let i = 1; i < areas.length; i++) if (!(areas[i] > areas[i - 1])) throw new Error("echo rings must grow");
      const p = buildPattern();
      if (!p.stitches.some((s) => s.cmd === C.STITCH)) throw new Error("no stitches");
      state.objects.length = before;
      state.selected = -1;
      state.dirty = true; buildPattern();
    });
    t("gradient-fill", () => {
      const before = state.objects.length;
      const ring = [[-14, -14], [14, -14], [14, 14], [-14, 14]];
      const o = { kind: "fill", ring, color: "#b03a5b", fillStyle: "gradient", fillAngle: 0, fillAngleEnd: 120, density: 0.8, underlay: false };
      state.objects.push(o);
      const pts = objStitches(o).filter((s) => s.cmd === C.STITCH);
      if (pts.length < 150) throw new Error("gradient too light: " + pts.length);
      if (pts.length > 15000) throw new Error("gradient did not terminate");
      for (const q of pts) {
        if (q.x < -15.2 || q.x > 15.2 || q.y < -15.2 || q.y > 15.2) throw new Error("gradient escaped shape");
      }
      state.objects.pop();
      if (state.objects.length !== before) throw new Error("object leak");
      state.dirty = true; buildPattern();
    });
    t("radial-fill", () => {
      const before = state.objects.length;
      const ring = [];
      for (let i = 0; i < 32; i++) { const a = (Math.PI * 2 * i) / 32; ring.push([14 * Math.cos(a), 14 * Math.sin(a)]); }
      const o = { kind: "fill", ring, color: "#d4a017", fillStyle: "radial", density: 0.8, underlay: false };
      state.objects.push(o);
      const cmds = objStitches(o);
      const pts = cmds.filter((s) => s.cmd === C.STITCH);
      if (pts.length < 200) throw new Error("radial too light: " + pts.length);
      if (cmds.some((s) => s.cmd === C.TRIM)) throw new Error("radial must not trim inside");
      for (const q of pts) {
        if (Math.hypot(q.x, q.y) > 14.4) throw new Error("radial escaped shape");
      }
      state.objects.pop();
      if (state.objects.length !== before) throw new Error("object leak");
      state.dirty = true; buildPattern();
    });
    t("spiral-fill", () => {
      const before = state.objects.length;
      const ring = [[-14, -14], [14, -14], [14, 14], [-14, 14]];
      const o = { kind: "fill", ring, color: "#5b8c5a", fillStyle: "spiral", density: 1.0, underlay: false };
      state.objects.push(o);
      const cmds = objStitches(o);
      const pts = cmds.filter((s) => s.cmd === C.STITCH);
      if (pts.length < 150) throw new Error("spiral too light: " + pts.length);
      if (cmds.filter((s) => s.cmd === C.TRIM).length > 1) throw new Error("spiral trims inside");
      for (const q of pts) {
        if (q.x < -15.2 || q.x > 15.2 || q.y < -15.2 || q.y > 15.2) throw new Error("spiral escaped shape");
      }
      state.objects.pop();
      if (state.objects.length !== before) throw new Error("object leak");
      state.dirty = true; buildPattern();
    });
    t("chart-snap", () => {
      const before = state.objects.length;
      state.objects.push({ kind: "run", pts: [[0, 0], [20, 0]], color: "#ff0000" });
      $("chartsel").value = "PEC";
      $("snapcolors").click();
      const o = state.objects[state.objects.length - 1];
      if (o.color !== "#ed171f") throw new Error("snap gave " + o.color);
      state.objects.length = before;
      state.dirty = true; buildPattern();
    });
    t("sequin", () => {
      const before = state.objects.length;
      state.objects.push({ kind: "sequin", pts: [[-20, 0], [0, 8], [20, 0]], color: "#e7b91c", sequinSize: 5, seqSpacing: 6, seqFix: "cross" });
      state.dirty = true; buildPattern();
      const cmds = state.pattern.stitches;
      const ejects = cmds.filter((s) => s.cmd === C.SEQ_EJECT).length;
      const modes = cmds.filter((s) => s.cmd === C.SEQ_MODE).length;
      if (ejects < 6) throw new Error("too few sequins: " + ejects);
      if (modes !== ejects * 2) throw new Error("seq mode pairs broken: " + modes + " vs " + ejects);
      // DST carries the sequin commands: look for a 0x43-flagged record
      const dst = EMB.dst.write(state.pattern);
      let hasSeq = false;
      for (let i = 512; i + 2 < dst.length; i += 3) { if (dst[i] === 0 && dst[i + 1] === 0 && dst[i + 2] === 0x43) { hasSeq = true; break; } }
      if (!hasSeq) throw new Error("DST lost sequin mode records");
      // DST round trip keeps the ejects
      const back = EMB.dst.read(dst);
      const e2 = back.stitches.filter((s) => s.cmd === C.SEQ_EJECT).length;
      if (e2 !== ejects) throw new Error("DST round trip ejects " + e2 + " != " + ejects);
      // contingency formats still export (ejects become jumps)
      EMB.exp.write(state.pattern); EMB.jef.write(state.pattern); EMB.pec.write(state.pattern); EMB.xxx.write(state.pattern); EMB.vp3.write(state.pattern);
      state.objects.length = before;
      state.dirty = true; buildPattern();
    });
    t("ties", () => {
      const saved = state.objects.slice();
      state.objects.length = 0;
      state.objects.push({ kind: "run", pts: [[0, 0], [30, 0]], color: "#c0392b" });
      state.objects.push({ kind: "run", pts: [[0, 10], [30, 10]], color: "#2fa36b" });
      state.dirty = true; buildPattern();
      const withTies = state.pattern.stitches.filter((s) => s.cmd === C.STITCH).length;
      $("ties").checked = false;
      state.dirty = true; buildPattern();
      const without = state.pattern.stitches.filter((s) => s.cmd === C.STITCH).length;
      if (withTies - without !== 14) throw new Error("tie delta " + (withTies - without));
      $("ties").checked = true;
      state.objects.length = 0;
      for (const o of saved) state.objects.push(o);
      state.dirty = true; buildPattern();
    });
    t("scale-all", () => {
      const saved = state.objects.slice();
      state.objects.length = 0;
      state.objects.push({ kind: "fill", ring: [[-10, -10], [10, -10], [10, 10], [-10, 10]], color: "#c0392b", fillAngle: 45 });
      state.objects.push({ kind: "run", pts: [[-15, 15], [15, 15]], color: "#2fa36b" });
      state.dirty = true; buildPattern();
      const n1 = state.pattern.stitches.filter((s) => s.cmd === C.STITCH).length;
      $("scaleallpct").value = "120";
      $("xscaleall").click();
      const b0 = objBounds(state.objects[0]);
      const w = b0[2] - b0[0];
      if (Math.abs(w - 24) > 0.01) throw new Error("width " + w + " != 24");
      const cx = (b0[0] + b0[2]) / 2;
      if (Math.abs(cx) > 0.01) throw new Error("center moved: " + cx);
      const n2 = state.pattern.stitches.filter((s) => s.cmd === C.STITCH).length;
      const ratio = n2 / n1;
      if (ratio < 1.2 || ratio > 1.9) throw new Error("stitches not regenerated at density: ratio " + ratio);
      // undo restores the original size
      state.objects.length = 0;
      for (const o of saved) state.objects.push(o);
      state.dirty = true; buildPattern();
    });
    t("short-stitch-cleanup", () => {
      const p2 = M.pattern("t");
      M.addThread(p2, 0, 0, 0, "Black");
      M.stitch(p2, 0, 0); M.stitch(p2, 0.1, 0); M.stitch(p2, 3, 0); M.end(p2);
      const removed = S.removeShortStitches(p2, 0.4);
      if (removed !== 1) throw new Error("removed " + removed);
      if (p2.stitches.filter((s) => s.cmd === C.STITCH).length !== 2) throw new Error("kept wrong count");
    });
    t("smart-corners", () => {
      const saved = state.objects.slice();
      state.objects.length = 0;
      state.objects.push({ kind: "satin", railA: [[-20, -14], [-6, -14], [-6, 0]], railB: [[-20, -10], [-2, -10], [-2, 0]], color: "#c0392b", underlay: false, pullComp: 0 });
      const freq = () => {
        const m = {};
        for (const s of state.pattern.stitches) {
          if (s.cmd !== C.STITCH) continue;
          const k = Math.round(s.x * 100) + "," + Math.round(s.y * 100);
          m[k] = (m[k] || 0) + 1;
        }
        return Math.max.apply(null, Object.values(m));
      };
      $("smartcorners").checked = true;
      state.dirty = true; buildPattern();
      const fOn = freq();
      if (fOn < 4) throw new Error("fan did not converge: " + fOn);
      $("smartcorners").checked = false;
      state.dirty = true; buildPattern();
      const fOff = freq();
      if (fOff > 2) throw new Error("unexpected convergence off: " + fOff);
      $("smartcorners").checked = true;
      state.objects.length = 0;
      for (const o of saved) state.objects.push(o);
      state.dirty = true; buildPattern();
    });
t("overlap-cleanup", () => {
      const saved = state.objects.slice();
      state.objects.length = 0;
      state.objects.push({ kind: "fill", ring: [[-20, -15], [-20, 15], [5, 15], [5, -15]], color: "#c0392b", underlay: false, density: 0.6 });
      state.objects.push({ kind: "fill", ring: [[-5, -15], [-5, 15], [20, 15], [20, -15]], color: "#4a8fe7", underlay: false, density: 0.6 });
      const stats = () => {
        let n2 = 0, maxLen = 0, prev = null;
        for (const s of state.pattern.stitches) {
          if (s.cmd !== C.STITCH) { prev = null; continue; }
          n2++;
          if (prev) maxLen = Math.max(maxLen, Math.hypot(s.x - prev.x, s.y - prev.y));
          prev = s;
        }
        return [n2, maxLen];
      };
      $("rmoverlap").checked = false;
      state.dirty = true; buildPattern();
      const off = stats();
      $("rmoverlap").checked = true;
      state.dirty = true; buildPattern();
      const on = stats();
      if (!(on[0] < off[0] - 50)) throw new Error("too few removed: off=" + off[0] + " on=" + on[0]);
      if (!(on[1] <= 7.6)) throw new Error("long stitch across removed region: " + on[1].toFixed(1));
      $("rmoverlap").checked = true;
      state.objects.length = 0;
      for (const o of saved) state.objects.push(o);
      state.dirty = true; buildPattern();
    });
    t("lettering-baseline", () => {
      const flat = EMB.lettering.toObjects("تطريز", "Noto Naskh Arabic", 16, { type: "run" });
      const arc = EMB.lettering.toObjects("تطريز", "Noto Naskh Arabic", 16, { type: "run", baseline: "arcup", baselineAmp: 6 });
      if (!flat.objects.length || !arc.objects.length) throw new Error("empty lettering");
      const yy = (objs) => {
        let y0 = Infinity, y1 = -Infinity;
        for (const o of objs) for (const q of o.ring) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
        return [y0, y1];
      };
      const f = yy(flat.objects), r = yy(arc.objects);
      if (!(r[1] - f[1] > 4.5)) throw new Error("arc top did not rise: " + (r[1] - f[1]).toFixed(1));
      if (!(r[0] - f[0] > 1)) throw new Error("arc bottom did not lift: " + (r[0] - f[0]).toFixed(1));
      if (!((r[1] - r[0]) > (f[1] - f[0]))) throw new Error("arc did not grow height");
    });
    t("travel-optimize", () => {
      const saved = state.objects.slice();
      state.objects.length = 0;
      const mk = (x) => ({ kind: "fill", ring: [[x, 0], [x, 10], [x + 10, 10], [x + 10, 0]], color: "#c0392b" });
      state.objects.push(mk(0), mk(100), mk(10));
      const before = EMB.optimize.totalTravel(state.objects);
      $("optcolors").click();
      const after = EMB.optimize.totalTravel(state.objects);
      if (!(after < before)) throw new Error("travel not cut: " + before + " -> " + after);
      if (Math.round(after) !== 100) throw new Error("unexpected travel " + after);
      if (state.objects[0].ring[0][0] !== 0 || state.objects[1].ring[0][0] !== 10 || state.objects[2].ring[0][0] !== 100)
        throw new Error("unexpected order");
      state.objects.length = 0;
      for (const o of saved) state.objects.push(o);
      state.dirty = true; buildPattern();
    });
    t("fill-offset", () => {
      const saved = state.objects.slice();
      state.objects.length = 0;
      state.objects.push({ kind: "fill", ring: [[-20, -20], [-20, 20], [20, 20], [20, -20]], color: "#c0392b", fillAngle: 0, underlay: false, density: 0.6 });
      const aligned = () => {
        const byX = {};
        let hits = 0;
        for (const s of state.pattern.stitches) {
          if (s.cmd !== C.STITCH) continue;
          const k = Math.round(s.x * 5);
          if (byX[k] != null && Math.abs(byX[k] - s.y) < 1.0) hits++;
          byX[k] = s.y;
        }
        return hits;
      };
      $("filloffset").value = "0";
      state.dirty = true; buildPattern();
      const off = aligned();
      $("filloffset").value = "0.5";
      state.dirty = true; buildPattern();
      const on = aligned();
      if (!(on < 0.35 * off)) throw new Error("alignment not reduced: on=" + on + " off=" + off);
      $("filloffset").value = "0.5";
      state.objects.length = 0;
      for (const o of saved) state.objects.push(o);
      state.dirty = true; buildPattern();
    });
    t("short-stitching", () => {
      const saved = state.objects.slice();
      state.objects.length = 0;
      state.objects.push({ kind: "fill", ring: [[-30, -15], [-30, 15], [30, 0]], color: "#c0392b", fillAngle: 90, underlay: false, density: 0.5 });
      const tipCount = () => {
        let n2 = 0;
        for (const s of state.pattern.stitches) if (s.cmd === C.STITCH && s.x > 18) n2++;
        return n2;
      };
      $("shortstitch").checked = false;
      state.dirty = true; buildPattern();
      const off = tipCount();
      $("shortstitch").checked = true;
      state.dirty = true; buildPattern();
      const on = tipCount();
      if (!(on < off)) throw new Error("tip penetrations not reduced: on=" + on + " off=" + off);
      if (!(on >= 0.3 * off)) throw new Error("tip suspiciously empty: on=" + on + " off=" + off);
      state.objects.length = 0;
      for (const o of saved) state.objects.push(o);
      state.dirty = true; buildPattern();
    });
    const pass = results.filter((r) => r.startsWith("OK")).length;
    document.title = "SELFTEST " + pass + "/" + results.length + " " + results.join(" | ");
    // debug dump (?selftest=1&dump=K): serialize pattern of first K objects
    const dm = location.search.match(/dump=(\d+)/);
    if (dm) {
      const K = parseInt(dm[1], 10);
      const sub = M.pattern("sub");
      for (let i2 = 0; i2 < Math.min(K, state.objects.length); i2++) appendCmds(sub, objStitches(state.objects[i2]));
      M.end(sub);
      const dv = document.createElement("div");
      dv.id = "dump";
      dv.textContent = JSON.stringify(sub.stitches);
      document.body.appendChild(dv);
    }
  }
})(typeof self !== "undefined" ? self : globalThis);
