/* Object-order optimization: group same-color objects to cut thread changes. */
(function (root) {
  const EMB = (root.EMB = root.EMB || {});

  /* Count color changes an object order would sew: adjacent objects with
   * different colors cost one change. */
  function colorChanges(objects) {
    let n = 0;
    for (let i = 1; i < objects.length; i++) {
      if ((objects[i].color || "") !== (objects[i - 1].color || "")) n++;
    }
    return n;
  }

  /* Stable regroup: colors keep their first-appearance order; objects keep
   * their relative order inside each color group. Returns a new array. */
  function groupByColor(objects) {
    const seen = [], groups = {};
    for (const o of objects) {
      const c = o.color || "";
      if (!(c in groups)) { groups[c] = []; seen.push(c); }
      groups[c].push(o);
    }
    const out = [];
    for (const c of seen) for (const o of groups[c]) out.push(o);
    return out;
  }

  EMB.optimize = { colorChanges, groupByColor };
  if (typeof module !== "undefined" && module.exports) module.exports = EMB.optimize;
})(typeof self !== "undefined" ? self : globalThis);
