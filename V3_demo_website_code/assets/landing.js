(function () {
  "use strict";
  var RE = 6378.137,
    MU = 398600.4418,
    rad = Math.PI / 180;
  var HIGH = 5,
    LIMIT = 50;
  var $ = function (id) {
    return document.getElementById(id);
  };
  var root = getComputedStyle(document.documentElement);
  function colour(name) {
    return root.getPropertyValue(name).trim();
  }
  var C = {
    ink: colour("--emulsion"),
    muted: colour("--muted"),
    rule: colour("--line"),
    line: colour("--line-strong"),
    deep: colour("--plate-deep"),
    sheet: colour("--sheet"),
    page: colour("--plate"),
    a: colour("--object-a"),
    b: colour("--object-b"),
    th: colour("--threshold"),
    wash: colour("--threshold-wash"),
  };
  var still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function cross(p, q) {
    return [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  }
  function dot(p, q) {
    return p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  }
  function unit(p) {
    var n = Math.sqrt(dot(p, p));
    return [p[0] / n, p[1] / n, p[2] / n];
  }
  function lookFrom(eye) {
    eye = unit(eye);
    var right = unit(cross([0, 0, 1], eye));
    return { eye: eye, right: right, up: cross(eye, right) };
  }
  function see(v, p) {
    return [dot(p, v.right), dot(p, v.up), dot(p, v.eye)];
  }
  function sidereal(ms) {
    return ((280.46061837 + 360.98564736629 * (ms / 86400000 + 2440587.5 - 2451545)) % 360) * rad;
  }
  function formatKm(d) {
    return (
      (d < 1 ? d.toFixed(2) : d < 100 ? d.toFixed(1) : Math.round(d).toLocaleString("en-US")) +
      " km"
    );
  }
  function fit(canvas, g) {
    var w = canvas.clientWidth,
      h = canvas.clientHeight,
      dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w < 40 || h < 40) return null;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    return { w: w, h: h, dpr: dpr };
  }

  function whileVisible(el, draw) {
    if (still) return;
    var on = false,
      last = 0;
    function tick(now) {
      if (!on) return;
      var dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      draw(dt);
      requestAnimationFrame(tick);
    }
    new IntersectionObserver(function (e) {
      var v = e[e.length - 1].isIntersecting;
      if (v && !on) {
        on = true;
        last = performance.now();
        requestAnimationFrame(tick);
      } else if (!v) on = false;
    }).observe(el);
  }

  (function () {
    var data = window.NM_HOME,
      canvas = $("swarm"),
      g = canvas.getContext("2d"),
      input = $("satellite"),
      hint = $("match");
    var t0 = Date.parse(data.time),
      clock = 0,
      SPEED = 40,
      mouse = null,
      wanted = [];
    var az = sidereal(t0) + 34 * rad,
      el = 22 * rad,
      push = 0,
      view;
    function aim() {
      view = lookFrom([Math.cos(az) * Math.cos(el), Math.sin(az) * Math.cos(el), Math.sin(el)]);
    }
    aim();
    var list = data.objects.map(function (o) {
      var r = [o[2], o[3], o[4]],
        v = [o[5], o[6], o[7]],
        R = Math.sqrt(dot(r, r)),
        h = cross(r, v),
        a = 1 / (2 / R - dot(v, v) / MU);
      var vh = cross(v, h),
        e = [vh[0] / MU - r[0] / R, vh[1] / MU - r[1] / R, vh[2] / MU - r[2] / R],
        ecc = Math.sqrt(dot(e, e));
      var P = ecc > 1e-8 ? unit(e) : unit(r),
        Q = cross(unit(h), P),
        E = Math.atan2(dot(r, Q) / (a * Math.sqrt(1 - ecc * ecc)), dot(r, P) / a + ecc);
      return {
        name: o[0],
        id: o[1],
        a: a,
        e: ecc,
        b: a * Math.sqrt(1 - ecc * ecc),
        P: P,
        Q: Q,
        M: E - ecc * Math.sin(E),
        n: Math.sqrt(MU / (a * a * a)),
        junk: / DEB|R\/B/.test(o[0]),
        low: a * (1 - ecc) - RE,
        high: a * (1 + ecc) - RE,
      };
    });
    window.NM_LIST = list;
    function place(o, t) {
      var M = o.M + o.n * t,
        E = M + o.e * Math.sin(M);
      for (var i = 0; i < 4; i++) E -= (E - o.e * Math.sin(E) - M) / (1 - o.e * Math.cos(E));
      var x = o.a * (Math.cos(E) - o.e),
        y = o.b * Math.sin(E);
      return [x * o.P[0] + y * o.Q[0], x * o.P[1] + y * o.Q[1], x * o.P[2] + y * o.Q[2]];
    }
    function label(text, x, y, w) {
      g.font = "15px Figtree, Helvetica Neue, Helvetica, Arial, sans-serif";
      var tw = g.measureText(text).width,
        lx = x + 12 + tw > w - 6 ? x - 12 - tw : x + 12;
      g.lineWidth = 4;
      g.lineJoin = "round";
      g.strokeStyle = C.page;
      g.strokeText(text, lx, y + 4);
      g.fillStyle = C.ink;
      g.fillText(text, lx, y + 4);
    }
    function draw(dt) {
      clock += (dt || 0) * SPEED;
      if (!grip && !push) {
        az -= 0.055 * (dt || 0);
        aim();
      }
      if (push && !grip) {
        az -= push * (dt || 0);
        push = Math.abs(push) < 0.02 ? 0 : push * Math.exp(-2.5 * (dt || 0));
        aim();
      }
      var s = fit(canvas, g);
      if (!s) return;
      var bar = -parseFloat(getComputedStyle(canvas.parentNode).marginTop),
        room = s.h - bar;
      var narrow = s.w < 620,
        earth = Math.min(room * (narrow ? 0.4 : bar ? 0.44 : 0.43), s.w * 0.4),
        cx = s.w * (narrow ? 0.5 : 0.56),
        cy = bar + room * 0.5,
        side = getComputedStyle(canvas).position === "absolute";
      if (side) {
        var words = document.createRange();
        words.selectNodeContents($("title"));
        var free =
          Math.max(
            document.querySelector(".finder").getBoundingClientRect().right,
            words.getBoundingClientRect().right,
          ) - canvas.getBoundingClientRect().left;
        earth = Math.min(earth, (s.w - free) / 2.3);
        cx = Math.max(cx, free + earth * 1.15);
      }
      canvas.earth = [cx, cy, earth];
      var k = earth / RE;
      var spots = list.map(function (o) {
        var p = see(view, place(o, clock));
        return [cx + p[0] * k, cy - p[1] * k, p[2], o];
      });
      function dots(front) {
        [
          [true, front ? 0.62 : 0.22, C.muted, 1.15],
          [false, front ? 1 : 0.35, C.ink, 1.7],
        ].forEach(function (style) {
          g.globalAlpha = style[1];
          g.fillStyle = style[2];
          g.beginPath();
          spots.forEach(function (p) {
            if (p[3].junk === style[0] && p[2] >= 0 === front) {
              g.moveTo(p[0] + style[3], p[1]);
              g.arc(p[0], p[1], style[3], 0, 7);
            }
          });
          g.fill();
        });
        g.globalAlpha = 1;
      }
      dots(false);
      var turn = sidereal(t0) + clock * 7.2921159e-5;
      window.NMEarth.draw(g, cx, cy, earth, view, turn, {
        size: Math.min(640, earth * 2 * s.dpr),
        light: "side",
        color: true,
      });
      dots(true);
      var shown = 0;
      spots.forEach(function (p) {
        if (wanted.indexOf(p[3]) < 0) return;
        var hidden = p[2] < 0 && Math.hypot(p[0] - cx, p[1] - cy) < earth;
        g.globalAlpha = hidden ? 0.5 : 1;
        g.fillStyle = C.a;
        g.beginPath();
        g.arc(p[0], p[1], 4.5, 0, 7);
        g.fill();
        g.strokeStyle = C.a;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(p[0], p[1], 10, 0, 7);
        g.stroke();
        g.globalAlpha = 1;
        if (shown++ < 4) label(p[3].name + (hidden ? ", behind Earth" : ""), p[0], p[1], s.w);
      });
      if (mouse) {
        var best = null,
          near = 14;
        spots.forEach(function (p) {
          if (p[2] < 0 && Math.hypot(p[0] - cx, p[1] - cy) < earth) return;
          var d = Math.hypot(p[0] - mouse[0], p[1] - mouse[1]);
          if (d < near) {
            near = d;
            best = p;
          }
        });
        if (best && wanted.indexOf(best[3]) < 0) {
          g.strokeStyle = C.ink;
          g.lineWidth = 1.5;
          g.beginPath();
          g.arc(best[0], best[1], 8, 0, 7);
          g.stroke();
          label(best[3].name, best[0], best[1], s.w);
        }
      }
    }

    var grip = null;
    canvas.addEventListener("pointerdown", function (e) {
      grip = { x: e.clientX, y: e.clientY, at: performance.now() };
      push = 0;
      mouse = null;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", function (e) {
      var b = canvas.getBoundingClientRect();
      if (grip) {
        var dx = (e.clientX - grip.x) * 0.006,
          dy = (e.clientY - grip.y) * 0.006,
          now = performance.now();
        az -= dx;
        el = Math.max(-1.3, Math.min(1.3, el + dy));
        push = dx / Math.max(0.008, (now - grip.at) / 1000);
        push = Math.max(-3, Math.min(3, push));
        grip = { x: e.clientX, y: e.clientY, at: now };
        aim();
      } else mouse = [e.clientX - b.left, e.clientY - b.top];
      if (still) draw(0);
    });
    ["pointerup", "pointercancel"].forEach(function (n) {
      canvas.addEventListener(n, function () {
        if (grip && performance.now() - grip.at > 80) push = 0;
        grip = null;
      });
    });
    canvas.addEventListener("keydown", function (e) {
      var k = {
        ArrowLeft: [0.12, 0],
        ArrowRight: [-0.12, 0],
        ArrowUp: [0, 0.12],
        ArrowDown: [0, -0.12],
      }[e.key];
      if (!k) return;
      e.preventDefault();
      az += k[0];
      el = Math.max(-1.3, Math.min(1.3, el + k[1]));
      aim();
      if (still) draw(0);
    });
    canvas.addEventListener("pointerleave", function () {
      mouse = null;
      if (still) draw(0);
    });
    var usual = hint.textContent;
    input.addEventListener("input", function () {
      var q = input.value.trim().toUpperCase();
      wanted =
        q.length < 2
          ? []
          : list.filter(function (o) {
              return o.id === q || o.name.toUpperCase().indexOf(q) >= 0;
            });
      hint.textContent =
        q.length < 2
          ? usual
          : wanted.length
            ? wanted.length +
              (wanted.length === 1 ? " match" : " matches") +
              " on the globe. The screening tool searches the full catalog."
            : "Not among the objects shown here. The screening tool searches the full catalog.";
      if (wanted.length > 12) wanted = wanted.slice(0, 12);
      if (still) draw(0);
    });
    new ResizeObserver(function () {
      draw(0);
    }).observe(canvas);
    document.fonts.ready.then(function () {
      draw(0);
    });
    window.NMEarth.ready(function () {
      draw(0);
    });
    window.addEventListener("earthcolors", function () {
      draw(0);
    });
    whileVisible(canvas, draw);
  })();

  (function () {
    var SPAN = 24 * 60,
      T0 = 0.3,
      K = Math.asinh(SPAN / T0),
      model = window.NM_MODEL,
      code = "second",
      current = 0,
      frame = 0;
    var globe = $("pair-globe"),
      gg = globe.getContext("2d"),
      scope = $("scope"),
      ctx = scope.getContext("2d"),
      svg = $("trace-svg"),
      slider = $("time");
    var cursor,
      mark,
      box = { w: 0, h: 0 };
    function at(which, key, t) {
      var s = model[which].sets[0],
        P = s[key],
        n = P.length / 3,
        u = Math.max(0, Math.min(n - 1.000001, (t - s.dt0) / s.step)),
        i = Math.floor(u),
        f = u - i;
      return [0, 1, 2].map(function (j) {
        return P[3 * i + j] * (1 - f) + P[3 * i + 3 + j] * f;
      });
    }
    function gap(which, t) {
      var p = at(which, "a", t),
        q = at(which, "b", t);
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    }
    function toTime(u) {
      return T0 * Math.sinh(u * K);
    }
    function toU(t) {
      return Math.asinh(t / T0) / K;
    }
    var views = {},
      look = {};
    ["second"].forEach(function (w) {
      var m = unit(at(w, "a", 0)),
        east = unit(cross([0, 0, 1], m)),
        north = cross(m, east);
      var eye = unit(
        [0, 1, 2].map(function (i) {
          return m[i] - 0.45 * east[i] - (m[2] > 0 ? 0.42 : -0.42) * north[i];
        }),
      );
      look = { az: Math.atan2(eye[1], eye[0]), el: Math.asin(eye[2]) };
      views[w] = lookFrom(eye);
    });
    function formatTime(t) {
      var s = Math.abs(t);
      if (s < 0.05) return "Closest approach";
      var r = Math.round(s),
        v =
          s < 10
            ? s.toFixed(1) + " s"
            : r < 60
              ? r + " s"
              : Math.floor(r / 60) + " min " + (r % 60) + " s";
      return v + (t < 0 ? " before closest" : " after closest");
    }
    function path(g, key, t, X, Y, part, tint) {
      var v = views[code],
        prev = null,
        end = 2900;
      g.strokeStyle = tint;
      g.lineWidth = 2;
      for (var i = -180; i <= 180; i++) {
        var s = Math.abs(i) / 180,
          dt =
            part === "close"
              ? (Math.sign(i) * end * (Math.exp(s * 9) - 1)) / (Math.exp(9) - 1)
              : (i / 180) * end;
        var when = part === "close" ? t + dt : dt;
        if (Math.abs(when) > 3000) {
          prev = null;
          continue;
        }
        var p = see(v, at(code, key, when)),
          back = p[2] < 0;
        if (prev && (part === "close" || back === (part === "back"))) {
          g.globalAlpha = back ? 0.35 : when > t ? 0.45 : 1;
          g.beginPath();
          g.moveTo(X(prev), Y(prev));
          g.lineTo(X(p), Y(p));
          g.stroke();
        }
        prev = p;
      }
      g.globalAlpha = 1;
    }
    function markers(g, a, b, X, Y, size) {
      g.lineWidth = 2;
      g.strokeStyle = C.page;
      g.fillStyle = C.a;
      g.beginPath();
      g.arc(X(a), Y(a), size, 0, 7);
      g.fill();
      g.stroke();
      g.fillStyle = C.b;
      g.save();
      g.translate(X(b), Y(b));
      g.rotate(Math.PI / 4);
      g.beginPath();
      g.rect(-size * 0.88, -size * 0.88, size * 1.76, size * 1.76);
      g.fill();
      g.stroke();
      g.restore();
    }
    function drawGlobe(t) {
      var s = fit(globe, gg);
      if (!s) return;
      var R = Math.min(s.w, s.h) / 2,
        k = R / 7500,
        v = views[code],
        a = see(v, at(code, "a", t)),
        b = see(v, at(code, "b", t));
      function X(p) {
        return s.w / 2 + p[0] * k;
      }
      function Y(p) {
        return s.h / 2 - p[1] * k;
      }
      path(gg, "a", t, X, Y, "back", C.a);
      path(gg, "b", t, X, Y, "back", C.b);
      window.NMEarth.draw(gg, s.w / 2, s.h / 2, RE * k, v, sidereal(model[code].centre), {
        size: Math.min(900, 2 * RE * k * s.dpr),
      });
      path(gg, "a", t, X, Y, "front", C.a);
      path(gg, "b", t, X, Y, "front", C.b);
      if (gap(code, t) < 700) {
        gg.strokeStyle = C.ink;
        gg.lineWidth = 1.5;
        gg.beginPath();
        gg.arc((X(a) + X(b)) / 2, (Y(a) + Y(b)) / 2, 17, 0, 7);
        gg.stroke();
      }
      markers(gg, a, b, X, Y, 6);
    }

    function drawLens(t) {
      var s = fit(scope, ctx);
      if (!s) return;
      var R = s.w / 2,
        d = gap(code, t),
        v = views[code],
        level = Math.log(d * 1.1) / Math.LN10,
        whole = Math.floor(level),
        f = Math.min(1, (level - whole) / 0.35);
      var radius = Math.min(3000, Math.max(2, Math.pow(10, whole + f * f * (3 - 2 * f)))),
        k = R / radius;
      var a = see(v, at(code, "a", t)),
        b = see(v, at(code, "b", t)),
        cx = a[0],
        cy = a[1],
        depth = Math.sqrt(Math.max(0, RE * RE - cx * cx - cy * cy));
      function X(p) {
        return R + (p[0] - cx) * k;
      }
      function Y(p) {
        return R - (p[1] - cy) * k;
      }
      ctx.save();
      ctx.beginPath();
      ctx.arc(R, R, R - 1, 0, 7);
      ctx.fillStyle = C.page;
      ctx.fill();
      ctx.clip();
      ctx.beginPath();
      ctx.arc(X([0, 0]), Y([0, 0]), RE * k, 0, 7);
      ctx.fillStyle = C.sheet;
      ctx.fill();

      var hit = [0, 1, 2].map(function (i) {
        return cx * v.right[i] + cy * v.up[i] + depth * v.eye[i];
      });
      var lat = Math.asin(Math.max(-1, Math.min(1, hit[2] / RE))) / rad,
        lon = Math.atan2(hit[1], hit[0]) / rad;
      function ground(p, l) {
        return see(v, [
          RE * Math.cos(p * rad) * Math.cos(l * rad),
          RE * Math.cos(p * rad) * Math.sin(l * rad),
          RE * Math.sin(p * rad),
        ]);
      }
      var fine = Math.log(radius / 111.2) / Math.LN10,
        base = Math.floor(fine);
      [
        [base, 1],
        [base - 1, 1 - (fine - base)],
      ].forEach(function (g) {
        var step = Math.pow(10, g[0]),
          n = Math.ceil((radius / 111.2 / step) * 2.4);
        if (n > 60) return;
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = "rgba(180,180,180," + (0.28 * g[1]).toFixed(3) + ")";
        var la0 = Math.round(lat / step) * step,
          lo0 = Math.round(lon / step) * step,
          reach = n * step,
          j,
          p;
        for (var i = -n; i <= n; i++) {
          ctx.beginPath();
          for (j = 0; j <= 8; j++) {
            p = ground(la0 + i * step, lon + (j / 4 - 1) * reach);
            if (j) ctx.lineTo(X(p), Y(p));
            else ctx.moveTo(X(p), Y(p));
          }
          for (j = 0; j <= 8; j++) {
            p = ground(lat + (j / 4 - 1) * reach, lo0 + i * step);
            if (j) ctx.lineTo(X(p), Y(p));
            else ctx.moveTo(X(p), Y(p));
          }
          ctx.stroke();
        }
      });
      path(ctx, "a", t, X, Y, "close", C.a);
      path(ctx, "b", t, X, Y, "close", C.b);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = d < LIMIT ? C.th : C.ink;
      ctx.lineWidth = d < LIMIT ? 2 : 1.25;
      ctx.beginPath();
      ctx.moveTo(X(a), Y(a));
      ctx.lineTo(X(b), Y(b));
      ctx.stroke();
      ctx.setLineDash([]);
      markers(ctx, a, b, X, Y, 6);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(R, R, R - 1, 0, 7);
      ctx.strokeStyle = C.line;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      var pick = 0.5;
      [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].forEach(function (n) {
        if (n * k < s.w * 0.4) pick = n;
      });
      $("scale").style.width = (pick * k).toFixed(1) + "px";
      $("scale-text").textContent = pick.toLocaleString("en-US") + " km";
    }
    var TOP = 20000,
      BOTTOM = 0.5;
    function px(u) {
      return ((u + 1) / 2) * box.w;
    }
    function py(d) {
      return 14 + (Math.log(TOP / d) / Math.log(TOP / BOTTOM)) * (box.h - 40);
    }
    function drawTrace() {
      box.w = svg.clientWidth;
      box.h = svg.clientHeight;
      if (!box.w) return;
      var floor = py(BOTTOM),
        wide = box.w > 620,
        s =
          '<rect y="' +
          py(LIMIT) +
          '" width="' +
          box.w +
          '" height="' +
          (floor - py(LIMIT)) +
          '" fill="' +
          C.wash +
          '"/>';
      [100].forEach(function (d) {
        s +=
          '<path d="M0 ' +
          py(d) +
          "H" +
          box.w +
          '" stroke="' +
          C.rule +
          '"/><text y="' +
          (py(d) + (d === 10000 ? 16 : -5)) +
          '">' +
          d.toLocaleString("en-US") +
          " km</text>";
      });
      s +=
        '<path d="M0 ' +
        py(LIMIT) +
        "H" +
        box.w +
        '" stroke="' +
        C.th +
        '" stroke-width="1.5"/><path d="M0 ' +
        py(HIGH) +
        "H" +
        box.w +
        '" stroke="' +
        C.th +
        '" stroke-dasharray="4 4"/>';
      s +=
        '<text x="6" y="' +
        (py(LIMIT) + 17) +
        '" style="fill:' +
        C.th +
        '">Under 50 km, low</text><text x="6" y="' +
        (py(HIGH) + 16) +
        '" style="fill:' +
        C.th +
        '">Under 5 km, high</text><path d="M0 ' +
        floor +
        "H" +
        box.w +
        '" stroke="' +
        C.line +
        '"/>';
      (wide
        ? [
            [-600, "−10 min"],
            [-60, "−1 min"],
            [-10, "−10 s"],
            [-1, "−1 s"],
            [0, "0"],
            [1, "+1 s"],
            [10, "+10 s"],
            [60, "+1 min"],
            [600, "+10 min"],
          ]
        : [
            [-600, "−10 min"],
            [-10, "−10 s"],
            [0, "0"],
            [10, "+10 s"],
            [600, "+10 min"],
          ]
      ).forEach(function (k) {
        var x = px(toU(k[0]));
        s +=
          '<path d="M' +
          x +
          " " +
          floor +
          'v5" stroke="' +
          C.line +
          '"/><text text-anchor="middle" x="' +
          x +
          '" y="' +
          (floor + 20) +
          '">' +
          k[1] +
          "</text>";
      });
      var d = "";
      for (var i = 0; i <= 400; i++) {
        var u = i / 200 - 1;
        d += (i ? "L" : "M") + px(u).toFixed(1) + " " + py(gap(code, toTime(u))).toFixed(1);
      }
      s += '<path d="' + d + '" fill="none" stroke="' + C.ink + '" stroke-width="2"/>';
      svg.innerHTML =
        s +
        '<path id="cur" d="M0 8V' +
        floor +
        '" stroke="' +
        C.ink +
        '" stroke-width="1.5"/><circle id="mark" r="7" fill="' +
        C.ink +
        '" stroke="' +
        C.page +
        '" stroke-width="2"/>';
      cursor = $("cur");
      mark = $("mark");
    }
    function show(u) {
      current = u;
      var t = toTime(u),
        d = gap(code, t);
      drawGlobe(t);
      drawLens(t);
      if (cursor) {
        cursor.setAttribute("transform", "translate(" + px(u) + " 0)");
        mark.setAttribute("cx", px(u));
        mark.setAttribute("cy", py(d));
      }
      $("sep").textContent = formatKm(d);
      $("when").textContent = formatTime(t);
      $("flag").textContent =
        d < HIGH ? "High, under 5 km" : d < LIMIT ? "Low, 5 to 50 km" : "Not listed, over 50 km";
      $("flag").className = d < LIMIT ? "under" : "";
      slider.setAttribute(
        "aria-valuetext",
        formatTime(t) +
          ", separation " +
          formatKm(d) +
          ", " +
          "risk by distance: " +
          $("flag").textContent,
      );
    }
    function play() {
      cancelAnimationFrame(frame);
      var start = null;
      frame = requestAnimationFrame(function tick(now) {
        if (start === null) start = now;
        var p = Math.min(1, (now - start) / 6500),
          u = -Math.pow(1 - p, 1.6);
        slider.value = Math.round(u * 1000);
        show(u);
        if (p < 1) frame = requestAnimationFrame(tick);
      });
    }

    function turn(dx, dy) {
      look.az -= dx;
      look.el = Math.max(-1.45, Math.min(1.45, look.el + dy));
      views[code] = lookFrom([
        Math.cos(look.az) * Math.cos(look.el),
        Math.sin(look.az) * Math.cos(look.el),
        Math.sin(look.el),
      ]);
      show(current);
    }
    var held = null;
    globe.addEventListener("pointerdown", function (e) {
      held = [e.clientX, e.clientY];
      globe.setPointerCapture(e.pointerId);
    });
    globe.addEventListener("pointermove", function (e) {
      if (held) {
        turn((e.clientX - held[0]) * 0.007, (e.clientY - held[1]) * 0.007);
        held = [e.clientX, e.clientY];
      }
    });
    ["pointerup", "pointercancel"].forEach(function (n) {
      globe.addEventListener(n, function () {
        held = null;
      });
    });
    globe.addEventListener("keydown", function (e) {
      var k = {
        ArrowLeft: [-0.12, 0],
        ArrowRight: [0.12, 0],
        ArrowUp: [0, 0.12],
        ArrowDown: [0, -0.12],
      }[e.key];
      if (k) {
        e.preventDefault();
        turn(k[0], k[1]);
      }
    });
    slider.addEventListener("input", function () {
      cancelAnimationFrame(frame);
      show(slider.value / 1000);
    });
    $("replay").addEventListener("click", play);
    var watch = new ResizeObserver(function () {
      drawTrace();
      show(current);
    });
    watch.observe($("trace"));
    watch.observe(globe);
    watch.observe(scope);
    drawTrace();
    show(current);
    window.NMEarth.ready(function () {
      show(current);
    });
    if (!still) {
      var seen = new IntersectionObserver(
        function (e) {
          if (e[0].isIntersecting) {
            seen.disconnect();
            play();
          }
        },
        { threshold: 0.6 },
      );
      seen.observe($("trace"));
    }
  })();

  (function () {
    function scene(id) {
      var c = $(id),
        g = new window.Globe(c, { range: 8.7e6, az: 40, el: 24 });
      c.tabIndex = -1;
      c.style.pointerEvents = "none";
      return g;
    }
    function circle(a, e, inc, node, f) {
      var r = (a * (1 - e * e)) / (1 + e * Math.cos(f)),
        x = r * Math.cos(f),
        y = r * Math.sin(f),
        ci = Math.cos(inc * rad),
        si = Math.sin(inc * rad),
        co = Math.cos(node * rad),
        so = Math.sin(node * rad);
      return [co * x - so * ci * y, so * x + co * ci * y, si * y];
    }
    function track(a, e, inc, node, from, to) {
      var p = [];
      for (var i = 0; i <= 120; i++)
        p.push.apply(p, circle(a, e, inc, node, from + ((to - from) * i) / 120));
      return p;
    }
    var convert = scene("step-convert"),
      propagate = scene("step-propagate"),
      visualize = scene("step-visualize"),
      TWO = 2 * Math.PI,
      clock = 0;
    convert.range = 1.2e7;
    function draw(dt) {
      clock += dt || 0;
      var f = 0.9 + clock * 0.35;
      var r = circle(9.4e6, 0.28, 60, 80, f),
        n = circle(9.4e6, 0.28, 60, 80, f + 0.01),
        v = unit([n[0] - r[0], n[1] - r[1], n[2] - r[2]]);
      convert.set({
        spin: 0,
        center: [0, 0, 0],
        tracks: [{ pts: track(9.4e6, 0.28, 60, 80, 0, TWO), color: C.a }],
        lines: [
          { from: [0, 0, 0], to: r, label: "r" },
          {
            from: r,
            to: [r[0] + v[0] * 4.4e6, r[1] + v[1] * 4.4e6, r[2] + v[2] * 4.4e6],
            arrow: true,
            label: "v",
          },
        ],
        points: [{ at: r, color: C.a }],
      });
      var p = [],
        i;
      for (i = 1; i <= 26; i++)
        p.push({ at: circle(7.3e6, 0, 53, 60, f - i * 0.2), color: C.a, size: 2 });
      p.push({ at: circle(7.3e6, 0, 53, 60, f), color: C.a, size: 6 });
      propagate.set({ spin: 0, points: p });
      visualize.set({
        spin: 0,
        tracks: [
          { pts: track(7.4e6, 0, 53, 60, 0, TWO), color: C.a },
          { pts: track(7.4e6, 0, 98, 150, 0, TWO), color: C.b },
        ],
        points: [
          { at: circle(7.4e6, 0, 53, 60, f), color: C.a },
          { at: circle(7.4e6, 0, 98, 150, f + 1), color: C.b, shape: "diamond" },
        ],
      });
    }
    draw(0);
    whileVisible($("steps"), draw);
    function step(k) {
      document.querySelectorAll("[data-step]").forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.dataset.step === k));
      });
      document.querySelectorAll("[data-view]").forEach(function (v) {
        v.classList.toggle("on", v.dataset.view === k);
      });
    }
    document.querySelectorAll("[data-step]").forEach(function (b) {
      b.addEventListener("click", function () {
        step(b.dataset.step);
      });
    });
    step("0");

    var c = $("step-filter"),
      g = c.getContext("2d"),
      all = window.NM_LIST,
      me = all.filter(function (o) {
        return o.name === "LANDSAT 9";
      })[0];
    function bars() {
      var s = fit(c, g);
      if (!s || !me) return;
      var some = all.filter(function (o, i) {
          return i % 7 === 0 && o.low < 1700;
        }),
        TOP = 1700,
        w = s.w / some.length;
      function y(km) {
        return s.h - 4 - (Math.max(0, km - 200) / (TOP - 200)) * (s.h - 8);
      }
      g.fillStyle = C.deep;
      g.fillRect(0, y(me.high + LIMIT), s.w, y(me.low - LIMIT) - y(me.high + LIMIT));
      some.forEach(function (o, i) {
        var keep = Math.max(o.low, me.low) - Math.min(o.high, me.high) <= LIMIT;
        g.fillStyle = keep ? C.b : C.line;
        g.fillRect(
          i * w,
          y(Math.min(TOP, o.high)),
          Math.max(1, w - 1),
          Math.max(2, y(o.low) - y(Math.min(TOP, o.high))),
        );
      });
      g.fillStyle = C.a;
      g.fillRect(0, y(me.high), s.w, Math.max(2, y(me.low) - y(me.high)));
    }
    new ResizeObserver(bars).observe(c);
  })();

  function explain(n) {
    document.querySelectorAll(".tle-lines [data-f]").forEach(function (b) {
      b.classList.toggle("on", b.dataset.f === n);
      b.setAttribute("aria-pressed", String(b.dataset.f === n));
    });
    document.querySelectorAll("[data-d]").forEach(function (d) {
      d.classList.toggle("on", d.dataset.d === n);
    });
  }
  document.querySelectorAll(".tle-lines [data-f]").forEach(function (b) {
    ["click", "focus", "pointerenter"].forEach(function (n) {
      b.addEventListener(n, function () {
        explain(b.dataset.f);
      });
    });
  });
  explain("6");
})();
