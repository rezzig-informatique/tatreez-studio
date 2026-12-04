/* Husqvarna/Pfaff VP3 read/write. Reference: pyembroidery Vp3Writer/Vp3Reader (MIT).
 * Stitch deltas in 0.1 mm (y NOT flipped); header coordinates in 0.1 mm x100. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  const CMD = () => EMB.model.CMD;

  function wStr16(w, s) {
    w.u16be(s.length * 2);
    for (let i = 0; i < s.length; i++) w.u16be(s.charCodeAt(i));
  }
  function wStr8(w, s) {
    w.u16be(s.length);
    for (let i = 0; i < s.length; i++) w.u8(s.charCodeAt(i) & 0xff);
  }

  function colorBlocks(p) {
    const C = CMD();
    const blocks = [];
    let cur = { thread: 0, stitches: [] };
    for (const s of p.stitches) {
      if (s.cmd === C.COLOR_CHANGE) {
        blocks.push(cur);
        cur = { thread: Math.min(cur.thread + 1, p.threads.length - 1), stitches: [] };
      } else if (s.cmd === C.STOP) {
        blocks.push(cur);
        cur = { thread: cur.thread, stitches: [] }; // stop without thread change
      } else if (s.cmd === C.END) {
        cur.stitches.push(s);
        break;
      } else {
        cur.stitches.push(s);
      }
    }
    blocks.push(cur);
    return blocks;
  }

  function write(p) {
    const m = EMB.model, C = CMD(), w = new EMB.bytes.Writer();
    if (p.threads.length === 0) m.addThread(p, 0, 0, 0, "Black");
    const u = (mm) => Math.round(mm * 10); // 0.1 mm
    const b = m.bounds(p);
    const blocks = colorBlocks(p);
    const patches = [];
    const patch = () => { patches.push(w.tell()); w.u32be(0); };
    const settle = () => {
      for (const pos of patches) {
        const len = w.tell() - pos - 4;
        w.patch(pos, [(len >>> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff]);
      }
      patches.length = 0;
    };

    w.str("%vsm%");
    w.u8(0);
    wStr16(w, "Produced by Tatreez Studio");

    // file block
    w.bytes([0x00, 0x02, 0x00]);
    patch();
    wStr16(w, "");
    const countStitches = m.countStitches(p);
    w.u32be(u(b[2]) * 100);   // right
    w.u32be(u(b[1]) * -100);  // -top
    w.u32be(u(b[0]) * 100);   // left
    w.u32be(u(b[3]) * -100);  // -bottom
    w.u32be(countStitches);
    w.u8(0);
    w.u8(blocks.length);
    w.u8(12);
    w.u8(0);
    w.u8(1); // one design

    // design block
    w.bytes([0x00, 0x03, 0x00]);
    patch();
    const width = b[2] - b[0], height = b[3] - b[1];
    const halfW = width / 2, halfH = height / 2;
    const cx = b[2] - halfW, cy = b[3] - halfH;
    w.u32be(u(cx) * 100);
    w.u32be(u(cy) * -100);
    w.bytes([0, 0, 0]);
    w.u32be(u(halfW) * -100);
    w.u32be(u(halfW) * 100);
    w.u32be(u(halfH) * -100);
    w.u32be(u(halfH) * 100);
    w.u32be(u(width) * 100);
    w.u32be(u(height) * 100);
    wStr16(w, "");
    w.bytes([0x64, 0x64]);
    w.u32be(4096); w.u32be(0); w.u32be(0); w.u32be(4096);
    w.bytes([0x78, 0x78, 0x50, 0x50, 0x01, 0x00]); // "xxPP" 01 00
    wStr16(w, "Produced by Tatreez Studio");
    w.u16be(blocks.length);

    let first = true;
    for (const blk of blocks) {
      // color block
      w.bytes([0x00, 0x05, 0x00]);
      patch();
      const st = blk.stitches;
      let fx = 0, fy = 0, lx = 0, ly = 0;
      const sew = st.filter((s) => s.cmd === C.STITCH || s.cmd === C.JUMP);
      if (sew.length) {
        fx = first ? 0 : sew[0].x;
        fy = first ? 0 : sew[0].y;
        lx = sew[sew.length - 1].x;
        ly = sew[sew.length - 1].y;
      }
      w.u32be(u(fx - cx) * 100);
      w.u32be(u(-(fy - cy)) * 100);
      const t = p.threads[blk.thread] || { r: 0, g: 0, b: 0, name: "" };
      // thread
      w.bytes([0x01, 0x00]);
      w.u24be((t.r << 16) | (t.g << 8) | t.b);
      w.bytes([0x00, 0x00, 0x00, 0x05, 0x28]);
      wStr8(w, "");
      wStr8(w, t.name || "#" + ((t.r << 16) | (t.g << 8) | t.b).toString(16).padStart(6, "0"));
      wStr8(w, "Tatreez");
      w.u32be(u(lx - fx) * 100);
      w.u32be(u(-(ly - fy)) * 100);
      // stitches block
      w.bytes([0x00, 0x01, 0x00]);
      patch();
      w.bytes([0x0a, 0xf6, 0x00]);
      let lastX = fx, lastY = fy;
      for (const s of st) {
        if (s.cmd === C.END) { w.bytes([0x80, 0x03]); break; }
        if (s.cmd === C.TRIM) { w.bytes([0x80, 0x03]); continue; }
        if (s.cmd === C.JUMP || s.cmd === C.COLOR_CHANGE || s.cmd === C.STOP || s.cmd === C.SEQ_MODE || s.cmd === C.SEQ_EJECT) continue; /* VP3 has no sequin codes */
        const dx = u(s.x) - u(lastX), dy = u(s.y) - u(lastY);
        lastX = s.x; lastY = s.y;
        if (dx >= -127 && dx <= 127 && dy >= -127 && dy <= 127) {
          w.i8(dx); w.i8(dy);
        } else {
          w.bytes([0x80, 0x01]);
          w.u16be(dx & 0xffff); w.u16be(dy & 0xffff);
          w.bytes([0x80, 0x02]);
        }
      }
      w.u8(0);
      settle();
      first = false;
    }
    settle();
    return w.toUint8();
  }

  function s32(v) { return v > 0x7fffffff ? v - 0x100000000 : v; }
  function s16(hi, lo) { const v = ((hi << 8) | lo) & 0xffff; return v > 0x7fff ? v - 0x10000 : v; }

  function read(data) {
    const m = EMB.model, r = new EMB.bytes.Reader(data);
    const p = m.pattern("VP3");
    const magic = String.fromCharCode.apply(null, Array.from(r.bytes(6)));
    if (!magic.startsWith("%vsm%")) throw new Error("Not a VP3 file");
    skipStr(r); // producer
    r.seek(7, 1);
    skipStr(r); // notes
    r.seek(32, 1);
    const cx = s32(r.u32be()) / 100;
    const cy = -s32(r.u32be()) / 100;
    r.seek(27, 1);
    skipStr(r);
    r.seek(24, 1);
    skipStr(r);
    const countColors = r.u16be();
    for (let i = 0; i < countColors; i++) {
      readColorBlock(r, p, cx / 10, cy / 10);
      if (i + 1 < countColors) m.colorChange(p);
    }
    m.end(p);
    return p;
  }

  function skipStr(r) { const n = r.u16be(); r.seek(n || 0, 1); }

  function readColorBlock(r, p, cxMm, cyMm) {
    const m = EMB.model;
    r.bytes(3); // 00 05 00
    const dist = r.u32be();
    const blockEnd = dist + r.tell();
    const sx = s32(r.u32be()) / 100 / 10;
    const sy = -s32(r.u32be()) / 100 / 10;
    const absX = sx + cxMm, absY = sy + cyMm;
    if (absX !== 0 && absY !== 0) m.jump(p, absX, absY);
    // thread
    const colors = r.u8(); r.u8(); // transition
    let rgb = 0;
    for (let k = 0; k < colors; k++) { rgb = r.u24be(); r.u8(); r.u16be(); }
    r.u8(); r.u8(); // type, weight
    skipStr(r); // catalog
    const descLen = r.u16be();
    const desc = String.fromCharCode.apply(null, Array.from(r.bytes(descLen || 0)));
    skipStr(r); // brand
    m.addThread(p, (rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff, desc || "Color");
    r.seek(15, 1);
    r.bytes(3); // 0A F6 00
    const stitchLen = blockEnd - r.tell();
    const sb = r.bytes(Math.max(0, stitchLen));
    let x = absX, y = absY, i = 0;
    while (i < sb.length - 1) {
      const b0 = sb[i], b1 = sb[i + 1];
      i += 2;
      if (b0 !== 0x80) {
        x += (b0 > 127 ? b0 - 256 : b0) / 10;
        y += (b1 > 127 ? b1 - 256 : b1) / 10;
        m.stitch(p, x, y);
        continue;
      }
      if (b1 === 0x01) {
        const dx = s16(sb[i], sb[i + 1]); i += 2;
        const dy = s16(sb[i], sb[i + 1]); i += 2;
        x += dx / 10; y += dy / 10;
        m.stitch(p, x, y);
        i += 2; // trailing 80 02
      } else if (b1 === 0x03) {
        m.trim(p);
      }
    }
  }

  EMB.vp3 = { write, read };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.vp3;
})(typeof self !== "undefined" ? self : globalThis);
