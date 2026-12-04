/* Generate a demo design, export it in all seven formats, verify each by
 * re-reading, and render the re-read DST to samples/demo-from-dst.svg. */
const fs = require("fs");
const path = require("path");
const EMB = require("../src/all.js");
const M = EMB.model, G = EMB.geom, S = EMB.stitchgen;

const p = M.pattern("TatreezDemo");
M.addThread(p, 0xe8, 0x55, 0x2f, "Orange");
M.addThread(p, 0xd9, 0xa4, 0x41, "Gold");
M.addThread(p, 0x2f, 0xa3, 0x6b, "Green");

const star = [];
for (let i = 0; i < 10; i++) {
  const r = i % 2 === 0 ? 30 : 13;
  const a = (Math.PI / 5) * i - Math.PI / 2;
  star.push([r * Math.cos(a), r * Math.sin(a)]);
}
S.emitFill(p, star, S.opts({ fillAngle: 45 }));
M.colorChange(p);
S.emitOutline(p, G.offsetRing(star, 2), S.opts({}));
M.colorChange(p);
S.emitSatin(p, [[-45, -38], [-15, -44], [15, -44], [45, -38]], [[-45, -46], [-15, -52], [15, -52], [45, -46]], S.opts({ density: 0.5 }));
M.end(p);

const dir = path.join(__dirname, "..", "samples");
fs.mkdirSync(dir, { recursive: true });

const jobs = [
  ["dst", EMB.dst.write, EMB.dst.read],
  ["exp", EMB.exp.write, EMB.exp.read],
  ["jef", EMB.jef.write, EMB.jef.read],
  ["pes", EMB.pec.writePes, EMB.pec.read],
  ["pes", EMB.pec.writePes6, EMB.pec.read, "demo-v6"],
  ["vp3", EMB.vp3.write, EMB.vp3.read],
  ["xxx", EMB.xxx.write, EMB.xxx.read],
];

const want = M.countStitches(p);
for (const [ext, write, read, base] of jobs) {
  const bytes = write(p);
  const back = read(bytes);
  const got = M.countStitches(back);
  const ok = got === want;
  const fname = (base || "demo") + "." + ext;
  fs.writeFileSync(path.join(dir, fname), Buffer.from(bytes));
  console.log((ok ? "OK  " : "FAIL") + " " + fname + "  " + bytes.length + " bytes, " + got + "/" + want + " stitches, " + back.threads.length + " color(s)");
  if (!ok) process.exitCode = 1;
}

// render the re-read DST to SVG (proof of file content)
const back = EMB.dst.read(fs.readFileSync(path.join(dir, "demo.dst")));
const b = M.bounds(back);
const w = b[2] - b[0], h = b[3] - b[1];
const C = M.CMD;
let svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + (b[0] - 5) + " " + (-b[3] - 5) + " " + (w + 10) + " " + (h + 10) + '" width="800" style="background:#10141a">\n';
let ti = 0, prev = null;
for (const s of back.stitches) {
  if (s.cmd === C.COLOR_CHANGE) { ti++; prev = null; continue; }
  if (s.cmd === C.END) break;
  if (s.cmd === C.JUMP || s.cmd === C.TRIM) { prev = null; continue; }
  const t = back.threads[ti] || { r: 200, g: 200, b: 200 };
  const y = -s.y;
  if (prev) {
    svg += '<line x1="' + prev[0] + '" y1="' + prev[1] + '" x2="' + s.x + '" y2="' + y + '" stroke="rgb(' + t.r + "," + t.g + "," + t.b + ')" stroke-width="0.35"/>\n';
  }
  prev = [s.x, y];
}
svg += "</svg>\n";
fs.writeFileSync(path.join(dir, "demo-from-dst.svg"), svg);
console.log("wrote samples/demo-from-dst.svg");
