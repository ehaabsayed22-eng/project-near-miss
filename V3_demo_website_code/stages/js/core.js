(function () {
  "use strict";
  const mu = 3.986e14,
    R_e = 6378137.0,
    J2 = 1.083e-3;
  const timeStep = 5e-5,
    hoots_distance = 50e3,
    threshold_distance = 5e3;
  const DAY = 24 * 3600,
    RAD = Math.PI / 180;

  function toFloat(text) {
    const s = text.trim();
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s))
      throw new Error(`could not convert string to float: '${text}'`);
    return Number(s);
  }

  function solve_kepler(M, e, tol, max_iter, trace) {
    let E = M;
    for (let j = 0; j < max_iter; j++) {
      const g = E - e * Math.sin(E) - M;
      const g_prime = 1.0 - e * Math.cos(E);
      const delta = g / g_prime;
      E = E - delta;
      if (trace) trace.push(E);
      if (Math.abs(delta) < tol) break;
    }
    return E;
  }

  function true_anomaly_from_E(E, e) {
    const denominator = 1 - e * Math.cos(E);
    const cos_nu = (Math.cos(E) - e) / denominator;
    const sin_nu = (Math.sqrt(1 - e * e) * Math.sin(E)) / denominator;
    const nu = Math.atan2(sin_nu, cos_nu);
    return nu < 0 ? nu + 2 * Math.PI : nu;
  }

  function Perifocal2Inertial(inc, RAAN, argPer) {
    const cO = Math.cos(RAAN),
      sO = Math.sin(RAAN),
      ci = Math.cos(inc),
      si = Math.sin(inc),
      cw = Math.cos(argPer),
      sw = Math.sin(argPer);
    return [
      [cO * cw - sO * ci * sw, -cO * sw - sO * ci * cw, sO * si],
      [sO * cw + cO * ci * sw, -sO * sw + cO * ci * cw, -cO * si],
      [si * sw, si * cw, ci],
    ];
  }

  function parse(text) {
    const records = [];
    let i = 0,
      sat_number = "",
      epoch = "",
      name = "",
      yy = "";
    const lines = text.split(/\r?\n/);
    if (lines[lines.length - 1] === "") lines.pop();
    for (const line of lines) {
      if (!line.startsWith(`${i} `)) throw new Error(`Expected a TLE line starting with ${i}.`);
      if (i === 0) {
        name = line.slice(2).trim();
        i = 1;
      } else if (i === 1) {
        sat_number = line.slice(2, 7).trim();
        epoch = line.slice(20, 32);
        yy = line.slice(18, 20);
        i = 2;
      } else {
        if (line.slice(2, 7).trim() !== sat_number)
          throw new Error(`Catalogue numbers disagree for ${sat_number}.`);
        const rec = {
          name,
          satCatNo: sat_number,
          inclination: toFloat(line.slice(8, 16)),
          raan: toFloat(line.slice(17, 25)),
          eccentricity: toFloat("0." + line.slice(26, 33)),
          argument: toFloat(line.slice(34, 42)),
          anomaly: toFloat(line.slice(43, 51)),
          motion: (toFloat(line.slice(52, 63)) * 2 * Math.PI) / DAY,
        };
        rec.year = toFloat(yy) + (toFloat(yy) < 57 ? 2000 : 1900);
        rec.epochRaw = toFloat(epoch);
        rec.epoch = Math.round(rec.epochRaw * 1000) / 1000;
        records.push(derive(rec));
        i = 0;
      }
    }
    if (i !== 0) throw new Error("The file ends with an incomplete TLE record.");
    return records;
  }

  function derive(rec) {
    rec.semimajor = Math.pow(mu / (rec.motion * rec.motion), 1 / 3);
    rec.E = solve_kepler(rec.anomaly * RAD, rec.eccentricity, 1e-15, 1000);
    rec.true_anomaly = true_anomaly_from_E(rec.E, rec.eccentricity);
    return rec;
  }

  function convert(rec) {
    const e = rec.eccentricity,
      nu = rec.true_anomaly;
    const p = rec.semimajor * (1 - e * e),
      r = p / (1 + e * Math.cos(nu));
    const C = Perifocal2Inertial(rec.inclination * RAD, rec.raan * RAD, rec.argument * RAD);
    const rp = [r * Math.cos(nu), r * Math.sin(nu)],
      k = Math.sqrt(mu / p),
      vp = [-k * Math.sin(nu), k * (e + Math.cos(nu))];
    return {
      r: C.map((c) => c[0] * rp[0] + c[1] * rp[1]),
      v: C.map((c) => c[0] * vp[0] + c[1] * vp[1]),
      C,
    };
  }

  function gap(s1, s2) {
    const q = Math.max(s1.semimajor * (1 - s1.eccentricity), s2.semimajor * (1 - s2.eccentricity));
    const Q = Math.min(s1.semimajor * (1 + s1.eccentricity), s2.semimajor * (1 + s2.eccentricity));
    return { q, Q, gap: q - Q };
  }
  function keepPair(s1, s2, pad) {
    return !(gap(s1, s2).gap > (pad === undefined ? hoots_distance : pad));
  }

  function propagate(r0, v0, epoch, latest_epoch, target_epoch, j2) {
    const h = timeStep * DAY,
      k2 = j2 === false ? 0 : J2;
    const before = Math.round((latest_epoch - epoch) / timeStep),
      size = Math.round((target_epoch - latest_epoch) / timeStep) + 1;
    const pos = new Float64Array(size * 3),
      vel = new Float64Array(size * 3);
    let [x, y, z] = r0,
      [vx, vy, vz] = v0,
      n = 0;
    if (before === 0) {
      pos.set(r0);
      vel.set(v0);
      n = 1;
    }
    for (let i = 1; n < size; i++) {
      const r2 = x * x + y * y + z * z,
        radius = Math.sqrt(r2);
      const c = (3 * mu * k2 * R_e * R_e) / (2 * r2 * r2 * radius);
      const g = -mu / (r2 * radius) + c * ((5 * z * z) / r2 - 1);
      vx += g * x * h;
      vy += g * y * h;
      vz += (g * z - 2 * c * z) * h;
      x += vx * h;
      y += vy * h;
      z += vz * h;
      if (i >= before) {
        const m = 3 * n++;
        pos[m] = x;
        pos[m + 1] = y;
        pos[m + 2] = z;
        vel[m] = vx;
        vel[m + 1] = vy;
        vel[m + 2] = vz;
      }
    }
    return { pos, vel, n };
  }

  function at(track, t, out) {
    const h = timeStep * DAY;
    let k = Math.floor(t / h);
    k = Math.max(0, Math.min(track.n - 2, k));
    const s = t / h - k,
      s2 = s * s,
      s3 = s2 * s,
      a = 2 * s3 - 3 * s2 + 1,
      b = (s3 - 2 * s2 + s) * h,
      c = 3 * s2 - 2 * s3,
      d = (s3 - s2) * h;
    const m = 3 * k,
      P = track.pos,
      V = track.vel;
    out = out || [0, 0, 0];
    for (let i = 0; i < 3; i++)
      out[i] = a * P[m + i] + b * V[m + i] + c * P[m + 3 + i] + d * V[m + 3 + i];
    return out;
  }
  const _a = [0, 0, 0],
    _b = [0, 0, 0];
  function distance(A, B, t) {
    at(A, t, _a);
    at(B, t, _b);
    return Math.hypot(_a[0] - _b[0], _a[1] - _b[1], _a[2] - _b[2]);
  }

  function detect(A, B, threshold) {
    const n = Math.min(A.n, B.n),
      P = A.pos,
      Q = B.pos;
    let first = -1,
      min = Infinity,
      kmin = 0;
    for (let k = 0; k < n; k++) {
      const m = 3 * k,
        d = Math.hypot(P[m] - Q[m], P[m + 1] - Q[m + 1], P[m + 2] - Q[m + 2]);
      if (first < 0 && d < threshold) first = k;
      if (d < min) {
        min = d;
        kmin = k;
      }
    }
    return { first, min, kmin, n };
  }

  function closest(A, B) {
    const n = Math.min(A.n, B.n),
      h = timeStep * DAY,
      P = A.pos,
      Q = B.pos;
    let best = Infinity,
      tb = 0,
      x0 = P[0] - Q[0],
      y0 = P[1] - Q[1],
      z0 = P[2] - Q[2];
    for (let k = 1; k < n; k++) {
      const m = 3 * k,
        x = P[m] - Q[m],
        y = P[m + 1] - Q[m + 1],
        z = P[m + 2] - Q[m + 2];
      const dx = x - x0,
        dy = y - y0,
        dz = z - z0,
        s = Math.max(
          0,
          Math.min(1, -(x0 * dx + y0 * dy + z0 * dz) / (dx * dx + dy * dy + dz * dz)),
        );
      const d = Math.hypot(x0 + s * dx, y0 + s * dy, z0 + s * dz);
      if (d < best) {
        best = d;
        tb = (k - 1 + s) * h;
      }
      x0 = x;
      y0 = y;
      z0 = z;
    }
    let lo = Math.max(0, tb - h),
      hi = tb + h;
    for (let i = 0; i < 60; i++) {
      const a = lo + (hi - lo) / 3,
        b = hi - (hi - lo) / 3;
      if (distance(A, B, a) < distance(A, B, b)) hi = b;
      else lo = a;
    }
    const t = (lo + hi) / 2;
    return { t, d: distance(A, B, t) };
  }

  function elements(r, v) {
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
      cross = (a, b) => [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
      ];
    const turn = (x) => ((x % 360) + 360) % 360,
      R = Math.hypot(...r),
      h = cross(r, v),
      H = Math.hypot(...h),
      rv = dot(r, v);
    const ev = cross(v, h).map((x, i) => x / mu - r[i] / R),
      e = Math.hypot(...ev),
      a = 1 / (2 / R - dot(v, v) / mu);
    const node = Math.atan2(h[0], -h[1]),
      n = [Math.cos(node), Math.sin(node), 0],
      m = cross(h, n).map((x) => x / H);
    const w = Math.atan2(dot(ev, m), dot(ev, n)),
      nu = Math.atan2((rv * H) / mu, (H * H) / mu - R);
    const E = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(nu), e + Math.cos(nu));
    return {
      inclination: Math.acos(h[2] / H) / RAD,
      raan: turn(node / RAD),
      eccentricity: e,
      argument: turn(w / RAD),
      anomaly: turn((E - e * Math.sin(E)) / RAD),
      motion: Math.sqrt(mu / (a * a * a)),
    };
  }

  function makeTest(rec, latest_epoch) {
    const h = timeStep * DAY,
      c = convert(rec),
      K = Math.round((latest_epoch - rec.epoch + 1.6) / timeStep);
    const T = propagate(c.r, c.v, 0, 0, K * timeStep),
      m = 3 * (T.n - 1),
      r = T.pos.slice(m, m + 3),
      v = T.vel.slice(m, m + 3),
      R = Math.hypot(...r),
      u = Array.from(r, (x) => x / R);
    const s = Math.sin(60 * RAD),
      k = Math.cos(60 * RAD),
      uv = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    let vb = [0, 1, 2].map((i) => 1.002 * (v[i] * k + x[i] * s + u[i] * uv * (1 - k)));
    const n = [
        v[1] * vb[2] - v[2] * vb[1],
        v[2] * vb[0] - v[0] * vb[2],
        v[0] * vb[1] - v[1] * vb[0],
      ],
      N = Math.hypot(...n) * (n[0] * r[0] + n[1] * r[1] + n[2] * r[2] < 0 ? -1 : 1);
    let rb = [0, 1, 2].map((i) => r[i] + (3000 * n[i]) / N + (vb[i] - v[i]) * 0.45 * h);
    for (let i = 0; i < K; i++) {
      rb = rb.map((p, j) => p - vb[j] * h);
      const r2 = rb[0] * rb[0] + rb[1] * rb[1] + rb[2] * rb[2],
        q = Math.sqrt(r2),
        c2 = (3 * mu * J2 * R_e * R_e) / (2 * r2 * r2 * q),
        g = -mu / (r2 * q) + c2 * ((5 * rb[2] * rb[2]) / r2 - 1);
      vb = [vb[0] - g * rb[0] * h, vb[1] - g * rb[1] * h, vb[2] - (g * rb[2] - 2 * c2 * rb[2]) * h];
    }
    return derive(
      Object.assign(elements(rb, vb), {
        name: "Test object",
        satCatNo: "",
        epoch: rec.epoch,
        year: rec.year,
      }),
    );
  }

  const date = (doy, year) => new Date(Date.UTC(year || 2026, 0, 1) + (doy - 1) * 864e5);
  const fmtDate = (doy, sec, year) =>
    date(doy, year).toLocaleString("en-GB", {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: sec ? "2-digit" : undefined,
    }) + " UTC";
  const gmst = (doy, year) =>
    ((280.46061837 + 360.98564736629 * (date(doy, year) / 864e5 + 2440587.5 - 2451545)) % 360) *
    RAD;

  const fmt = (x, d) =>
    (Math.abs(x) < 0.5 * Math.pow(10, -(d || 0)) ? 0 : x)
      .toLocaleString("en-GB", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 })
      .replace("-", "\u2212");

  window.NM = {
    mu,
    R_e,
    J2,
    timeStep,
    hoots_distance,
    threshold_distance,
    DAY,
    RAD,
    step: timeStep * DAY,
    solve_kepler,
    true_anomaly_from_E,
    Perifocal2Inertial,
    parse,
    derive,
    convert,
    gap,
    keepPair,
    propagate,
    at,
    distance,
    detect,
    closest,
    elements,
    makeTest,
    fmtDate,
    gmst,
    fmt,
  };
})();
