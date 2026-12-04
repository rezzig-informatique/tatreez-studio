/* Node-only loader: pulls every module in the same order the HTML build
 * concatenates them, so tests can `require('../src/all.js')`. */
const path = require("path");
function r(p) { return require(path.join(__dirname, p)); }
r("./emb.js");
r("./bytes.js");
r("./geom.js");
r("./model.js");
r("./palette.js");
r("./smartcorner.js");
r("./stitchgen.js");
r("./autodigitize.js");
r("./satinauto.js");
r("./optimize.js");
r("./lettering.js"); // pure helpers (components/warpMask) are node-safe; renderMask needs canvas
r("./stamps.js");
r("./formats/dst.js");
r("./formats/exp.js");
r("./formats/jef.js");
r("./formats/pec.js");
r("./formats/vp3.js");
r("./formats/xxx.js");
module.exports = globalThis.EMB;
