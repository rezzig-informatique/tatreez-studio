/* Build the single offline HTML file: template.html + all modules inlined.
 * Usage: node build.mjs  ->  dist/tatreez-studio.html */
const fs = require("fs");
const path = require("path");

const ORDER = [
  "src/emb.js",
  "src/bytes.js",
  "src/geom.js",
  "src/model.js",
  "src/palette.js",
  "src/smartcorner.js",
  "src/stitchgen.js",
  "src/autodigitize.js",
  "src/satinauto.js",
  "src/optimize.js",
  "src/lettering.js",
  "src/stamps.js",
  "src/svg.js",
  "src/formats/dst.js",
  "src/formats/exp.js",
  "src/formats/jef.js",
  "src/formats/pec.js",
  "src/formats/vp3.js",
  "src/formats/xxx.js",
  "src/app.js",
];

const root = __dirname;
let bundle = "";
for (const f of ORDER) {
  const src = fs.readFileSync(path.join(root, f), "utf8");
  bundle += "\n/* ===== " + f + " ===== */\n" + src;
}
const template = fs.readFileSync(path.join(root, "template.html"), "utf8");
const html = template.replace("<!--APP-SCRIPT-->", "<script>\n" + bundle + "\n</script>");
fs.mkdirSync(path.join(root, "dist"), { recursive: true });
const out = path.join(root, "dist", "tatreez-studio.html");
fs.writeFileSync(out, html);
console.log("wrote", out, Math.round(html.length / 1024) + " KB");
