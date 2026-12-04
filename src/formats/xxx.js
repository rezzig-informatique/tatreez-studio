/* Singer XXX read/write. Reference: pyembroidery XxxWriter/XxxReader (MIT).
 * Units: 0.1 mm, y flipped. Header B layout, stitches at 0x100. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  const CMD = () => EMB.model.CMD;

  function write(p) {
    const m = EMB.model, C = CMD(), w = new EMB.bytes.Writer();
    const threads = p.threads.length ? p.threads : [{ r: 0, g: 0, b: 0, name: "Black" }];
    const b = m.bounds(p);
    const last = p.stitches.length ? p.stitches[p.stitches.length - 1] : { x: 0, y: 0 };
    w.pad(0, 0x17);
    w.u32le(p.stitches.length - 1);
    w.pad(0, 0x0c);
    w.u32le(threads.length);
    w.u16le(0);
    w.u16le(Math.round((b[2] - b[0]) * 10));
    w.u16le(Math.round((b[3] - b[1]) * 10));
    w.u16le(Math.round(last.x * 10));
    w.u16le(Math.round(-last.y * 10));
    w.u16le(Math.round(-b[0] * 10));
    w.u16le(Math.round(b[3] * 10));
    w.pad(0, 0x42);
    w.u16le(0);
    w.u16le(0);
    w.pad(0, 0x73);
    w.u16le(0x20);
    w.pad(0, 0x08);
    // placeholder occupies 0xFC..0xFF so the stitches start at 0x100
    const placeholder = w.tell(); // == 0xFC
    w.u32le(0);

    m.walk(p, 32000, (dx, dy, cmd) => {
      if (cmd === C.COLOR_CHANGE || cmd === C.STOP) {
        w.bytes([0x7f, 0x08]); w.i8(dx); w.i8(-dy);
      } else if (cmd === C.END) {
        /* terminator after loop */
      } else if (cmd === C.STITCH) {
        if (dx > -124 && dx < 124 && dy > -124 && dy < 124) {
          w.i8(dx); w.i8(-dy);
        } else {
          w.u8(0x7e);
          w.u16le(dx & 0xffff); w.u16le((-dy) & 0xffff);
        }
      } else if (cmd === C.SEQ_MODE) {
        /* no sequin mode in XXX */
      } else if (cmd === C.TRIM) {
        w.bytes([0x7f, 0x03]); w.i8(0); w.i8(0);
      } else if (cmd === C.JUMP || cmd === C.SEQ_EJECT) {
        /* sequin contingency: eject becomes a jump (XXX has no sequin codes) */
        if (dx > -124 && dx < 124 && dy > -124 && dy < 124) {
          w.bytes([0x7f, 0x01]); w.i8(dx); w.i8(-dy);
        } else {
          w.u8(0x7d);
          w.u16le(dx & 0xffff); w.u16le((-dy) & 0xffff);
        }
      }
    });
    const endOfStitches = w.tell();
    w.patch(placeholder, [endOfStitches & 0xff, (endOfStitches >> 8) & 0xff, (endOfStitches >> 16) & 0xff, (endOfStitches >>> 24) & 0xff]);
    w.bytes([0x7f, 0x7f, 0x02, 0x14]);
    // colors
    w.u8(0); w.u8(0);
    for (const t of threads) w.bytes([0, t.r & 0xff, t.g & 0xff, t.b & 0xff]);
    for (let i = threads.length; i < 21; i++) w.u32le(0);
    w.u32le(0xffffff00);
    w.u8(0); w.u8(1);
    return w.toUint8();
  }

  function read(data) {
    const m = EMB.model, r = new EMB.bytes.Reader(data);
    const p = m.pattern("XXX");
    r.seek(0x27, 1);
    const numColors = r.u16le() || 0;
    r.seek(0x100, 0);
    let x = 0, y = 0;
    while (r.p + 2 <= r.length) {
      const b1 = r.u8();
      if (b1 === 0x7d || b1 === 0x7e) {
        const dx = r.u16le(), dy = r.u16le();
        const sx = dx > 0x7fff ? dx - 0x10000 : dx;
        const sy = dy > 0x7fff ? dy - 0x10000 : dy;
        x += sx / 10; y += -sy / 10;
        if (b1 === 0x7d) m.jump(p, x, y); else m.stitch(p, x, y);
        continue;
      }
      const b2 = r.u8();
      if (b1 !== 0x7f) {
        x += (b1 > 127 ? b1 - 256 : b1) / 10;
        y += -(b2 > 127 ? b2 - 256 : b2) / 10;
        m.stitch(p, x, y);
        continue;
      }
      const b3 = r.u8(), b4 = r.u8();
      if (b2 === 0x01) {
        x += (b3 > 127 ? b3 - 256 : b3) / 10;
        y += -(b4 > 127 ? b4 - 256 : b4) / 10;
        m.jump(p, x, y);
        continue;
      }
      if (b2 === 0x03) { m.trim(p); continue; }
      if (b2 === 0x08 || (b2 >= 0x0a && b2 <= 0x17)) { m.colorChange(p); continue; }
      if (b2 === 0x7f || b2 === 0x18) break;
      break;
    }
    m.end(p);
    r.seek(2, 1);
    for (let i = 0; i < numColors; i++) {
      r.u8();
      const rr = r.u8(), gg = r.u8(), bb = r.u8();
      if (rr === null) break;
      m.addThread(p, rr, gg, bb, "Color " + (i + 1));
    }
    if (p.threads.length === 0) m.addThread(p, 0, 0, 0, "Black");
    return p;
  }

  EMB.xxx = { write, read };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.xxx;
})(typeof self !== "undefined" ? self : globalThis);
