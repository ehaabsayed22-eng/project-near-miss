(function () {
  "use strict";
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const RAD = Math.PI / 180,
    R = 6378137;
  const coast = window.NM_COAST.map((f) => {
    const a = new Float32Array((f.length / 2) * 3);
    for (let i = 0; i < f.length / 2; i++) {
      const lo = f[2 * i] * RAD,
        la = f[2 * i + 1] * RAD;
      a[3 * i] = Math.cos(la) * Math.cos(lo);
      a[3 * i + 1] = Math.cos(la) * Math.sin(lo);
      a[3 * i + 2] = Math.sin(la);
    }
    return a;
  });

  function Globe(canvas, opts) {
    this.c = canvas;
    this.g = canvas.getContext("2d");
    this.az = (opts.az || 0) * RAD;
    this.el = (opts.el === undefined ? 22 : opts.el) * RAD;
    this.range = opts.range || 9e6;
    this.scene = { spin: 0 };
    this.col = {
      ink: css("--emulsion"),
      muted: css("--muted"),
      line: css("--line"),
      strong: css("--line-strong"),
      a: css("--object-a"),
      b: css("--object-b"),
      plate: css("--plate"),
      deep: css("--plate-deep"),
      th: css("--threshold"),
    };
    canvas.tabIndex = 0;
    canvas.style.touchAction = "pan-y";
    canvas.style.cursor = "grab";
    let last = null;
    canvas.addEventListener("pointerdown", (e) => {
      last = [e.clientX, e.clientY];
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!last) return;
      this.turn(-(e.clientX - last[0]) * 0.4, (e.clientY - last[1]) * 0.4);
      last = [e.clientX, e.clientY];
    });
    ["pointerup", "pointercancel"].forEach((n) =>
      canvas.addEventListener(n, () => {
        last = null;
      }),
    );
    canvas.addEventListener("keydown", (e) => {
      const k = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[
        e.key
      ];
      if (k) {
        e.preventDefault();
        this.turn(k[0], k[1]);
      }
    });
    new ResizeObserver(() => this.draw()).observe(canvas);
    document.fonts.ready.then(() => this.draw());
    window.NMEarth.ready(() => this.draw());
  }
  Globe.prototype.turn = function (a, e) {
    this.az += a * RAD;
    this.el = Math.max(-1.5, Math.min(1.5, this.el + e * RAD));
    this.draw();
  };
  Globe.prototype.set = function (scene) {
    this.scene = scene;
    this.draw();
  };

  Globe.prototype.project = function (x, y, z) {
    const ca = this.ca,
      sa = this.sa,
      ce = this.ce,
      se = this.se,
      h = ca * x + sa * y;
    const X = -sa * x + ca * y,
      Y = ce * z - se * h,
      D = ce * h + se * z;
    return [this.cx + X * this.k, this.cy - Y * this.k, D, D < 0 && X * X + Y * Y < R * R];
  };
  Globe.prototype.draw = function () {
    const c = this.c,
      g = this.g,
      w = c.clientWidth,
      h = c.clientHeight;
    if (!w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    this.cx = w / 2;
    this.cy = h / 2;
    this.k = Math.min(w, h) / 2 / this.range;
    this.ca = Math.cos(this.az);
    this.sa = Math.sin(this.az);
    this.ce = Math.cos(this.el);
    this.se = Math.sin(this.el);
    const s = this.scene,
      col = this.col,
      rad = R * this.k;
    if (s.center) {
      const p = this.project(s.center[0], s.center[1], s.center[2]);
      this.cx += w / 2 - p[0];
      this.cy += h / 2 - p[1];
    }
    (s.tracks || []).forEach((t) => this.track(t, true));
    window.NMEarth.draw(
      g,
      this.cx,
      this.cy,
      rad,
      {
        right: [-this.sa, this.ca, 0],
        up: [-this.se * this.ca, -this.se * this.sa, this.ce],
        eye: [this.ce * this.ca, this.ce * this.sa, this.se],
      },
      s.spin || 0,
    );
    this.land(s.spin || 0);
    (s.tracks || []).forEach((t) => this.track(t, false));
    (s.lines || []).forEach((l) => {
      const p = this.project(l.from[0], l.from[1], l.from[2]),
        q = this.project(l.to[0], l.to[1], l.to[2]);
      g.beginPath();
      g.moveTo(p[0], p[1]);
      g.lineTo(q[0], q[1]);
      g.strokeStyle = l.color || col.ink;
      g.lineWidth = l.width || 1.25;
      g.stroke();
      if (l.arrow) {
        const a = Math.atan2(q[1] - p[1], q[0] - p[0]),
          n = 9;
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 12) {
          g.beginPath();
          g.moveTo(q[0], q[1]);
          g.lineTo(q[0] - n * Math.cos(a - 0.4), q[1] - n * Math.sin(a - 0.4));
          g.lineTo(q[0] - n * Math.cos(a + 0.4), q[1] - n * Math.sin(a + 0.4));
          g.fillStyle = l.color || col.ink;
          g.fill();
        }
      }
      if (l.label) this.text(l.label, q[0] + 9, q[1] - 7, "italic 19px 'STIX Two', serif", col.ink);
    });
    (s.points || []).forEach((p) => {
      const q = this.project(p.at[0], p.at[1], p.at[2]);
      g.globalAlpha = q[3] ? 0.25 : 1;
      const r = p.size || 5.5;
      g.beginPath();
      if (p.shape === "diamond") {
        g.moveTo(q[0], q[1] - r * 1.25);
        g.lineTo(q[0] + r * 1.25, q[1]);
        g.lineTo(q[0], q[1] + r * 1.25);
        g.lineTo(q[0] - r * 1.25, q[1]);
        g.closePath();
      } else g.arc(q[0], q[1], r, 0, 7);
      g.fillStyle = p.hollow ? col.plate : p.color;
      g.fill();
      g.lineWidth = p.hollow ? 1.75 : 1.5;
      g.strokeStyle = p.hollow ? p.color : col.plate;
      g.stroke();
      if (p.label)
        this.text(
          p.label,
          q[0] + r + 6,
          q[1] + (p.dy === undefined ? 4 : p.dy),
          "13px Figtree, Helvetica Neue, Helvetica, Arial, sans-serif",
          col.ink,
        );
      g.globalAlpha = 1;
    });
  };
  Globe.prototype.text = function (t, x, y, font, color) {
    const g = this.g;
    g.font = font;
    const w = g.measureText(t).width;
    if (x + w > this.c.clientWidth - 4) x -= w + 24;
    g.lineWidth = 4;
    g.lineJoin = "round";
    g.strokeStyle = this.col.plate;
    g.strokeText(t, x, y);
    g.fillStyle = color;
    g.fillText(t, x, y);
  };
  Globe.prototype.land = function (spin) {
    const g = this.g,
      cs = Math.cos(spin),
      sn = Math.sin(spin);
    g.beginPath();
    for (const a of coast) {
      let pen = false;
      for (let i = 0; i < a.length; i += 3) {
        const x = (a[i] * cs - a[i + 1] * sn) * R,
          y = (a[i] * sn + a[i + 1] * cs) * R,
          p = this.project(x, y, a[i + 2] * R);
        if (p[2] < 0) {
          pen = false;
          continue;
        }
        if (pen) g.lineTo(p[0], p[1]);
        else g.moveTo(p[0], p[1]);
        pen = true;
      }
    }
    g.lineWidth = 0.7;
    g.strokeStyle = this.col.muted;
    g.globalAlpha = 0.45;
    g.stroke();
    g.globalAlpha = 1;
  };

  Globe.prototype.track = function (t, back) {
    const g = this.g,
      P = t.pts;
    g.beginPath();
    let pen = false;
    for (let i = 0; i + 2 < P.length; i += 3) {
      const p = this.project(P[i], P[i + 1], P[i + 2]);
      if (p[2] < 0 !== back || p[3]) {
        pen = false;
        if (p[3] || back) continue;
        if (p[2] < 0) continue;
      }
      if (pen) g.lineTo(p[0], p[1]);
      else g.moveTo(p[0], p[1]);
      pen = true;
    }
    g.setLineDash(t.dash || []);
    g.globalAlpha = back ? 0.4 : 1;
    g.lineWidth = t.width || 1.5;
    g.strokeStyle = t.color;
    g.stroke();
    g.globalAlpha = 1;
    g.setLineDash([]);
  };
  window.Globe = Globe;
})();
