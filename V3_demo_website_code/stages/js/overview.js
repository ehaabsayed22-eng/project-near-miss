(function () {
  "use strict";
  const { $, values } = UI,
    { fmt } = NM;
  Flow.start("C");
  const s = Flow.s,
    c = NM.convert(s),
    me = Flow.key,
    others = Flow.others(),
    names = (o) => o.map((x) => x.name).join(", ") || "none";
  const text = Flow.text.split("\n");
  $("w1").textContent = text.join("\n");
  values($("w1v"), [
    ["Inclination", +s.inclination.toFixed(4) + "°"],
    ["Eccentricity", String(+s.eccentricity.toFixed(7))],
    ["Orbits per day", String(+((s.motion * 86400) / (2 * Math.PI)).toFixed(4))],
  ]);
  values($("w2"), [
    ["Position x, y, z", c.r.map((x) => fmt(x / 1e3)).join(", ") + " km"],
    ["Velocity x, y, z", c.v.map((x) => fmt(x / 1e3, 2)).join(", ") + " km/s"],
  ]);
  values($("w3"), [
    ["Kept for comparison", names(others)],
    ["Dropped", names(Flow.objects().filter((o) => !o.me && !others.includes(o)))],
  ]);
  const A = Flow.track(me),
    p = Flow.other(),
    B = Flow.track(p.key);
  values($("w4"), [
    ["Stored positions over seven days", fmt(A.n)],
    ["Time between them", "4.32 seconds"],
  ]);
  const show = [p, ...others.filter((o) => o !== p)].slice(0, 3),
    near = show.map((o) => NM.closest(A, Flow.track(o.key)));
  values(
    $("w5"),
    show.map((o, i) => [
      `${s.name} and ${o.name}`,
      (near[i].d < 5e3 ? "flagged" : "not flagged") +
        `, closest distance ${fmt(near[i].d / 1e3, near[i].d < 1e5 ? 1 : 0)} km`,
    ]),
  );
  const t = near[0].t,
    a = NM.at(A, t),
    g = new Globe($("globe"), {
      range: Math.max(7.8e6, s.semimajor * (1 + s.eccentricity) * 1.12),
      az: Math.atan2(a[1], a[0]) / NM.RAD + 25,
      el: 24,
    }),
    pts = [],
    per = (2 * Math.PI) / s.motion,
    from = Math.max(0, t - per);
  for (let i = 0; i <= 200; i++) pts.push(...NM.at(A, from + ((t - from) * i) / 200));
  g.set({
    spin: NM.gmst(Flow.latest + t / 86400, Flow.year),
    tracks: [{ pts, color: g.col.a, width: 1.75 }],
    points: [
      { at: NM.at(B, t), color: g.col.b, shape: "diamond", size: 5 },
      { at: a, color: g.col.a, label: `${me} and ${p.key}`, size: 5 },
    ],
  });
})();
