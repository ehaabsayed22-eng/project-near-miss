(function () {
  "use strict";
  const $ = (id) => document.getElementById(id),
    NS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function el(tag, props, parent) {
    const e = Object.assign(document.createElement(tag), props || {});
    if (parent) parent.appendChild(e);
    return e;
  }

  function values(dl, rows) {
    dl.textContent = "";
    for (const [a, b] of rows) {
      const d = el("div", {}, dl);
      el("dt", { textContent: a }, d);
      el("dd", { textContent: b }, d);
    }
  }
  function ticks(max, n) {
    const raw = max / n,
      p = Math.pow(10, Math.floor(Math.log10(raw))),
      s = [1, 2, 2.5, 5, 10].find((m) => m * p >= raw) * p,
      out = [];
    for (let v = 0; v <= max + 1e-9; v += s) out.push(v);
    return out;
  }
  window.UI = { $, svg, el, values, ticks };
})();
