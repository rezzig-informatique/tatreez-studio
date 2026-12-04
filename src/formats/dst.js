/* Tajima DST read/write. Encoding follows the MIT-licensed pyembroidery
 * DstWriter/DstReader (used as a reference; this code is original).
 * Units: 0.1 mm. y axis is flipped in the file. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  const CMD = () => EMB.model.CMD;

  function bit(b) { return 1 << b; }

  function encodeRecord(x, y, cmd, C) {
    y = -y; // file space is y-down
    let b0 = 0, b1 = 0, b2 = 0;
    if (cmd === C.JUMP || cmd === C.SEQ_EJECT) b2 += bit(7);
    if (cmd === C.STITCH || cmd === C.JUMP || cmd === C.SEQ_EJECT) {
      b2 += bit(0) + bit(1);
      if (x > 40) { b2 += bit(2); x -= 81; }
      if (x < -40) { b2 += bit(3); x += 81; }
      if (x > 13) { b1 += bit(2); x -= 27; }
      if (x < -13) { b1 += bit(3); x += 27; }
      if (x > 4) { b0 += bit(2); x -= 9; }
      if (x < -4) { b0 += bit(3); x += 9; }
      if (x > 1) { b1 += bit(0); x -= 3; }
      if (x < -1) { b1 += bit(1); x += 3; }
      if (x > 0) { b0 += bit(0); x -= 1; }
      if (x < 0) { b0 += bit(1); x += 1; }
      if (x !== 0) throw new Error("DST dx out of range");
      if (y > 40) { b2 += bit(5); y -= 81; }
      if (y < -40) { b2 += bit(4); y += 81; }
      if (y > 13) { b1 += bit(5); y -= 27; }
      if (y < -13) { b1 += bit(4); y += 27; }
      if (y > 4) { b0 += bit(5); y -= 9; }
      if (y < -4) { b0 += bit(4); y += 9; }
      if (y > 1) { b1 += bit(7); y -= 3; }
      if (y < -1) { b1 += bit(6); y += 3; }
      if (y > 0) { b0 += bit(7); y -= 1; }
      if (y < 0) { b0 += bit(6); y += 1; }
      if (y !== 0) throw new Error("DST dy out of range");
    } else if (cmd === C.COLOR_CHANGE || cmd === C.STOP) {
      b2 = 0b11000011;
    } else if (cmd === C.END) {
      b2 = 0b11110011;
    } else if (cmd === C.SEQ_MODE) {
      b2 = 0b01000011;
    }
    return [b0, b1, b2];
  }

  function write(p) {
    const m = EMB.model, C = CMD(), w = new EMB.bytes.Writer();
    const b = m.bounds(p);
    const minx = Math.round(b[0] * 10), miny = Math.round(b[1] * 10);
    const maxx = Math.round(b[2] * 10), maxy = Math.round(b[3] * 10);
    const last = p.stitches.length ? p.stitches[p.stitches.length - 1] : { x: 0, y: 0 };
    const ax = Math.round(last.x * 10), ay = -Math.round(last.y * 10);
    const fmt = (v, n) => String(Math.abs(v)).padStart(n, " ").slice(-n);
    w.str("LA:" + (p.name || "Untitled").padEnd(16, " ").slice(0, 16) + "\r");
    w.str("ST:" + String(m.countStitches(p)).padStart(7, " ") + "\r");
    w.str("CO:" + String(m.countColorChanges(p)).padStart(3, " ") + "\r");
    w.str("+X:" + fmt(maxx, 5) + "\r");
    w.str("-X:" + fmt(minx, 5) + "\r");
    w.str("+Y:" + fmt(maxy, 5) + "\r");
    w.str("-Y:" + fmt(miny, 5) + "\r");
    w.str("AX:" + (ax >= 0 ? "+" : "-") + fmt(ax, 5) + "\r");
    w.str("AY:" + (ay >= 0 ? "+" : "-") + fmt(ay, 5) + "\r");
    w.str("MX:+" + fmt(0, 5) + "\r");
    w.str("MY:+" + fmt(0, 5) + "\r");
    w.str("PD:" + "******".padStart(6, " ") + "\r");
    for (const t of p.threads) {
      const hex = ((t.r << 16) | (t.g << 8) | t.b).toString(16).padStart(6, "0");
      w.str("TC:#" + hex + "," + (t.name || "") + ",\r");
    }
    w.u8(0x1a);
    w.pad(0x20, 512 - w.tell());

    m.walk(p, 121, (dx, dy, cmd) => {
      if (cmd === C.TRIM) {
        // trim = 3 small jumps back and forth (Tajima convention)
        w.bytes(encodeRecord(2, 2, C.JUMP, C));
        w.bytes(encodeRecord(-4, -4, C.JUMP, C));
        w.bytes(encodeRecord(2, 2, C.JUMP, C));
        return;
      }
      w.bytes(encodeRecord(dx, dy, cmd, C));
    });
    return w.toUint8();
  }

  function decodeDx(b0, b1, b2) {
    const g = (b, i) => (b >> i) & 1;
    return g(b2, 2) * 81 - g(b2, 3) * 81 + g(b1, 2) * 27 - g(b1, 3) * 27 +
      g(b0, 2) * 9 - g(b0, 3) * 9 + g(b1, 0) * 3 - g(b1, 1) * 3 +
      g(b0, 0) * 1 - g(b0, 1) * 1;
  }
  function decodeDy(b0, b1, b2) {
    const g = (b, i) => (b >> i) & 1;
    return -(g(b2, 5) * 81 - g(b2, 4) * 81 + g(b1, 5) * 27 - g(b1, 4) * 27 +
      g(b0, 5) * 9 - g(b0, 4) * 9 + g(b1, 7) * 3 - g(b1, 6) * 3 +
      g(b0, 7) * 1 - g(b0, 6) * 1);
  }

  function read(data) {
    const m = EMB.model, C = CMD();
    const r = new EMB.bytes.Reader(data);
    const p = m.pattern("DST");
    const header = r.bytes(Math.min(512, r.length));
    // LA name
    let name = "";
    for (let i = 0; i + 18 < header.length; i++) {
      if (header[i] === 0x4c && header[i + 1] === 0x41 && header[i + 2] === 0x3a) {
        name = String.fromCharCode.apply(null, Array.from(header.slice(i + 3, i + 19))).trim();
        break;
      }
    }
    if (name) p.name = name;
    let x = 0, y = 0, sequinMode = false;
    const tc = /TC:.*?\r/g;
    const hstr = String.fromCharCode.apply(null, Array.from(header.slice(0, 400)));
    const matches = hstr.match(/TC:#[0-9a-fA-F]{6},[^,\r]*,?/g) || [];
    for (const line of matches) {
      const hx = line.slice(4, 10);
      m.addThread(p, parseInt(hx.slice(0, 2), 16), parseInt(hx.slice(2, 4), 16), parseInt(hx.slice(4, 6), 16), line.split(",")[1] || "");
    }
    if (p.threads.length === 0) m.addThread(p, 0, 0, 0, "Black");
    while (r.p + 3 <= r.length) {
      const b0 = r.u8(), b1 = r.u8(), b2 = r.u8();
      const dx = decodeDx(b0, b1, b2), dy = decodeDy(b0, b1, b2);
      x += dx / 10; y += dy / 10;
      if ((b2 & 0b11110011) === 0b11110011) { m.end(p); break; }
      else if ((b2 & 0b11000011) === 0b11000011) m.colorChange(p);
      else if ((b2 & 0b01000011) === 0b01000011) { m.seqMode(p); sequinMode = !sequinMode; }
      else if ((b2 & 0b10000011) === 0b10000011) { if (sequinMode) m.seqEject(p, x, y); else m.jump(p, x, y); }
      else m.stitch(p, x, y);
    }
    return p;
  }

  EMB.dst = { write, read };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.dst;
})(typeof self !== "undefined" ? self : globalThis);
