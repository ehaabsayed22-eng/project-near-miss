(function () {
  "use strict";
  var root = getComputedStyle(document.documentElement),
    still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function colour(name) {
    return root.getPropertyValue(name).trim();
  }
  var INK = colour("--emulsion"),
    LINE = colour("--line-strong"),
    PAGE = colour("--plate"),
    A = colour("--object-a"),
    B = colour("--object-b"),
    TAU = Math.PI * 2;

  function sheet(at, nu, nv) {
    var out = [];
    for (var i = 0; i < nu; i++)
      for (var j = 0; j < nv; j++)
        out.push([
          at(i / nu, j / nv),
          at((i + 1) / nu, j / nv),
          at((i + 1) / nu, (j + 1) / nv),
          at(i / nu, (j + 1) / nv),
        ]);
    return out;
  }
  function box(cx, cy, cz, w, h, d, nx, ny, nz) {
    var x = cx - w / 2,
      y = cy - h / 2,
      z = cz - d / 2;
    return [].concat(
      sheet(
        function (u, v) {
          return [x + u * w, y + v * h, z];
        },
        nx,
        ny,
      ),
      sheet(
        function (u, v) {
          return [x + u * w, y + v * h, z + d];
        },
        nx,
        ny,
      ),
      sheet(
        function (u, v) {
          return [x, y + v * h, z + u * d];
        },
        nz,
        ny,
      ),
      sheet(
        function (u, v) {
          return [x + w, y + v * h, z + u * d];
        },
        nz,
        ny,
      ),
      sheet(
        function (u, v) {
          return [x + u * w, y, z + v * d];
        },
        nx,
        nz,
      ),
      sheet(
        function (u, v) {
          return [x + u * w, y + h, z + v * d];
        },
        nx,
        nz,
      ),
    );
  }
  function turned(profile, n, cx, cy, cz) {
    var out = [];
    for (var i = 0; i + 1 < profile.length; i++)
      for (var k = 0; k < n; k++) {
        var a = (k / n) * TAU,
          b = ((k + 1) / n) * TAU,
          p = profile[i],
          q = profile[i + 1];
        out.push([
          [cx + p[0] * Math.cos(a), cy + p[1], cz + p[0] * Math.sin(a)],
          [cx + p[0] * Math.cos(b), cy + p[1], cz + p[0] * Math.sin(b)],
          [cx + q[0] * Math.cos(b), cy + q[1], cz + q[0] * Math.sin(b)],
          [cx + q[0] * Math.cos(a), cy + q[1], cz + q[0] * Math.sin(a)],
        ]);
      }
    return out;
  }
  function rotate(faces, axis, angle, move) {
    var c = Math.cos(angle),
      s = Math.sin(angle),
      i = (axis + 1) % 3,
      j = (axis + 2) % 3,
      m = move || [0, 0, 0];
    return faces.map(function (f) {
      return f.map(function (p) {
        var q = p.slice();
        q[i] = p[i] * c - p[j] * s;
        q[j] = p[i] * s + p[j] * c;
        return [q[0] + m[0], q[1] + m[1], q[2] + m[2]];
      });
    });
  }
  function dish(r, depth, rings, n) {
    var p = [];
    for (var i = 0; i <= rings; i++)
      p.push([Math.max(0.001, (r * i) / rings), (depth * i * i) / rings / rings]);
    return turned(p, n, 0, 0, 0);
  }
  function wing(side, tilt) {
    var out = [];
    for (var k = 0; k < 3; k++)
      (function (k) {
        var x = side * (0.95 + k * 1.02);
        out = out.concat(
          sheet(
            function (u, v) {
              return [x + side * u * 0.96, (v - 0.5) * 1.35, 0];
            },
            4,
            7,
          ),
        );
      })(k);
    out.push(
      [
        [side * 0.5, 0.05, 0],
        [side * 0.95, 0.5, 0],
        [side * 0.95, 0.42, 0],
        [side * 0.5, -0.02, 0],
      ],
      [
        [side * 0.5, -0.05, 0],
        [side * 0.95, -0.5, 0],
        [side * 0.95, -0.42, 0],
        [side * 0.5, 0.02, 0],
      ],
    );
    return rotate(out, 0, tilt);
  }
  function satellite() {
    var body = box(0, 0, 0, 1, 1.5, 1, 3, 5, 3);
    var eye = turned(
      [
        [0.3, -0.75],
        [0.3, -1.12],
        [0.4, -1.12],
        [0.4, -1.3],
        [0.24, -1.3],
      ],
      14,
      0,
      0,
      0,
    );
    var plate = dish(0.52, 0.2, 4, 16);
    plate = rotate(plate, 0, 0.95, [0.1, 1.12, 0.35]);
    var mast = box(0.1, 0.92, 0.2, 0.07, 0.36, 0.07, 1, 1, 1),
      boom = box(-0.36, 1.2, -0.3, 0.05, 0.95, 0.05, 1, 5, 1),
      tip = turned(
        [
          [0.001, 1.8],
          [0.09, 1.72],
          [0.001, 1.64],
        ],
        6,
        -0.36,
        0,
        -0.3,
      );
    return [].concat(body, eye, plate, mast, boom, tip, wing(1, -0.9), wing(-1, -0.9));
  }
  function rocket() {
    return [].concat(
      turned(
        [
          [0.001, 1.5],
          [0.3, 1.46],
          [0.46, 1.3],
          [0.46, 0.8],
          [0.46, 0.3],
          [0.46, -0.2],
          [0.46, -0.7],
          [0.36, -0.88],
          [0.12, -0.95],
        ],
        14,
        0,
        0,
        0,
      ),
      turned(
        [
          [0.11, -0.95],
          [0.17, -1.12],
          [0.26, -1.36],
          [0.33, -1.65],
        ],
        12,
        0,
        0,
        0,
      ),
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
    g.lineJoin = "round";
    return { w: w, h: h };
  }
  function camera(w, h, scale, up) {
    var c = Math.cos(up),
      s = Math.sin(up);
    return function (p) {
      var y = p[1] * c - p[2] * s,
        z = p[1] * s + p[2] * c,
        k = (scale * 14) / (14 - z);
      return [w / 2 + p[0] * k, h / 2 - y * k, z];
    };
  }
  function draw(g, see, faces, tint, width) {
    faces
      .map(function (f) {
        var q = f.map(see),
          z = 0;
        q.forEach(function (p) {
          z += p[2];
        });
        return [z / q.length, q];
      })
      .sort(function (a, b) {
        return a[0] - b[0];
      })
      .forEach(function (f) {
        g.beginPath();
        f[1].forEach(function (p, i) {
          if (i) g.lineTo(p[0], p[1]);
          else g.moveTo(p[0], p[1]);
        });
        g.closePath();
        g.globalAlpha = 1;
        g.fillStyle = PAGE;
        g.fill();
        g.globalAlpha = Math.max(0.3, Math.min(1, 0.72 + f[0] * 0.14));
        g.strokeStyle = tint;
        g.lineWidth = width;
        g.stroke();
      });
    g.globalAlpha = 1;
  }
  function earth(g, see, centre, R, turn, up) {
    var c = Math.cos(1.05),
      s = Math.sin(1.05),
      eye = [-centre[0], 14 * Math.sin(up) - centre[1], 14 * Math.cos(up) - centre[2]],
      i,
      k,
      points;
    function at(lat, lon) {
      var x = Math.cos(lat) * Math.sin(lon),
        y = Math.sin(lat),
        z = Math.cos(lat) * Math.cos(lon),
        n = [x, y * c + z * s, z * c - y * s];
      return {
        p: see([centre[0] + R * n[0], centre[1] + R * n[1], centre[2] + R * n[2]]),
        seen: (n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2] - R) / R,
      };
    }
    function line(points) {
      for (var i = 1; i < points.length; i++) {
        var a = points[i - 1],
          b = points[i],
          fade = Math.min(1, Math.min(a.seen, b.seen) * 5 + 0.25);
        if (Math.min(a.seen, b.seen) < 0) continue;
        g.globalAlpha = fade * 0.75;
        g.beginPath();
        g.moveTo(a.p[0], a.p[1]);
        g.lineTo(b.p[0], b.p[1]);
        g.stroke();
      }
    }
    g.strokeStyle = LINE;
    g.lineWidth = 0.9;
    for (i = 0; i < 72; i++) {
      points = [];
      for (k = 0; k <= 60; k++) points.push(at((k / 60 - 0.5) * 2.9, (i / 72) * TAU + turn));
      line(points);
    }
    for (i = -17; i <= 17; i++) {
      points = [];
      for (k = 0; k <= 144; k++) points.push(at(((i / 18) * Math.PI) / 2, (k / 144) * TAU));
      line(points);
    }
    g.globalAlpha = 1;
  }

  function lookout(canvas) {
    var g = canvas.getContext("2d"),
      model = satellite();
    return function (t) {
      var s = fit(canvas, g);
      if (!s) return;
      var see = camera(s.w, s.h, Math.min(s.w / 8.8, s.h / 7.2), 0.16),
        sway = Math.sin(t * 0.32) * 0.42 + 0.5,
        lift = 1.35 + Math.sin(t * 0.7) * 0.05;
      earth(g, see, [0, -10.3, 0], 8, t * 0.03, 0.16);

      var top = [0, lift - 1.3, 0],
        n = 40,
        ring = [],
        i,
        a,
        wide = 1.25,
        ground = -2.4;
      for (i = 0; i < n; i++) {
        a = (i / n) * TAU;
        ring.push(see([wide * Math.cos(a), ground, wide * 0.8 * Math.sin(a)]));
      }
      var peak = see(top),
        left = ring.reduce(function (p, q) {
          return q[0] < p[0] ? q : p;
        }),
        right = ring.reduce(function (p, q) {
          return q[0] > p[0] ? q : p;
        });
      var shade = g.createLinearGradient(0, peak[1], 0, left[1]);
      shade.addColorStop(0, INK);
      shade.addColorStop(1, LINE);
      g.globalAlpha = 0.17;
      g.fillStyle = shade;
      g.beginPath();
      g.moveTo(peak[0], peak[1]);
      g.lineTo(left[0], left[1]);
      g.lineTo(right[0], right[1]);
      g.closePath();
      g.fill();
      g.globalAlpha = 0.1;
      g.fillStyle = INK;
      g.beginPath();
      ring.forEach(function (p, k) {
        if (k) g.lineTo(p[0], p[1]);
        else g.moveTo(p[0], p[1]);
      });
      g.closePath();
      g.fill();
      g.globalAlpha = 0.85;
      g.strokeStyle = INK;
      g.lineWidth = 1;
      g.setLineDash([3, 4]);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
      draw(g, see, rotate(rotate(model, 1, sway), 2, 0.12, [0, lift, 0]), INK, 0.9);
    };
  }

  function pass(canvas) {
    var g = canvas.getContext("2d"),
      one = satellite().map(function (f) {
        return f.map(function (p) {
          return [p[0] * 0.5, p[1] * 0.5, p[2] * 0.5];
        });
      }),
      two = rocket().map(function (f) {
        return f.map(function (p) {
          return [p[0] * 0.62, p[1] * 0.62, p[2] * 0.62];
        });
      });
    function bend(x) {
      return -x * x * 0.035;
    }
    function wayA(u) {
      return [u * 4.6, 1.35 + u * 0.95 + bend(u * 4.6), 0.9];
    }
    function wayB(u) {
      return [-u * 4.6, -0.15 + u * 1.15 + bend(u * 4.6), -0.9];
    }
    function track(see, way, u, tint) {
      for (var i = 0; i < 80; i++) {
        var a = -1.25 + (i / 80) * 2.5,
          b = a + 2.5 / 80,
          p = see(way(a)),
          q = see(way(b));
        g.globalAlpha = (a < u ? 0.95 : 0.35) * Math.min(1, (1.25 - Math.abs(a)) * 2.4);
        g.strokeStyle = tint;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(q[0], q[1]);
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    return function (t) {
      var s = fit(canvas, g);
      if (!s) return;
      var see = camera(s.w, s.h, Math.min(s.w / 8.8, s.h / 6.6), 0.2),
        k = (((t + 5) % 16) / 16) * 2 - 1,
        u = k * 0.95,
        seen = Math.min(1, (1 - Math.abs(k)) * 7);
      earth(g, see, [0, -10.9, 0], 8.6, t * 0.03, 0.2);
      track(see, wayB, u, B);
      track(see, wayA, u, A);
      var p = wayA(u),
        q = wayB(u),
        a = see(p),
        b = see(q),
        d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
        near = Math.max(0, Math.min(1, (4.2 - d) / 1.6));
      g.globalAlpha = near * 0.9;
      g.strokeStyle = INK;
      g.lineWidth = 1.25;
      g.setLineDash([4, 5]);
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(b[0], b[1]);
      g.stroke();
      g.setLineDash([]);
      if (seen < 1) g.globalAlpha = seen;
      draw(g, see, rotate(rotate(two, 2, t * 0.35 + 0.7), 1, t * 0.2, q), INK, 0.85);
      draw(g, see, rotate(rotate(one, 1, 0.5 + Math.sin(t * 0.3) * 0.25), 2, 0.24, p), INK, 0.85);
      if (seen < 1) {
        g.globalAlpha = 1 - seen;
        g.fillStyle = PAGE;
        [a, b].forEach(function (c) {
          g.beginPath();
          g.arc(c[0], c[1], s.w * 0.2, 0, 7);
          g.fill();
        });
        g.globalAlpha = 1;
      }
    };
  }

  function globe(g, see, R, flat, turn, up) {
    var eye = [0, 14 * Math.sin(up), 14 * Math.cos(up)],
      i,
      k,
      points;
    function at(lat, lon) {
      var p = [
          R * Math.cos(lat) * Math.sin(lon),
          R * flat * Math.sin(lat),
          R * Math.cos(lat) * Math.cos(lon),
        ],
        n = [p[0], p[1] / flat / flat, p[2]],
        l = Math.hypot(n[0], n[1], n[2]);
      return {
        p: see(p),
        seen: (n[0] * (eye[0] - p[0]) + n[1] * (eye[1] - p[1]) + n[2] * (eye[2] - p[2])) / l / 14,
      };
    }
    function line(points, strong) {
      for (var i = 1; i < points.length; i++) {
        var a = points[i - 1],
          b = points[i],
          s = Math.min(a.seen, b.seen);
        if (s < 0) continue;
        g.globalAlpha = strong ? 1 : Math.min(0.8, s * 3 + 0.2);
        g.beginPath();
        g.moveTo(a.p[0], a.p[1]);
        g.lineTo(b.p[0], b.p[1]);
        g.stroke();
      }
    }
    g.strokeStyle = LINE;
    g.lineWidth = 0.9;
    for (i = 0; i < 24; i++) {
      points = [];
      for (k = 0; k <= 36; k++) points.push(at((k / 36 - 0.5) * Math.PI, (i / 24) * TAU + turn));
      line(points);
    }
    for (i = -5; i <= 5; i++) {
      points = [];
      for (k = 0; k <= 72; k++) points.push(at(((i / 6) * Math.PI) / 2, (k / 72) * TAU));
      if (i) line(points);
      else {
        g.strokeStyle = INK;
        g.lineWidth = 1.3;
        line(points, true);
        g.strokeStyle = LINE;
        g.lineWidth = 0.9;
      }
    }
    g.globalAlpha = 1;
  }
  function hidden(p, R, flat, up) {
    var a = [0, (14 * Math.sin(up)) / flat, 14 * Math.cos(up)],
      d = [p[0] - a[0], p[1] / flat - a[1], p[2] - a[2]],
      dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2],
      t = -(a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / dd;
    return t < 1 && Math.hypot(a[0] + t * d[0], a[1] + t * d[1], a[2] + t * d[2]) < R;
  }
  function curve(g, see, at, n, tint, width, behind) {
    g.strokeStyle = tint;
    g.lineWidth = width;
    g.beginPath();
    for (var i = 0, down = false; i <= n; i++) {
      var p = at(i / n),
        q = see(p);
      if (behind && behind(p)) {
        down = false;
        continue;
      }
      if (down) g.lineTo(q[0], q[1]);
      else g.moveTo(q[0], q[1]);
      down = true;
    }
    g.stroke();
  }
  function arrow(g, see, from, by, tint) {
    var a = see(from),
      b = see([from[0] + by[0], from[1] + by[1], from[2] + by[2]]),
      t = Math.atan2(b[1] - a[1], b[0] - a[0]),
      l = Math.min(8, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.5);
    g.strokeStyle = g.fillStyle = tint;
    g.lineWidth = 1.8;
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0] - Math.cos(t) * l, b[1] - Math.sin(t) * l);
    g.stroke();
    g.beginPath();
    g.moveTo(b[0], b[1]);
    g.lineTo(b[0] - l * 1.3 * Math.cos(t - 0.42), b[1] - l * 1.3 * Math.sin(t - 0.42));
    g.lineTo(b[0] - l * 1.3 * Math.cos(t + 0.42), b[1] - l * 1.3 * Math.sin(t + 0.42));
    g.closePath();
    g.fill();
    return b;
  }
  function dot(g, q, r, tint) {
    g.fillStyle = tint;
    g.beginPath();
    g.arc(q[0], q[1], r, 0, TAU);
    g.fill();
  }
  function small(faces, k) {
    return faces.map(function (f) {
      return f.map(function (p) {
        return [p[0] * k, p[1] * k, p[2] * k];
      });
    });
  }

  function gravity(canvas) {
    var g = canvas.getContext("2d"),
      model = small(satellite(), 0.3),
      R = 1.35,
      FLAT = 0.85,
      UP = 0.3,
      TILT = 0.95,
      FAR = 2.8;
    function way(a) {
      var x = FAR * Math.cos(a),
        y = FAR * Math.sin(a) * Math.sin(TILT),
        z = -FAR * Math.sin(a) * Math.cos(TILT),
        c = Math.cos(-0.5),
        s = Math.sin(-0.5);
      return [x * c + z * s, y, z * c - x * s];
    }
    return function (t) {
      var s = fit(canvas, g);
      if (!s) return;
      var see = camera(s.w, s.h, Math.min(s.w / 7.4, s.h / 6.7), UP),
        a = t * 0.2 + 0.1,
        p = way(a),
        r = Math.hypot(p[0], p[1], p[2]),
        q = (p[1] * p[1]) / r / r;
      function back(p) {
        return hidden(p, R, FLAT, UP);
      }
      globe(g, see, R, FLAT, t * 0.06, UP);
      g.globalAlpha = 0.4;
      curve(
        g,
        see,
        function (u) {
          return way(a + u * TAU);
        },
        160,
        A,
        1.5,
        back,
      );
      g.globalAlpha = 1;
      curve(
        g,
        see,
        function (u) {
          return way(a - u * 1.9);
        },
        60,
        A,
        1.8,
        back,
      );
      if (back(p)) return;

      var j = [p[0] * (5 * q - 1), p[1] * (5 * q - 3), p[2] * (5 * q - 1)],
        k = 0.42 / FAR,
        m = 0.62;
      arrow(g, see, p, [p[0] * (m - 1), p[1] * (m - 1), p[2] * (m - 1)], INK);
      arrow(g, see, [p[0] * m, p[1] * m, p[2] * m], [j[0] * k, j[1] * k, j[2] * k], B);
      draw(g, see, rotate(rotate(model, 1, 0.5 + t * 0.1), 2, 0.2, p), INK, 0.7);
    };
  }

  function bubble(canvas) {
    var g = canvas.getContext("2d"),
      one = small(satellite(), 0.42),
      R = 2.35,
      UP = 0.22,
      SPAN = 9;
    var ways = [
      { at: [0.2, 0.9, 0.9], to: [0.93, 0.25, -0.27], wait: 0 },
      { at: [-0.5, -1.15, 0.5], to: [-0.75, 0.6, 0.28], wait: 3.1 },
      { at: [0.5, 2.0, -1.9], to: [0.95, -0.2, 0.24], wait: 5.2 },
      { at: [1.1, -0.35, -0.9], to: [-0.5, -0.84, 0.2], wait: 7 },
    ];
    return function (t) {
      var s = fit(canvas, g);
      if (!s) return;
      var see = camera(s.w, s.h, Math.min(s.w, s.h) / 6.4, UP),
        c = see([0, 0, 0]),
        edge = ((R * Math.min(s.w, s.h)) / 6.4) * 1.015,
        i,
        k;
      var glow = g.createRadialGradient(c[0], c[1], edge * 0.55, c[0], c[1], edge);
      glow.addColorStop(0, "transparent");
      glow.addColorStop(1, LINE);
      g.globalAlpha = 0.3;
      g.fillStyle = glow;
      g.beginPath();
      g.arc(c[0], c[1], edge, 0, TAU);
      g.fill();
      for (i = 0; i < 9; i++) {
        g.globalAlpha = 0.5;
        curve(
          g,
          see,
          (function (l) {
            return function (u) {
              var b = u * TAU;
              return [
                R * Math.cos(b) * Math.sin(l),
                R * Math.sin(b),
                R * Math.cos(b) * Math.cos(l),
              ];
            };
          })((i / 9) * Math.PI + t * 0.05),
          72,
          LINE,
          0.8,
        );
      }
      for (i = -3; i <= 3; i++) {
        g.globalAlpha = 0.5;
        curve(
          g,
          see,
          (function (l) {
            return function (u) {
              return [
                R * Math.cos(l) * Math.sin(u * TAU),
                R * Math.sin(l),
                R * Math.cos(l) * Math.cos(u * TAU),
              ];
            };
          })(((i / 4) * Math.PI) / 2),
          72,
          LINE,
          0.8,
        );
      }
      g.globalAlpha = 1;
      draw(g, see, rotate(rotate(one, 1, 0.5 + Math.sin(t * 0.3) * 0.35), 2, 0.2), INK, 0.8);
      ways.forEach(function (w) {
        var u = (((t + w.wait) % SPAN) / SPAN) * 2 - 1,
          far = u * 3.7,
          fade = Math.min(1, (1 - Math.abs(u)) * 2.6);
        function at(d) {
          return [w.at[0] + w.to[0] * d, w.at[1] + w.to[1] * d, w.at[2] + w.to[2] * d];
        }
        var p = at(far),
          q = see(p),
          inside = Math.hypot(p[0], p[1], p[2]) < R;
        for (k = 0; k < 24; k++) {
          g.globalAlpha = fade * (1 - k / 24) * 0.8;
          curve(
            g,
            see,
            function (v) {
              return at(far - (k + v) * 0.11);
            },
            1,
            B,
            1.5,
          );
        }
        g.globalAlpha = fade;
        if (inside) {
          g.strokeStyle = INK;
          g.lineWidth = 1.1;
          g.setLineDash([4, 5]);
          g.beginPath();
          g.moveTo(c[0], c[1]);
          g.lineTo(q[0], q[1]);
          g.stroke();
          g.setLineDash([]);
          g.lineWidth = 1.3;
          g.beginPath();
          g.arc(q[0], q[1], 9, 0, TAU);
          g.stroke();
        }
        dot(g, q, 4, B);
        g.globalAlpha = 1;
      });
      g.fillStyle = colour("--soft");
      g.font = "400 16px Figtree, sans-serif";
      g.textAlign = "center";
      g.fillText("50 km", c[0], Math.min(s.h - 6, c[1] + edge + 26));
    };
  }

  function orbit(canvas) {
    var g = canvas.getContext("2d"),
      R = 1.5,
      FAR = 2.45,
      UP = 0.36,
      D = Math.PI / 180,
      I = 98.2083 * D,
      NODE = 64.8462 * D,
      E = 0.0001195,
      W = 103.0026 * D,
      M = 257.1306 * D,
      FRONT = 0.55;
    function place(lon, lat, r) {
      return [
        r * Math.cos(lat) * Math.sin(lon),
        r * Math.sin(lat),
        r * Math.cos(lat) * Math.cos(lon),
      ];
    }
    function along(f) {
      var r = (FAR * (1 - E * E)) / (1 + E * Math.cos(f - W)),
        x = Math.cos(f),
        y = Math.sin(f) * Math.cos(I),
        z = Math.sin(f) * Math.sin(I);
      return function (turn) {
        var l = Math.atan2(y, x) + NODE + turn;
        return [r * Math.hypot(x, y) * Math.sin(l), r * z, r * Math.hypot(x, y) * Math.cos(l)];
      };
    }
    function chosen() {
      var b = document.querySelector(".tle-lines .on");
      return b ? +b.dataset.f : 6;
    }
    var paint = function (t) {
      var s = fit(canvas, g);
      if (!s) return;
      var see = camera(s.w, s.h, Math.min(s.w / 6.6, s.h / 5.9), UP),
        turn = FRONT - NODE + Math.sin(t * 0.25) * 0.22,
        n = chosen(),
        GOLD = colour("--threshold");
      function back(p) {
        return hidden(p, R, 1, UP);
      }
      function path(from, to, tint, width) {
        curve(
          g,
          see,
          function (u) {
            return along(from + (to - from) * u)(turn);
          },
          140,
          tint,
          width,
          back,
        );
      }
      var f = W + M + (n === 11 ? t * 0.5 : 0),
        sat = along(f)(turn),
        node = along(0)(turn),
        low = along(W)(turn);
      globe(g, see, R, 1, turn, UP);
      g.setLineDash([3, 5]);
      curve(
        g,
        see,
        function (u) {
          return place(u * TAU, 0, FAR);
        },
        120,
        LINE,
        1.2,
        back,
      );
      g.setLineDash([]);
      path(0, TAU, n === 8 ? GOLD : A, n === 8 ? 2.4 : 1.6);
      if (n === 6) {
        curve(
          g,
          see,
          function (u) {
            var a = u * I,
              e = turn + NODE;
            return [
              FAR * (Math.cos(0.62) * Math.sin(e) + Math.sin(0.62) * Math.cos(a) * Math.cos(e)),
              FAR * Math.sin(0.62) * Math.sin(a),
              FAR * (Math.cos(0.62) * Math.cos(e) - Math.sin(0.62) * Math.cos(a) * Math.sin(e)),
            ];
          },
          60,
          GOLD,
          2.4,
          back,
        );
        path(0, 0.62, GOLD, 2.4);
        curve(
          g,
          see,
          function (u) {
            return place(turn + NODE + u * 0.62, 0, FAR);
          },
          30,
          GOLD,
          2.4,
          back,
        );
      }
      if (n === 7) {
        curve(
          g,
          see,
          function (u) {
            return place(turn + NODE * u, 0, FAR);
          },
          60,
          GOLD,
          2.4,
          back,
        );
        dot(g, see(place(turn, 0, FAR)), 2.5, GOLD);
        if (!back(node)) dot(g, see(node), 5, GOLD);
      }
      if (n === 9) {
        path(0, W, GOLD, 2.4);
        if (!back(low)) dot(g, see(low), 5, GOLD);
      }
      if (n === 10) {
        path(W, W + M, GOLD, 2.4);
        if (!back(low)) dot(g, see(low), 2.5, GOLD);
      }
      if (n === 11) path(f - 1.3, f, GOLD, 2.4);
      if (!back(sat)) {
        if (n === 5) {
          var before = along(f - 0.42)(turn);
          arrow(g, see, sat, [before[0] - sat[0], before[1] - sat[1], before[2] - sat[2]], GOLD);
        }
        dot(g, see(sat), 5, INK);
        if (n < 5) {
          var q = see(sat);
          g.strokeStyle = GOLD;
          g.lineWidth = 2;
          g.beginPath();
          g.arc(q[0], q[1], 11, 0, TAU);
          g.stroke();
        }
      }
    };
    document.querySelectorAll(".tle-lines [data-f]").forEach(function (b) {
      ["click", "focus", "pointerenter"].forEach(function (e) {
        b.addEventListener(e, function () {
          if (still)
            requestAnimationFrame(function () {
              paint(3.4);
            });
        });
      });
    });
    return paint;
  }

  var DRAWINGS = { pass: pass, lookout: lookout, gravity: gravity, bubble: bubble, orbit: orbit };

  document.querySelectorAll("canvas[data-wire]").forEach(function (canvas) {
    var draw = DRAWINGS[canvas.getAttribute("data-wire")](canvas),
      pen = canvas.getContext("2d"),
      time = 3.4,
      on = false,
      last = 0;
    function paint(at) {
      draw(at);
      window.NMGlow.bloom(pen, 1);
    }
    function tick(now) {
      if (!on) return;
      time += Math.min(0.1, (now - last) / 1000);
      last = now;
      paint(time);
      requestAnimationFrame(tick);
    }
    new ResizeObserver(function () {
      paint(time);
    }).observe(canvas);
    if (!still)
      new IntersectionObserver(function (e) {
        var v = e[e.length - 1].isIntersecting;
        if (v && !on) {
          on = true;
          last = performance.now();
          requestAnimationFrame(tick);
        } else if (!v) on = false;
      }).observe(canvas);
  });
})();
