/* Stitch pattern model. Millimetres, y up. Commands mirror the classic
 * embroidery command set (same semantics as pyembroidery, MIT). */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  const CMD = { STITCH: 0, JUMP: 1, TRIM: 2, COLOR_CHANGE: 3, STOP: 4, END: 5, SEQ_MODE: 6, SEQ_EJECT: 7 };

  function pattern(name) {
    return { name: name || "Untitled", stitches: [], threads: [] };
  }

  function addThread(p, r, g, b, name) {
    p.threads.push({ r: r | 0, g: g | 0, b: b | 0, name: name || "" });
    return p.threads.length - 1;
  }

  function pos(p) {
    const n = p.stitches.length;
    if (n === 0) return [0, 0];
    const s = p.stitches[n - 1];
    return [s.x, s.y];
  }

  function push(p, x, y, cmd) { p.stitches.push({ x, y, cmd }); }

  function stitch(p, x, y) { push(p, x, y, CMD.STITCH); }
  function jump(p, x, y) { push(p, x, y, CMD.JUMP); }
  function trim(p) { const q = pos(p); push(p, q[0], q[1], CMD.TRIM); }
  function colorChange(p) { const q = pos(p); push(p, q[0], q[1], CMD.COLOR_CHANGE); }
  function stop(p) { const q = pos(p); push(p, q[0], q[1], CMD.STOP); }
  function end(p) { const q = pos(p); push(p, q[0], q[1], CMD.END); }
  /* Sequin commands (Tajima sequin head). SEQ_MODE toggles sequin mode on/off
   * with no needle move; SEQ_EJECT drops one sequin at the current point. */
  function seqMode(p) { const q = pos(p); push(p, q[0], q[1], CMD.SEQ_MODE); }
  function seqEject(p, x, y) { push(p, x, y, CMD.SEQ_EJECT); }

  /* Move to (x,y) with a jump, inserting a trim first when far. */
  function travel(p, x, y, trimAtMm) {
    const q = pos(p);
    const d = Math.hypot(x - q[0], y - q[1]);
    if (d < 1e-9) return;
    if (trimAtMm && d >= trimAtMm) trim(p);
    jump(p, x, y);
  }

  function bounds(p) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    let any = false;
    for (const s of p.stitches) {
      if (s.cmd === CMD.END) continue;
      any = true;
      if (s.x < x0) x0 = s.x;
      if (s.y < y0) y0 = s.y;
      if (s.x > x1) x1 = s.x;
      if (s.y > y1) y1 = s.y;
    }
    return any ? [x0, y0, x1, y1] : [0, 0, 0, 0];
  }

  function countStitches(p) { return p.stitches.reduce((n, s) => n + (s.cmd === CMD.STITCH ? 1 : 0), 0); }
  function countColorChanges(p) { return p.stitches.reduce((n, s) => n + (s.cmd === CMD.COLOR_CHANGE ? 1 : 0), 0); }

  /* Split a pattern into blocks of stitches per thread color. */
  function colorBlocks(p) {
    const blocks = [];
    let cur = { thread: 0, stitches: [] };
    for (const s of p.stitches) {
      if (s.cmd === CMD.COLOR_CHANGE) {
        if (cur.stitches.length) blocks.push(cur);
        cur = { thread: Math.min(cur.thread + 1, p.threads.length - 1), stitches: [] };
      } else if (s.cmd === CMD.STITCH) {
        cur.stitches.push(s);
      }
    }
    if (cur.stitches.length) blocks.push(cur);
    return blocks;
  }

  /* Quantized (0.1 mm) delta walk used by every binary writer.
   * Calls cb(dx, dy, cmd) with integer 0.1 mm deltas, splitting any move
   * longer than maxDelta (units of 0.1 mm) into a chain of the same cmd. */
  function walk(p, maxDelta, cb) {
    let cx = 0, cy = 0;
    for (const s of p.stitches) {
      if (s.cmd === CMD.TRIM) { cb(0, 0, CMD.TRIM); continue; }
      if (s.cmd === CMD.SEQ_MODE) { cb(0, 0, CMD.SEQ_MODE); continue; }
      if (s.cmd === CMD.COLOR_CHANGE || s.cmd === CMD.STOP || s.cmd === CMD.END) {
        cb(0, 0, s.cmd);
        if (s.cmd === CMD.END) break;
        continue;
      }
      const tx = Math.round(s.x * 10), ty = Math.round(s.y * 10);
      let dx = tx - cx, dy = ty - cy;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / maxDelta));
      for (let i = 1; i <= steps; i++) {
        const nx = cx + Math.round((dx * i) / steps) - (cx + Math.round((dx * (i - 1)) / steps));
        const ny = cy + Math.round((dy * i) / steps) - (cy + Math.round((dy * (i - 1)) / steps));
        cb(nx, ny, s.cmd);
      }
      cx = tx; cy = ty;
    }
  }

  EMB.model = {
    CMD, pattern, addThread, stitch, jump, trim, colorChange, stop, end, travel, seqMode, seqEject,
    pos, bounds, countStitches, countColorChanges, colorBlocks, walk,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.model;
})(typeof self !== "undefined" ? self : globalThis);
