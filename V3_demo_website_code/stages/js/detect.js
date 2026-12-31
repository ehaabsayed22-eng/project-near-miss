(function () {
  "use strict";
  const { $, svg, el, values, ticks } = UI,
    { fmt } = NM;
  Flow.start("A");
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const ink = css("--emulsion"),
    line = css("--line"),
    th = css("--threshold"),
    wash = css("--threshold-wash"),
    plate = css("--plate"),
    strong = css("--line-strong");
  const NOTE = {
      AB: ", crossing fast",
      BA: ", crossing fast",
      CD: ", drifting past slowly",
      DC: ", drifting past slowly",
    },
    end = 7 * 86400;
  let pairs = {};

  function menu() {
    pairs = {};
    const box = $("pair"),
      was = box.value;
    box.textContent = "";
    const add = (a, b, head) => {
      const k = a + b;
      pairs[k] = { a, b, cache: {} };
      el(
        "option",
        {
          value: k,
          textContent:
            head +
            `${Flow.get(a).name} and ${Flow.get(b).name}` +
            (b === "T"
              ? ", invented to pass close by"
              : Flow.changed && (a === Flow.key || b === Flow.key)
                ? ""
                : NOTE[k] || ""),
        },
        box,
      );
    };
    Flow.others().forEach((o) => add(Flow.key, o.key, ""));
    for (const [a, b] of [
      ["A", "B"],
      ["C", "D"],
    ])
      if (Flow.key !== a && Flow.key !== b) add(a, b, "Example: ");
    box.value = pairs[was] && was[0] !== Flow.key ? was : Flow.key + Flow.other().key;
  }
  function pair() {
    const p = pairs[$("pair").value];
    if (p.c) return p;
    p.A = Flow.track(p.a);
    p.B = Flow.track(p.b);
    p.c = NM.closest(p.A, p.B);
    const a = Math.max(0, p.c.t - 0.5),
      b = Math.min(end, a + 1),
      A = NM.at(p.A, a),
      B = NM.at(p.B, a),
      A2 = NM.at(p.A, b),
      B2 = NM.at(p.B, b);
    p.speed = Math.hypot(...[0, 1, 2].map((n) => A2[n] - B2[n] - A[n] + B[n])) / (b - a);
    p.half = Math.min(2700, Math.max(14, Math.max(167e3, 2 * p.c.d) / p.speed));
    return p;
  }
  let W = 760,
    x1 = 750;
  const H = 420,
    x0 = 58,
    y0 = 24,
    y1 = H - 46;

  function week(p, dt) {
    if (p.cache[dt]) return p.cache[dt];
    const A = p.A,
      B = p.B,
      n = Math.floor(((A.n - 1) * NM.step) / dt + 1e-6) + 1,
      d = new Float64Array(n);
    let min = Infinity,
      k = 0;
    if (dt === NM.step)
      for (let i = 0; i < n; i++) {
        const m = 3 * i;
        d[i] = Math.hypot(
          A.pos[m] - B.pos[m],
          A.pos[m + 1] - B.pos[m + 1],
          A.pos[m + 2] - B.pos[m + 2],
        );
      }
    else for (let i = 0; i < n; i++) d[i] = NM.distance(A, B, i * dt);
    for (let i = 0; i < n; i++)
      if (d[i] < min) {
        min = d[i];
        k = i;
      }
    return (p.cache[dt] = { d, min, k, n });
  }
  const when = (t) => NM.fmtDate(Flow.latest + t / 86400, true, Flow.year);
  function draw() {
    const p = pair(),
      dt = $("dt").value === "4.32" ? NM.step : +$("dt").value,
      limit = +$("limit").value * 1e3,
      w = week(p, dt),
      A = p.A,
      B = p.B;
    $("o-limit").textContent = $("limit").value + " km";
    let first = -1;
    for (let i = 0; i < w.n; i++)
      if (w.d[i] < limit) {
        first = i;
        break;
      }
    W = Math.max(320, $("chart").clientWidth);
    x1 = W - 10;
    const half = Math.max(p.half, dt * 1.6),
      t0 = Math.max(0, p.c.t - half),
      t1 = Math.min(end, p.c.t + half),
      curve = [];
    for (let i = 0; i <= 200; i++) {
      const t = t0 + ((t1 - t0) * i) / 200;
      curve.push([t, NM.distance(A, B, t)]);
    }
    const ymax = Math.max(limit * 1.15, ...curve.map((c) => c[1])) * 1.04,
      X = (t) => x0 + ((t - t0) / (t1 - t0)) * (x1 - x0),
      Y = (d) => y1 - (d / ymax) * (y1 - y0);
    const g = $("chart");
    g.textContent = "";
    g.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg("rect", { x: x0, y: Y(limit), width: x1 - x0, height: y1 - Y(limit), fill: wash }, g);
    for (const v of ticks(ymax / 1e3, 5)) {
      svg("path", { d: `M${x0} ${Y(v * 1e3)}H${x1}`, stroke: line }, g);
      svg("text", { x: x0 - 9, y: Y(v * 1e3) + 4, "text-anchor": "end" }, g, fmt(v));
    }
    svg("path", { d: `M${x0} ${Y(limit)}H${x1}`, stroke: th, "stroke-width": 1.75 }, g);
    svg(
      "text",
      { x: x1 - 4, y: Y(limit) - 7, "text-anchor": "end", style: `fill:${th}` },
      g,
      `${$("limit").value} km threshold`,
    );
    const big = half > 300,
      unit = big ? 60 : 1,
      tick = big
        ? half > 1500
          ? 15
          : 5
        : half > 100
          ? 60
          : half > 40
            ? 20
            : Math.max(5, Math.ceil(half / 20) * 5);
    for (let v = Math.ceil((t0 - p.c.t) / unit / tick) * tick; v <= (t1 - p.c.t) / unit; v += tick)
      svg("text", { x: X(p.c.t + v * unit), y: y1 + 21, "text-anchor": "middle" }, g, fmt(v));
    svg("text", { x: 0, y: 9 }, g, "Distance, km");
    svg(
      "text",
      { x: x1, y: y1 + 41, "text-anchor": "end" },
      g,
      `${big ? "Minutes" : "Seconds"} from the closest approach`,
    );
    svg(
      "path",
      {
        d: "M" + curve.map((c) => X(c[0]).toFixed(1) + " " + Y(c[1]).toFixed(1)).join("L"),
        fill: "none",
        stroke: strong,
        "stroke-width": 1.5,
      },
      g,
    );
    const ks = Math.ceil(t0 / dt),
      ke = Math.min(w.n - 1, Math.floor(t1 / dt)),
      dense = ke - ks > 80;
    for (let k = ks; k <= ke; k++) {
      const under = w.d[k] < limit;
      svg(
        "circle",
        {
          cx: X(k * dt),
          cy: Y(w.d[k]),
          r: dense ? 1.8 : 6,
          fill: under ? th : ink,
          stroke: dense ? "none" : plate,
          "stroke-width": 1.5,
        },
        g,
      );
    }
    svg(
      "path",
      {
        d: `M${X(p.c.t) - 5} ${Y(p.c.d) - 5}l10 10m0-10l-10 10`,
        stroke: ink,
        "stroke-width": 1.75,
      },
      g,
    );
    $("verdict").textContent = first >= 0 ? "Flagged" : "Not flagged";
    $("why").textContent =
      first >= 0
        ? `The first check under ${$("limit").value} km is on ${when(first * dt)}.`
        : p.c.d < limit
          ? `The pair does pass within ${$("limit").value} km, but no check happens to land there.`
          : `The pair never comes within ${$("limit").value} km.`;
    if (p.b === "T")
      $("why").textContent += " The test object is invented, so this is not a real warning.";
    values($("out"), [
      ["Checks in seven days", fmt(w.n)],
      ["Smallest checked distance", fmt(w.min / 1e3, 1) + " km"],
      ["Closest point on the path", fmt(p.c.d / 1e3, 1) + " km"],
      [
        "Relative speed there",
        p.speed > 1000 ? fmt(p.speed / 1e3, 1) + " km/s" : fmt(p.speed, 1) + " m/s",
      ],
      [
        "Movement between checks",
        p.speed * dt > 1000 ? fmt((p.speed * dt) / 1e3, 1) + " km" : fmt(p.speed * dt) + " m",
      ],
    ]);
  }
  $("pair").addEventListener("change", () => {
    const p = pairs[$("pair").value];
    if (p.a === Flow.key) Flow.setPartner(p.b);
    draw();
  });
  new ResizeObserver(() => {
    if (Math.abs($("chart").clientWidth - W) > 1 && $("chart").clientWidth > 320) draw();
  }).observe($("chart"));
  $("dt").addEventListener("change", draw);
  $("limit").addEventListener("input", draw);
  Flow.onChange(() => {
    menu();
    draw();
  });
  menu();
  draw();
})();
