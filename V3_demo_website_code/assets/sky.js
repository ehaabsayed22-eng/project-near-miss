(function () {
  "use strict";
  var canvas = document.createElement("canvas"),
    g = canvas.getContext("2d"),
    calm = window.matchMedia("(prefers-reduced-motion: reduce)"),
    still = calm.matches;
  var root = getComputedStyle(document.documentElement),
    INK = root.getPropertyValue("--emulsion").trim();
  canvas.className = document.querySelector('.brand[aria-current="page"]') ? "sky" : "sky dim";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  var TAU = Math.PI * 2,
    POINTS = 120,
    TRAIL = 22,
    NEAR = 120,
    W = 0,
    H = 0,
    last = 0,
    time = 40,
    age = still ? 9 : 0,
    words = [],
    looked = 0,
    mask = document.createElement("canvas"),
    m = mask.getContext("2d"),
    GRAIN = 10,
    masked = "",
    asked = false,
    running = false,
    turned = scrollY,
    orbits = [],
    pictures = document.querySelectorAll("main canvas");

  var page = location.pathname.replace(/^.*\/(?=[^/]+\/[^/]*$)/, "").replace(/index\.html$/, ""),
    seed = 7;
  for (var c = 0; c < page.length; c++) seed = (seed * 31 + page.charCodeAt(c)) % 9973;
  function pick(n) {
    return Math.abs(Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453) % 1;
  }
  var RIGHT = pick(1) < 0.5 ? 0.2 + pick(2) * 0.25 : 0.6 + pick(2) * 0.25,
    DOWN = 0.3 + pick(3) * 0.5,
    TURN = pick(4) * TAU,
    RISE = 0.15 + pick(5) * 0.6,
    WIDE = 0.85 + pick(6) * 0.4;

  [
    [0.66, 0.95, 0.3, 0.115, [0.4, 3.3]],
    [0.76, 1.35, 1.5, -0.1, [1.2, 4.6]],
    [0.87, 0.7, 2.6, 0.088, [2.6, 5.5]],
    [0.98, 1.2, 4.4, -0.076, [0.2, 3.9]],
    [1.12, 1.0, 3.4, 0.066, [1.9, 4.9]],
    [1.28, 1.45, 5.4, -0.058, [0.9, 3.0]],
    [1.46, 0.85, 0.9, 0.049, [2.2, 5.2]],
  ].forEach(function (o) {
    var n = orbits.length,
      tilt = o[1] + (pick(n + 10) - 0.5) * 1.1,
      way = o[2] + pick(n + 20) * 2,
      c = Math.cos(tilt),
      s = Math.sin(tilt),
      a = Math.cos(way),
      b = Math.sin(way);
    orbits.push({
      p: [o[0] * a, o[0] * b, 0],
      q: [-o[0] * b * c, o[0] * a * c, o[0] * s],
      speed: o[3] * (pick(n + 30) < 0.5 ? -1 : 1),
      starts: o[4].map(function (u) {
        return u + pick(n + 40) * TAU;
      }),
    });
  });
  function size() {
    var d = Math.min(window.devicePixelRatio || 1, 1.5);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    looked = -1e4;
    canvas.width = Math.round(W * d);
    canvas.height = Math.round(H * d);
    g.setTransform(d, 0, 0, d, 0, 0);
    paint();
  }
  function paint() {
    var k = Math.max(W, H * 1.2) * 0.5 * WIDE,
      cx = W * (W > 860 ? RIGHT : 0.5),
      cy = H * DOWN,
      dots = [],
      i,
      n;
    var az = TURN + time * 0.03 + turned * 0.0005,
      el = RISE + 0.25 * Math.sin(turned / 1900),
      ca = Math.cos(az),
      sa = Math.sin(az),
      ce = Math.cos(el),
      se = Math.sin(el);
    function seen(v) {
      return [
        k * (v[1] * ca - v[0] * sa),
        -k * (v[2] * ce - (v[0] * ca + v[1] * sa) * se),
        (v[0] * ca + v[1] * sa) * ce + v[2] * se,
      ];
    }
    var near = new Path2D(),
      far = new Path2D();
    g.clearRect(0, 0, W, H);
    g.lineWidth = 1;
    g.strokeStyle = g.fillStyle = INK;
    orbits.forEach(function (o, index) {
      var p = seen(o.p),
        q = seen(o.q),
        x0,
        y0;
      function at(u) {
        var c = Math.cos(u),
          s = Math.sin(u);
        return [cx + c * p[0] + s * q[0], cy + c * p[1] + s * q[1], c * p[2] + s * q[2]];
      }
      var drawn = 1 - Math.pow(1 - Math.max(0, Math.min(1, (age - index * 0.12) / 1.8)), 3),
        head = o.starts[0] + time * o.speed;
      for (i = 0; i <= POINTS * drawn; i++) {
        var e = at(head - (((o.speed < 0 ? -1 : 1) * i) / POINTS) * TAU);
        if (i) {
          var path = e[2] > 0 ? near : far;
          path.moveTo(x0, y0);
          path.lineTo(e[0], e[1]);
        }
        x0 = e[0];
        y0 = e[1];
      }
      o.starts.forEach(function (start) {
        dots.push({
          u: start + time * o.speed,
          way: o.speed < 0 ? 0.014 : -0.014,
          at: at,
          spot: at(start + time * o.speed),
          index: index,
          lit: 0,
        });
      });
    });
    g.globalAlpha = 0.07;
    g.stroke(far);
    g.globalAlpha = 0.16;
    g.stroke(near);
    for (i = 0; i < dots.length; i++)
      for (n = i + 1; n < dots.length; n++) {
        var a = dots[i],
          b = dots[n],
          d = Math.hypot(a.spot[0] - b.spot[0], a.spot[1] - b.spot[1]);
        if (d > NEAR || a.index === b.index || a.lit || b.lit) continue;
        a.lit = b.lit = Math.min(1, (NEAR - d) / 50);
        g.globalAlpha = 0.7 * a.lit;
        g.setLineDash([3, 4]);
        g.beginPath();
        g.moveTo(a.spot[0], a.spot[1]);
        g.lineTo(b.spot[0], b.spot[1]);
        g.stroke();
        g.setLineDash([]);
      }
    dots.forEach(function (o) {
      var depth = o.spot[2] > 0 ? 1 : 0.5,
        from = o.spot,
        to;
      g.strokeStyle = g.fillStyle = INK;
      g.lineWidth = 1.6;
      for (n = 1; n <= TRAIL; n++) {
        to = o.at(o.u + o.way * n);
        g.globalAlpha = 0.6 * depth * (1 - n / TRAIL);
        g.beginPath();
        g.moveTo(from[0], from[1]);
        g.lineTo(to[0], to[1]);
        g.stroke();
        from = to;
      }
      g.globalAlpha = 0.16 * depth * (1 + o.lit);
      g.beginPath();
      g.arc(o.spot[0], o.spot[1], 6, 0, TAU);
      g.fill();
      g.globalAlpha = 0.9 * depth;
      g.beginPath();
      g.arc(o.spot[0], o.spot[1], 2.1, 0, TAU);
      g.fill();
      if (o.lit) {
        g.lineWidth = 1;
        g.globalAlpha = 0.7 * o.lit;
        g.beginPath();
        g.arc(o.spot[0], o.spot[1], 10, 0, TAU);
        g.stroke();
      }
    });
    clear();
  }

  function look() {
    var walk = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT),
      range = document.createRange(),
      node;
    function add(b) {
      if (b.width && b.height) words.push([b.left, b.top + scrollY, b.width, b.height]);
    }
    words = [];
    while ((node = walk.nextNode()))
      if (node.data.trim()) {
        range.selectNodeContents(node);
        add(range.getBoundingClientRect());
      }
    document
      .querySelectorAll("main input, main select, main textarea, main .button")
      .forEach(function (e) {
        add(e.getBoundingClientRect());
      });
    looked = performance.now();
  }

  function clear() {
    var w = Math.ceil(W / GRAIN),
      h = Math.ceil(H / GRAIN);
    if (performance.now() - looked > (age < 1.5 ? 0 : 2000)) {
      look();
      masked = "";
    }
    if (masked !== scrollY + " " + w + " " + h) {
      masked = scrollY + " " + w + " " + h;
      draw(w, h);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = "destination-out";
    g.drawImage(mask, 0, 0, w * GRAIN, h * GRAIN);
    g.globalCompositeOperation = "source-over";
  }
  function draw(w, h) {
    var n;
    if (mask.width !== w || mask.height !== h) {
      mask.width = w;
      mask.height = h;
    }
    m.setTransform(1 / GRAIN, 0, 0, 1 / GRAIN, 0, 0);
    m.clearRect(0, 0, W, H);
    m.fillStyle = "#000";
    words.forEach(function (b) {
      var y = b[1] - scrollY;
      if (y > H + 60 || y + b[3] < -60) return;
      for (n = 0; n < 5; n++) {
        var out = 52 - n * 10;
        m.globalAlpha = n === 4 ? 1 : 0.28;
        m.beginPath();
        m.roundRect(b[0] - out, y - out * 0.7, b[2] + 2 * out, b[3] + 1.4 * out, out + 8);
        m.fill();
      }
    });
    m.globalAlpha = 1;
    pictures.forEach(function (c) {
      var b = c.getBoundingClientRect();
      if (!b.width || b.bottom < 0 || b.top > H) return;
      var x = b.left + b.width / 2,
        y = b.top + b.height / 2,
        rx = b.width * 0.6,
        ry = b.height * 0.6;
      if (c.earth) {
        x = b.left + c.earth[0];
        y = b.top + c.earth[1];
        rx = ry = c.earth[2] * 1.5;
      }
      m.save();
      m.translate(x, y);
      m.scale(rx, ry);
      var soft = m.createRadialGradient(0, 0, 0.78, 0, 0, 1);
      soft.addColorStop(0, "#000");
      soft.addColorStop(1, "#0000");
      m.fillStyle = soft;
      m.beginPath();
      m.arc(0, 0, 1, 0, TAU);
      m.fill();
      m.restore();
    });
  }
  function tick(now) {
    if (still) {
      running = false;
      age = 9;
      once();
      return;
    }
    requestAnimationFrame(tick);
    if (now - last < 30) return;
    var dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    time += dt;
    age += dt;
    turned += (scrollY - turned) * Math.min(1, dt * 5);
    paint();
  }
  function start() {
    if (!still && !running) {
      running = true;
      requestAnimationFrame(tick);
    }
  }
  function once() {
    if (!still || asked) return;
    asked = true;
    requestAnimationFrame(function () {
      asked = false;
      paint();
    });
  }
  function changed() {
    looked = -1e4;
    once();
  }
  addEventListener("resize", size);
  addEventListener("scroll", once, { passive: true });
  ["click", "input", "load"].forEach(function (n) {
    addEventListener(n, changed);
  });
  new ResizeObserver(changed).observe(document.querySelector("main"));
  if (calm.addEventListener)
    calm.addEventListener("change", function () {
      still = calm.matches;
      start();
    });
  size();
  start();
})();
