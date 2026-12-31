(function () {
  "use strict";
  const { $, el, values } = UI,
    { fmt } = NM;
  const deg = "degrees";
  const FIELDS = [
    [
      [2, 7, "Catalog number", 1, "Identifies the object. Both lines carry the same number."],
      [
        18,
        20,
        "Epoch year",
        0,
        "The last two digits of the year. These pages use it only to show dates.",
      ],
      [
        20,
        32,
        "Epoch day",
        1,
        "The day of the year these elements describe, with the time of day as a decimal fraction.",
      ],
      [
        53,
        61,
        "Drag term",
        0,
        "Describes how strongly the atmosphere slows the object. SGP4 uses it.",
      ],
      [68, 69, "Checksum", 0, "A digit for spotting damaged lines."],
    ],
    [
      [2, 7, "Catalog number", 1, "Repeated on line 2, so the two lines can be matched."],
      [8, 16, "Inclination", 1, "The tilt of the orbit against the equator.", "inclination", deg],
      [
        17,
        25,
        "Right ascension of the ascending node",
        1,
        "The direction in which the orbit crosses the equator going north.",
        "raan",
        deg,
      ],
      [
        26,
        33,
        "Eccentricity",
        1,
        "How stretched the orbit is. The file leaves out the leading “0.”.",
        "eccentricity",
        "",
      ],
      [
        34,
        42,
        "Argument of perigee",
        1,
        "Where the lowest point of the orbit lies, measured from the ascending node.",
        "argument",
        deg,
      ],
      [
        43,
        51,
        "Mean anomaly",
        1,
        "How far around the orbit the object is, measured by time and not by angle.",
        "anomaly",
        deg,
      ],
      [52, 63, "Mean motion", 1, "Orbits per day. It gives the size of the orbit.", "motion", ""],
      [63, 68, "Revolution number", 0, "A count of orbits since launch."],
      [68, 69, "Checksum", 0, "A digit for spotting damaged lines."],
    ],
  ];
  const input = $("tle-input");
  let sel = [0, 2];
  const lines = () => input.value.split(/\r?\n/);

  function draw() {
    const box = $("tle"),
      ls = lines(),
      i1 = ls.findIndex((l) => l.startsWith("1 ")),
      i2 = ls.findIndex((l, i) => i > i1 && l.startsWith("2 "));
    box.textContent = "";
    let rec = null,
      error = "";
    try {
      rec = Flow.read(input.value);
    } catch (e) {
      error = e.message;
    }
    if (i1 > 0 && !ls[i1 - 1].startsWith("2 "))
      el("div", { className: "rest", textContent: ls[i1 - 1] }, box);
    [i1, i2].forEach((li, n) => {
      if (li < 0) return;
      const line = ls[li],
        row = el("div", {}, box);
      let at = 0;
      FIELDS[n].forEach((f, k) => {
        if (f[0] > at) el("span", { className: "rest", textContent: line.slice(at, f[0]) }, row);
        const b = el(
          "button",
          {
            type: "button",
            textContent: line.slice(f[0], f[1]),
            className: f[3] ? "" : "unread",
            title: f[2],
          },
          row,
        );
        b.setAttribute("aria-label", `${f[2]}: ${line.slice(f[0], f[1]).trim()}`);
        b.setAttribute("aria-pressed", String(sel[0] === n && sel[1] === k));
        b.addEventListener("click", () => {
          sel = [n, k];
          draw();
          $("tle").querySelector('[aria-pressed="true"]').focus();
        });
        at = f[1];
      });
    });
    $("error").hidden = !error;
    $("error-text").textContent = error;
    $("result").hidden = !!error;
    $("go").hidden = !!error;
    detail(rec, ls, [i1, i2]);
    if (rec) $("go").textContent = `Continue to Convert with ${Flow.pretty(rec.name)}`;
    if (rec)
      values($("values"), [
        ["Catalog number", rec.satCatNo],
        ["Epoch day", fmt(rec.epoch, 3)],
        ["Inclination", fmt(rec.inclination, 4) + "°"],
        ["Ascending node", fmt(rec.raan, 4) + "°"],
        ["Eccentricity", fmt(rec.eccentricity, 7)],
        ["Argument of perigee", fmt(rec.argument, 4) + "°"],
        ["Mean anomaly", fmt(rec.anomaly, 4) + "°"],
        ["Mean motion", rec.motion.toFixed(8) + " rad/s"],
        ["Semi-major axis", fmt(rec.semimajor / 1e3, 1) + " km"],
      ]);
  }
  function detail(rec, ls, idx) {
    const f = FIELDS[sel[0]][sel[1]],
      line = ls[idx[sel[0]]] || "",
      raw = line.slice(f[0], f[1]);
    $("f-name").textContent = f[2];
    $("f-where").textContent = `Line ${sel[0] + 1}, columns ${f[0] + 1} to ${f[1]}`.replace(
      /columns (\d+) to \1$/,
      "column $1",
    );
    $("f-text").textContent = f[4];
    let kept = "";
    if (rec && f[2] === "Epoch day") {
      const s = (rec.epoch - rec.epochRaw) * 86400;
      kept =
        `The file says ${rec.epochRaw.toFixed(8)}. The calculation uses ${rec.epoch.toFixed(3)}, ` +
        (Math.abs(s) < 0.05
          ? "which is the same time."
          : `which moves the epoch by ${fmt(Math.abs(s), 1)} seconds.`);
    } else if (rec && f[2] === "Mean motion")
      kept = `${raw.trim()} orbits per day becomes ${rec.motion.toFixed(8)} radians per second.`;
    else if (rec && f[5]) kept = `The calculation uses ${rec[f[5]]}${f[6] ? " " + f[6] : ""}.`;
    $("f-kept").textContent = kept;
  }
  const sat = $("sat"),
    back = () => {
      input.value = sat.value === "S" ? own : Flow.demoText(+sat.value);
      draw();
    };
  let own = "",
    demo = 1;

  function send() {
    draw();
    try {
      Flow.read(input.value);
    } catch (e) {
      return;
    }
    Flow.setText(input.value);
    if (Flow.id) {
      demo = Flow.keys.indexOf(Flow.id);
      sat.value = String(demo);
    } else ownOption(input.value);
    named();
  }
  const named = () => {
    $("b-reset").textContent = "Reset to Demo " + Flow.keys[demo];
  };
  function ownOption(text) {
    own = text;
    let o = sat.querySelector('option[value="S"]');
    if (!o) {
      o = el("option", { value: "S" });
      sat.prepend(o);
    }
    o.textContent = Flow.read(text).name;
    sat.value = "S";
  }
  sat.addEventListener("change", () => {
    back();
    send();
  });
  input.addEventListener("input", send);
  $("b-num").addEventListener("click", () => {
    back();
    const l = lines(),
      k = l.findIndex((x) => x.startsWith("2 "));
    l[k] = l[k].slice(0, 2) + "99999" + l[k].slice(7);
    input.value = l.join("\n");
    draw();
  });
  $("b-name").addEventListener("click", () => {
    back();
    input.value = lines()
      .filter((l) => !l.startsWith("2 "))
      .join("\n");
    draw();
  });
  $("b-reset").addEventListener("click", () => {
    sat.value = String(demo);
    back();
    send();
  });
  Flow.start("B");
  if (Flow.id) {
    demo = Flow.keys.indexOf(Flow.id);
    sat.value = String(demo);
  } else ownOption(Flow.text);
  input.value = Flow.text;
  named();
  draw();
})();
