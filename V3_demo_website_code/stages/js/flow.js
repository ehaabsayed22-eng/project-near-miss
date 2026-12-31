(function () {
  "use strict";
  const { $, el } = UI,
    KEYS = "ABCDEF",
    USUAL = { A: "B", B: "A", C: "D", D: "C" };
  const lines = window.NM_TLES.split("\n"),
    demoText = (i) => lines.slice(3 * i, 3 * i + 3).join("\n");
  const FIELD = {
    M: "anomaly",
    e: "eccentricity",
    inc: "inclination",
    raan: "raan",
    arg: "argument",
  };
  const LABEL = {
    up: "Raise the orbit by",
    e: "Eccentricity",
    inc: "Inclination",
    raan: "Ascending node",
    arg: "Argument of perigee",
    M: "Mean anomaly",
  };

  function read(text) {
    const ls = text
        .split(/\r?\n/)
        .map((l) => l.trimEnd())
        .filter((l) => l),
      i = ls.findIndex((l) => l.startsWith("1 "));
    if (!ls.length) throw new Error("There is no TLE here yet.");
    if (i < 0) throw new Error("Line 1 is missing. It starts with a 1 and a space.");
    const one = ls[i],
      two = ls[i + 1] || "";
    if (!two.startsWith("2 "))
      throw new Error(
        "Line 2 is missing. It starts with a 2 and a space, and comes right after line 1.",
      );
    if (one.length < 32) throw new Error("Line 1 is too short.");
    if (two.length < 63) throw new Error("Line 2 is too short.");
    const n1 = one.slice(2, 7).trim(),
      n2 = two.slice(2, 7).trim();
    if (n1 !== n2) throw new Error(`Line 1 is for catalog number ${n1}, but line 2 is for ${n2}.`);
    const before = i > 0 && !ls[i - 1].startsWith("2 ") ? ls[i - 1].replace(/^0 /, "").trim() : "",
      name = (before || "Catalog number " + n1).slice(0, 24);
    let rec;
    try {
      rec = NM.parse(`0 ${name}\n${one}\n${two}`)[0];
    } catch (e) {
      throw new Error(
        "One of the values is not a number. Check that every value is in its own columns.",
      );
    }
    if (!(rec.motion > 0)) throw new Error("The mean motion must be more than zero.");
    if (rec.semimajor * (1 - rec.eccentricity) < NM.R_e)
      throw new Error("With these values the orbit would pass through Earth.");
    return rec;
  }
  const pretty = (n) => n.replace(/^DEMO /, "Demo ");

  const F = (window.Flow = {
    id: null,
    text: "",
    base: null,
    vals: {},
    partner: null,
    given: false,
  });
  let written = null,
    cache = {},
    list = null;
  const watchers = [];

  function use(id, text) {
    F.id = id;
    F.text = text;
    F.base = read(text);
    F.vals = {};
  }
  function load(fallback) {
    const h = new URLSearchParams(location.hash.slice(1)),
      i = KEYS.indexOf(h.get("sat") || "?");
    F.given = false;
    try {
      if (h.get("tle")) {
        use(null, h.get("tle"));
        F.given = true;
      } else if (i >= 0) {
        use(KEYS[i], demoText(i));
        F.given = true;
      }
    } catch (e) {
      F.given = false;
    }
    if (!F.given) use(fallback, demoText(KEYS.indexOf(fallback)));
    else
      for (const k in LABEL) {
        const v = parseFloat(h.get(k));
        if (Number.isFinite(v)) F.vals[k] = v;
      }
    F.partner = F.given ? h.get("with") : null;
    update();
  }
  function build() {
    const s = Object.assign({}, F.base),
      v = F.vals;
    for (const k in FIELD) if (k in v) s[FIELD[k]] = v[k];
    s.eccentricity = Math.max(0, Math.min(0.95, s.eccentricity));
    if (v.up) s.motion = Math.sqrt(NM.mu / Math.pow(F.base.semimajor + v.up * 1e3, 3));
    s.name = pretty(s.name);
    F.s = NM.derive(s);
    F.changed = Object.keys(v).length > 0;
    F.key = F.id || "S";
    const shift = F.id ? 0 : s.epoch - 358.5;
    F.latest = 358.5 + shift;
    F.year = s.year;
    list = null;
    cache = {};
    F.demos = KEYS.split("").map((k, i) => {
      const r = read(demoText(i));
      r.name = pretty(r.name);
      r.epoch += shift;
      r.year = s.year;
      return { key: k, name: r.name, rec: r };
    });
  }

  F.objects = () => {
    if (list) return list;
    const me = { key: F.key, name: F.s.name, rec: F.s, me: true };
    list = F.demos.map((d) => (d.key === F.key ? me : d));
    if (!F.id) list.unshift(me);
    if (!USUAL[F.id] || F.changed)
      list.push({ key: "T", name: "Test object", rec: NM.makeTest(F.s, F.latest), test: true });
    return list;
  };
  F.get = (k) => F.objects().find((o) => o.key === k);
  F.others = () => F.objects().filter((o) => !o.me && NM.keepPair(F.s, o.rec));
  F.other = () => {
    const ok = F.others(),
      pick = (k) => ok.find((o) => o.key === k);
    return pick(F.partner) || pick("T") || pick(USUAL[F.id]) || ok[0];
  };
  F.track = (k) =>
    cache[k] ||
    (cache[k] = ((o) => {
      const c = NM.convert(o.rec);
      return NM.propagate(c.r, c.v, o.rec.epoch, F.latest, F.latest + 7);
    })(F.get(k)));

  function hash() {
    const h = new URLSearchParams();
    if (F.id) h.set("sat", F.id);
    else h.set("tle", F.text);
    for (const k in F.vals) h.set(k, String(+F.vals[k].toFixed(4)));
    if (F.partner) h.set("with", F.partner);
    return "#" + h.toString();
  }
  function links() {
    const h = hash();
    document.querySelectorAll(".stage-nav a, .next a, .walk a, a.carry").forEach((a) => {
      const f = a.getAttribute("href").split("#")[0];
      if (!f.includes("/")) a.setAttribute("href", f + h);
    });
    return h;
  }
  let timer = 0;
  function save() {
    F.given = true;
    const h = links();
    clearTimeout(timer);
    timer = setTimeout(() => {
      written = h;
      try {
        history.replaceState(null, "", h);
      } catch {
        // Browsers refuse this for a page opened from disk
      }
    }, 250);
  }
  function update() {
    build();
    links();
    strip();
  }
  function changed() {
    update();
    save();
    watchers.forEach((f) => f());
  }
  F.onChange = (f) => watchers.push(f);
  F.setDemo = (k) => {
    use(k, demoText(KEYS.indexOf(k)));
    F.partner = null;
    changed();
  };
  F.setText = (t) => {
    const i = KEYS.split("").findIndex((k, n) => demoText(n) === t.trim());
    use(
      i < 0 ? null : KEYS[i],
      t
        .split(/\r?\n/)
        .map((l) => l.trimEnd())
        .filter((l) => l)
        .join("\n"),
    );
    F.partner = null;
    changed();
  };
  let frame = 0;
  F.setVal = (k, v) => {
    F.vals[k] = v;
    if (k === "up" && !v) delete F.vals.up;
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        changed();
      });
  };
  F.reset = () => {
    F.vals = {};
    changed();
  };
  F.setPartner = (k) => {
    F.partner = k;
    save();
  };
  F.demoText = demoText;
  F.read = read;
  F.pretty = pretty;
  F.keys = KEYS;

  function strip() {
    document.querySelectorAll(".sat-name").forEach((e) => {
      e.textContent = F.s.name;
    });
    document.querySelectorAll(".if-own").forEach((e) => {
      e.hidden = !!F.id;
    });
    document.querySelectorAll(".if-test").forEach((e) => {
      e.hidden = !!USUAL[F.id] && !F.changed;
    });
    if (!$("follow")) return;
    $("follow-name").textContent = F.s.name;
    $("follow-note").textContent =
      (F.given ? "Carried over from Parse" : "Shown as an example") +
      (F.changed ? ", with changed values." : ".");
    const r = $("follow-reset");
    if (r) {
      r.hidden = !F.changed;
    }
  }
  F.watchReset = () => {
    const r = $("follow-reset");
    if (r) r.addEventListener("click", F.reset);
  };

  F.sliders = (box, ids) => {
    const parts = ids.map((k) => {
      const d = el("div", { className: "slider" }, box);
      el("label", { htmlFor: "v-" + k, textContent: LABEL[k] }, d);
      const o = el("output", { id: "o-" + k, htmlFor: "v-" + k }, d),
        i = el("input", { id: "v-" + k, type: "range" }, d);
      i.min = 0;
      i.max = { up: 250, inc: 180, e: 0.72 }[k] || 360;
      i.step = { e: 0.001, inc: 0.5, up: 5 }[k] || 1;
      i.addEventListener("input", () => F.setVal(k, +i.value));
      return { k, o, i };
    });
    const show = () =>
      parts.forEach(({ k, o, i }) => {
        const v = k === "up" ? F.vals.up || 0 : F.s[FIELD[k]];
        if (k === "e")
          i.max = Math.max(
            v,
            Math.min(0.9, Math.floor((1 - (NM.R_e + 1.5e5) / F.s.semimajor) * 1000) / 1000),
          );
        if (document.activeElement !== i || +i.value !== v) i.value = v;
        o.textContent =
          k === "up" ? v + " km" : k === "e" ? String(+v.toFixed(7)) : +v.toFixed(4) + "°";
      });
    F.onChange(show);
    show();
  };

  F.start = (fallback) => {
    load(fallback);
    F.watchReset();
    const more = $("orbit-values");
    if (more) F.sliders(more, more.dataset.ids.split(" "));
    window.addEventListener("hashchange", () => {
      if (location.hash !== written) location.reload();
    });
  };
})();
