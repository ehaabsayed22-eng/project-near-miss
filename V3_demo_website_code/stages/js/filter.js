(function () {
  "use strict";
  const { $, svg, el } = UI,
    { fmt } = NM;
  Flow.start("A");
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const colA = css("--object-a"),
    colB = css("--object-b"),
    mut = css("--line-strong"),
    line = css("--line");

  let sel = Flow.given ? [Flow.key, Flow.other().key] : ["A", "C"],
    O,
    shape = "";
  let W = 640;
  const H = 430,
    x0 = 66,
    y0 = 20,
    y1 = 372,
    lo = Math.log10(200),
    hi = Math.log10(50000);
  const y = (km) => y1 - ((Math.log10(Math.max(200, km)) - lo) / (hi - lo)) * (y1 - y0);
  const table = $("pairs");
  let cells = {};
  function grid() {
    if (shape === O.map((o) => o.key).join("")) return;
    shape = O.map((o) => o.key).join("");
    cells = {};
    table.querySelectorAll("thead, tbody").forEach((x) => x.remove());
    const hr = el("tr", {}, el("thead", {}, table));
    el("td", {}, hr);
    O.slice(1).forEach((o) => el("th", { scope: "col", textContent: o.key }, hr));
    const tb = el("tbody", {}, table);
    O.slice(0, -1).forEach((p, i) => {
      const tr = el("tr", {}, tb);
      el("th", { scope: "row", textContent: p.key }, tr);
      O.slice(1).forEach((q, j) => {
        const td = el("td", {}, tr);
        if (j < i) return;
        const b = el("button", { type: "button" }, td);
        cells[p.key + q.key] = b;
        b.addEventListener("click", () => {
          sel = q.me ? [q.key, p.key] : [p.key, q.key];
          draw();
          if (sel[0] === Flow.key && NM.keepPair(Flow.s, Flow.get(sel[1]).rec))
            Flow.setPartner(sel[1]);
        });
      });
    });
  }
  const alt = (r) => (r - NM.R_e) / 1e3;
  function draw() {
    const pad = +$("pad").value * 1e3;
    $("o-pad").textContent = $("pad").value + " km";
    O = Flow.objects();
    if (!sel.every((k) => Flow.get(k))) sel = [Flow.key, Flow.other().key];
    grid();
    const g = $("bands");
    g.textContent = "";
    W = Math.max(320, g.clientWidth);
    g.setAttribute("viewBox", `0 0 ${W} ${H}`);
    for (const t of [200, 500, 1000, 2000, 5000, 10000, 20000, 40000]) {
      svg("path", { d: `M${x0} ${y(t)}H${W}`, stroke: line }, g);
      svg("text", { x: x0 - 8, y: y(t) + 4, "text-anchor": "end" }, g, fmt(t));
    }
    svg("text", { x: 0, y: 8 }, g, "Altitude, km (log scale)");
    const cw = (W - x0) / O.length,
      bw = Math.min(34, cw * 0.62);
    O.forEach((o, i) => {
      const s = o.rec,
        first = o.key === sel[0],
        second = o.key === sel[1];
      const p = alt(s.semimajor * (1 - s.eccentricity)),
        a = alt(s.semimajor * (1 + s.eccentricity)),
        c = x0 + cw * (i + 0.5),
        col = first ? colA : second ? colB : mut;
      const top = y(a),
        h = Math.max(5, y(p) - top),
        mid = (y(a) + y(p)) / 2;
      const r = svg(
        "rect",
        { x: c - bw / 2, y: h === 5 ? mid - 2.5 : top, width: bw, height: h, fill: col },
        g,
      );
      svg("title", {}, r, `${o.name}: perigee ${fmt(p)} km, apogee ${fmt(a)} km`);
      if (first) svg("circle", { cx: c - 14, cy: y1 + 25, r: 5, fill: colA }, g);
      if (second)
        svg(
          "path",
          { d: `M${c - 14} ${y1 + 18.5}l6.500 6.500-6.500 6.500-6.500-6.500z`, fill: colB },
          g,
        );
      svg("text", { x: c, y: y1 + 30, class: "ink", "text-anchor": "middle" }, g, o.key);
      if (cw > 74)
        svg(
          "text",
          { x: c, y: y1 + 49, "text-anchor": "middle", style: "font-size:13px" },
          g,
          a - p < 1 ? fmt(p) : `${fmt(p)}–${fmt(a)}`,
        );
    });
    let kept = 0;
    const n = O.length;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const p = O[i],
          q = O[j],
          k = NM.keepPair(p.rec, q.rec, pad),
          b = cells[p.key + q.key];
        if (k) kept++;
        b.className = k ? "keep" : "";
        b.setAttribute("aria-pressed", String(sel.includes(p.key) && sel.includes(q.key)));
        b.setAttribute("aria-label", `${p.name} and ${q.name}: ${k ? "kept" : "dropped"}`);
      }
    const P = Flow.get(sel[0]),
      Q = Flow.get(sel[1]),
      r = NM.gap(P.rec, Q.rec),
      k = NM.keepPair(P.rec, Q.rec, pad),
      gk = r.gap / 1e3;
    $("p-a").textContent = P.name;
    $("p-b").textContent = Q.name;
    $("verdict").textContent = k ? "Kept for comparison" : "Dropped";
    $("why").textContent =
      `Higher perigee ${fmt(alt(r.q))} km, lower apogee ${fmt(alt(r.Q))} km. ` +
      (gk <= 0
        ? "The altitude ranges overlap."
        : `The gap is ${fmt(gk, 1)} km, ${k ? "within" : "more than"} the ${$("pad").value} km allowance.`);
    $("count").textContent = `${kept} of ${(n * (n - 1)) / 2} pairs go on to the next stage.`;
  }
  new ResizeObserver(() => {
    if (Math.abs($("bands").clientWidth - W) > 1 && $("bands").clientWidth > 320) draw();
  }).observe($("bands"));
  Flow.onChange(draw);
  $("pad").addEventListener("input", draw);
  draw();
})();
