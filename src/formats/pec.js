/* Brother PEC read/write plus a PES v1 wrapper (the "#PES0001" truncated
 * form: header + embedded PEC block, which Brother machines read).
 * Reference: pyembroidery PecWriter/PecReader/PesWriter (MIT).
 * Units: 0.1 mm, y NOT flipped (matches pyembroidery convention). */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  const CMD = () => EMB.model.CMD;

  const JUMP_CODE = 0x10, TRIM_CODE = 0x20, FLAG_LONG = 0x80;
  const ICON_W = 48, ICON_H = 38, STRIDE = 6;

  /* The PEC preview icon starts from this fixed border template. */
  const BLANK = [
    0x00,0x00,0x00,0x00,0x00,0x00,0xF0,0xFF,0xFF,0xFF,0xFF,0x0F,
    0x08,0x00,0x00,0x00,0x00,0x10,0x04,0x00,0x00,0x00,0x00,0x20,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x02,0x00,0x00,0x00,0x00,0x40,0x02,0x00,0x00,0x00,0x00,0x40,
    0x04,0x00,0x00,0x00,0x00,0x20,0x08,0x00,0x00,0x00,0x00,0x10,
    0xF0,0xFF,0xFF,0xFF,0xFF,0x0F,0x00,0x00,0x00,0x00,0x00,0x00,
  ];

  function markBit(g, x, y) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= STRIDE * 8 || y >= ICON_H) return;
    g[y * STRIDE + (x >> 3)] |= 1 << (x % 8);
  }

  function drawScaled(ext, pts, g) {
    const left = ext[0], top = ext[1], right = ext[2], bottom = ext[3];
    let dw = right - left, dh = bottom - top;
    if (dw === 0) dw = 1;
    if (dh === 0) dh = 1;
    const scale = Math.min((STRIDE * 8 - 5) / dw, (ICON_H - 5) / dh);
    const tx = (-(right + left) / 2) * scale + (STRIDE * 8) / 2;
    const ty = (-(bottom + top) / 2) * scale + ICON_H / 2;
    for (const pt of pts) markBit(g, Math.floor(pt[0] * scale + tx), Math.floor(pt[1] * scale + ty));
  }

  function writeValue(w, value, long, flag) {
    if (!long && value > -64 && value < 63) {
      w.u8(value & 0x7f);
    } else {
      let v = value & 0x0fff;
      v |= 0x8000;
      v |= (flag || 0) << 8;
      w.u8((v >> 8) & 0xff);
      w.u8(v & 0xff);
    }
  }

  function writePec(p, w) {
    const m = EMB.model, pal = EMB.palette;
    const b = m.bounds(p);
    // header
    w.str("LA:" + (p.name || "Untitled").padEnd(16, " ").slice(0, 16) + "\r");
    w.bytes([0x20,0x20,0x20,0x20,0x20,0x20,0x20,0x20,0x20,0x20,0x20,0x20,0xFF,0x00]);
    w.u8(STRIDE);
    w.u8(ICON_H);
    // thread table: 12 spaces, count-1, then nearest PEC color indices
    const threads = p.threads.length ? p.threads : [{ r: 0, g: 0, b: 0 }];
    w.pad(0x20, 12);
    w.u8(threads.length - 1);
    for (const t of threads) w.u8(pal.nearest(pal.PEC, t.r, t.g, t.b));
    w.pad(0x20, 463 - threads.length);

    // stitch block
    const blockStart = w.tell();
    w.u8(0x00); w.u8(0x00);
    w.u24le(0); // length placeholder
    w.bytes([0x31, 0xff, 0xf0]);
    w.u16le(Math.round((b[2] - b[0]) * 10));
    w.u16le(Math.round((b[3] - b[1]) * 10));
    w.u16le(0x01e0);
    w.u16le(0x01b0);

    const C = CMD();
    let colorTwo = true, jumping = true, init = true;
    m.walk(p, 2047, (dx, dy, cmd) => {
      if (cmd === C.STITCH) {
        jumping = false;
        writeValue(w, dx, false); writeValue(w, dy, false);
      } else if (cmd === C.JUMP || cmd === C.SEQ_EJECT) {
        /* sequin contingency: PEC has no sequin codes; eject becomes a jump */
        jumping = true;
        const flag = init ? JUMP_CODE : TRIM_CODE;
        writeValue(w, dx, true, flag); writeValue(w, dy, true, flag);
      } else if (cmd === C.SEQ_MODE) {
        /* no sequin mode in PEC */
      } else if (cmd === C.COLOR_CHANGE) {
        jumping = false;
        w.bytes([0xfe, 0xb0, colorTwo ? 0x02 : 0x01]);
        colorTwo = !colorTwo;
      } else if (cmd === C.END) {
        w.bytes([0xff, 0x00]); // end of stitches
      }
      init = false;
    });

    const blockLen = w.tell() - blockStart;
    w.patch(blockStart + 2, [blockLen & 0xff, (blockLen >> 8) & 0xff, (blockLen >> 16) & 0xff]);

    // graphics: one combined block, then one per color block
    const combined = BLANK.slice();
    drawScaled(b, p.stitches.filter((s) => s.cmd === C.STITCH).map((s) => [s.x * 10, s.y * 10]), combined);
    w.bytes(combined);
    for (const blk of m.colorBlocks(p)) {
      const g = BLANK.slice();
      drawScaled(b, blk.stitches.map((s) => [s.x * 10, s.y * 10]), g);
      w.bytes(g);
    }
  }

  function write(p) {
    const w = new EMB.bytes.Writer();
    w.str("#PEC0001");
    writePec(p, w);
    return w.toUint8();
  }

  /* PES v1 truncated: signature + 14 bytes + PEC block. */
  function writePes(p) {
    const w = new EMB.bytes.Writer();
    w.str("#PES0001");
    w.bytes([0x16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    writePec(p, w);
    return w.toUint8();
  }

  /* --- PES v6 (reference: pyembroidery PesWriter, MIT) --- */
  function wStr8(w, s) {
    if (s == null) { w.u8(0); return; }
    if (s.length > 255) s = s.slice(0, 255);
    w.u8(s.length);
    w.str(s);
  }
  function wStr16(w, s) {
    if (s == null) { w.u16le(0); return; }
    w.u16le(s.length);
    w.str(s);
  }
  function pesThread(w, t) {
    const pal = EMB.palette;
    const idx = pal.nearest(pal.PEC, t.r, t.g, t.b);
    const entry = pal.PEC[idx] || [0, 0, 0, "Unknown", "0"];
    wStr8(w, entry[4]);
    w.u8(t.r); w.u8(t.g); w.u8(t.b);
    w.u8(0);
    w.u32le(0x0a);
    wStr8(w, t.name || entry[3]);
    wStr8(w, "Tatreez");
    wStr8(w, "PEC");
  }

  function writePes6(p) {
    const m = EMB.model, C = CMD(), pal = EMB.palette;
    const w = new EMB.bytes.Writer();
    const threads = p.threads.length ? p.threads : [{ r: 0, g: 0, b: 0, name: "Black" }];
    const b = m.bounds(p);
    const u = (mm) => Math.round(mm * 10);
    const ex = [u(b[0]), u(b[1]), u(b[2]), u(b[3])];
    const cx = (ex[2] + ex[0]) / 2, cy = (ex[3] + ex[1]) / 2;
    const left = ex[0] - cx, top = ex[1] - cy, right = ex[2] - cx, bottom = ex[3] - cy;

    w.str("#PES0060");
    const pecPlaceholder = w.tell();
    w.u32le(0);

    // header v6
    w.u16le(0x01);
    w.str("02");
    wStr8(w, p.name || "Tatreez");
    wStr8(w, null);
    wStr8(w, "Fateh Rezzig");
    wStr8(w, null);
    wStr8(w, null);
    const u16s = [0, 0, 0x64, 0x64, 0, 0xc8, 0xc8, 0x64, 0x64, 0x64, 0x07, 0x13, 0x01, 0x01, 0x00, 100, 0x01, 0x00];
    for (const v of u16s) w.u16le(v);
    w.u8(0);
    for (const f of [1, 0, 0, 1, 0, 0]) w.f32le(f);
    w.u16le(0); w.u16le(0); w.u16le(0);
    w.u16le(threads.length);
    for (const t of threads) pesThread(w, t);
    w.u16le(1); // distinct block objects

    w.u16le(0xffff);
    w.u16le(0x0000);

    // CEmbOne block
    wStr16(w, "CEmbOne");
    // sewseg header
    const width = right - left, height = bottom - top;
    for (let i = 0; i < 8; i++) w.u16le(0);
    const transX = 350 + 1300 / 2 - width / 2;
    const transY = 100 + height + 1800 / 2 - height / 2;
    w.f32le(1); w.f32le(0); w.f32le(0); w.f32le(1);
    w.f32le(transX); w.f32le(transY);
    w.u16le(1); w.u16le(0); w.u16le(0);
    w.u16le(Math.round(width)); w.u16le(Math.round(height));
    w.pad(0, 8);
    const sectionsPlaceholder = w.tell();
    w.u16le(0);

    w.u16le(0xffff);
    w.u16le(0x0000);
    wStr16(w, "CSewSeg");

    // segments: walk the pattern as command blocks
    const adjustX = ex[0], adjustY = ex[3];
    let colorIdx = 0;
    let sectionCount = 0;
    const colorlog = [];
    let prevColor = -1;
    let curX = 0, curY = 0;
    let i = 0;
    const st = p.stitches;
    function writeSection(points, colorCode, flag) {
      if (sectionCount > 0) w.u16le(0x8003);
      if (prevColor !== colorCode) { colorlog.push([sectionCount, colorCode]); prevColor = colorCode; }
      w.u16le(flag);
      w.u16le(colorCode);
      w.u16le(points.length);
      for (const pt of points) { w.u16le(Math.round(pt[0]) & 0xffff); w.u16le(Math.round(pt[1]) & 0xffff); }
      sectionCount++;
    }
    while (i < st.length) {
      const cmd = st[i].cmd;
      if (cmd === C.END) break;
      if (cmd === C.COLOR_CHANGE || cmd === C.STOP) {
        colorIdx = Math.min(colorIdx + 1, threads.length - 1);
        i++;
        continue;
      }
      const colorCode = pal.nearest(pal.PEC, threads[colorIdx].r, threads[colorIdx].g, threads[colorIdx].b);
      if (cmd === C.SEQ_MODE) { i++; continue; } /* PEC has no sequin codes */
      if (cmd === C.JUMP || cmd === C.SEQ_EJECT || cmd === C.TRIM) {
        /* sequin contingency: eject treated as a jump move */
        while (i < st.length && (st[i].cmd === C.JUMP || st[i].cmd === C.SEQ_EJECT || st[i].cmd === C.TRIM)) {
          curX = u(st[i].x); curY = u(st[i].y);
          i++;
        }
        writeSection([[curX - adjustX, curY - adjustY], [curX - adjustX, curY - adjustY]], colorCode, 1);
        continue;
      }
      // stitch block
      const pts = [];
      while (i < st.length && st[i].cmd === C.STITCH) {
        curX = u(st[i].x); curY = u(st[i].y);
        pts.push([curX - adjustX, curY - adjustY]);
        i++;
      }
      if (pts.length) writeSection(pts, colorCode, 0);
    }
    w.u16le(colorlog.length);
    for (const entry of colorlog) { w.u16le(entry[0]); w.u16le(entry[1]); }

    const afterSegments = w.tell();
    w.patch(sectionsPlaceholder, [sectionCount & 0xff, (sectionCount >> 8) & 0xff]);

    w.u16le(0x0000);
    w.u16le(0x0000);
    w.u32le(0); w.u32le(0);
    for (let k = 0; k < colorlog.length; k++) { w.u32le(k); w.u32le(0); }

    const pecPos = w.tell();
    w.patch(pecPlaceholder, [pecPos & 0xff, (pecPos >> 8) & 0xff, (pecPos >> 16) & 0xff, (pecPos >>> 24) & 0xff]);
    writePec(p, w);

    // addendum: color index list + padding + thread rgb blocks
    w.u8(threads.length - 1);
    for (const t of threads) w.u8(pal.nearest(pal.PEC, t.r, t.g, t.b));
    w.pad(0x20, 128 - (threads.length + 1));
    for (let k = 0; k < threads.length; k++) w.pad(0, 0x90);
    for (const t of threads) w.u24le((t.r << 16) | (t.g << 8) | t.b);
    w.u16le(0x0000);
    return w.toUint8();
  }

  function signed12(b) { b &= 0xfff; return b > 0x7ff ? b - 0x1000 : b; }
  function signed7(b) { return b > 63 ? b - 128 : b; }

  function readPecAt(r, p) {
    const m = EMB.model, pal = EMB.palette;
    r.seek(3, 1); // "LA:"
    const label = String.fromCharCode.apply(null, Array.from(r.bytes(16))).trim();
    if (label) p.name = label;
    r.seek(0x0f, 1);
    const stride = r.u8(), iconH = r.u8();
    r.seek(0x0c, 1);
    const colorChanges = r.u8();
    const countColors = colorChanges === null ? 0 : colorChanges + 1;
    const colorBytes = Array.from(r.bytes(countColors));
    for (const cb of colorBytes) {
      const t = pal.PEC[cb % pal.PEC.length];
      if (t) m.addThread(p, t[0], t[1], t[2], t[3]);
      else m.addThread(p, 0, 0, 0, "Color");
    }
    if (p.threads.length === 0) m.addThread(p, 0, 0, 0, "Black");
    r.seek(0x1d0 - (colorChanges || 0), 1);
    const blockLen = r.u24le();
    const stitchBlockEnd = blockLen - 5 + r.tell();
    r.seek(0x0b, 1);
    let x = 0, y = 0;
    while (r.p + 2 <= r.length) {
      const val1 = r.u8(), val2 = r.u8();
      if (val1 === null || val2 === null) break;
      if (val1 === 0xff) break; // end of stitches (0xff 0x00)
      if (r.p >= stitchBlockEnd) break;
      if (val1 === 0xfe && val2 === 0xb0) { r.seek(1, 1); m.colorChange(p); continue; }
      let jump = false, trim = false, dx, dy;
      let v2 = val2;
      if (val1 & FLAG_LONG) {
        if (val1 & TRIM_CODE) trim = true;
        if (val1 & JUMP_CODE) jump = true;
        dx = signed12((val1 << 8) | val2);
        v2 = r.u8();
        if (v2 === null) break;
      } else {
        dx = signed7(val1);
      }
      if (v2 & FLAG_LONG) {
        if (v2 & TRIM_CODE) trim = true;
        if (v2 & JUMP_CODE) jump = true;
        const v3 = r.u8();
        if (v3 === null) break;
        dy = signed12((v2 << 8) | v3);
      } else {
        dy = signed7(v2);
      }
      x += dx / 10; y += dy / 10;
      if (jump) m.jump(p, x, y);
      else if (trim) { m.trim(p); m.jump(p, x, y); }
      else m.stitch(p, x, y);
    }
    m.end(p);
    r.seek(stitchBlockEnd, 0);
    return { stride, iconH };
  }

  function read(data) {
    const r = new EMB.bytes.Reader(data);
    const sig = String.fromCharCode.apply(null, Array.from(r.bytes(8)));
    let p;
    if (sig === "#PEC0001") {
      p = EMB.model.pattern("PEC");
      readPecAt(r, p);
    } else if (sig === "#PES0001") {
      p = EMB.model.pattern("PES");
      r.seek(14, 1); // truncated v1: the PEC data follows directly, no magic
      readPecAt(r, p);
    } else if (sig === "#PES0060") {
      p = EMB.model.pattern("PES6");
      const pecOffset = r.u32le();
      r.seek(pecOffset, 0);
      readPecAt(r, p); // the machine-sewable part; CEmbOne/CSewSeg sections skipped
    } else {
      throw new Error("Not a PEC/PES v1 file: " + sig);
    }
    return p;
  }

  EMB.pec = { write, writePes, writePes6, read };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.pec;
})(typeof self !== "undefined" ? self : globalThis);
