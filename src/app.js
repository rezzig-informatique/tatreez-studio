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
    cross: "تطريز صليبي", applique: "أبليكيه",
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
      pullComp: o.pullComp != null ? o.pullComp : num("pullcomp"),
      underlay: o.underlay != null ? o.underlay : $("underlay").checked,
      motif: o.motif != null ? o.motif : $("motif").value,
      cell: o.cell != null ? o.cell : num("cellsize"),
      appliqueWidth: o.appliqueWidth != null ? o.appliqueWidth : num("appwidth"),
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
    const rows = EMB.autodigitize.maskFill(mask, wPx, hPx, pxPerMm, op.density, (op.fillAngle * Math.PI) / 180, op.stitchLength);
    // maskFill rows are centered on the image center; shift back to design coords
    return rows.map((row) => row.map((pt) => [pt[0] + cx, pt[1] + cy]));
  }

  /* Emit one object into a fresh pattern, with a per-object cache so only
   * changed objects regenerate their stitches (performance on big designs). */
  function objStitches(o) {
    const op = objParams(o);
    let key;
    try { key = JSON.stringify([o.kind, o.ring, o.holes, o.pts, o.railA, o.railB, o.rows, o.color, op]); }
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
      if (o.holes && o.holes.length) {
        const rows = rasterFillRows(o.ring, o.holes, op);
        for (const row of rows) {
          M.travel(tp, row[0][0], row[0][1], op.trimAt);
          for (const q of row) M.stitch(tp, q[0], q[1]);
        }
      } else S.emitFill(tp, o.ring, op);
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
      for (const o of state.objects) {
        threadFor(o.kind === "stitchfile" ? (o.color || "#888888") : o.color);
        appendCmds(p, objStitches(o));
      }
      M.end(p);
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
    // hoop 100x100
    const a = toScreen(-50, -50), b = toScreen(50, 50);
    ctx.strokeStyle = "#3a4a5e";
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    ctx.setLineDash([]);
    ctx.fillStyle = "#3a4a5e";
    ctx.font = (11 * dpr) + "px sans-serif";
    ctx.fillText("١٠٠×١٠٠", a[0] + 4 * dpr, a[1] + 13 * dpr);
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
      if (s.cmd === C.END) break;
      const pt = toScreen(s.x, s.y);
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

  /* ---------- interaction ---------- */
  let panning = null;
  let dragVtx = null; // {part, idx} vertex being dragged in edit mode
  cv.addEventListener("mousedown", (e) => {
    if (state.tool === "pan") { panning = { x: e.clientX, y: e.clientY, ox: state.view.ox, oy: state.view.oy }; return; }
    if (state.tool === "zoom") { state.view.scale = Math.min(60, state.view.scale * 1.25); draw(); return; }
    const pt = toMm(e.clientX, e.clientY);
    if (["run", "fill", "satin", "cross", "applique"].includes(state.tool)) {
      state.draft.push(pt);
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
  });
  function findVertex(pt) {
    const o = state.objects[state.selected];
    if (!o) return null;
    const parts = o.ring ? [o.ring].concat(o.holes || []) : o.railA ? [o.railA, o.railB] : o.pts ? [o.pts] : [];
    let best = null, bd = Math.max(1.2, 8 / state.view.scale); // mm tolerance
    for (const part of parts) {
      for (let i = 0; i < part.length; i++) {
        const d = Math.hypot(part[i][0] - pt[0], part[i][1] - pt[1]);
        if (d < bd) { bd = d; best = { part, idx: i }; }
      }
    }
    return best;
  }
  window.addEventListener("mousemove", (e) => {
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
  window.addEventListener("mouseup", () => { panning = null; dragVtx = null; });
  cv.addEventListener("dblclick", (e) => {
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
    const parts = o.ring ? [o.ring].concat(o.holes || []) : o.railA ? [o.railA, o.railB] : o.pts ? [o.pts] : [];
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
    const minLen = (part) => (o.railA ? 2 : o.pts && !o.ring ? 2 : 3);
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
      const map = { v: "select", e: "edit", r: "run", s: "satin", f: "fill", x: "cross", a: "applique" };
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
      const pts = o.ring || o.pts || o.railA || (o.rows && o.rows[0]) || [];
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
    if (o.pullComp != null) $("pullcomp").value = o.pullComp;
    if (o.underlay != null) $("underlay").checked = o.underlay;
    if (o.motif != null) $("motif").value = o.motif;
    syncParamLabels();
  }

  function syncParamLabels() {
    $("densval").textContent = num("density");
    $("slenval").textContent = num("stitchlen");
    $("angval").textContent = num("fillangle");
    $("pcval").textContent = num("pullcomp");
  }

  ["density", "stitchlen", "fillangle", "pullcomp", "underlay", "motif"].forEach((id) => {
    $(id).addEventListener("input", () => {
      syncParamLabels();
      const o = state.objects[state.selected];
      if (o) {
        o.density = num("density");
        o.stitchLength = num("stitchlen");
        o.fillAngle = num("fillangle");
        o.pullComp = num("pullcomp");
        o.underlay = $("underlay").checked;
        o.motif = $("motif").value;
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
  ["density", "stitchlen", "fillangle", "pullcomp", "motif", "underlay", "cellsize", "appwidth", "curcolor"].forEach((id) => {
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
    const regions = EMB.autodigitize.analyze(
      state.img.data, state.img.w, state.img.h,
      Math.max(10, num("imgwidth") || 80),
      Math.max(1, Math.min(12, num("imgcolors") || 4)),
      $("imgskipbg").checked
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
      sel.value = r.thin ? "autosatin" : "fill";
      const info = document.createElement("span");
      info.textContent = r.areaMm2.toFixed(0) + " مم²" + (r.holes && r.holes.length ? " · " + r.holes.length + " ثقب" : "") + " · زاوية " + r.suggestedFillAngle.toFixed(0) + "°";
      d.appendChild(sw); d.appendChild(sel); d.appendChild(info);
      el.appendChild(d);
    });
    $("addregions").classList.remove("hidden");
    toast("وُجدت " + regions.length + " منطقة — راجع الأنواع ثم «أضف المناطق»");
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
      });
      const color = $("curcolor").value;
      snapshot();
      for (const o of res.objects) { o.color = color; state.objects.push(o); }
      refresh();
      toast("أُضيف النص (" + res.objects.length + " عنصر، العرض " + res.widthMm.toFixed(0) + " مم)");
    } catch (err) { toast("تعذر توليد النص: " + err.message); }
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
        snapshot();
        state.objects.push({ kind: "stitchfile", pattern: p, color: "#8a9bb0" });
        refresh();
        toast("فُتح الملف: " + M.countStitches(p) + " غرزة، " + p.threads.length + " لون");
      } catch (err) { toast("تعذر فتح الملف: " + err.message); }
    };
    rd.readAsArrayBuffer(f);
  });

  /* ---------- export with verify-by-reread ---------- */
  function exportFmt(fmt) {
    if (!state.objects.length) { toast("المشروع فارغ"); return; }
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
    $("verify").textContent = ok
      ? "✔ " + ext.toUpperCase() + ": كُتب وأُعيدت قراءته — " + M.countStitches(back) + " غرزة مطابقة، " + back.threads.length + " لون. (لم يُجرَّب على آلة حقيقية بعد)"
      : "⚠ " + ext.toUpperCase() + ": عدد الغرز بعد إعادة القراءة " + M.countStitches(back) + " ≠ " + M.countStitches(p);
    toast(ok ? "✔ صُدّر " + name + " وتحققنا منه بإعادة القراءة" : "⚠ صُدّر الملف لكن التحقق اختلف");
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
