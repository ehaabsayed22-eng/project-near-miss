(function () {
  "use strict";
  var canvas = document.getElementById("explore-earth"),
    g = canvas.getContext("2d"),
    root = getComputedStyle(document.documentElement);
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)"),
    TAU = Math.PI * 2,
    REACH = 0.5,
    FOLLOWED = 5;
  function colour(name) {
    return root.getPropertyValue(name).trim();
  }
  var INK = colour("--emulsion"),
    A = colour("--object-a"),
    B = colour("--object-b"),
    PAGE = colour("--plate");
  var time = 14,
    seen = false,
    on = false,
    last = 0,
    seed = 11,
    things = [];
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  for (var i = 0; i < 92; i++) {
    var tilt = 0.55 + random() * 1.15,
      turn = random() * TAU,
      size = 1.06 + random() * 0.17;
    things.push({
      r: size,
      start: random() * TAU,
      speed: ((random() < 0.5 ? -1 : 1) * 0.085) / Math.pow(size, 1.5),
      c: Math.cos(tilt),
      s: Math.sin(tilt),
      a: Math.cos(turn),
      b: Math.sin(turn),
    });
  }
  function place(o) {
    var u = o.start + o.speed * time,
      x = Math.cos(u) * o.r,
      y = Math.sin(u) * o.r * o.c,
      z = Math.sin(u) * o.r * o.s;
    return [x * o.a - y * o.b, x * o.b + y * o.a, z];
  }
  function draw() {
    var w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w < 40) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    var k = Math.min(w, h) / 2 / 1.24,
      cx = w / 2,
      cy = h / 2,
      az = 0.5 + time * 0.012,
      el = 0.36;
    var view = {
      eye: [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)],
      right: [-Math.sin(az), Math.cos(az), 0],
      up: [-Math.sin(el) * Math.cos(az), -Math.sin(el) * Math.sin(az), Math.cos(el)],
    };
    var spots = things.map(function (o) {
      var p = place(o);
      function along(v) {
        return p[0] * v[0] + p[1] * v[1] + p[2] * v[2];
      }
      return [cx + along(view.right) * k, cy - along(view.up) * k, along(view.eye)];
    });
    var pairs = [],
      nearest = [];
    spots.forEach(function (p, m) {
      for (var n = m + 1; n < spots.length; n++) {
        var q = spots[n],
          d = Math.hypot((p[0] - q[0]) / k, (p[1] - q[1]) / k, p[2] - q[2]);
        if (m < FOLLOWED && n >= FOLLOWED && (!nearest[m] || d < nearest[m].d))
          nearest[m] = { d: d, n: n };
        if (d < REACH) pairs.push([p, q, 1 - d / REACH, m, n]);
      }
    });
    var red = nearest.map(function (e) {
      return e.n;
    });
    function layer(front) {
      pairs.forEach(function (e) {
        var p = e[0],
          q = e[1];
        var blue = e[3] < FOLLOWED;
        g.strokeStyle = !blue ? INK : e[4] === red[e[3]] ? B : A;
        g.lineWidth = blue ? 1.4 : 0.9;
        g.globalAlpha =
          (blue ? 0.5 + 0.5 * e[2] : 0.5 * Math.min(1, e[2] * 1.6)) * (front ? 1 : 0.4);
        g.beginPath();
        for (var i = 0; i < 6; i++) {
          var a = i / 6,
            b = (i + 1) / 6;
          if (p[2] + ((q[2] - p[2]) * (a + b)) / 2 >= 0 !== front) continue;
          g.moveTo(p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a);
          g.lineTo(p[0] + (q[0] - p[0]) * b, p[1] + (q[1] - p[1]) * b);
        }
        g.stroke();
      });
      spots.forEach(function (p, n) {
        if (p[2] >= 0 !== front) return;
        var one = n < FOLLOWED,
          other = red.indexOf(n) >= 0;
        g.globalAlpha = front ? 1 : 0.45;
        g.fillStyle = one ? A : other ? B : INK;
        g.strokeStyle = PAGE;
        g.lineWidth = 1.5;
        g.beginPath();
        if (other) {
          g.moveTo(p[0], p[1] - 5.6);
          g.lineTo(p[0] + 5.6, p[1]);
          g.lineTo(p[0], p[1] + 5.6);
          g.lineTo(p[0] - 5.6, p[1]);
          g.closePath();
        } else g.arc(p[0], p[1], one ? 4.5 : 2.2, 0, TAU);
        g.fill();
        if (one || other) g.stroke();
      });
      g.globalAlpha = 1;
    }
    layer(false);
    window.NMEarth.draw(g, cx, cy, k, view, 2.2 + time * 0.02, {
      size: Math.min(640, 2 * k * dpr),
      light: "side",
    });
    layer(true);
    window.NMGlow.bloom(g, 0.8);
  }
  function tick(now) {
    if (!seen || calm.matches) {
      on = false;
      return;
    }
    time += Math.min(0.1, (now - last) / 1000);
    last = now;
    draw();
    requestAnimationFrame(tick);
  }
  function start() {
    if (seen && !on && !calm.matches) {
      on = true;
      last = performance.now();
      requestAnimationFrame(tick);
    }
  }
  new ResizeObserver(draw).observe(canvas);
  window.NMEarth.ready(draw);
  new IntersectionObserver(function (e) {
    seen = e[e.length - 1].isIntersecting;
    start();
  }).observe(canvas);
  if (calm.addEventListener) calm.addEventListener("change", start);
})();
