(function () {
  "use strict";
  const KM = 6378.137,
    FLAT = 1 / 298.257223563,
    STRETCH = 1 / (1 - FLAT),
    RAD = Math.PI / 180,
    DAY = 86400000;
  const $ = (id) => document.getElementById(id),
    canvas = $("globe");
  const NICKNAMES = {
    25544: "iss international space station",
    20580: "hubble space telescope",
    48274: "tiangong chinese space station",
  };
  const TYPES = [
    "Starlink",
    "Other internet satellites",
    "Navigation",
    "Other satellites",
    "Rocket bodies",
    "Debris and unidentified",
  ];
  const ORBITS = ["Low orbit", "Medium orbit", "Geostationary height and up", "Stretched orbit"];
  const ORBIT_COLORS = [0, 2, 1, 3];
  const FULL_NAMES = {
    25544: "International Space Station",
    20580: "Hubble Space Telescope",
    48274: "Chinese space station",
  };
  const KINDS = { R: "Rocket body", D: "Debris", U: "Unidentified object" };

  function fail(text) {
    $("problem").textContent = text;
    $("problem").hidden = false;
  }

  function typeOf(kind, name) {
    if (kind === "R") return 4;
    if (kind !== "A") return 5;
    if (/^STARLINK/.test(name)) return 0;
    if (/^(ONEWEB|KUIPER|AMAZON LEO|QIANFAN|HULIANWANG)/.test(name)) return 1;
    if (/^(NAVSTAR|GPS |BEIDOU|QZS|IRNSS|NVS)|[([](GALILEO|GLONASS)/.test(name)) return 2;
    return 3;
  }
  function orbitOf(n, e) {
    if (e > 0.25) return 3;
    const a = Math.pow(398600.4418 / Math.pow((n * 2 * Math.PI) / 86400, 2), 1 / 3);
    if (a * (1 + e) - KM < 2000) return 0;
    return a > 41464 ? 2 : 1;
  }
  let objects = [];

  function workerCode() {
    const box = {};
    self.NM_SGP4(box);
    const { json2satrec, sgp4 } = box.__sat,
      KM = 6378.137;
    let list = [];
    function place(s, ms) {
      const p = sgp4(s, (ms / 86400000 + 2440587.5 - s.jdsatepoch) * 1440);
      if (!p || !p.position || Math.hypot(p.position.x, p.position.y, p.position.z) < KM)
        return null;
      return p;
    }
    self.onmessage = (event) => {
      const ask = event.data;
      if (ask.what === "objects") {
        list = ask.lines.map((line) => {
          const f = line.split("|");
          return json2satrec({
            OBJECT_NAME: f[1],
            OBJECT_ID: f[2],
            NORAD_CAT_ID: f[3],
            EPOCH: f[4],
            MEAN_MOTION: f[5],
            ECCENTRICITY: f[6],
            INCLINATION: f[7],
            RA_OF_ASC_NODE: f[8],
            ARG_OF_PERICENTER: f[9],
            MEAN_ANOMALY: f[10],
            BSTAR: f[11],
            MEAN_MOTION_DOT: 0,
            MEAN_MOTION_DDOT: 0,
            EPHEMERIS_TYPE: 0,
            CLASSIFICATION_TYPE: "U",
            ELEMENT_SET_NO: 999,
            REV_AT_EPOCH: 0,
          });
        });
        self.postMessage({ what: "ready" });
      }
      if (ask.what === "places") {
        const out = new Float32Array(list.length * 6);
        for (let i = 0; i < list.length; i++) {
          const p = place(list[i], ask.time);
          if (!p) continue;
          const o = i * 6;
          out[o] = p.position.x / KM;
          out[o + 1] = p.position.y / KM;
          out[o + 2] = p.position.z / KM;
          out[o + 3] = p.velocity.x / KM;
          out[o + 4] = p.velocity.y / KM;
          out[o + 5] = p.velocity.z / KM;
        }
        self.postMessage({ what: "places", time: ask.time, run: ask.run, out }, [out.buffer]);
      }
      if (ask.what === "orbit") {
        const s = list[ask.object],
          period = ((2 * Math.PI) / s.no) * 60000,
          e = s.ecco,
          steps = 360,
          out = [];
        const start = s.mo + s.mdot * (ask.time / 86400000 + 2440587.5 - s.jdsatepoch) * 1440;
        let E0 = start % (2 * Math.PI);
        for (let k = 0; k < 12; k++)
          E0 -= (E0 - e * Math.sin(E0) - (start % (2 * Math.PI))) / (1 - e * Math.cos(E0));
        const M0 = E0 - e * Math.sin(E0);
        for (let k = 0; k <= steps; k++) {
          const E = E0 + (k / steps - 0.5) * 2 * Math.PI,
            p = place(s, ask.time + ((E - e * Math.sin(E) - M0) / (2 * Math.PI)) * period);
          if (p) out.push(p.position.x / KM, p.position.y / KM, p.position.z / KM);
          else if (k < steps / 2) out.length = 0;
          else break;
        }
        self.postMessage({
          what: "orbit",
          object: ask.object,
          time: ask.time,
          period,
          out: new Float32Array(out),
        });
      }
    };
  }

  function earthTurn(ms) {
    const t = (ms / DAY + 2440587.5 - 2451545) / 36525;
    const s =
      67310.54841 + (876600 * 3600 + 8640184.812866) * t + 0.093104 * t * t - 6.2e-6 * t * t * t;
    return (((s % 86400) / 240) * RAD + 2 * Math.PI) % (2 * Math.PI);
  }
  function sunAt(ms) {
    const d = ms / DAY + 2440587.5 - 2451545,
      g = (357.529 + 0.98560028 * d) * RAD;
    const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD,
      tilt = (23.439 - 3.6e-7 * d) * RAD;
    return [Math.cos(l), Math.cos(tilt) * Math.sin(l), Math.sin(tilt) * Math.sin(l)];
  }
  function ground(p, turn) {
    const e2 = FLAT * (2 - FLAT),
      r = Math.hypot(p[0], p[1]);
    let lat = Math.atan2(p[2], r),
      c = 1;
    for (let k = 0; k < 6; k++) {
      c = 1 / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
      lat = Math.atan2(p[2] + c * e2 * Math.sin(lat), r);
    }
    const lon = (((((Math.atan2(p[1], p[0]) - turn) / RAD) % 360) + 540) % 360) - 180;
    return { lat: lat / RAD, lon, height: (r * Math.cos(lat) + p[2] * Math.sin(lat) - 1 / c) * KM };
  }
  function onGround(lon, lat) {
    const e2 = FLAT * (2 - FLAT),
      f = lat * RAD,
      l = lon * RAD,
      c = 1 / Math.sqrt(1 - e2 * Math.sin(f) ** 2);
    return [
      c * Math.cos(f) * Math.cos(l),
      c * Math.cos(f) * Math.sin(l),
      c * (1 - e2) * Math.sin(f),
    ];
  }

  const HEAD = "#version 300 es\nprecision highp float;\n";
  const VIEW = `uniform vec3 eye, right, up, ahead; uniform vec2 zoom, shift;
    vec4 onScreen(vec3 p) { vec3 d = p - eye; float w = dot(d, ahead); return vec4(vec2(dot(d, right), dot(d, up)) * zoom + shift * w, 0., w); }`;

  const BEHIND = `bool behind(vec3 p) { vec3 k = vec3(1., 1., ${STRETCH}), a = eye * k, d = p * k - a; float t = -dot(a, d) / dot(d, d);
    return t < 1. && t > 0. && dot(a + t * d, a + t * d) < .9999; }`;
  const EARTH = [
    `in vec2 a; out vec2 at; void main() { at = a; gl_Position = vec4(a, 0., 1.); }`,
    `uniform vec3 eye, right, up, ahead, sun; uniform vec2 zoom, shift; uniform float turn, hills; uniform sampler2D land, height; in vec2 at; out vec4 color;
    const float PI = 3.14159265;
    void main() {
      vec3 k = vec3(1., 1., ${STRETCH}), o = eye * k; vec2 q = (at - shift) / zoom;
      vec3 d = normalize((ahead + q.x * right + q.y * up) * k); float b = dot(o, d), miss = sqrt(max(0., dot(o, o) - b * b)), px = fwidth(miss);
      float inside = clamp((1. - miss) / px + .5, 0., 1.);
      vec3 mid = o - b * d; if (miss > .9995) mid *= .9995 / miss;
      vec3 n = mid - sqrt(max(0., 1. - dot(mid, mid))) * d;            // the point on the stretched, round Earth
      vec3 surface = normalize(n * k), look = normalize(eye - n / k);
      float lon = (atan(n.y, n.x) - turn) / (2. * PI) + .5, u = fract(lon), v = fract(lon + .5) - .5;
      vec2 m = vec2(fwidth(u) <= fwidth(v) + 1e-6 ? u : v, .5 - atan(surface.z, length(surface.xy)) / PI);
      float grow = max(1., 1. / (fwidth(m.y) * float(textureSize(land, 0).y)));
      float l = clamp((texture(land, m).r - .5) * grow * 1.15 + .5, 0., 1.);
      vec2 s = 1.2 / vec2(textureSize(height, 0)); float c = max(.15, length(surface.xy));
      float he = texture(height, m + vec2(s.x, 0.)).r - texture(height, m - vec2(s.x, 0.)).r, hn = texture(height, m - vec2(0., s.y)).r - texture(height, m + vec2(0., s.y)).r;
      vec3 east = vec3(-surface.y, surface.x, 0.) / max(1e-4, length(surface.xy)), north = cross(surface, east);
      vec3 rough = normalize(surface - hills * l * (he / c * east + hn * north));
      float high = dot(surface, sun), day = smoothstep(-.17, .17, high), slope = dot(rough, normalize(sun + look)) - dot(surface, normalize(sun + look));
      float ground = mix(44., 80. + 26. * texture(height, m).r * hills, day) * (1. + clamp(slope * 1.3, -.35, .5) * (.35 + .65 * day)), sea = mix(9., 23., day);
      float facing = max(0., dot(surface, look));
      float tone = mix(sea, ground, l) * (.62 + .38 * facing) + pow(1. - facing, 4.) * (14. + 40. * day);
      float air = (1. - inside) * exp(-(miss - 1.) * 55.) * (.12 + .5 * day) * .5;
      float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5;
      color = vec4(vec3((tone + grain) / 255.) * inside + air * .8, max(inside, air));
    }`,
  ];
  const POINTS = [
    VIEW +
      BEHIND +
      `uniform float part, step, size; uniform vec4 colors[8]; uniform int chosen, over;
    layout(location = 0) in vec3 p0; layout(location = 1) in vec3 v0; layout(location = 2) in vec3 p1; layout(location = 3) in vec3 v1; layout(location = 4) in float group;
    out vec4 ink; out float wide, ring;
    void main() {
      float t = part, a = t * t; vec4 c = colors[int(group)]; bool mine = gl_VertexID == chosen, near = gl_VertexID == over;
      vec3 p = (1. - t) * (1. - t) * (1. + 2. * t) * p0 + t * (1. - t) * (1. - t) * step * v0 + a * (3. - 2. * t) * p1 + a * (t - 1.) * step * v1;
      if (dot(p0, p0) < .5 || dot(p1, p1) < .5 || (c.a == 0. && !mine) || behind(p)) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; return; }
      gl_Position = onScreen(p); ring = mine ? 1. : 0.;
      wide = mine ? size * 7.5 : near ? size * 2.4 : size * (group > 3.5 && group < 6. ? .8 : 1.);
      gl_PointSize = wide + 1.; ink = mine || near ? vec4(c.rgb, 1.) : c;
    }`,
    `in vec4 ink; in float wide, ring; out vec4 color;
    void main() {
      float d = length(gl_PointCoord - .5) * (wide + 1.), a = clamp(wide * .5 - d + .5, 0., 1.);
      if (ring > .5) { float dot0 = clamp(wide * .19 - d + .5, 0., 1.), line = clamp(wide * .06 - abs(d - wide * .42) + .5, 0., 1.); color = vec4(ink.rgb * dot0 * (1. - line) + vec3(line), max(dot0, line)); return; }
      color = vec4(ink.rgb, 1.) * a * ink.a;
    }`,
  ];
  const LINES = [
    VIEW +
      BEHIND +
      `uniform float turn, wide, fixedToEarth; uniform vec2 screen; layout(location = 0) in vec3 a; layout(location = 1) in vec3 b;
    out vec3 at; out float side, strength;
    void main() {
      float c = cos(turn), s = sin(turn); mat3 m = fixedToEarth > .5 ? mat3(c, s, 0., -s, c, 0., 0., 0., 1.) : mat3(1.);
      vec3 p = m * a, q = m * b; vec4 e = onScreen(p), f = onScreen(q); int i = gl_VertexID; bool end = i == 1 || i == 3 || i == 4; side = (i == 0 || i == 1 || i == 3) ? -1. : 1.;
      at = end ? q : p; strength = 1.;
      if (fixedToEarth > .5) { vec3 n = normalize(at * vec3(1., 1., ${STRETCH * STRETCH})); strength = smoothstep(.02, .3, dot(n, normalize(eye - at))); }
      if (e.w < .02 || f.w < .02 || strength <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
      vec2 dir = (f.xy / f.w - e.xy / e.w) * screen; float len = length(dir); dir = len < 1e-6 ? vec2(1., 0.) : dir / len; vec4 o = end ? f : e;
      gl_Position = vec4(o.xy + vec2(-dir.y, dir.x) * side * (wide + 1.) / screen * o.w, 0., o.w); side *= (wide + 1.) * .5;
    }`,
    `uniform vec3 eye; ` +
      BEHIND +
      `uniform vec4 ink; uniform float wide, hidden, fixedToEarth; in vec3 at; in float side, strength; out vec4 color;
    void main() {
      float a = clamp(wide * .5 - abs(side) + .5, 0., 1.) * strength * ink.a;
      if (fixedToEarth < .5 && behind(at)) a *= hidden;
      color = vec4(ink.rgb * a, a);
    }`,
  ];

  let gl;
  function program(parts) {
    const p = gl.createProgram(),
      at = {};
    [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((type, i) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, HEAD + parts[i]);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const n = gl.getActiveUniform(p, i).name.replace("[0]", "");
      at[n] = gl.getUniformLocation(p, n);
    }
    return { p, at };
  }
  function buffer(data) {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }

  function landMap(w) {
    const c = document.createElement("canvas"),
      g = c.getContext("2d"),
      k = w / 360;
    c.width = w;
    c.height = w / 2;
    const fill = (line) => {
      const lon = [line[0]],
        n = line.length / 2;
      for (let i = 1; i < n; i++)
        lon.push(lon[i - 1] + ((line[2 * i] - line[2 * i - 2] + 540) % 360) - 180);
      for (const move of [-360, 0, 360]) {
        g.beginPath();
        for (let i = 0; i < n; i++) g.lineTo((lon[i] + move + 180) * k, (90 - line[2 * i + 1]) * k);
        if (Math.abs(lon[n - 1] - lon[0]) > 300) {
          g.lineTo((lon[n - 1] + move + 180) * k, w / 2);
          g.lineTo((lon[0] + move + 180) * k, w / 2);
        }
        g.closePath();
        g.fill();
      }
    };
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, w / 2);
    g.fillStyle = "#fff";
    window.NM_COAST.forEach(fill);
    g.fillStyle = "#000";
    window.NM_SEAS.forEach(fill);
    return c;
  }
  function texture(unit, picture) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (picture) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, picture);
    else
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const smooth = gl.getExtension("EXT_texture_filter_anisotropic");
    if (smooth) gl.texParameteri(gl.TEXTURE_2D, smooth.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  function segments(lines) {
    let count = 0;
    lines.forEach((l) => {
      count += l.length / 2 - 1;
    });
    const out = new Float32Array(count * 6);
    let k = 0;
    lines.forEach((l) => {
      let a = onGround(l[0], l[1]);
      for (let i = 2; i < l.length; i += 2) {
        const b = onGround(l[i], l[i + 1]);
        out.set(a, k);
        out.set(b, k + 3);
        k += 6;
        a = b;
      }
    });
    return out;
  }
  function lineSet(data) {
    const v = gl.createVertexArray();
    gl.bindVertexArray(v);
    const b = buffer(data);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, 12 * i);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
    return { v, b, count: data.length / 6 };
  }

  let earth,
    points,
    lines,
    square,
    coast,
    borders,
    grid,
    orbitLine,
    spot,
    hills = 0;
  function startDrawing() {
    gl = canvas.getContext("webgl2", {
      antialias: false,
      depth: false,
      premultipliedAlpha: true,
      powerPreference: "high-performance",
    });
    if (!gl) return false;
    earth = program(EARTH);
    points = program(POINTS);
    lines = program(LINES);
    square = gl.createVertexArray();
    gl.bindVertexArray(square);
    buffer(new Float32Array([-1, -1, 3, -1, -1, 3]));
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(earth.p, 0, "a");
    gl.linkProgram(earth.p);
    for (const n of Object.keys(earth.at)) earth.at[n] = gl.getUniformLocation(earth.p, n);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    texture(0, landMap(Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE))));
    texture(1, null);
    if (window.NM_RELIEF) {
      const img = new Image();
      img.onload = () => {
        texture(1, img);
        hills = 1;
        dirty = true;
      };
      img.src = window.NM_RELIEF;
    }
    coast = lineSet(segments(window.NM_COAST.concat(window.NM_SEAS)));
    borders = lineSet(segments(window.NM_BORDERS));
    const net = [];
    for (let lon = -180; lon < 180; lon += 30) {
      const l = [];
      for (let lat = -90; lat <= 90; lat += 3) l.push(lon, lat);
      net.push(l);
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const l = [];
      for (let lon = -180; lon <= 180; lon += 3) l.push(lon, lat);
      net.push(l);
    }
    grid = lineSet(segments(net));
    orbitLine = lineSet(new Float32Array(0));
    spot = lineSet(new Float32Array(6));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }

  let clock = Date.now(),
    rate = 1,
    live = true,
    last = performance.now(),
    run = 0,
    slots = [],
    asked = null,
    worker,
    pointSet,
    groupBuffer;
  const stepFor = () => (rate >= 600 ? 180000 : rate >= 60 ? 60000 : 10000);
  function ask(time) {
    asked = time;
    worker.postMessage({ what: "places", time, run });
  }
  function restart() {
    run++;
    const s = stepFor(),
      t = Math.floor(clock / s) * s;
    pending = [];
    ask(t);
  }
  let pending = [];
  function receive(m) {
    if (m.run !== run) return;
    asked = null;
    m.buffer = null;
    const s = stepFor();
    if (pending) {
      pending.push(m);
      if (pending.length < 2) {
        ask(m.time + s);
        return;
      }
      slots.forEach((x) => gl.deleteBuffer(x.buffer));
      slots = pending;
      pending = null;
    } else slots.push(m);
    slots.forEach((x) => {
      if (!x.buffer) x.buffer = buffer(x.out);
    });
    connect();
    dirty = true;
  }
  let connected = null;
  function connect() {
    while (slots.length > 2 && clock >= slots[1].time) gl.deleteBuffer(slots.shift().buffer);
    const key = slots[0].time + "/" + slots[1].time + "/" + run;
    if (key === connected) return;
    connected = key;
    gl.bindVertexArray(pointSet);
    for (let i = 0; i < 2; i++) {
      gl.bindBuffer(gl.ARRAY_BUFFER, slots[i].buffer);
      for (let k = 0; k < 2; k++) {
        gl.enableVertexAttribArray(2 * i + k);
        gl.vertexAttribPointer(2 * i + k, 3, gl.FLOAT, false, 24, 12 * k);
      }
    }
    gl.bindVertexArray(null);
  }
  function tick(now) {
    const passed = Math.min(now - last, 500);
    last = now;
    if (slots.length < 2 || pending) {
      if (rate === 1 && live) clock = Date.now();
      return;
    }
    clock = rate === 1 && live ? Date.now() : clock + passed * rate;
    const end = slots[slots.length - 1].time;
    if (clock > end) {
      if (clock - end > 3 * stepFor()) {
        restart();
        return;
      }
      clock = end;
    }
    connect();
    if (asked === null && slots.length < 3) ask(end + stepFor());
  }

  function placeOf(i, out) {
    const A = slots[0],
      B = slots[1],
      h = (B.time - A.time) / 1000,
      t = Math.min(1, Math.max(0, (clock - A.time) / (B.time - A.time))),
      a = A.out,
      b = B.out,
      o = 6 * i;
    if ((a[o] === 0 && a[o + 1] === 0) || (b[o] === 0 && b[o + 1] === 0)) return false;
    const r = (1 - t) * (1 - t),
      w0 = r * (1 + 2 * t),
      w1 = t * r * h,
      w2 = t * t * (3 - 2 * t),
      w3 = t * t * (t - 1) * h;
    for (let k = 0; k < 3; k++)
      out[k] = w0 * a[o + k] + w1 * a[o + 3 + k] + w2 * b[o + k] + w3 * b[o + 3 + k];
    return true;
  }
  function speedOf(i) {
    const o = 6 * i,
      A = slots[0],
      B = slots[1],
      t = Math.min(1, Math.max(0, (clock - A.time) / (B.time - A.time))),
      at = (v) => Math.hypot(v[o + 3], v[o + 4], v[o + 5]) * KM;
    return at(A.out) * (1 - t) + at(B.out) * t;
  }

  let lon = 0,
    lat = 0.35,
    far = 4.1,
    W = 1,
    H = 1,
    top = 0,
    ratio = 1,
    dirty = true,
    fly = null,
    spin = [0, 0];
  const view = {
    eye: [0, 0, 0],
    right: [0, 0, 0],
    up: [0, 0, 0],
    ahead: [0, 0, 0],
    zoom: [1, 1],
    shift: [0, 0],
  };
  function aim() {
    const c = Math.cos(lat),
      s = Math.sin(lat),
      x = Math.cos(lon),
      y = Math.sin(lon);
    view.ahead = [-c * x, -c * y, -s];
    view.eye = [far * c * x, far * c * y, far * s];
    view.right = [-y, x, 0];
    view.up = [-s * x, -s * y, c];
    const phone = W < 768,
      f = Math.min(W, phone ? (H - top) * 0.75 : H - top - 70) * 1.5;
    view.focus = f;
    view.zoom = [(2 * f) / W, (2 * f) / H];
    view.shift = phone
      ? [0, (chosen >= 0 ? 0.2 : -0.06) - top / H]
      : [W > 960 && W < 1500 && chosen < 0 ? 0.12 : 0, (70 - top) / H];
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function project(p) {
    const e = view.eye,
      d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]],
      w = dot(d, view.ahead);
    if (w < 0.01) return null;
    const k = STRETCH,
      ax = e[0],
      ay = e[1],
      az = e[2] * k,
      dz = d[2] * k,
      dd = d[0] * d[0] + d[1] * d[1] + dz * dz,
      t = -(ax * d[0] + ay * d[1] + az * dz) / dd;
    if (t > 0 && t < 1) {
      const x = ax + t * d[0],
        y = ay + t * d[1],
        z = az + t * dz;
      if (x * x + y * y + z * z < 0.9999) return null;
    }
    return [
      (((dot(d, view.right) / w) * view.zoom[0] + view.shift[0] + 1) / 2) * W,
      ((1 - (dot(d, view.up) / w) * view.zoom[1] - view.shift[1]) / 2) * H,
    ];
  }

  let chosen = -1,
    over = -1,
    orbit = null,
    colors = new Float32Array(32),
    chosenColor = [1, 1, 1];
  const css = (name) => {
    const c = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  };
  function use(pr) {
    gl.useProgram(pr.p);
    const a = pr.at;
    for (const n of ["eye", "right", "up", "ahead"]) if (a[n]) gl.uniform3fv(a[n], view[n]);
    gl.uniform2fv(a.zoom, view.zoom);
    gl.uniform2fv(a.shift, view.shift);
    return a;
  }
  function drawLines(a, set, ink, wide, fixed, hidden) {
    if (!set.count) return;
    gl.uniform4fv(a.ink, ink);
    gl.uniform1f(a.wide, wide * ratio);
    gl.uniform1f(a.fixedToEarth, fixed ? 1 : 0);
    gl.uniform1f(a.hidden, hidden || 0);
    gl.bindVertexArray(set.v);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, set.count);
  }
  function draw() {
    aim();
    const turn = earthTurn(clock);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    let a = use(earth);
    gl.uniform1f(a.turn, turn);
    gl.uniform1f(a.hills, hills);
    gl.uniform3fv(a.sun, sunAt(clock));
    gl.uniform1i(a.land, 0);
    gl.uniform1i(a.height, 1);
    gl.bindVertexArray(square);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    a = use(lines);
    gl.uniform1f(a.turn, turn);
    gl.uniform2f(a.screen, canvas.width, canvas.height);
    const close = Math.min(1, 3 / far);
    drawLines(a, grid, [1, 1, 1, 0.055], 1, true);
    drawLines(a, borders, [1, 1, 1, 0.16 + 0.12 * close], 0.8, true);
    drawLines(a, coast, [1, 1, 1, 0.26 + 0.2 * close], 0.8, true);
    const p = [0, 0, 0],
      here = chosen >= 0 && slots.length > 1 && placeOf(chosen, p);
    if (here) {
      drawLines(a, orbitLine, [...chosenColor, 0.95], 1.6, false, 0.2);
      const g = ground(p, 0),
        low = onGround(g.lon, g.lat);
      gl.bindBuffer(gl.ARRAY_BUFFER, spot.b);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array([...p, ...low]));
      drawLines(a, spot, [1, 1, 1, 0.45], 1, false, 0);
    }
    if (slots.length > 1) {
      a = use(points);
      const A = slots[0],
        B = slots[1];
      gl.uniform1f(a.part, Math.min(1, Math.max(0, (clock - A.time) / (B.time - A.time))));
      gl.uniform1f(a.step, (B.time - A.time) / 1000);
      gl.uniform1f(
        a.size,
        Math.min(4.6, Math.max(1.4, 2.5 * Math.pow(4.1 / far, 0.6))) * ratio * (W < 768 ? 0.85 : 1),
      );
      gl.uniform4fv(a.colors, colors);
      gl.uniform1i(a.chosen, chosen);
      gl.uniform1i(a.over, over);
      gl.bindVertexArray(pointSet);
      gl.drawArrays(gl.POINTS, 0, objects.length);
    }
    gl.bindVertexArray(null);
    const tag = $("name-tag"),
      q = here && project(p);
    tag.hidden = !q;
    if (q)
      tag.style.transform = `translate(${Math.round(q[0] + 16)}px, ${Math.round(q[1] - 12 - top)}px)`;
  }

  let drawn = 0,
    told = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    tick(now);
    if (fly) {
      const t = Math.min(1, (now - fly.start) / 900),
        k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2;
      lon = fly.lon[0] + (fly.lon[1] - fly.lon[0]) * k;
      lat = fly.lat[0] + (fly.lat[1] - fly.lat[0]) * k;
      far = fly.far[0] + (fly.far[1] - fly.far[0]) * k;
      dirty = true;
      if (t === 1) fly = null;
    } else if (!held.size && (Math.abs(spin[0]) > 1e-5 || Math.abs(spin[1]) > 1e-5)) {
      turnBy(spin[0], spin[1]);
      spin = spin.map((v) => v * 0.92);
    }
    if (pointer && dirty0) {
      dirty0 = false;
      hover();
    }

    if (dirty || rate > 1 || (rate === 1 && now - drawn > 60)) {
      dirty = false;
      drawn = now;
      if (gl && !gl.isContextLost()) draw();
    }
    if (now - told > 250) {
      told = now;
      tell();
    }
  }

  const held = new Map();
  let pointer = null,
    dirty0 = false,
    moved = 0,
    spread = 0;
  function turnBy(x, y) {
    lon -= x;
    lat = Math.max(-1.55, Math.min(1.55, lat + y));
    dirty = true;
  }
  function zoomBy(k) {
    fly = null;
    far = 1 + Math.max(0.12, Math.min(29, (far - 1) * k));
    dirty = true;
    dirty0 = true;
  }
  function at(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  function nearest(q, reach) {
    if (slots.length < 2) return -1;
    let best = reach * reach,
      found = -1;
    const p = [0, 0, 0];
    for (let i = 0; i < objects.length; i++) {
      if ((colors[4 * groups[i] + 3] === 0 && i !== chosen) || !placeOf(i, p)) continue;
      const s = project(p);
      if (!s) continue;
      const d = (s[0] - q[0]) ** 2 + (s[1] - q[1]) ** 2;
      if (d < best) {
        best = d;
        found = i;
      }
    }
    return found;
  }
  function hover() {
    const i = pointer ? nearest(pointer, 9) : -1,
      tip = $("tip");
    if (i !== over) {
      over = i;
      dirty = true;
    }
    canvas.classList.toggle("over", i >= 0);
    tip.hidden = i < 0 || i === chosen;
    if (i >= 0) {
      tip.textContent = objects[i].name;
      tip.style.transform = `translate(${Math.min(W - tip.offsetWidth - 8, pointer[0] + 14)}px, ${pointer[1] + 14 - top}px)`;
    }
  }
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    held.set(e.pointerId, at(e));
    if (held.size === 1) moved = 0;
    spin = [0, 0];
    fly = null;
    spread = 0;
  });
  canvas.addEventListener("pointermove", (e) => {
    const q = at(e),
      was = held.get(e.pointerId);
    if (!was) {
      if (e.pointerType === "mouse") {
        pointer = q;
        dirty0 = true;
      }
      return;
    }
    held.set(e.pointerId, q);
    if (held.size === 2) {
      const [a, b] = [...held.values()],
        s = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (spread) zoomBy(spread / s);
      spread = s;
      moved = 99;
      return;
    }
    const x = q[0] - was[0],
      y = q[1] - was[1];
    moved += Math.abs(x) + Math.abs(y);
    if (moved < 4) return;
    pointer = null;
    hover();
    canvas.classList.add("turning");
    const k = Math.min(0.012, ((far - 1) / view.focus) * 1.05);
    spin = [x * k, y * k];
    turnBy(spin[0], spin[1]);
  });
  function release(e) {
    const q = held.get(e.pointerId);
    held.delete(e.pointerId);
    canvas.classList.remove("turning");
    spread = 0;
    if (q && e.type === "pointerup" && moved < 4) {
      const i = nearest(q, e.pointerType === "mouse" ? 11 : 22);
      if (i >= 0) choose(i, false);
      else if (chosen >= 0) choose(-1);
    }
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => {
    pointer = null;
    hover();
  });
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoomBy(
        Math.exp(
          Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 16 : 1))) *
            (e.ctrlKey ? 0.01 : 0.0022),
        ),
      );
    },
    { passive: false },
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && chosen >= 0 && document.activeElement !== box) {
      choose(-1);
      return;
    }
    if (/^(INPUT|BUTTON|SUMMARY|A)$/.test(document.activeElement.tagName)) return;
    const turn = {
      ArrowLeft: [0.08, 0],
      ArrowRight: [-0.08, 0],
      ArrowUp: [0, 0.08],
      ArrowDown: [0, -0.08],
    }[e.key];
    if (turn) {
      turnBy(turn[0], turn[1]);
      e.preventDefault();
    }
    if (e.key === "+" || e.key === "=") zoomBy(0.85);
    if (e.key === "-") zoomBy(1.18);
  });
  function resize() {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    top = -canvas.offsetTop;
    ratio = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    dirty = true;
  }

  const whole = (v, unit) => Math.round(v).toLocaleString("en-US") + unit;
  function kindText(o) {
    if (FULL_NAMES[o.number]) return FULL_NAMES[o.number];
    if (o.kind !== "A") return KINDS[o.kind];
    if (o.type === 0) return "Internet satellite, Starlink";
    if (o.type === 1) return "Internet satellite";
    return o.type === 2 ? "Navigation satellite" : "Satellite";
  }
  function fact(name, value, wide) {
    const dt = document.createElement("dt"),
      dd = document.createElement("dd");
    dt.textContent = name;
    dd.textContent = value;
    if (wide) dd.className = "wide";
    $("card-facts").append(dt, dd);
    return dd;
  }
  let changing = {};
  function choose(i, go) {
    chosen = i;
    dirty = true;
    orbit = null;
    $("tip").hidden = true;
    const card = $("card");
    card.hidden = i < 0;
    $("main").classList.toggle("picked", i >= 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, orbitLine.b);
    orbitLine.count = 0;
    if (i < 0) return;
    const o = objects[i];
    if (colors[4 * groups[i] + 3] === 0) {
      off[mode].delete(groups[i]);
      paint();
    }
    chosenColor = css("--group-" + (colorOf(groups[i]) + 1));
    $("card-name").textContent = o.name;
    $("name-tag").textContent = o.name;
    $("card-kind").textContent = kindText(o);
    $("card-facts").textContent = "";
    changing = { height: fact("Height"), speed: fact("Speed"), over: fact("Above", "", true) };
    const minutes = 1440 / o.motion;
    fact(
      "One orbit",
      minutes < 180 ? Math.round(minutes) + " min" : (minutes / 60).toFixed(1) + " hours",
    );
    fact("Tilt", o.tilt.toFixed(1) + "°");
    if (/^\d{4}/.test(o.id)) fact("Launched", o.id.slice(0, 4));
    fact("Number", o.number);
    $("card-link").href = "../screen/index.html?satellite=" + encodeURIComponent(o.name);
    worker.postMessage({ what: "orbit", object: i, time: clock });
    tell();
    const p = [0, 0, 0];
    if (go && slots.length > 1 && placeOf(i, p)) {
      const size = Math.hypot(...p),
        to = Math.atan2(p[1], p[0]) - (size > 2 ? 0.5 : 0);
      fly = {
        start: performance.now(),
        lon: [lon, lon + Math.atan2(Math.sin(to - lon), Math.cos(to - lon))],
        lat: [lat, size > 2 ? Math.asin(p[2] / size) * 0.6 + 0.2 : Math.asin(p[2] / size) * 0.85],
        far: [far, size > 2 ? Math.min(28, size * 2.9) : 3.4],
      };
    }
  }
  function showOrbit(m) {
    if (m.object !== chosen) return;
    const n = m.out.length / 3 - 1,
      d = new Float32Array(Math.max(0, n) * 6);
    for (let k = 0; k < n; k++) d.set(m.out.subarray(3 * k, 3 * k + 6), 6 * k);
    gl.bindBuffer(gl.ARRAY_BUFFER, orbitLine.b);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    orbitLine.count = Math.max(0, n);
    orbit = m;
    dirty = true;
  }
  const stamp = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  function tell() {
    $("time").textContent = stamp.format(clock) + " UTC";
    $("now").hidden = live && rate === 1;
    if (chosen < 0 || slots.length < 2) return;
    const p = [0, 0, 0];
    if (!placeOf(chosen, p)) return;
    const g = ground(p, earthTurn(clock));
    changing.height.textContent = whole(g.height, " km");
    changing.speed.textContent = speedOf(chosen).toFixed(2) + " km/s";
    changing.over.textContent =
      Math.abs(g.lat).toFixed(1) +
      "° " +
      (g.lat < 0 ? "S" : "N") +
      ", " +
      Math.abs(g.lon).toFixed(1) +
      "° " +
      (g.lon < 0 ? "W" : "E");
    if (orbit && Math.abs(clock - orbit.time) > orbit.period / 4) {
      orbit.time = clock;
      worker.postMessage({ what: "orbit", object: chosen, time: clock });
    }
  }

  let mode = "type",
    groups;
  const off = { type: new Set(), orbit: new Set() };
  const colorOf = (g) => (mode === "type" ? g : ORBIT_COLORS[g]);
  function paint() {
    const names = mode === "type" ? TYPES : ORBITS,
      count = names.map(() => 0);
    groups = new Uint8Array(objects.length);
    objects.forEach((o, i) => {
      groups[i] = mode === "type" ? o.type : o.orbit;
      count[groups[i]]++;
    });
    gl.bindVertexArray(pointSet);
    gl.bindBuffer(gl.ARRAY_BUFFER, groupBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, groups, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.UNSIGNED_BYTE, false, 0, 0);
    gl.bindVertexArray(null);
    $("groups").textContent = "";
    colors.fill(0);
    names.forEach((name, g) => {
      const ink = "--group-" + (colorOf(g) + 1),
        on = !off[mode].has(g),
        b = document.createElement("button"),
        i = document.createElement("i"),
        t = document.createElement("span"),
        n = document.createElement("span");
      colors.set([...css(ink), on ? (mode === "type" && g > 3 ? 0.8 : 0.95) : 0], 4 * g);
      b.type = "button";
      b.style.setProperty("--group", `var(${ink})`);
      b.setAttribute("aria-pressed", on);
      t.textContent = name;
      n.textContent = count[g].toLocaleString("en-US");
      b.append(i, t, n);
      b.addEventListener("click", () => {
        if (on) off[mode].add(g);
        else off[mode].delete(g);
        paint();
        $("groups").children[g].focus();
      });
      $("groups").append(b);
    });
    dirty = true;
  }
  document.querySelectorAll("[data-colors]").forEach((b) =>
    b.addEventListener("click", () => {
      mode = b.dataset.colors;
      document
        .querySelectorAll("[data-colors]")
        .forEach((x) => x.setAttribute("aria-pressed", x === b));
      paint();
      if (chosen >= 0) chosenColor = css("--group-" + (colorOf(groups[chosen]) + 1));
    }),
  );
  function setRate(r, now) {
    const before = stepFor();
    rate = r;
    if (now) {
      clock = Date.now();
      live = true;
    } else if (r !== 1) live = false;
    document
      .querySelectorAll("[data-rate]")
      .forEach((x) => x.setAttribute("aria-pressed", +x.dataset.rate === r));
    if (now || stepFor() !== before) restart();
    dirty = true;
    tell();
  }
  document
    .querySelectorAll("[data-rate]")
    .forEach((b) => b.addEventListener("click", () => setRate(+b.dataset.rate, false)));
  $("now").addEventListener("click", () => {
    setRate(1, true);
  });
  $("close").addEventListener("click", () => choose(-1));

  const box = $("sat"),
    results = $("sat-list");
  let found = [],
    marked = 0;
  const plain = (t) => t.toLowerCase().replaceAll("-", " ").trim();
  function search() {
    const typed = plain(box.value),
      words = typed.split(/\s+/).filter(Boolean);
    found = [];
    if (words.length) {
      const rank = (o) =>
          o.number === typed ||
          plain(o.name) === typed ||
          (NICKNAMES[o.number] || "").startsWith(typed)
            ? 0
            : o.search.startsWith(typed)
              ? 1
              : 2,
        all = [];
      objects.forEach((o, i) => {
        if (words.every((w) => o.search.includes(w))) all.push([rank(o) * 10 + o.type, i]);
      });
      found = all
        .sort((a, b) => a[0] - b[0] || a[1] - b[1])
        .slice(0, 7)
        .map((x) => x[1]);
    }
    marked = 0;
    list(words.length > 0);
  }
  function list(open) {
    results.textContent = "";
    results.hidden = !open;
    box.setAttribute("aria-expanded", open);
    found.forEach((i, k) => {
      const li = document.createElement("li"),
        a = document.createElement("span"),
        b = document.createElement("span");
      li.id = "sat-" + k;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", k === marked);
      a.textContent = objects[i].name;
      b.textContent = objects[i].number;
      li.append(a, b);
      li.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        take(i);
      });
      results.append(li);
    });
    if (open && !found.length) {
      const li = document.createElement("li");
      li.className = "none";
      li.textContent = "No satellite with this name here.";
      results.append(li);
    }
    if (open && found.length) box.setAttribute("aria-activedescendant", "sat-" + marked);
    else box.removeAttribute("aria-activedescendant");
  }
  function take(i) {
    box.value = objects[i].name;
    list(false);
    box.blur();
    choose(i, true);
  }
  box.addEventListener("input", search);
  box.addEventListener("focus", () => {
    box.select();
  });
  box.addEventListener("blur", () => list(false));
  box.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (found.length) {
        marked = (marked + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length;
        list(true);
      }
    }
    if (e.key === "Enter" && found.length && !results.hidden) {
      e.preventDefault();
      take(found[marked]);
    }
    if (e.key === "Escape") {
      list(false);
      box.blur();
    }
  });

  let fetched = null,
    latest = null,
    again = null,
    first = -1,
    keepView = false,
    linked = false;
  function begin(data) {
    const kept = chosen >= 0 ? objects[chosen].number : null;
    if (kept) choose(-1);
    run++;
    slots.forEach((x) => gl.deleteBuffer(x.buffer));
    slots = [];
    pending = null;
    connected = null;
    over = -1;
    found = [];
    list(false);
    fetched = data.fetched;
    latest = data.latest || data.fetched;
    again = kept;

    objects = data.objects
      .split("\n")
      .map((line) => {
        const f = line.split("|"),
          type = typeOf(f[0], f[1]);
        return {
          line,
          kind: f[0],
          name: f[1],
          id: f[2],
          number: f[3],
          motion: +f[5],
          tilt: +f[7],
          type,
          orbit: orbitOf(+f[5], +f[6]),
          search: plain(f[1] + " " + f[3] + " " + (NICKNAMES[f[3]] || "")),
        };
      })
      .sort((a, b) => b.type - a.type);
    const day = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(data.fetched));
    $("lede").textContent =
      objects.length.toLocaleString("en-US") +
      " objects in orbit. Click one to see its path. Orbit data: CelesTrak, " +
      day +
      ".";
    paint();
    worker.postMessage({ what: "objects", lines: objects.map((o) => o.line) });
  }
  if (window.innerWidth <= 960 || window.innerHeight <= 672) $("legend").open = false;
  try {
    if (!startDrawing())
      return fail(
        "This browser cannot draw the map. It needs WebGL 2, which current versions of Safari, Chrome, Edge and Firefox have.",
      );
    const source = "self.NM_SGP4 = " + window.NM_SGP4 + ";(" + workerCode + ")();";
    worker = new Worker(URL.createObjectURL(new Blob([source], { type: "text/javascript" })));
  } catch (problem) {
    return fail("The map could not start: " + problem.message);
  }
  worker.onerror = (e) => fail("The positions could not be worked out: " + e.message);
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.what === "ready") {
      restart();
      const wanted = linked ? null : new URLSearchParams(location.search).get("satellite");
      linked = true;
      if (wanted) {
        box.value = wanted;
        search();
        list(false);
        if (found.length) first = found[0];
      }
      if (again) {
        first = objects.findIndex((o) => o.number === again);
        keepView = true;
        again = null;
      }
    }
    if (m.what === "places") {
      receive(m);
      if (first >= 0 && slots.length > 1) {
        const i = first;
        first = -1;
        choose(i, !keepView);
        keepView = false;
      }
    }
    if (m.what === "orbit") showOrbit(m);
  };
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    fail("The browser stopped the drawing. Reload the page to start it again.");
  });
  document.addEventListener("visibilitychange", () => {
    last = performance.now();
  });
  new ResizeObserver(resize).observe(canvas);
  resize();
  pointSet = gl.createVertexArray();
  groupBuffer = gl.createBuffer();
  const sun = sunAt(clock);
  lon = Math.atan2(sun[1], sun[0]) - 0.75;

  function packed() {
    if (fetched) return;
    const s = document.createElement("script");
    s.src = "orbits.js";
    document.head.append(s);
    s.onload = () => {
      if (!fetched) begin(window.NM_ORBITS);
      window.NM_ORBITS = null;
    };
    s.onerror = () => {
      if (!fetched) fail("The orbit data could not be loaded. Reload the page to try again.");
    };
  }
  async function refresh() {
    try {
      for (let k = 0; k < 40; k++) {
        const answer = await fetch("/api/map", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Near-Miss": "1" },
          body: JSON.stringify({ have: latest }),
        });
        if (!answer.ok) break;
        const data = await answer.json();
        if (data.waiting) {
          packed();
          await new Promise((done) => setTimeout(done, 4000));
          continue;
        }
        if (data.objects && (!fetched || (data.latest || data.fetched) > latest)) begin(data);
        break;
      }
    } catch {
      // Without a connection the saved orbits stay on the map
    }
    packed();
  }
  if (location.protocol === "file:") packed();
  else {
    refresh();
    setTimeout(packed, 5000);
    setInterval(refresh, 3600000);
  }
  requestAnimationFrame(frame);
})();
