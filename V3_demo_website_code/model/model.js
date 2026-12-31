(function () {
  "use strict";
  const M = window.NM_MODEL,
    I = M.info,
    A = I.satellites[0],
    B = I.satellites[1],
    $ = (id) => document.getElementById(id);
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const blue = css("--object-a"),
    red = css("--object-b"),
    ochre = css("--threshold"),
    ink = css("--emulsion");
  const SPAN = 3000,
    globe = new window.Globe($("globe"), { az: 30, el: 25, range: 8.6e6 });
  const km = (x, d) =>
    x.toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d }) + " km";
  const scene = M.second,
    set = scene.sets[0];
  let t = -1029,
    playing = false,
    last = 0;

  function at(set, key, time) {
    const P = set[key],
      n = P.length / 3,
      u = Math.max(0, Math.min(n - 1.000001, (time - set.dt0) / set.step)),
      k = Math.floor(u),
      f = u - k;
    return [0, 1, 2].map((i) => P[3 * k + i] * (1 - f) + P[3 * k + 3 + i] * f);
  }
  const sub = (p, q) => p.map((v, i) => v - q[i]),
    dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2],
    len = (p) => Math.sqrt(dot(p, p));

  const spin = (ms) =>
    (((280.46061837 + 360.98564736629 * (ms / 86400000 + 2440587.5 - 2451545)) % 360) * Math.PI) /
    180;
  const metres = (P) => {
    const a = new Float32Array(P.length);
    for (let i = 0; i < P.length; i++) a[i] = P[i] * 1000;
    return a;
  };
  Object.values(M).forEach((s) =>
    (s.sets || []).forEach((x) => {
      x.ma = metres(x.a);
      x.mb = metres(x.b);
    }),
  );

  const W = 400,
    H = 220,
    K = 2.6;
  function closeup(set) {
    const c = sub(at(set, "b", 0), at(set, "a", 0)),
      later = sub(at(set, "b", 2), at(set, "a", 2)),
      u = sub(later, c),
      n = len(u),
      x = u.map((v) => v / n);
    const off = dot(c, x),
      m = c.map((v, i) => v - off * x[i]),
      h = len(m),
      y = m.map((v) => v / h);
    const place = (time) => {
      const d = sub(at(set, "b", time), at(set, "a", time));
      return [W / 2 + dot(d, x) * K, H * 0.62 - dot(d, y) * K];
    };
    const p = place(-8),
      q = place(8);
    $("closeup").innerHTML =
      `<circle cx="${W / 2}" cy="${H * 0.62}" r="${5 * K}" fill="none" stroke="${ochre}" stroke-width="1.5" stroke-dasharray="4 3"/>
      <path d="M${p}L${q}" stroke="${red}" stroke-width="1.25"/><circle cx="${W / 2}" cy="${H * 0.62}" r="9" fill="none" stroke="${blue}" stroke-width="2"/>
      <text x="${W / 2}" y="${H * 0.62 + 5 * K + 16}" text-anchor="middle">${A} and its 5 km circle</text>
      <path d="M12 ${H - 14}h${20 * K}" stroke="${ink}"/><text x="12" y="${H - 20}">20 km</text>
      <path id="mover" d="M0-7L7 0 0 7-7 0z" fill="${red}"/><text id="mover-text">${B}</text>`;
    return place;
  }
  let place = null;

  function start() {
    place = closeup(set);
    const p = at(set, "a", 0);
    globe.az = Math.atan2(p[1], p[0]) + 0.35;
    globe.el = Math.max(-0.6, Math.min(0.6, Math.asin(p[2] / len(p)) * 0.6));
    show();
  }

  function show() {
    const pa = at(set, "a", t).map((v) => v * 1000),
      pb = at(set, "b", t).map((v) => v * 1000),
      near = len(sub(pa, pb)) < 9e5;
    globe.set({
      spin: spin(scene.centre + t * 1000),
      tracks: [
        { pts: set.ma, color: blue },
        { pts: set.mb, color: red },
      ],
      points: [
        { at: pa, color: blue, label: A, dy: near ? -8 : 4 },
        { at: pb, color: red, shape: "diamond", label: B, dy: near ? 20 : 4 },
      ],
    });
    $("v-time").textContent = new Date(Math.round((scene.centre + t * 1000) / 100) * 100)
      .toISOString()
      .slice(5, 21)
      .replace("T", " ")
      .replace(/^(\d\d)-(\d\d)/, "$2 Dec");
    const d = len(sub(pa, pb)) / 1000;
    $("v-one").textContent = km(d, d < 100 ? 1 : 0);
    $("v-two").textContent =
      d < I.threshold_km
        ? "High, under 5 km"
        : d <= 50
          ? "Low, 5 to 50 km"
          : "Not listed, over 50 km";
    const q = place(t),
      inside = q[0] > 0 && q[0] < W,
      m = $("mover"),
      l = $("mover-text");
    m.style.display = l.style.display = inside ? "" : "none";
    m.setAttribute("transform", `translate(${q[0]} ${q[1]})`);
    l.setAttribute("x", Math.max(46, Math.min(W - 46, q[0])));
    l.setAttribute("y", q[1] - 13);
    l.setAttribute("text-anchor", "middle");
    const u = $("time");
    u.value = Math.cbrt(t / SPAN);
    u.setAttribute(
      "aria-valuetext",
      Math.abs(t) < 0.05
        ? "closest approach"
        : `${Math.abs(t).toFixed(1)} seconds ${t < 0 ? "before" : "after"} the closest approach`,
    );
  }

  function play(on) {
    playing = on;
    $("play").textContent = on ? "Pause" : "Play";
    if (on) {
      if (t >= SPAN) t = -SPAN;
      last = performance.now();
      requestAnimationFrame(tick);
    }
  }
  function tick(now) {
    if (!playing) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t = Math.min(SPAN, t + dt * Math.max(1, Math.min(300, Math.abs(t) * 0.7)));
    show();
    if (t >= SPAN) play(false);
    else requestAnimationFrame(tick);
  }
  $("play").addEventListener("click", () => play(!playing));
  $("jump").addEventListener("click", () => {
    play(false);
    t = 0;
    show();
  });
  $("time").addEventListener("input", (e) => {
    play(false);
    t = SPAN * Math.pow(Number(e.target.value), 3);
    show();
  });

  start();
})();
