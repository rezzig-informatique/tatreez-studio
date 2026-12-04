/* Tatreez Studio - namespace bootstrap.
 * Every module attaches itself to the global EMB object so the same files
 * work concatenated into one offline HTML file and under Node for tests. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});
  EMB.VERSION = "0.1.0";
  EMB.APP_NAME = "Tatreez Studio";
  if (typeof module !== "undefined" && module.exports) module.exports = EMB;
})(typeof self !== "undefined" ? self : globalThis);
