/* Melco EXP read/write. Reference: pyembroidery ExpWriter/ExpReader (MIT).
 * Units: 0.1 mm, y flipped. Max delta 127. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  const CMD = () => EMB.model.CMD;

  function write(p) {
    const m = EMB.model, C = CMD(), w = new EMB.bytes.Writer();
    m.walk(p, 127, (dx, dy, cmd) => {
      if (cmd === C.STITCH) {
        w.u8(dx & 0xff); w.u8(-dy & 0xff);
      } else if (cmd === C.JUMP || cmd === C.SEQ_EJECT) {
        /* sequin contingency: EXP has no sequin codes; eject becomes a jump (pyembroidery does the same) */
        w.bytes([0x80, 0x04, dx & 0xff, -dy & 0xff]);
      } else if (cmd === C.SEQ_MODE) {
        /* no sequin mode in EXP */
      } else if (cmd === C.TRIM) {
        w.bytes([0x80, 0x80, 0x07, 0x00]);
      } else if (cmd === C.COLOR_CHANGE || cmd === C.STOP) {
        w.bytes([0x80, 0x01, 0x00, 0x00]);
      } else if (cmd === C.END) {
        /* no explicit end byte in EXP */
      }
    });
    return w.toUint8();
  }

  function read(data) {
    const m = EMB.model, C = CMD();
    const r = new EMB.bytes.Reader(data);
    const p = m.pattern("EXP");
    m.addThread(p, 0, 0, 0, "Color 1");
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
      const ctrl = b1;
      if (r.p + 2 > r.length) break;
      const dx = r.i8(), dy = r.i8();
      if (ctrl === 0x80) { m.trim(p); continue; }
      if (ctrl === 0x04) { x += dx / 10; y += -dy / 10; m.jump(p, x, y); continue; }
      if (ctrl === 0x01) { m.colorChange(p); continue; }
      break;
    }
    m.end(p);
    return p;
  }

  EMB.exp = { write, read };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.exp;
})(typeof self !== "undefined" ? self : globalThis);
