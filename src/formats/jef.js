/* Janome JEF read/write. Reference: pyembroidery JefWriter/JefReader (MIT).
 * Units: 0.1 mm, y flipped. Max delta 127. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  const CMD = () => EMB.model.CMD;

  const HOOPS = { H110: 0, H50: 1, H140x200: 2, H126x110: 3, H200x200: 4 };
  function hoopFor(w, h) {
    if (w < 500 && h < 500) return HOOPS.H50;
    if (w < 1260 && h < 1100) return HOOPS.H126x110;
    if (w < 1400 && h < 2000) return HOOPS.H140x200;
    if (w < 2000 && h < 2000) return HOOPS.H200x200;
    return HOOPS.H110;
  }

  function write(p) {
    const m = EMB.model, C = CMD(), w = new EMB.bytes.Writer();
    const pal = EMB.palette;
    if (p.threads.length === 0) m.addThread(p, 0, 0, 0, "Black");
    const colorCount = p.threads.length;
    const offsets = 0x74 + colorCount * 8;
    w.u32le(offsets);
    w.u32le(0x14);
    const d = new Date();
    const ds = String(d.getFullYear()) + String(d.getMonth() + 1).padStart(2, "0") +
      String(d.getDate()).padStart(2, "0") + String(d.getHours()).padStart(2, "0") +
      String(d.getMinutes()).padStart(2, "0") + String(d.getSeconds()).padStart(2, "0");
    w.str(ds);
    w.u8(0); w.u8(0);
    w.u32le(colorCount);
    // point count: 1 for END, +1 stitch, +2 jump/color
    let pointCount = 1;
    for (const s of p.stitches) {
      if (s.cmd === C.STITCH) pointCount += 1;
      else if (s.cmd === C.JUMP || s.cmd === C.SEQ_EJECT || s.cmd === C.COLOR_CHANGE || s.cmd === C.STOP) pointCount += 2;
      else if (s.cmd === C.END) break;
    }
    w.u32le(pointCount);
    const b = m.bounds(p);
    const dw = Math.round((b[2] - b[0]) * 10), dh = Math.round((b[3] - b[1]) * 10);
    w.u32le(hoopFor(dw, dh));
    const hw = Math.round(dw / 2), hh = Math.round(dh / 2);
    w.u32le(hw); w.u32le(hh); w.u32le(hw); w.u32le(hh);
    const edges = (ew, eh) => {
      if (Math.min(ew, eh) >= 0) { w.u32le(ew); w.u32le(eh); w.u32le(ew); w.u32le(eh); }
      else { w.u32le(-1); w.u32le(-1); w.u32le(-1); w.u32le(-1); }
    };
    edges(550 - hw, 550 - hh);
    edges(250 - hw, 250 - hh);
    edges(700 - hw, 1000 - hh);
    edges(700 - hw, 1000 - hh);
    for (const t of p.threads) w.u32le(pal.nearest(pal.JEF, t.r, t.g, t.b));
    for (let i = 0; i < colorCount; i++) w.u32le(0x0d);

    m.walk(p, 127, (dx, dy, cmd) => {
      if (cmd === C.STITCH) { w.i8(dx); w.i8(-dy); }
      else if (cmd === C.JUMP || cmd === C.SEQ_EJECT) { w.bytes([0x80, 0x02]); w.i8(dx); w.i8(-dy); } /* sequin contingency: eject as jump */
      else if (cmd === C.SEQ_MODE) { /* no sequin mode in JEF */ }
      else if (cmd === C.COLOR_CHANGE || cmd === C.STOP) { w.bytes([0x80, 0x01]); w.i8(dx); w.i8(-dy); }
      else if (cmd === C.TRIM) { /* JEF trims optional; skip */ }
      else if (cmd === C.END) { /* terminator below */ }
    });
    w.bytes([0x80, 0x10]);
    return w.toUint8();
  }

  function read(data) {
    const m = EMB.model, C = CMD();
    const r = new EMB.bytes.Reader(data);
    const p = m.pattern("JEF");
    const stitchOffset = r.u32le();
    r.seek(20, 1);
    const countColors = r.u32le() || 0;
    r.seek(88, 1);
    const pal = EMB.palette;
    for (let i = 0; i < countColors; i++) {
      const idx = Math.abs(r.u32le() || 0);
      const t = pal.JEF[idx % pal.JEF.length];
      if (t) m.addThread(p, t[0], t[1], t[2], t[3]);
      else m.addThread(p, 0, 0, 0, "Color " + (i + 1));
    }
    if (p.threads.length === 0) m.addThread(p, 0, 0, 0, "Black");
    r.seek(stitchOffset, 0);
    let x = 0, y = 0;
    while (r.p + 2 <= r.length) {
      const b0 = r.u8(), b1 = r.u8();
      if (b0 !== 0x80) {
        const dx = b0 > 127 ? b0 - 256 : b0;
        const dy = b1 > 127 ? b1 - 256 : b1;
        x += dx / 10; y += -dy / 10;
        m.stitch(p, x, y);
        continue;
      }
      if (r.p + 2 > r.length) break;
      const dx = r.i8(), dy = r.i8();
      if (b1 === 0x02) { x += dx / 10; y += -dy / 10; m.jump(p, x, y); continue; }
      if (b1 === 0x01) { m.colorChange(p); continue; }
      if (b1 === 0x10) break;
      break;
    }
    m.end(p);
    return p;
  }

  EMB.jef = { write, read };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.jef;
})(typeof self !== "undefined" ? self : globalThis);
