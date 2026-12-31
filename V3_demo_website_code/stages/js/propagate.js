(function () {
  "use strict";
  const { $, values } = UI,
    { fmt, step, RAD } = NM;
  Flow.start("A");
  const globe = new Globe($("globe"), { range: 8.2e6, az: 60, el: 24 }),
    C = globe.col;
  let A,
    B,
    s,
    playing = 0,
    last = 0;
  function load() {
    s = Flow.s;
    const c = NM.convert(s);
    A = NM.propagate(c.r, c.v, s.epoch, s.epoch, s.epoch + 7, true);
    B = NM.propagate(c.r, c.v, s.epoch, s.epoch, s.epoch + 7, false);
    globe.range = s.semimajor * (1 + s.eccentricity) * 1.2;
    const p = NM.at(A, +$("time").value * 86400);
    globe.az = Math.atan2(p[1], p[0]) - 0.5;
    draw();
    const near = Math.sin(s.inclination * RAD) < 0.0175;
    let turn = node(A, A.n - 1) - node(A, 0);
    turn = (((turn + 540) % 360) - 180) / 7;
    $("turn").textContent = near
      ? `${s.name} stays so close to the equator that the turn is hard to see.`
      : `For ${s.name} it turns by about ${fmt(Math.abs(turn), 1)} degrees each day${Math.abs(turn) < 0.05 ? "" : turn < 0 ? ", toward the west" : ", toward the east"}.`;
  }
  function node(T, k) {
    const m = 3 * k,
      P = T.pos,
      V = T.vel,
      hx = P[m + 1] * V[m + 2] - P[m + 2] * V[m + 1],
      hy = P[m + 2] * V[m] - P[m] * V[m + 2];
    return Math.atan2(hx, -hy) / RAD;
  }
  function lastRev(T, t) {
    const per = (2 * Math.PI) / s.motion,
      out = [],
      p = [0, 0, 0],
      from = Math.max(0, t - per),
      n = 180;
    for (let i = 0; i <= n; i++) {
      NM.at(T, from + ((t - from) * i) / n, p);
      out.push(p[0], p[1], p[2]);
    }
    return out;
  }
  function draw() {
    const day = +$("time").value,
      t = Math.min(day * 86400, (A.n - 1) * step),
      a = NM.at(A, t),
      b = NM.at(B, t),
      two = $("two").checked;
    $("o-time").textContent = `Day ${day.toFixed(2)}`;
    const tracks = [{ pts: lastRev(A, t), color: C.a, width: 1.75 }],
      points = [];
    if (two) {
      tracks.unshift({ pts: lastRev(B, t), color: C.strong, dash: [4, 5], width: 1.25 });
      points.push({ at: b, color: C.strong, hollow: true, size: 5.5 });
    }
    points.push({ at: a, color: C.a, size: 6.5 });
    globe.set({ spin: NM.gmst(s.epoch + day, s.year), tracks, points });
    const k = Math.floor(t / step + 1e-6);
    let dn = node(A, k) - node(A, 0);
    dn = ((dn + 540) % 360) - 180;
    values($("out"), [
      ["Steps taken", fmt(k)],
      ["Height", fmt((Math.hypot(...a) - NM.R_e) / 1e3) + " km"],
      [
        "Orbit plane turned by J2",
        Math.sin(s.inclination * RAD) < 0.0175
          ? "too close to the equator to show"
          : fmt(dn, 1) + "°",
      ],
      [
        "Distance between the two predictions",
        fmt(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 1e3) + " km",
      ],
    ]);
  }
  function frame(now) {
    if (!playing) return;
    const v = +$("time").value + ((now - last) / 1000) * (s.motion > 5e-4 ? 0.06 : 0.35);
    last = now;
    if (v >= 7) {
      $("time").value = 7;
      stop();
    } else $("time").value = v;
    draw();
    requestAnimationFrame(frame);
  }
  function stop() {
    playing = 0;
    $("play").textContent = "Play";
  }
  $("play").addEventListener("click", () => {
    if (playing) return stop();
    if (+$("time").value >= 7) $("time").value = 0;
    playing = 1;
    $("play").textContent = "Pause";
    last = performance.now();
    requestAnimationFrame(frame);
  });
  $("time").addEventListener("input", () => {
    stop();
    draw();
  });
  $("two").addEventListener("change", draw);
  const sat = $("sat");
  function names() {
    let o = sat.querySelector('option[value="S"]');
    if (Flow.id) {
      if (o) o.remove();
      sat.value = Flow.id;
      return;
    }
    if (!o) {
      o = document.createElement("option");
      o.value = "S";
      sat.prepend(o);
    }
    o.textContent = Flow.s.name;
    sat.value = "S";
  }
  sat.addEventListener("change", () => {
    stop();
    if (sat.value !== "S") Flow.setDemo(sat.value);
  });
  Flow.onChange(() => {
    stop();
    names();
    load();
  });
  names();
  load();
})();
