/* Little byte-buffer helper shared by the binary writers/readers. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  function Writer() { this.buf = []; }
  Writer.prototype = {
    u8(v) { this.buf.push(v & 0xff); },
    i8(v) { this.buf.push(v & 0xff); },
    bytes(arr) { for (const b of arr) this.buf.push(b & 0xff); },
    str(s) { for (let i = 0; i < s.length; i++) this.buf.push(s.charCodeAt(i) & 0xff); },
    pad(b, n) { for (let i = 0; i < n; i++) this.buf.push(b & 0xff); },
    u16le(v) { this.buf.push(v & 0xff, (v >> 8) & 0xff); },
    u24le(v) { this.buf.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff); },
    u32le(v) { this.buf.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff); },
    u16be(v) { this.buf.push((v >> 8) & 0xff, v & 0xff); },
    u24be(v) { this.buf.push((v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff); },
    u32be(v) { this.buf.push((v >>> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff); },
    f32le(v) {
      const b = new ArrayBuffer(4);
      new DataView(b).setFloat32(0, v, true);
      this.bytes(Array.from(new Uint8Array(b)));
    },
    tell() { return this.buf.length; },
    /* overwrite n bytes at pos */
    patch(pos, bytes) { for (let i = 0; i < bytes.length; i++) this.buf[pos + i] = bytes[i] & 0xff; },
    toUint8() { return new Uint8Array(this.buf); },
  };

  function Reader(data) { this.d = data instanceof Uint8Array ? data : new Uint8Array(data); this.p = 0; }
  Reader.prototype = {
    u8() { return this.p < this.d.length ? this.d[this.p++] : null; },
    i8() { const v = this.u8(); return v === null ? null : v > 127 ? v - 256 : v; },
    bytes(n) { const r = this.d.slice(this.p, this.p + n); this.p += n; return r; },
    u16le() { const a = this.u8(), b = this.u8(); return a === null || b === null ? null : a | (b << 8); },
    u24le() { const a = this.u8(), b = this.u8(), c = this.u8(); return c === null ? null : a | (b << 8) | (c << 16); },
    u32le() { const a = this.u8(), b = this.u8(), c = this.u8(), e = this.u8(); return e === null ? null : (a | (b << 8) | (c << 16) | (e << 24)) >>> 0; },
    u16be() { const a = this.u8(), b = this.u8(); return a === null || b === null ? null : (a << 8) | b; },
    u24be() { const a = this.u8(), b = this.u8(), c = this.u8(); return c === null ? null : (a << 16) | (b << 8) | c; },
    u32be() { const a = this.u8(), b = this.u8(), c = this.u8(), e = this.u8(); return e === null ? null : ((a << 24) | (b << 16) | (c << 8) | e) >>> 0; },
    seek(off, from) {
      if (from === 1) this.p += off;
      else this.p = off;
      if (this.p < 0) this.p = 0;
    },
    tell() { return this.p; },
    get length() { return this.d.length; },
  };

  EMB.bytes = { Writer, Reader };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.bytes;
})(typeof self !== "undefined" ? self : globalThis);
