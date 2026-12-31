(function () {
  "use strict";
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)"),
    born = performance.now(),
    small = [];
  function level() {
    var t = performance.now();
    return calm.matches ? 1 : 1 + 0.14 * Math.sin(t / 1300) + 0.7 * Math.exp((born - t) / 700);
  }
  function halo(g, cx, cy, radius) {
    var m = g.getTransform(),
      w = g.canvas.width / m.a,
      h = g.canvas.height / m.d,
      room = Math.min(cx, w - cx, cy, h - cy),
      out = radius * 1.3;
    if (room > radius) out = Math.min(out, room);
    if (out < radius * 1.03) return;
    var light = level(),
      soft = g.createRadialGradient(cx, cy, radius * 0.96, cx, cy, out);
    [
      [0, 0.34],
      [0.12, 0.2],
      [0.35, 0.085],
      [0.65, 0.025],
      [1, 0],
    ].forEach(function (s) {
      soft.addColorStop(s[0], "rgb(214 226 255 / " + (s[1] * light).toFixed(3) + ")");
    });
    g.save();
    g.globalAlpha = 1;
    g.fillStyle = soft;
    g.beginPath();
    g.arc(cx, cy, out, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function bloom(g, strength) {
    var from = g.canvas,
      w = from.width,
      h = from.height,
      light = level() * (strength || 1),
      n;
    if (w < 80 || h < 80) return;
    for (n = 0; n < 4; n++) {
      var c = (small[n] = small[n] || document.createElement("canvas")),
        s = c.getContext("2d");
      w = Math.ceil(w / 2);
      h = Math.ceil(h / 2);
      if (c.width < w || c.height < h) {
        c.width = Math.max(c.width, w);
        c.height = Math.max(c.height, h);
      }
      s.globalCompositeOperation = "copy";
      s.drawImage(from, 0, 0, n ? w * 2 : from.width, n ? h * 2 : from.height, 0, 0, w, h);
      c.used = [w, h];
      from = c;
    }
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "lighter";
    g.imageSmoothingEnabled = true;
    [
      [2, 0.34],
      [3, 0.5],
    ].forEach(function (e) {
      var c = small[e[0]];
      g.globalAlpha = Math.min(1, e[1] * light);
      g.drawImage(c, 0, 0, c.used[0], c.used[1], 0, 0, g.canvas.width, g.canvas.height);
    });
    g.restore();
  }
  window.NMGlow = { halo: halo, bloom: bloom };
})();
