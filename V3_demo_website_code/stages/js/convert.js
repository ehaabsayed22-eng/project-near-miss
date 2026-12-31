(function () {
  "use strict";
  const { $, svg, values, el } = UI,
    { fmt, RAD } = NM;
  Flow.start("E");
  const globe = new Globe($("globe"), { range: 2.75e7, az: 20, el: 24 });
  const C = globe.col;
  function draw() {
    const s = Flow.s,
      c = NM.convert(s),
      e = s.eccentricity,
      a = s.semimajor;
    globe.range = a * 1.14;
    plane(s);
    const pts = [];
    for (let i = 0; i <= 240; i++) {
      const nu = i * 1.5 * RAD,
        r = (a * (1 - e * e)) / (1 + e * Math.cos(nu)),
        x = r * Math.cos(nu),
        y = r * Math.sin(nu);
      c.C.forEach((k) => pts.push(k[0] * x + k[1] * y));
    }
    const sp = Math.hypot(...c.v),
      tip = c.r.map(
        (x, i) => x + (c.v[i] / sp) * a * (0.207 + (0.186 * sp) / Math.sqrt(NM.mu / a)),
      );
    globe.set({
      center: c.C.map((k) => -k[0] * a * e),
      spin: NM.gmst(s.epoch, s.year),
      tracks: [{ pts, color: C.a, width: 1.75 }],
      lines: [
        { from: [0, 0, 0], to: c.r, label: "" },
        { from: c.r, to: tip, arrow: true, label: "v" },
      ],
      points: [{ at: c.r, color: C.a, size: 6 }],
    });
    const R = Math.hypot(...c.r);
    values($("out"), [
      ["Mean anomaly M", fmt(s.anomaly, 1) + "°"],
      ["Eccentric anomaly E", fmt(s.E / RAD, 1) + "°"],
      ["True anomaly ν", fmt(s.true_anomaly / RAD, 1) + "°"],
      ["Position x, y, z", c.r.map((x) => fmt(x / 1e3)).join(", ") + " km"],
      ["Velocity x, y, z", c.v.map((x) => fmt(x / 1e3, 2)).join(", ") + " km/s"],
      ["Height above the equatorial radius", fmt((R - NM.R_e) / 1e3) + " km"],
      ["Speed", fmt(sp / 1e3, 2) + " km/s"],
    ]);
    $("axis").textContent = fmt(a / 1e3);
    const tr = [];
    NM.solve_kepler(s.anomaly * RAD, e, 1e-9, 20, tr);
    const seq = [s.anomaly * RAD, ...tr],
      ol = $("newton");
    ol.textContent = "";
    let prev = "";
    seq.forEach((x, i) => {
      const t = (x / RAD).toFixed(5) + "°";
      if (t === prev) return;
      prev = t;
      el("li", { textContent: (i ? "" : "Start at M: ") + t }, ol);
    });
  }
  function plane(s) {
    const g = $("plane");
    g.textContent = "";
    const e = s.eccentricity,
      W = 520,
      H = 440,
      R = 185,
      cx = 260,
      cy = 216,
      b = R * Math.sqrt(1 - e * e),
      fx = cx + R * e;
    const M = s.anomaly * RAD,
      E = s.E,
      X = cx + R * Math.cos(E),
      Y = cy - b * Math.sin(E),
      mx = cx + R * Math.cos(M),
      my = cy - R * Math.sin(M);
    g.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg("circle", { cx, cy, r: R, fill: "none", stroke: C.strong, "stroke-dasharray": "4 5" }, g);
    svg("ellipse", { cx, cy, rx: R, ry: b, fill: "none", stroke: C.a, "stroke-width": 1.75 }, g);
    svg("path", { d: `M${cx - R} ${cy}H${cx + R}`, stroke: C.line }, g);
    svg(
      "circle",
      { cx: fx, cy, r: Math.max(5, (R * NM.R_e) / s.semimajor), fill: C.deep, stroke: C.ink },
      g,
    );
    svg(
      "path",
      {
        d: `M${cx} ${cy}L${mx} ${my}`,
        stroke: C.strong,
        "stroke-width": 1.25,
        "stroke-dasharray": "4 5",
      },
      g,
    );
    svg("path", { d: `M${fx} ${cy}L${X} ${Y}`, stroke: C.ink, "stroke-width": 1.5 }, g);
    const arc = (x, y, r, ang, col, dash) => {
      if (ang < 0.02) return;
      const l = ang > Math.PI ? 1 : 0;
      svg(
        "path",
        {
          d: `M${x + r} ${y}A${r} ${r} 0 ${l} 0 ${x + r * Math.cos(ang)} ${y - r * Math.sin(ang)}`,
          fill: "none",
          stroke: col,
          "stroke-width": 1.5,
          "stroke-dasharray": dash || "",
        },
        g,
      );
    };
    arc(cx, cy, 34, M, C.strong, "3 3");
    arc(fx, cy, 54, s.true_anomaly, C.ink);
    svg(
      "circle",
      { cx: mx, cy: my, r: 6, fill: C.plate, stroke: C.strong, "stroke-width": 1.75 },
      g,
    );
    svg("circle", { cx: X, cy: Y, r: 6.5, fill: C.a, stroke: C.plate, "stroke-width": 1.5 }, g);
    const T = (t, x, y) =>
      svg("text", { x, y, class: "ink", style: "font: italic 20px 'STIX Two', serif" }, g, t);
    T(
      "M",
      cx + 44 * Math.cos(M / 2) - 8,
      cy - 48 * Math.sin(M / 2) + (Math.sin(M / 2) > 0.5 ? 0 : -6),
    );
    T("ν", fx + 66 * Math.cos(s.true_anomaly / 2) - 4, cy - 68 * Math.sin(s.true_anomaly / 2) + 4);
    svg("text", { x: cx + R + 8, y: cy + 18 }, g, "perigee");
  }
  Flow.onChange(draw);
  draw();
})();
