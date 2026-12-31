(function () {
  "use strict";
  const { $, el } = UI,
    { fmt } = NM;
  Flow.start("A");
  const globe = new Globe($("globe"), { range: 8.6e6, az: 25, el: 26 }),
    C = globe.col;
  let pair = [],
    close = {},
    playing = 0,
    last = 0,
    t = 0;
  const end = 7 * 86400,
    top = (o) => o.rec.semimajor * (1 + o.rec.eccentricity);
  const near = (i, j) => close[i + j] || (close[i + j] = NM.closest(Flow.track(i), Flow.track(j)));
  function rev(i) {
    const per = (2 * Math.PI) / Flow.get(i).rec.motion,
      out = [],
      p = [0, 0, 0],
      a = Math.max(0, Math.min(t - per / 2, end - per)),
      n = 200;
    for (let k = 0; k <= n; k++) {
      NM.at(Flow.track(i), a + (per * k) / n, p);
      out.push(p[0], p[1], p[2]);
    }
    return out;
  }
  function draw() {
    const all = $("all").checked,
      tracks = [],
      points = [],
      O = Flow.objects(),
      P = {},
      reach = Math.max(8.4e6, ...pair.map((k) => top(Flow.get(k)) * 1.2));
    globe.range = all ? Math.max(5e7, reach) : reach;
    O.forEach((o) => {
      const k = o.key,
        a = k === pair[0],
        b = k === pair[1],
        color = a ? C.a : b ? C.b : C.strong;
      if (!a && !b && !all && (top(o) > reach || o.test)) return;
      P[k] = NM.at(Flow.track(k), t);
      tracks[a ? "push" : "unshift"]({ pts: rev(k), color, width: a || b ? 1.9 : 1 });
      points.push({
        at: P[k],
        color,
        shape: b ? "diamond" : "",
        size: a || b ? 6 : 4,
        label: globe.range > 2e7 && !a && !b && top(o) < 1e7 ? "" : k,
        dy: a ? -5 : b ? 14 : 4,
      });
    });
    const d = Math.hypot(...[0, 1, 2].map((k) => P[pair[0]][k] - P[pair[1]][k])),
      c = near(...pair);
    globe.set({
      spin: NM.gmst(Flow.latest + t / 86400, Flow.year),
      tracks,
      points,
      lines: d < 2e6 ? [{ from: P[pair[0]], to: P[pair[1]], color: C.th, width: 2 }] : [],
    });
    $("time").value = t;
    $("o-time").textContent = NM.fmtDate(Flow.latest + t / 86400, false, Flow.year);
    $("p-a").textContent = Flow.get(pair[0]).name;
    $("p-b").textContent = Flow.get(pair[1]).name;
    $("dist").textContent = fmt(d / 1e3, d < 1e5 ? 1 : 0) + " km apart";
    $("dist-note").textContent =
      d >= 5e3
        ? "Above the 5 km threshold."
        : Math.abs(t - c.t) < 5 && c.under
          ? `Below 5 km for ${c.under < 1 ? "less than a second" : `about ${fmt(c.under)} ${c.under < 1.5 ? "second" : "seconds"}`}.`
          : "Below the 5 km threshold.";
    if (pair[1] === "T") $("dist-note").textContent += " The test object is invented.";
  }
  function stop() {
    playing = 0;
    $("play").textContent = "Play";
  }
  function frame(now) {
    if (!playing) return;
    t += ((now - last) / 1000) * +$("speed").value;
    last = now;
    if (t >= end) {
      t = end;
      stop();
    }
    draw();
    requestAnimationFrame(frame);
  }
  $("play").addEventListener("click", () => {
    if (playing) return stop();
    if (t >= end) t = 0;
    playing = 1;
    $("play").textContent = "Pause";
    last = performance.now();
    requestAnimationFrame(frame);
  });
  $("time").max = end;
  $("time").addEventListener("input", (e) => {
    stop();
    t = +e.target.value;
    draw();
  });
  $("all").addEventListener("change", draw);
  function go(i, j) {
    stop();
    pair = [i, j];
    const c = near(i, j),
      A = Flow.track(i),
      B = Flow.track(j);
    t = c.t;
    const x = Math.max(0, t - 0.5),
      v = Math.hypot(
        ...[0, 1, 2].map(
          (k) => NM.at(A, x + 1)[k] - NM.at(B, x + 1)[k] - NM.at(A, x)[k] + NM.at(B, x)[k],
        ),
      );
    c.under = c.d < 5e3 && v > 500 ? (2 * Math.sqrt(25e6 - c.d * c.d)) / v : 0;
    const p = NM.at(A, t);
    globe.az = Math.atan2(p[1], p[0]) + 0.5;
    globe.el = Math.max(-1, Math.min(1, Math.asin(p[2] / Math.hypot(...p)) * 0.6));
    draw();
  }

  function buttons() {
    const box = $("go"),
      o = Flow.other();
    box.textContent = "";
    const add = (i, j) =>
      el(
        "button",
        {
          type: "button",
          className: "button quiet",
          textContent: `Go to ${i} and ${j}`,
          title: `${Flow.get(i).name} and ${Flow.get(j).name}`,
        },
        box,
      ).addEventListener("click", () => go(i, j));
    add(Flow.key, o.key);
    for (const [a, b] of [
      ["A", "B"],
      ["C", "D"],
    ])
      if (Flow.key !== a && Flow.key !== b) add(a, b);
  }
  function fresh() {
    close = {};
    buttons();
    go(Flow.key, Flow.other().key);
  }
  Flow.onChange(fresh);
  fresh();
})();
