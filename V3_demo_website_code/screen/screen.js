"use strict";

const $ = (id) => document.getElementById(id);
const ONLINE = location.protocol.startsWith("http");
const PUBLIC = document.documentElement.hasAttribute("data-public");
const MAX_FILE = PUBLIC ? 10 : 60;
const EXAMPLE = window.EXAMPLE_RUN;
const PAGE = 10;

let catalogue = null;
let source = "";
let loading = null;
let lastWords = "";
let chosen = null;
let result = null;
let origin = null;
let pool = [];
let limit = 50;
let riskLimit = 5;
let riskChanged = false;
let shown = [];
let rowCount = PAGE;
let selected = null;
let pairData = null;
let runId = null;
let startWhenPicked = false;

const CREDITS = {
  celestrak: "CelesTrak",
  spacetrack: "Space-Track.org",
  file: "your file",
  example: "TLEs from February 2009",
};
const NICKNAMES = {
  25544: ["iss", "international space station", "space station"],
  20580: ["hubble", "hubble space telescope"],
};
const SOURCES = { celestrak: "The CelesTrak catalog", spacetrack: "The Space-Track catalog" };

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
const INK = {};
for (const name of [
  "emulsion",
  "muted",
  "line",
  "line-strong",
  "sheet",
  "plate",
  "plate-deep",
  "object-a",
  "object-b",
  "threshold",
  "threshold-wash",
  "near-1",
])
  INK[name] = css("--" + name);

function km(value) {
  if (value < 1) return value.toFixed(2) + " km";
  if (value < 100) return value.toFixed(1) + " km";
  return Math.round(value).toLocaleString("en") + " km";
}
function signedKm(value) {
  return (value < 0 ? "−" : "+") + km(Math.abs(value));
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n) => String(n).padStart(2, "0");
function day(date) {
  return date.getUTCDate() + " " + MONTHS[date.getUTCMonth()];
}
function clock(date) {
  return (
    two(date.getUTCHours()) + ":" + two(date.getUTCMinutes()) + ":" + two(date.getUTCSeconds())
  );
}
function minutes(text) {
  const d = new Date(Math.round(new Date(text) / 6e4) * 6e4);
  return (
    day(d) +
    (d.getUTCFullYear() === new Date().getUTCFullYear() ? "" : " " + d.getUTCFullYear()) +
    ", " +
    clock(d).slice(0, 5)
  );
}
function stamp(text) {
  const d = new Date(Math.round(new Date(text) / 1000) * 1000);
  return (
    day(d) +
    (d.getUTCFullYear() === new Date().getUTCFullYear() ? "" : " " + d.getUTCFullYear()) +
    ", " +
    clock(d)
  );
}
function plural(n, one, many) {
  return n.toLocaleString("en") + " " + (n === 1 ? one : many);
}
function age(days) {
  if (days === null || days === undefined) return "unknown";
  const text = Math.abs(days).toFixed(1) + (Math.abs(days).toFixed(1) === "1.0" ? " day" : " days");
  return days < 0 ? text + " before its data" : text;
}
function risk(miss) {
  return miss < riskLimit ? "High" : "Low";
}
function riskNode(miss) {
  const word = risk(miss);
  const node = el("span", undefined, "flag " + word.toLowerCase());
  const bars = el("i");
  bars.setAttribute("aria-hidden", "true");
  node.append(bars, word);
  return node;
}
function place(at) {
  return (
    Math.abs(at.latitude).toFixed(0) +
    "° " +
    (at.latitude < 0 ? "S" : "N") +
    ", " +
    Math.abs(at.longitude).toFixed(0) +
    "° " +
    (at.longitude < 0 ? "W" : "E")
  );
}
function showError(id, text) {
  $(id).textContent = text;
  $(id).hidden = !text;
}

async function ask(path, body) {
  let response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "X-Near-Miss": "1" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
  } catch (problem) {
    throw new Error(
      PUBLIC
        ? "The website is not answering. Check your connection and try again."
        : "The website program is not answering. Check that run_website.py is still running.",
    );
  }
  let answer;
  try {
    answer = await response.json();
  } catch (problem) {
    throw new Error(
      PUBLIC
        ? "The website gave an answer the page can't read. Try again in a minute."
        : "The website program gave an answer the page can't read.",
    );
  }
  if (!response.ok) throw new Error(answer.error || "The request failed.");
  return answer;
}

function loadCelestrak() {
  if (!loading)
    loading = getCelestrak().finally(() => {
      loading = null;
    });
  return loading;
}
async function getCelestrak() {
  if (!ONLINE)
    return showError(
      "sat-error",
      "The live search needs the online version of this website. The example works here.",
    );
  showError("sat-error", "");
  showError("file-error", "");
  $("sat-status").textContent =
    "Getting the catalog from CelesTrak. The first time can take a minute.";
  $("sat-status").hidden = false;
  $("sat-status").classList.add("working");
  try {
    let answer = await ask("/api/celestrak", {});
    while (answer.waiting) {
      await new Promise((done) => setTimeout(done, 2000));
      answer = await ask("/api/celestrak", {});
    }
    if (source === "") setCatalogue(answer, "celestrak", SOURCES.celestrak);
    $("sat-status").hidden = true;
    $("sat-status").classList.remove("working");
    if (document.activeElement === box) search();
  } catch (problem) {
    $("sat-status").hidden = true;
    $("sat-status").classList.remove("working");
    showError(
      "sat-error",
      problem.message + " You can also use your own TLE file, under More options.",
    );
    $("use-celestrak").textContent = "Try CelesTrak again";
    $("use-celestrak").hidden = false;
  }
}
async function loadFile(file) {
  if (!file) return;
  if (!ONLINE)
    return showError("file-error", "Using your own file needs the online version of this website.");
  if (file.size > MAX_FILE * 1024 * 1024)
    return showError("file-error", "The file is larger than " + MAX_FILE + " MB.");
  showError("file-error", "");
  try {
    setCatalogue(await ask("/api/catalogue", await file.text()), "file", file.name);
  } catch (problem) {
    showError("file-error", problem.message);
  }
}

$("use-example").addEventListener("click", () => {
  if (runId) return;
  showResult(EXAMPLE.result, {
    satellites: EXAMPLE.catalogue.satellites,
    source: "example",
    pairs: EXAMPLE.pairs,
  });
});
function setCatalogue(answer, from, name) {
  const before = chosen === null ? null : catalogue.satellites[chosen].satCatNo;
  catalogue = answer;
  source = from;
  catalogue.satellites.forEach((sat) => {
    sat.search = (sat.name + " " + sat.satCatNo + " " + (NICKNAMES[sat.satCatNo] || []).join(" "))
      .toLowerCase()
      .replaceAll("-", " ");
  });
  chosen = null;
  result = null;
  selected = null;
  $("results").hidden = true;
  showError("sat-error", "");
  showError("file-error", "");
  showError("run-error", "");
  $("sat-facts").hidden = true;
  $("not-listed").hidden = true;
  $("sat-status").hidden = true;
  $("file-name").textContent = name;
  let text = plural(catalogue.satellites.length, "object", "objects");
  if (answer.fetched) text += ", fetched " + stamp(answer.fetched) + " UTC";
  else text += ", newest data from " + stamp(catalogue.latest_epoch) + " UTC";
  $("file-count").textContent = text;
  $("file-problem").hidden = !answer.problem;
  $("file-problem").textContent = answer.problem || "";
  $("use-celestrak").textContent = "Use the CelesTrak catalog";
  $("use-celestrak").hidden = from === "celestrak";
  const rejected = catalogue.rejected;
  $("rejected").hidden = rejected.length === 0;
  $("rejected").open = false;
  $("rejected").querySelector("summary").textContent =
    plural(answer.rejected_count || rejected.length, "problem", "problems") + " in this data";
  $("rejected")
    .querySelector("ul")
    .replaceChildren(
      ...rejected
        .slice(0, 200)
        .map((r) =>
          el(
            "li",
            (r.line ? "Line " + r.line + ": " : "") + (r.name ? r.name + ". " : "") + r.reason,
          ),
        ),
    );

  const latest = Date.parse(catalogue.latest_epoch);
  const now = Math.abs(Date.now() - latest) < 3 * 864e5;
  startAtEpoch = !now;
  startTime = now ? new Date().toISOString() : catalogue.latest_epoch;
  $("start").value = startTime.slice(0, 16);
  $("use-spacetrack").hidden = PUBLIC || from === "spacetrack";
  if (!SOURCES[from]) box.value = "";
  const same =
    before === null ? -1 : catalogue.satellites.findIndex((sat) => sat.satCatNo === before);
  if (same >= 0) pickSatellite(same);
}
let startTime = "";
let startAtEpoch = false;
$("file").addEventListener("change", (event) => {
  loadFile(event.target.files[0]);
  event.target.value = "";
});

if (PUBLIC) {
  $("use-spacetrack").hidden = true;
  $("file-privacy").hidden = false;
}

$("use-spacetrack").addEventListener("click", async () => {
  if (!ONLINE) return showError("file-error", "This needs the online version of this website.");
  showError("login-error", "");
  showError("file-error", "");
  $("use-spacetrack").disabled = true;
  try {
    setCatalogue(await ask("/api/spacetrack", {}), "spacetrack", SOURCES.spacetrack);
    if (chosen === null) box.focus();
  } catch (problem) {
    $("login-box").showModal();
  }
  $("use-spacetrack").disabled = false;
});
$("login-cancel").addEventListener("click", () => $("login-box").close());
$("login-box").addEventListener("close", () => {
  $("login-password").value = "";
});
$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showError("login-error", "");
  const body = { username: $("login-name").value.trim(), password: $("login-password").value };
  if (!body.username || !body.password)
    return showError("login-error", "Enter your Space-Track username and password.");
  $("login-go").disabled = true;
  $("login-go").textContent = "Getting the catalog";
  try {
    setCatalogue(await ask("/api/spacetrack", body), "spacetrack", SOURCES.spacetrack);
    $("login-box").close();
    if (chosen === null) box.focus();
  } catch (problem) {
    showError("login-error", problem.message);
  }
  $("login-password").value = "";
  $("login-go").disabled = false;
  $("login-go").textContent = "Get the catalog";
});
$("use-celestrak").addEventListener("click", () => {
  source = "";
  loadCelestrak();
});
const drop = $("drop");
for (const type of ["dragenter", "dragover"])
  drop.addEventListener(type, (event) => {
    event.preventDefault();
    drop.classList.add("over");
  });
drop.addEventListener("dragleave", (event) => {
  if (!drop.contains(event.relatedTarget)) drop.classList.remove("over");
});
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  drop.classList.remove("over");
  loadFile(event.dataTransfer.files[0]);
});

const box = $("sat");
let matches = [],
  active = -1;
function isExactly(sat, typed) {
  return (
    sat.satCatNo === typed ||
    sat.name.toLowerCase().replaceAll("-", " ") === typed ||
    (NICKNAMES[sat.satCatNo] || []).includes(typed)
  );
}
function search() {
  if (!catalogue) return;
  lastWords = box.value.trim();
  const words = box.value.toLowerCase().replaceAll("-", " ").split(/\s+/).filter(Boolean);
  const all = [];
  catalogue.satellites.forEach((sat, i) => {
    if (words.every((word) => sat.search.includes(word))) all.push(i);
  });
  const typed = words.join(" "),
    rank = (sat) => (isExactly(sat, typed) ? 0 : sat.search.startsWith(typed) ? 1 : 2);
  if (typed) all.sort((a, b) => rank(catalogue.satellites[a]) - rank(catalogue.satellites[b]));
  $("lookup").hidden = source !== "celestrak" || lastWords.length < 3;
  $("lookup").textContent = "Look up “" + lastWords + "” on CelesTrak";
  matches = all.slice(0, 40);
  active = matches.length ? 0 : -1;
  $("sat-list").replaceChildren(
    ...matches.map((index, k) => {
      const sat = catalogue.satellites[index];
      const item = el("li");
      item.id = "sat-" + k;
      item.setAttribute("role", "option");
      item.append(
        el("span", sat.name),
        el(
          "span",
          sat.satCatNo + ", " + Math.round(sat.perigee_altitude).toLocaleString("en") + " km",
        ),
      );
      item.addEventListener("mousedown", (event) => {
        event.preventDefault();
        pickSatellite(index);
      });
      return item;
    }),
  );
  $("sat-more").textContent =
    all.length > matches.length
      ? "Showing " +
        matches.length +
        " of " +
        all.length.toLocaleString("en") +
        ". Keep typing to narrow it down."
      : plural(all.length, "match", "matches") + ". The altitude is the lowest point of the orbit.";
  $("not-listed").hidden = lastWords.length < 3 || chosen !== null;
  $("sat-status").hidden = all.length > 0;
  $("sat-status").textContent = "Nothing in this catalog matches “" + lastWords + "”.";
  if (all.length === 0) return closeList();
  $("sat-pop").hidden = false;
  box.setAttribute("aria-expanded", "true");
  mark();
}
function mark() {
  [...$("sat-list").children].forEach((item, k) =>
    item.setAttribute("aria-selected", String(k === active)),
  );
  if (active >= 0) {
    box.setAttribute("aria-activedescendant", "sat-" + active);
    $("sat-" + active).scrollIntoView({ block: "nearest" });
  } else box.removeAttribute("aria-activedescendant");
}
function closeList() {
  $("sat-pop").hidden = true;
  box.setAttribute("aria-expanded", "false");
  box.removeAttribute("aria-activedescendant");
}
function pickSatellite(index) {
  chosen = index;
  const sat = catalogue.satellites[index];
  box.value = sat.name;
  closeList();
  $("sat-status").hidden = true;
  showError("sat-error", "");
  $("not-listed").hidden = true;
  $("sat-facts").textContent = describe(sat);
  $("sat-facts").hidden = false;
  if (startAtEpoch && $("start").value === startTime.slice(0, 16)) {
    startTime = sat.epoch;
    $("start").value = startTime.slice(0, 16);
  }
  showError("run-error", "");
  showPosition(index);
  if (startWhenPicked) {
    startWhenPicked = false;
    $("setup").requestSubmit();
  }
}
function describe(sat) {
  return (
    "Catalog number " +
    sat.satCatNo +
    ", about " +
    Math.round((sat.perigee_altitude + sat.apogee_altitude) / 2).toLocaleString("en") +
    " km up. Last seen " +
    minutes(sat.epoch) +
    " UTC"
  );
}
async function showPosition(index) {
  if (!ONLINE) return;
  const from = catalogue,
    sat = from.satellites[index];
  let answer;
  try {
    answer = await ask("/api/position", { catalogue: from.id, chosen: index });
  } catch (problem) {
    return;
  }
  if (from !== catalogue || chosen !== index) return;
  let text = describe(sat) + ", over " + place(answer.last_seen) + ".";
  if (answer.now && Math.abs(Date.now() - Date.parse(sat.epoch)) < 14 * 864e5)
    text += " Now over " + place(answer.now) + ".";
  $("sat-facts").textContent = text;
}
box.addEventListener("focus", () => {
  box.select();
  if (catalogue && chosen === null) search();
});
box.addEventListener("click", () => {
  if ($("sat-pop").hidden) search();
});
box.addEventListener("input", () => {
  chosen = null;
  $("sat-facts").hidden = true;
  showError("run-error", "");
  if (catalogue) search();
  else if ($("sat-error").hidden) loadCelestrak();
});
box.addEventListener("blur", closeList);
box.addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if ($("sat-pop").hidden) return search();
    if (matches.length) {
      active = (active + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
      mark();
    }
  } else if (event.key === "Enter" && !$("sat-pop").hidden) {
    event.preventDefault();
    if (active < 0) return;
    startWhenPicked = true;
    pickSatellite(matches[active]);
  } else if (event.key === "Escape") closeList();
});

async function useTyped() {
  if (!box.value.trim()) return showError("run-error", "Type the name of a satellite first.");
  if (!catalogue) await loadCelestrak();
  if (!catalogue || chosen !== null) return;
  search();
  closeList();
  const typed = lastWords.toLowerCase().replaceAll("-", " ").split(/\s+/).join(" ");
  const same = matches.filter((index) => isExactly(catalogue.satellites[index], typed));
  if (same.length === 1) return pickSatellite(same[0]);
  if (matches.length === 1) return pickSatellite(matches[0]);
  if (matches.length) {
    box.focus();
    search();
    showError("run-error", "Several satellites match. Pick one from the list.");
  }
}

function useAdded(answer) {
  answer.fetched = catalogue.fetched;
  answer.problem = catalogue.problem;
  chosen = null;
  setCatalogue(answer, source, $("file-name").textContent);
  if (answer.added === 1) return pickSatellite(0);
  box.value = lastWords;
  box.focus();
}
$("lookup").addEventListener("click", async () => {
  showError("sat-error", "");
  $("lookup").disabled = true;
  try {
    useAdded(await ask("/api/lookup", { catalogue: catalogue.id, words: lastWords }));
  } catch (problem) {
    showError("sat-error", problem.message);
  }
  $("lookup").disabled = false;
});
const FIELDS = [
  "name",
  "epoch",
  "inclination",
  "raan",
  "eccentricity",
  "argumentOfPerigee",
  "meanAnomaly",
  "meanMotion",
];
const way = () => document.querySelector("[name=way]:checked").value;
document.querySelectorAll("[name=way]").forEach((input) =>
  input.addEventListener("change", () => {
    $("way-tle").hidden = way() !== "tle";
    $("way-elements").hidden = way() !== "elements";
    showError("enter-error", "");
  }),
);
$("enter").addEventListener("click", () => {
  if (!ONLINE)
    return showError(
      "sat-error",
      "The live search needs the online version of this website. The example works here.",
    );
  showError("enter-error", "");
  $("enter-box").showModal();
});
$("enter-cancel").addEventListener("click", () => $("enter-box").close());
$("enter-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showError("enter-error", "");
  const body = { catalogue: catalogue.id };
  if (way() === "tle") {
    body.tle = $("tle").value;
    if (!body.tle.trim())
      return showError("enter-error", "Paste both lines of the TLE. They start with 1 and 2.");
  } else {
    if (!$("e-epoch").value)
      return showError("enter-error", "Enter the date and time of the data.");
    body.elements = {};
    for (const field of FIELDS) body.elements[field] = $("e-" + field).value.trim();
    body.elements.epoch += "Z";
  }
  try {
    useAdded(await ask("/api/enter", body));
    $("enter-box").close();
  } catch (problem) {
    showError("enter-error", problem.message);
  }
});

$("setup").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (runId || !$("progress").hidden) return;
  showError("run-error", "");
  if (chosen === null) await useTyped();
  if (chosen === null || runId) return;
  if (!$("start").value) return showError("run-error", "Enter a start time, under More options.");

  const start = $("start").value === startTime.slice(0, 16) ? startTime : $("start").value + "Z";
  const days = Number($("days").value),
    from = { satellites: catalogue.satellites, source, id: catalogue.id };
  $("run").disabled = true;
  $("results").classList.add("busy");
  $("progress").hidden = false;
  $("progress-text").textContent = "Starting";
  $("progress-bar").removeAttribute("value");
  try {
    runId = (await ask("/api/start", { catalogue: catalogue.id, chosen, start_time: start, days }))
      .run;
    const loaded = catalogue;
    let answer,
      wait = 150;
    do {
      await new Promise((done) => setTimeout(done, wait));
      wait = Math.min(wait * 1.3, 1000);
      answer = await ask("/api/check", { run: runId });
      if (answer.ahead) {
        $("progress-text").textContent =
          "Waiting in the queue. " +
          plural(answer.ahead, "search is", "searches are") +
          " ahead of yours, and each can take a minute or two.";
        wait = 2000;
      } else if (answer.total) {
        $("progress-text").textContent =
          "Checking " +
          answer.total.toLocaleString("en") +
          " objects. This can take a minute or two.";
        $("progress-bar").value = answer.done / answer.total;
      }
    } while (!answer.result && !answer.error);
    if (answer.error) throw new Error(answer.error);
    if (loaded === catalogue) showResult(answer.result, from);
  } catch (problem) {
    showError("run-error", problem.message);
  }
  runId = null;
  $("run").disabled = false;
  $("progress").hidden = true;
  $("results").classList.remove("busy");
});
$("stop").addEventListener("click", () => {
  if (!runId) return;
  $("progress-text").textContent = "Stopping";
  ask("/api/check", { run: runId, stop: true }).catch(() => {});
});

if (PUBLIC)
  window.addEventListener("pagehide", () => {
    if (runId)
      fetch("/api/check", {
        method: "POST",
        keepalive: true,
        headers: { "X-Near-Miss": "1" },
        body: JSON.stringify({ run: runId, stop: true }),
      }).catch(() => {});
  });

function showResult(answer, from) {
  origin = from;
  result = {
    ...answer,
    conjunctions: answer.conjunctions.map((c, i) => ({ ...c, id: i, ms: Date.parse(c.time) })),
  };
  result.together = result.conjunctions.filter((c) => c.moving_together);
  result.conjunctions = result.conjunctions.filter((c) => !c.moving_together);
  selected = null;
  pairData = null;
  rowCount = PAGE;
  $("find").value = "";
  $("detail").hidden = true;
  $("results").hidden = false;
  $("example-tag").hidden = origin.source !== "example";
  const sat = origin.satellites[result.chosen];
  const days = (Date.parse(result.end_time) - Date.parse(sat.epoch)) / 864e5;
  $("age-note").hidden =
    origin.source === "example" ||
    (Math.abs(days) <= 10 && Date.parse(result.start_time) >= Date.parse(sat.epoch) - 864e5);
  $("age-note").textContent =
    "The orbit data of " +
    sat.name +
    " is " +
    Math.round(Math.abs(days)) +
    " days away from the end of this search. " +
    (Math.abs(days) > 30 ? "Use newer data for this search." : "");
  if (!riskChanged) {
    riskLimit = result.risk_limit;
    $("risk-km").value = riskLimit;
  }
  const beside = [...new Set(result.together.map((c) => c.index))];
  $("together").hidden = beside.length === 0;
  $("together").querySelector("summary").textContent =
    plural(beside.length, "object travels", "objects travel") + " together with " + sat.name;
  $("together")
    .querySelector("ul")
    .replaceChildren(
      ...beside.map((j) =>
        el("li", origin.satellites[j].name + ", " + origin.satellites[j].satCatNo),
      ),
    );
  fillPool();
  setLimit(limit);
  if (shown.length) select(shown[0], false);
  $("result-title").focus({ preventScroll: true });
  $("result-title").scrollIntoView({ block: "start" });
}
function fillPool() {
  const seen = new Set();
  pool = $("closest").checked
    ? result.conjunctions.filter((c) => !seen.has(c.index) && seen.add(c.index))
    : result.conjunctions;
}
$("closest").addEventListener("change", () => {
  fillPool();
  rowCount = PAGE;
  hover = null;
  update();
});
function setLimit(value) {
  limit = Math.min(Math.max(value, 0.5), 100);
  $("limit").value = Math.round((1000 * Math.log(limit / 0.5)) / Math.log(200));
  $("limit").setAttribute("aria-valuetext", limit + " km");
  if (document.activeElement !== $("limit-km")) $("limit-km").value = limit;
  rowCount = PAGE;
  update();
}
function tidy(value) {
  return value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
}
$("limit").addEventListener("input", (event) =>
  setLimit(tidy(0.5 * Math.pow(200, event.target.value / 1000))),
);
$("limit-km").addEventListener("input", (event) => {
  const v = Number(event.target.value);
  if (v >= 0.5 && v <= 100) setLimit(v);
});
$("limit-km").addEventListener("change", (event) => {
  event.target.value = limit;
});
$("risk-km").addEventListener("input", (event) => {
  const v = Number(event.target.value);
  if (v >= 0.1 && v <= 100) {
    riskLimit = v;
    riskChanged = true;
    update();
    if (selected) describeSelected();
  }
});
$("risk-km").addEventListener("change", (event) => {
  event.target.value = riskLimit;
});
document
  .querySelectorAll("[data-km]")
  .forEach((button) => button.addEventListener("click", () => setLimit(Number(button.dataset.km))));
$("sort").addEventListener("change", update);
$("find").addEventListener("input", () => {
  rowCount = PAGE;
  update();
});
$("more").addEventListener("click", () => {
  rowCount += PAGE;
  drawTable();
});

function about(value) {
  return value < 1
    ? value.toFixed(1) + " km"
    : value < 10
      ? value.toFixed(1).replace(".0", "") + " km"
      : Math.round(value) + " km";
}
function fine() {
  return $("settings").open;
}
$("settings").addEventListener("toggle", () => update());

function update() {
  if (!result) return;
  const sat = origin.satellites[result.chosen];
  const inside = pool.filter((c) => c.miss_distance <= limit);
  const words = $("find").value.toLowerCase().split(/\s+/).filter(Boolean);
  shown = inside.filter((c) =>
    words.every((word) => (c.name + " " + c.satCatNo).toLowerCase().includes(word)),
  );
  const key = $("sort").value;
  shown.sort((a, b) =>
    key === "t"
      ? a.ms - b.ms
      : key === "speed"
        ? b.relative_speed - a.relative_speed
        : a.miss_distance - b.miss_distance,
  );

  const high = inside
    .filter((c) => c.miss_distance < riskLimit)
    .sort((a, b) => a.miss_distance - b.miss_distance);
  const each = $("closest").checked,
    near = inside.reduce((a, b) => (a && a.miss_distance <= b.miss_distance ? a : b), null);
  const count = (n) =>
    n.toLocaleString("en") +
    " " +
    (each ? (n === 1 ? "object is" : "objects are") : n === 1 ? "pass is" : "passes are");
  const from = day(new Date(result.start_time)),
    to = day(new Date(result.end_time));
  const nothing = (km) =>
    (result.together.length
      ? "Apart from objects that travel with it, nothing we checked comes closer than " +
        km +
        " km from " +
        from +
        " to " +
        to
      : "From " + from + " to " + to + ", nothing we checked comes closer than " + km + " km") +
    ".";
  if (origin.source === "example") {
    $("result-title").textContent = "How close did Iridium 33 and Cosmos 2251 look?";
    $("result-sub").textContent =
      "The day before, public orbit data said these two satellites would pass about " +
      near.miss_distance.toFixed(1) +
      " km apart on 10 February 2009. They collided. A small predicted distance can't be read as a safe miss, so it is marked high risk.";
  } else {
    $("result-title").textContent = high.length
      ? high.length.toLocaleString("en") +
        " high-risk " +
        (each
          ? high.length === 1
            ? "object"
            : "objects"
          : high.length === 1
            ? "pass"
            : "passes") +
        " near " +
        sat.name
      : "No high-risk passes for " + sat.name;
    $("result-sub").textContent = near
      ? (high.length
          ? "From " +
            from +
            " to " +
            to +
            ", " +
            count(high.length) +
            " predicted to come closer than " +
            riskLimit +
            " km. "
          : nothing(riskLimit) + " ") +
        "The nearest is " +
        near.name +
        ", about " +
        about(near.miss_distance) +
        " away on " +
        minutes(near.time) +
        " UTC."
      : nothing(limit);
  }
  $("source-limit").textContent =
    origin.source === "celestrak"
      ? "The list covers the active satellites, debris, rocket bodies and unidentified objects that CelesTrak publishes."
      : origin.source === "spacetrack"
        ? "The list covers the objects in Space-Track's public catalog."
        : origin.source === "example"
          ? "Only these two satellites are in the example."
          : "Only the objects in your file were checked.";
  $("risk-rule").textContent =
    "High risk is any pass closer than " +
    riskLimit +
    " km. Low risk is any other pass closer than " +
    limit +
    " km. These are screening distances. They describe distance, not the chance of a collision.";
  $("method-line").textContent =
    "The positions come from SGP4, the standard model for public orbit data. " +
    plural(result.total, "other object was", "other objects were") +
    " considered. " +
    result.compared.toLocaleString("en") +
    " could come near and were followed through the whole period." +
    (result.failed.length
      ? " SGP4 could not follow " +
        result.failed.length.toLocaleString("en") +
        " of them to the end, so their passes may be missing."
      : "") +
    " Data: " +
    CREDITS[origin.source] +
    ".";
  $("chart-note").textContent = fine()
    ? "Each mark is one pass. Drag the solid line to change the distance, or select a mark to open it."
    : "Each mark is one pass. The lower it is, the closer the pass. Select a mark to open it.";
  drawTable();
  drawOverview();
  if (pairData) drawPair();
}
function drawTable() {
  $("rows").replaceChildren(
    ...shown.slice(0, rowCount).map((c) => {
      const row = el("tr");
      row.dataset.id = c.id;
      if (selected === c) row.className = "on";
      const object = el("td", undefined, "object");
      const button = el("button", c.name, "obj-b");
      button.type = "button";
      button.setAttribute("aria-label", c.name + ", open this pass");
      object.append(button);
      if (c.name !== c.satCatNo) object.append(el("span", c.satCatNo, "small muted"));
      const flagCell = el("td");
      flagCell.append(riskNode(c.miss_distance));
      row.append(
        object,
        el("td", minutes(c.time) + (c.at_window_edge ? "*" : "")),
        el("td", about(c.miss_distance), "right"),
        flagCell,
      );
      row.addEventListener("click", () => select(c, true));
      return row;
    }),
  );
  const beyond = pool.filter((c) => c.miss_distance > limit).length;
  const edge = shown.slice(0, rowCount).some((c) => c.at_window_edge);
  $("no-rows").hidden = shown.length > 0 && !edge;
  $("no-rows").textContent = shown.length
    ? "* This is the start or end of the search, so the objects may be closer just outside it."
    : $("find").value.trim()
      ? "No pass closer than " + limit + " km matches that object."
      : beyond
        ? plural(beyond, "pass is", "passes are") +
          " between " +
          limit +
          " and " +
          result.threshold +
          " km."
        : (result.together.length ? "Apart from objects that travel with it, nothing" : "Nothing") +
          " we checked comes closer than " +
          result.threshold +
          " km in this time.";
  $("csv").disabled = shown.length === 0;
  $("more").hidden = shown.length <= rowCount;
  $("more").textContent = "Show more";
}

function canvas2d(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const g = canvas.getContext("2d");
  g.scale(ratio, ratio);
  g.font = "15px Figtree, Helvetica Neue, Helvetica, Arial, sans-serif";
  g.clearRect(0, 0, w, h);
  return [g, w, h];
}
function diamond(g, x, y, r) {
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r, y);
  g.closePath();
}

const FLOOR = 0.1;
let view = null,
  dragging = false,
  hover = null;
function drawOverview() {
  const canvas = $("overview");
  const [g, w, h] = canvas2d(canvas);
  if (!w) return;
  const left = w < 520 ? 54 : 62,
    right = 78,
    top = 16,
    bottom = 58;
  const t0 = Date.parse(result.start_time),
    t1 = Date.parse(result.end_time),
    far = fine() ? result.threshold : limit;
  const marks = pool.filter((c) => c.miss_distance <= far);
  const px = (t) => left + ((t - t0) / (t1 - t0)) * (w - left - right);
  const py = (d) =>
    top + (1 - Math.log(Math.max(d, FLOOR) / FLOOR) / Math.log(far / FLOOR)) * (h - top - bottom);
  view = { left, right, top, bottom, w, h, px, py, far };
  const yl = py(limit),
    base = h - bottom + 14;

  const yr = py(Math.min(riskLimit, far));
  g.fillStyle = INK["threshold-wash"];
  g.fillRect(left, yr, w - left - right, base - yr);
  g.lineWidth = 1;
  g.textBaseline = "middle";
  for (const d of [0.1, 1, 10, 100, far]) {
    if (d > far) continue;
    const y = Math.round(py(d)) + 0.5;
    g.strokeStyle = INK.line;
    g.beginPath();
    g.moveTo(left, y);
    g.lineTo(w - right, y);
    g.stroke();
    g.fillStyle = INK.muted;
    g.textAlign = "right";
    if (d !== 100 || far === 100) g.fillText(d + " km", left - 8, y);
  }
  const dayMs = 864e5,
    room = (w - left - right) / ((t1 - t0) / dayMs);
  const step = room < 55 ? 2 : 1;
  g.textAlign = "center";
  for (let t = Math.ceil(t0 / dayMs) * dayMs, k = 0; t <= t1; t += dayMs, k++) {
    const x = Math.round(px(t)) + 0.5;
    g.strokeStyle = INK.line;
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x, base);
    g.stroke();
    if (k % step === 0 && x > left + 18 && x < w - right - 16) {
      g.fillStyle = INK.muted;
      g.fillText(day(new Date(t)), x, base + 16);
    }
  }

  g.strokeStyle = INK["object-a"];
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(left, base);
  g.lineTo(w - right, base);
  g.stroke();
  g.fillStyle = INK["object-a"];
  g.beginPath();
  g.arc(left, base, 5, 0, 7);
  g.fill();
  g.fillStyle = INK.emulsion;
  g.textAlign = "left";
  g.fillText(origin.satellites[result.chosen].name, left - 5, base + 34, w - left);

  const size = marks.length > 600 ? 3.5 : 6;
  for (const c of marks.slice().reverse()) {
    diamond(g, px(c.ms), py(c.miss_distance), c.miss_distance < riskLimit ? size + 1 : size - 1);
    if (c.miss_distance <= limit) {
      g.fillStyle = INK[c.miss_distance < riskLimit ? "near-1" : "line-strong"];
      g.fill();
      g.strokeStyle = INK.sheet;
      g.lineWidth = 1;
      g.stroke();
    } else {
      g.strokeStyle = INK["line-strong"];
      g.lineWidth = 1;
      g.stroke();
    }
  }
  for (const c of [selected, hover])
    if (c && c.miss_distance <= far) {
      diamond(g, px(c.ms), py(c.miss_distance), size + 5);
      g.strokeStyle = INK.emulsion;
      g.lineWidth = 2;
      g.stroke();
    }

  if (riskLimit < far) {
    g.strokeStyle = INK["near-1"];
    g.lineWidth = 1.5;
    g.setLineDash([6, 4]);
    g.beginPath();
    g.moveTo(left, yr);
    g.lineTo(w - right, yr);
    g.stroke();
    g.setLineDash([]);
    if (!fine() || yr - yl > 24) {
      g.fillStyle = INK.emulsion;
      g.textAlign = "left";
      g.fillText("High risk", w - right + 6, yr + 9);
      if (!fine()) g.fillText("Low risk", w - right + 6, yr - 10);
    }
  }
  if (fine()) {
    g.strokeStyle = INK.threshold;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(left, yl);
    g.lineTo(w - right, yl);
    g.stroke();
    const label = limit + " km",
      lw = 72;
    const ly = Math.min(Math.max(yl, top + 2), h - bottom);
    g.fillStyle = INK.threshold;
    g.beginPath();
    g.roundRect(w - right, ly - 12, lw, 24, 3);
    g.fill();
    g.fillStyle = INK.plate;
    g.textAlign = "left";
    g.fillText(label, w - right + 21, ly + 1);
    g.strokeStyle = INK.plate;
    g.lineWidth = 1.5;
    for (const dy of [-3, 0, 3]) {
      g.beginPath();
      g.moveTo(w - right + 6, ly + dy);
      g.lineTo(w - right + 15, ly + dy);
      g.stroke();
    }
  }
  canvas.setAttribute(
    "aria-label",
    "Chart of " +
      marks.length +
      " passes by time and distance. The table below lists the same passes.",
  );
}
const overview = $("overview");
function nearest(x, y) {
  let best = null,
    reach = 18;
  for (const c of pool) {
    if (c.miss_distance > view.far) continue;
    const d = Math.hypot(view.px(c.ms) - x, view.py(c.miss_distance) - y);
    if (d < reach) {
      reach = d;
      best = c;
    }
  }
  return best;
}
function onLine(x, y) {
  return fine() && Math.abs(view.py(limit) - y) < (x > view.w - view.right ? 15 : 6);
}
overview.addEventListener("pointerdown", (event) => {
  if (!view) return;
  if (
    onLine(event.offsetX, event.offsetY) &&
    (event.offsetX > view.w - view.right || !nearest(event.offsetX, event.offsetY))
  ) {
    dragging = true;
    overview.setPointerCapture(event.pointerId);
    event.preventDefault();
  }
});
overview.addEventListener("pointermove", (event) => {
  if (!view) return;
  const x = event.offsetX,
    y = event.offsetY;
  if (dragging) {
    const part = 1 - (y - view.top) / (view.h - view.top - view.bottom);
    return setLimit(tidy(FLOOR * Math.pow(view.far / FLOOR, Math.min(Math.max(part, 0), 1))));
  }
  const found = nearest(x, y);
  overview.style.cursor = found ? "pointer" : onLine(x, y) ? "ns-resize" : "default";
  if (found !== hover) {
    hover = found;
    drawOverview();
    showTip();
  }
});
function showTip() {
  const tip = $("tip");
  tip.hidden = !hover;
  if (!hover) return;
  tip.replaceChildren(
    el("p", about(hover.miss_distance) + " away"),
    el("p", hover.name),
    el("p", minutes(hover.time) + " UTC"),
  );
  const x = view.px(hover.ms),
    y = view.py(hover.miss_distance);
  tip.style.left = (x > view.w - 220 ? x - tip.offsetWidth - 16 : x + 16) + "px";
  tip.style.top = Math.max(0, Math.min(y - 30, view.h - tip.offsetHeight)) + "px";
}
overview.addEventListener("pointerup", (event) => {
  if (dragging) {
    dragging = false;
    return;
  }
  const found = nearest(event.offsetX, event.offsetY);
  if (found) {
    if (found.miss_distance > limit) setLimit(Math.min(100, Math.ceil(found.miss_distance)));
    select(found, true);
  }
});
overview.addEventListener("pointercancel", () => {
  dragging = false;
});
overview.addEventListener("pointerleave", () => {
  if (hover) {
    hover = null;
    showTip();
    drawOverview();
  }
});
overview.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const list = pool.filter((c) => c.miss_distance <= limit).sort((a, b) => a.ms - b.ms);
  if (!list.length) return;
  const at = list.indexOf(selected);
  select(
    list[at < 0 ? 0 : (at + (event.key === "ArrowRight" ? 1 : -1) + list.length) % list.length],
    false,
  );
});

async function select(c, move) {
  selected = c;
  pairData = null;
  document.querySelectorAll("#rows tr").forEach((row) => {
    row.className = Number(row.dataset.id) === c.id ? "on" : "";
  });
  drawOverview();
  $("detail").hidden = false;
  $("detail-title").textContent = c.name;
  $("detail-title").className = "obj-b";
  $("detail-time").textContent =
    "Passes about " +
    about(c.miss_distance) +
    " from " +
    origin.satellites[result.chosen].name +
    " on " +
    minutes(c.time) +
    " UTC.";
  describeSelected();
  drawPair();
  drawOrbit();
  if (move && matchMedia("(max-width: 62rem)").matches) {
    $("detail-title").focus({ preventScroll: true });
    $("detail").scrollIntoView({ block: "start" });
  }
  try {
    const data = !origin.pairs
      ? await ask("/api/pair", {
          catalogue: origin.id,
          chosen: result.chosen,
          other: c.index,
          time: c.time,
          relative_speed: c.relative_speed,
        })
      : origin.pairs[c.id];
    if (selected !== c) return;
    pairData = data;
    aim();
    drawPair();
    drawOrbit();
  } catch (problem) {
    if (selected === c)
      $("detail-time").textContent = "The charts could not be drawn. " + problem.message;
  }
}
function describeSelected() {
  const c = selected;
  const facts = [
    ["Distance", c.miss_distance.toFixed(2) + " km"],
    ["Time (UTC)", stamp(c.time)],
    ["Up or down (radial)", signedKm(c.radial)],
    ["Ahead or behind (along-track)", signedKm(c.along_track)],
    ["Sideways (cross-track)", signedKm(c.cross_track)],
    ["Relative speed", c.relative_speed.toFixed(2) + " km/s"],
    ["Data age, " + origin.satellites[result.chosen].name, age(c.days_from_epoch_chosen)],
    ["Data age, " + c.name, age(c.days_from_epoch_other)],
  ];
  $("detail-facts").replaceChildren(...facts.flatMap(([k, v]) => [el("dt", k), el("dd", v)]));
}
$("back").addEventListener("click", () => {
  $("rows").scrollIntoView({ block: "start" });
});

function drawPair() {
  const [g, w, h] = canvas2d($("pair"));
  if (!pairData || !w) return;
  const values = pairData.distances,
    known = values.filter((v) => v !== null),
    half = pairData.half;
  const high = Math.max(...known);
  const step =
    [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find(
      (s) => high / s <= 4,
    ) || 10000;
  const left = 46,
    right = 8,
    top = 12,
    bottom = 26;
  const px = (k) => left + (k / (values.length - 1)) * (w - left - right),
    py = (d) => h - bottom - (d / high) * (h - top - bottom);
  g.textBaseline = "middle";
  g.lineWidth = 1;
  for (let d = 0; d <= high; d += step) {
    const y = Math.round(py(d)) + 0.5;
    g.strokeStyle = d === 0 ? INK["line-strong"] : INK.line;
    g.beginPath();
    g.moveTo(left, y);
    g.lineTo(w - right, y);
    g.stroke();
    g.fillStyle = INK.muted;
    g.textAlign = "right";
    g.fillText(Number(d.toFixed(1)).toLocaleString("en"), left - 8, y);
  }
  g.textAlign = "left";
  g.fillText(
    half >= 180 ? "−" + Math.round(half / 60) + " min" : "−" + Math.round(half) + " s",
    left,
    h - 9,
  );
  g.textAlign = "center";
  g.fillText("closest", px((values.length - 1) / 2), h - 9);
  g.textAlign = "right";
  g.fillText(
    half >= 180 ? "+" + Math.round(half / 60) + " min" : "+" + Math.round(half) + " s",
    w - right,
    h - 9,
  );
  g.strokeStyle = INK["object-b"];
  g.lineWidth = 2;
  g.lineJoin = "round";
  g.beginPath();
  let pen = false;
  values.forEach((v, k) => {
    if (v === null) {
      pen = false;
      return;
    }
    if (pen) g.lineTo(px(k), py(v));
    else g.moveTo(px(k), py(v));
    pen = true;
  });
  g.stroke();
  diamond(g, px((values.length - 1) / 2), py(selected.miss_distance), 5);
  g.fillStyle = INK["object-b"];
  g.fill();
  $("pair").setAttribute(
    "aria-label",
    "Distance falls to " +
      km(selected.miss_distance) +
      " at the closest moment, over " +
      Math.round(2 * half) +
      " seconds.",
  );
}

let turn = 0,
  tilt = 0.4;
function aim() {
  const at = pairData.orbits[0][90];
  if (!at) return;
  turn = Math.atan2(at[1], at[0]) - 0.6;
  tilt = Math.max(-1.2, Math.min(1.2, Math.atan2(at[2], Math.hypot(at[0], at[1])) + 0.25));
}
function drawOrbit() {
  const [g, w, h] = canvas2d($("orbit"));
  if (!pairData || !w) return;
  const points = pairData.orbits.flat().filter(Boolean);
  const reach = Math.max(...points.map((p) => Math.hypot(...p))),
    scale = (Math.min(w, h) / 2 - 12) / reach,
    R = 6378.137;
  const ct = Math.cos(turn),
    st = Math.sin(turn),
    ci = Math.cos(tilt),
    si = Math.sin(tilt);

  const see = ([x, y, z]) => {
    const a = x * ct + y * st,
      b = -x * st + y * ct;
    return [w / 2 + b * scale, h / 2 - (z * ci - a * si) * scale, a * ci + z * si];
  };
  const hidden = ([x, y, d]) => d < 0 && Math.hypot(x - w / 2, y - h / 2) < R * scale;

  const spin =
    (((280.46061837 + 360.98564736629 * (selected.ms / 864e5 - 10957.5)) % 360) * Math.PI) / 180;
  NMEarth.draw(
    g,
    w / 2,
    h / 2,
    R * scale,
    { right: [-st, ct, 0], up: [-si * ct, -si * st, ci], eye: [ci * ct, ci * st, si] },
    spin,
  );
  pairData.orbits.forEach((orbit, which) => {
    g.strokeStyle = INK[which ? "object-b" : "object-a"];
    g.lineWidth = 2;
    for (let k = 1; k < orbit.length; k++) {
      if (!orbit[k] || !orbit[k - 1]) continue;
      const p = see(orbit[k - 1]),
        q = see(orbit[k]);
      g.globalAlpha = hidden(p) ? 0.12 : p[2] < 0 ? 0.4 : 1;
      g.beginPath();
      g.moveTo(p[0], p[1]);
      g.lineTo(q[0], q[1]);
      g.stroke();
    }
  });
  g.globalAlpha = 1;
  const a = pairData.orbits[0][90];
  if (a) {
    const p = see(a);
    g.globalAlpha = hidden(p) ? 0.25 : 1;
    g.fillStyle = INK["object-a"];
    g.beginPath();
    g.arc(p[0], p[1], 5, 0, 7);
    g.fill();
    diamond(g, p[0], p[1], 11);
    g.strokeStyle = INK["object-b"];
    g.lineWidth = 2;
    g.stroke();
    g.globalAlpha = 1;
  }
  $("orbit").setAttribute(
    "aria-label",
    "Orbits of " +
      origin.satellites[result.chosen].name +
      " and " +
      selected.name +
      " around the Earth. Arrow keys turn the view.",
  );
}
let grip = null;
$("orbit").addEventListener("pointerdown", (event) => {
  grip = [event.clientX, event.clientY];
  $("orbit").setPointerCapture(event.pointerId);
});
$("orbit").addEventListener("pointermove", (event) => {
  if (!grip) return;
  turnBy((event.clientX - grip[0]) * -0.008, (event.clientY - grip[1]) * 0.008);
  grip = [event.clientX, event.clientY];
});
for (const type of ["pointerup", "pointercancel"])
  $("orbit").addEventListener(type, () => {
    grip = null;
  });
$("orbit").addEventListener("keydown", (event) => {
  const by = {
    ArrowLeft: [-0.12, 0],
    ArrowRight: [0.12, 0],
    ArrowUp: [0, 0.12],
    ArrowDown: [0, -0.12],
  }[event.key];
  if (by) {
    event.preventDefault();
    turnBy(...by);
  }
});
function turnBy(a, b) {
  turn += a;
  tilt = Math.max(-1.55, Math.min(1.55, tilt + b));
  drawOrbit();
}

$("csv").addEventListener("click", () => {
  const cell = (value) => {
    let text = String(value ?? "");
    if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return /[",\n\r]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  const sat = origin.satellites[result.chosen];
  const head = [
    "rank",
    "satellite",
    "satellite_number",
    "object",
    "object_number",
    "closest_time_utc",
    "miss_distance_km",
    "radial_km",
    "along_track_km",
    "cross_track_km",
    "relative_speed_km_s",
    "satellite_tle_age_days",
    "object_tle_age_days",
    "at_window_edge",
    "risk_by_distance_not_probability",
    "risk_limit_km",
    "threshold_km",
    "method",
    "orbit_data",
  ];
  const rows = shown.map((c, k) => [
    k + 1,
    sat.name,
    sat.satCatNo,
    c.name,
    c.satCatNo,
    c.time,
    c.miss_distance.toFixed(3),
    c.radial.toFixed(3),
    c.along_track.toFixed(3),
    c.cross_track.toFixed(3),
    c.relative_speed.toFixed(3),
    c.days_from_epoch_chosen?.toFixed(2),
    c.days_from_epoch_other?.toFixed(2),
    c.at_window_edge ? "yes" : "no",
    risk(c.miss_distance).toLowerCase(),
    riskLimit,
    limit,
    "SGP4",
    CREDITS[origin.source],
  ]);

  const numeric = new Set([6, 7, 8, 9, 10, 11, 12]);
  const text = [head, ...rows]
    .map((row) => row.map((v, i) => (numeric.has(i) ? (v ?? "") : cell(v))).join(","))
    .join("\r\n");
  const link = el("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  link.download = "close_approaches_" + sat.satCatNo + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(redraw, 80);
});
function redraw() {
  if (result && !$("results").hidden) {
    drawOverview();
    if (selected) {
      drawPair();
      drawOrbit();
    }
  }
}
document.fonts.ready.then(redraw);

const wanted = (new URLSearchParams(location.search).get("satellite") || "").trim().slice(0, 100);

if (!ONLINE) {
  $("offline").hidden = false;
  $("use-spacetrack").hidden = true;
  if (wanted) box.value = wanted;
} else if (wanted) {
  box.value = wanted;
  loadCelestrak().then(async () => {
    if (!catalogue || box.value !== wanted) return;
    startWhenPicked = true;
    await useTyped();
  });
}
