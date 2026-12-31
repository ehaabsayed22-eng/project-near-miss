(function () {
  "use strict";
  var DEG = 180 / Math.PI,
    W = 1440,
    H = 720,
    mask = null,
    cache = {},
    waiting = [],
    relief = null,
    nature = null,
    since = 0;

  function landMap(w) {
    var c = document.createElement("canvas"),
      g = c.getContext("2d", { willReadFrequently: true }),
      k = w / 360;
    c.width = w;
    c.height = w / 2;
    function fill(line) {
      var lon = [line[0]],
        i,
        n = line.length / 2;
      for (i = 1; i < n; i++)
        lon.push(lon[i - 1] + ((line[2 * i] - line[2 * i - 2] + 540) % 360) - 180);
      [-360, 0, 360].forEach(function (shift) {
        g.beginPath();
        for (i = 0; i < n; i++) g.lineTo((lon[i] + shift + 180) * k, (90 - line[2 * i + 1]) * k);
        if (Math.abs(lon[n - 1] - lon[0]) > 300) {
          g.lineTo((lon[n - 1] + shift + 180) * k, w / 2);
          g.lineTo((lon[0] + shift + 180) * k, w / 2);
        }
        g.closePath();
        g.fill();
      });
    }
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, w / 2);
    g.fillStyle = "#fff";
    (window.NM_COAST || []).forEach(fill);
    g.fillStyle = "#000";
    (window.NM_SEAS || []).forEach(fill);
    return c;
  }

  var VERTEX = "#version 300 es\nin vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }";
  var FRAGMENT =
    "#version 300 es\n" +
    [
      "precision highp float;",
      "uniform sampler2D land, height, nature; uniform vec2 centre; uniform float radius, spin, front, hills, natural;",
      "uniform vec3 right, up, eye; out vec4 colour;",
      "const float PI = 3.14159265;",
      "void main() {",
      "  vec2 q = (gl_FragCoord.xy - centre) / radius; float d = length(q);",
      "  float edge = clamp((1. - d) * radius + .5, 0., 1.);",
      "  vec2 s = d > .9995 ? q * .9995 / d : q; float z = sqrt(1. - dot(s, s));",
      "  vec3 n = s.x * right + s.y * up + z * eye;",
      "  float lon = (atan(n.y, n.x) - spin) / (2. * PI) + .5, a = fract(lon), b = fract(lon + .5) - .5;",
      "  vec2 at = vec2(fwidth(a) <= fwidth(b) + 1e-6 ? a : b, .5 - asin(clamp(n.z, -1., 1.)) / PI);",
      "  float grow = max(1., radius * 2. * PI / float(textureSize(land, 0).x));",
      "  float l = clamp((texture(land, at).r - .5) * grow * 1.15 + .5, 0., 1.);",

      "  vec2 t = 1.2 / vec2(textureSize(height, 0)); float c = max(.15, sqrt(1. - n.z * n.z));",
      "  float he = texture(height, at + vec2(t.x, 0.)).r - texture(height, at - vec2(t.x, 0.)).r;",
      "  float hn = texture(height, at - vec2(0., t.y)).r - texture(height, at + vec2(0., t.y)).r;",
      "  vec3 east = vec3(-n.y, n.x, 0.) / max(1e-4, length(n.xy)), north = cross(n, east);",
      "  vec3 m = normalize(n - hills * l * (he / c * east + hn * north));",
      "  vec3 v = mix(vec3(-.622, .501, .602), vec3(-.38, .38, .843), front), sun = v.x * right + v.y * up + v.z * eye;",
      "  float lit = max(0., dot(n, sun)), slope = dot(m, sun) - dot(n, sun);",
      "  float light = mix(.17, .38, front) + mix(1.02, .7, front) * pow(lit, 1.05);",
      "  float tone = mix(20., 112. + 30. * texture(height, at).r * hills, l) * light * (1. + clamp(slope * 1.15, -.4, .55));",
      "  float glint = pow(max(0., dot(reflect(-sun, n), eye)), 14.) * (1. - l) * 14.;",
      "  float rim = pow(1. - z, 3.) * (.25 + lit) * 70.;",
      "  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;",
      "  vec3 shade = vec3(tone + glint + rim);",
      "  if (natural > 0.) {",
      "    vec3 map = texture(nature, at).rgb, real = pow(map, vec3(2.2));",
      "    real = mix(vec3(dot(real, vec3(.3, .59, .11))), real, .95);",
      "    vec3 ground = pow(max(real, 0.), vec3(1. / 1.9)) * 128. * (1. + clamp(slope * 1.15, -.4, .55));",
      "    vec3 sea = vec3(9., 19., 34.) + 14. * (pow(map, vec3(1.5)) - .4);",
      "    shade = mix(shade, mix(sea, ground, l) * light + vec3(.7, .85, 1.) * glint + vec3(.65, .8, 1.05) * rim, natural);",
      "  }",
      "  colour = vec4((shade + grain) / 255. * edge, edge);",
      "}",
    ].join("\n");
  var chip;
  function start() {
    var c = document.createElement("canvas"),
      gl = c.getContext("webgl2", {
        antialias: false,
        depth: false,
        failIfMajorPerformanceCaveat: true,
      });
    if (!gl) return null;
    var program = gl.createProgram(),
      at = {};
    [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ].forEach(function (part) {
      var s = gl.createShader(part[0]);
      gl.shaderSource(s, part[1]);
      gl.compileShader(s);
      gl.attachShader(program, s);
    });
    gl.bindAttribLocation(program, 0, "p");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    [
      "land",
      "height",
      "centre",
      "radius",
      "spin",
      "front",
      "hills",
      "nature",
      "natural",
      "right",
      "up",
      "eye",
    ].forEach(function (n) {
      at[n] = gl.getUniformLocation(program, n);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var smooth = gl.getExtension("EXT_texture_filter_anisotropic");
    function texture(unit, picture, colors) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      if (colors) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, picture);
      else if (picture) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, picture);
      else
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.R8,
          1,
          1,
          0,
          gl.RED,
          gl.UNSIGNED_BYTE,
          new Uint8Array(1),
        );
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (smooth) gl.texParameteri(gl.TEXTURE_2D, smooth.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    texture(0, landMap(4096));
    texture(1, relief);
    texture(2, nature, !!nature);
    gl.uniform1i(at.land, 0);
    gl.uniform1i(at.height, 1);
    gl.uniform1i(at.nature, 2);
    gl.uniform1f(at.hills, relief ? 1 : 0);
    c.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      if (chip && chip.gl === gl) chip = null;
    });
    c.addEventListener("webglcontextrestored", function () {
      chip = undefined;
    });
    return {
      gl: gl,
      canvas: c,
      at: at,
      hills: function () {
        texture(1, relief);
        gl.uniform1f(at.hills, 1);
      },
      colors: function () {
        texture(2, nature, true);
      },
    };
  }
  function sharp(g, cx, cy, radius, view, spin, front, natural) {
    if (chip === undefined) chip = start();
    if (!chip || chip.gl.isContextLost()) return false;
    var gl = chip.gl,
      at = chip.at,
      c = chip.canvas,
      m = g.getTransform(),
      r = radius * m.a,
      x = cx * m.a + m.e,
      y = cy * m.d + m.f;
    var size = Math.ceil(2 * r) + 4,
      left = Math.floor(x - r) - 1,
      top = Math.floor(y - r) - 1;
    if (size > 4096) return false;
    if (c.height < size) c.width = c.height = size;
    gl.viewport(0, 0, c.width, c.height);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, c.height - size, size, size);
    gl.uniform2f(at.centre, x - left, c.height - (y - top));
    gl.uniform1f(at.radius, r);
    gl.uniform1f(at.spin, spin % (2 * Math.PI));
    gl.uniform1f(at.front, front ? 1 : 0);
    gl.uniform1f(at.natural, natural);
    gl.uniform3fv(at.right, view.right);
    gl.uniform3fv(at.up, view.up);
    gl.uniform3fv(at.eye, view.eye);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(c, 0, 0, size, size, left, top, size, size);
    g.restore();
    return true;
  }
  if (window.NM_RELIEF) {
    var img = new Image();
    img.onload = function () {
      relief = img;
      if (chip) chip.hills();
      waiting.forEach(function (redraw) {
        redraw();
      });
      waiting = [];
    };
    img.src = window.NM_RELIEF;
  }

  function land(lon, lat) {
    var x = (((lon % 360) + 540) % 360) * 4 - 0.5,
      y = (90 - lat) * 4 - 0.5,
      x0 = Math.floor(x),
      y0 = Math.floor(y),
      fx = x - x0,
      fy = y - y0;
    var a = (x0 + W) % W,
      b = (x0 + 1) % W,
      r = Math.max(0, y0) * W,
      s = Math.min(H - 1, y0 + 1) * W;
    return (
      ((mask[r + a] * (1 - fx) + mask[r + b] * fx) * (1 - fy) +
        (mask[s + a] * (1 - fx) + mask[s + b] * fx) * fy) /
      255
    );
  }
  function picture(size, view, spin, front) {
    if (!mask) {
      var d = landMap(W).getContext("2d").getImageData(0, 0, W, H).data;
      mask = new Uint8Array(W * H);
      for (var i = 0; i < mask.length; i++) mask[i] = d[4 * i];
    }
    var slot = (cache[size] = cache[size] || document.createElement("canvas"));
    var key = [view.right, view.up, view.eye, spin, front].join();
    if (slot.key === key) return slot;
    slot.key = key;
    if (slot.width !== size || slot.height !== size) slot.width = slot.height = size;
    var g = slot.getContext("2d"),
      img = (slot.img = slot.img || g.createImageData(size, size)),
      px = img.data;
    var R = size / 2,
      r = R - 1,
      a = view.right,
      b = view.up,
      e = view.eye,
      turn = spin * DEG;
    var sun = front ? [-0.38, 0.38, 0.843] : [-0.622, 0.501, 0.602],
      base = front ? 0.42 : 0.24,
      gain = front ? 0.62 : 0.86;
    for (var y = 0; y < size; y++)
      for (var x = 0; x < size; x++) {
        var k = 4 * (y * size + x),
          u = (x + 0.5 - R) / r,
          v = (R - y - 0.5) / r,
          q = u * u + v * v,
          edge = Math.min(1, (1 - Math.sqrt(q)) * r + 0.5);
        if (edge <= 0) {
          px[k + 3] = 0;
          continue;
        }
        var z = Math.sqrt(Math.max(0, 1 - q));
        var wx = u * a[0] + v * b[0] + z * e[0],
          wy = u * a[1] + v * b[1] + z * e[1],
          wz = u * a[2] + v * b[2] + z * e[2];
        var l = land(
          Math.atan2(wy, wx) * DEG - turn,
          Math.asin(Math.max(-1, Math.min(1, wz))) * DEG,
        );
        var lit = Math.max(0, u * sun[0] + v * sun[1] + z * sun[2]),
          light = base + gain * Math.pow(lit, 0.8),
          rim = (1 - z) * (1 - z) * (1 - z) * (0.25 + lit) * 60;
        px[k] = px[k + 1] = px[k + 2] = (24 + 86 * l) * light + rim;
        px[k + 3] = 255 * edge;
      }
    g.putImageData(img, 0, 0);
    return slot;
  }
  window.NMEarth = {
    draw: function (g, cx, cy, radius, view, spin, options) {
      var o = options || {};
      if (window.NMGlow) window.NMGlow.halo(g, cx, cy, radius);
      if (
        sharp(
          g,
          cx,
          cy,
          radius,
          view,
          spin,
          o.light !== "side",
          o.color && nature ? Math.min(1, (performance.now() - since) / 800) : 0,
        )
      )
        return;
      var pic = picture(Math.max(40, Math.round(o.size || 380)), view, spin, o.light !== "side");
      var s = (radius * pic.width) / (pic.width / 2 - 1);
      g.drawImage(pic, cx - s / 2, cy - s / 2, s, s);
    },
    ready: function (redraw) {
      if (window.NM_RELIEF && !relief) waiting.push(redraw);
    },
    colors: function () {
      var img = new Image();
      img.onload = function () {
        nature = img;
        if (chip) chip.colors();
        var at_once =
          performance.now() < 800 || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        since = at_once ? -1e4 : performance.now();
        window.dispatchEvent(new Event("earthcolors"));
      };
      img.src = window.NM_COLORS;
    },
  };
  if (window.NM_COLORS) window.NMEarth.colors();
})();
