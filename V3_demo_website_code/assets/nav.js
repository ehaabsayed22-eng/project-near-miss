(function () {
  "use strict";
  var bar = document.querySelector(".site-head"),
    tops = document.querySelectorAll("main > section");
  var links = [].slice.call(document.querySelectorAll('.site-nav a[href^="#"]')),
    under = { introduction: "project", tle: "project", code: "project" };
  function update() {
    bar.classList.toggle("at-top", window.scrollY < 24);
    if (!links.length) return;
    var current = null;
    tops.forEach(function (s) {
      if (s.getBoundingClientRect().top < window.innerHeight * 0.4) current = s;
    });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2)
      current = tops[tops.length - 1];
    links.forEach(function (a) {
      a.classList.toggle(
        "here",
        current !== null && a.getAttribute("href") === "#" + (under[current.id] || current.id),
      );
    });
  }
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  update();
})();

(function () {
  "use strict";
  var nav = document.querySelector(".site-nav"),
    room = nav.parentNode,
    home = document.querySelector(".brand").getAttribute("href"),
    root = home.replace("index.html", "");
  var main = document.querySelector('.brand[aria-current="page"]') ? "" : home;
  var BOXES = {
    Project: {
      groups: [
        [
          "About the project",
          [
            ["Introduction", "Why close passes matter", main + "#introduction"],
            ["Project description", "What the project does, in short", main + "#project"],
            ["TLE format", "What every number means", main + "#tle"],
            ["Code", "Read it on GitHub", main + "#code"],
          ],
        ],
        [
          "How it works, step by step",
          [
            ["1. Parse", "Read the orbit data", root + "stages/parse.html"],
            ["2. Convert", "Find position and speed", root + "stages/convert.html"],
            ["3. Filter", "Skip pairs that stay apart", root + "stages/filter.html"],
            ["4. Propagate", "Move forward seven days", root + "stages/propagate.html"],
            ["5. Detect", "Measure every distance", root + "stages/detect.html"],
            ["6. Visualize", "See the orbits in 3D", root + "stages/visualize.html"],
          ],
        ],
      ],
    },
    "Sample results": {
      columns: 2,
      list: [
        ["The sample data", "Six real satellites", root + "data/index.html#data"],
        ["Which pairs to compare", "The table of ones and zeros", root + "data/index.html#pairs"],
        ["The high risk pair", "Two satellites side by side", root + "data/index.html#high-risk"],
        ["High and low", "The closest passes to LANDSAT 9", root + "data/index.html#levels"],
      ],
    },
    Simulation: {
      columns: 1,
      list: [
        ["Two satellites pass", "Watch them meet on the globe", main + "#simulation"],
        ["In Nova", "The same pass in the Nova app", root + "model/index.html#nova"],
        ["Move through the pass", "Set the time yourself", root + "model/index.html#try"],
      ],
    },
    "Q&A": {
      columns: 1,
      list: [
        ["What do High and Low mean?", "", main + "#question-1"],
        ["Why does the search use SGP4?", "", main + "#question-2"],
        ["Where does the data come from?", "", main + "#question-3"],
        ["Can I use my own data?", "", main + "#question-4"],
      ],
    },
  };
  var open = null,
    wait = 0;
  function place(item) {
    var r = room.getBoundingClientRect(),
      a = item.link.getBoundingClientRect(),
      side = parseFloat(getComputedStyle(room).paddingLeft),
      box = item.box;
    var phone = window.innerWidth <= 768,
      words = document.createRange();
    words.selectNodeContents(item.link);
    var w = words.getBoundingClientRect();
    box.style.width = phone ? r.width - 2 * side + "px" : "";
    box.style.top =
      (phone ? nav.getBoundingClientRect().bottom - r.top + 4 : w.bottom - r.top + 18) + "px";
    var left = phone ? side : (a.left + a.right) / 2 - r.left - box.offsetWidth / 2;
    box.style.left = Math.max(side, Math.min(r.width - side - box.offsetWidth, left)) + "px";
  }
  function show(item) {
    clearTimeout(wait);
    if (open === item) return;
    if (open) hide();
    place(item);
    open = item;
    item.box.classList.add("open");
    item.holder.classList.add("on");
    item.button.setAttribute("aria-expanded", "true");
  }
  function hide() {
    clearTimeout(wait);
    if (!open) return;
    open.box.classList.remove("open");
    open.holder.classList.remove("on");
    open.button.setAttribute("aria-expanded", "false");
    open = null;
  }
  [].slice.call(nav.querySelectorAll("a:not(.button)")).forEach(function (link) {
    var name = link.textContent.trim(),
      what = BOXES[name];
    if (!what) return;
    var item = {
        link: link,
        holder: document.createElement("div"),
        button: document.createElement("button"),
        box: document.createElement("div"),
      },
      inner = document.createElement("div");
    item.holder.className = "item";
    item.box.className = "box";
    item.box.id = "box-" + name.toLowerCase().replace(/[^a-z]+/g, "-");
    item.button.type = "button";
    item.button.setAttribute("aria-expanded", "false");
    item.button.setAttribute("aria-controls", item.box.id);
    item.button.setAttribute("aria-label", "Show the parts of " + name);
    item.button.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';
    function fill(place, list) {
      list.forEach(function (row) {
        var a = document.createElement("a");
        a.className = "go";
        a.href = row[2];
        a.textContent = row[0];
        if (row[1]) {
          var s = document.createElement("span");
          s.textContent = row[1];
          a.appendChild(s);
        }
        a.addEventListener("click", function () {
          hide();
          if (document.activeElement) document.activeElement.blur();
        });
        place.appendChild(a);
      });
    }
    if (what.groups) {
      inner.className = "groups";
      what.groups.forEach(function (part, i) {
        var group = document.createElement("div"),
          title = document.createElement("p");
        title.id = item.box.id + "-" + i;
        title.textContent = part[0];
        group.setAttribute("role", "group");
        group.setAttribute("aria-labelledby", title.id);
        group.appendChild(title);
        fill(group, part[1]);
        inner.appendChild(group);
      });
    } else {
      inner.style.setProperty("--columns", what.columns);
      fill(inner, what.list);
    }
    item.box.appendChild(inner);
    nav.insertBefore(item.holder, link);
    [link, item.button, item.box].forEach(function (e) {
      item.holder.appendChild(e);
    });
    item.holder.addEventListener("pointerenter", function (e) {
      if (e.pointerType === "touch") return;
      clearTimeout(wait);
      wait = setTimeout(
        function () {
          show(item);
        },
        open ? 40 : 90,
      );
    });
    item.holder.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "touch") return;
      clearTimeout(wait);
      wait = setTimeout(hide, 180);
    });
    var touch = false;
    link.addEventListener("pointerdown", function (e) {
      touch = e.pointerType === "touch";
    });
    link.addEventListener("click", function (e) {
      if (touch) {
        e.preventDefault();
        touch = false;
        if (open === item) hide();
        else show(item);
      } else hide();
    });
    item.button.addEventListener("click", function () {
      if (open === item) hide();
      else show(item);
    });
    item.holder.addEventListener("keydown", function (e) {
      var all = [].slice.call(inner.querySelectorAll("a")),
        at = all.indexOf(document.activeElement);
      if (e.key === "Escape" && open) {
        hide();
        link.focus();
      }
      if (e.key === "ArrowDown" || (e.key === "ArrowUp" && at >= 0)) {
        e.preventDefault();
        show(item);
        all[(at + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length].focus();
      }
    });
    item.holder.addEventListener("focusout", function (e) {
      if (open === item && e.relatedTarget && !item.holder.contains(e.relatedTarget)) hide();
    });
  });
  document.addEventListener("pointerdown", function (e) {
    if (open && !open.holder.contains(e.target)) hide();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") hide();
  });
  window.addEventListener("resize", hide);
  window.addEventListener(
    "scroll",
    function () {
      if (
        open &&
        open.box.contains(document.activeElement) === false &&
        !open.holder.matches(":hover")
      )
        hide();
    },
    { passive: true },
  );
})();

(function () {
  "use strict";
  var page = document.documentElement,
    calm = window.matchMedia("(prefers-reduced-motion: reduce)"),
    moved = false;
  function land() {
    var at = location.hash.length > 1 && document.getElementById(location.hash.slice(1)),
      top = 0;
    if (!at) return;
    if (at.tagName === "DETAILS") at.open = true;
    for (var e = at; e; e = e.offsetParent) top += e.offsetTop;
    window.scrollTo(0, top - (parseFloat(getComputedStyle(page).scrollPaddingTop) || 0));
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button || a.target || a.classList.contains("skip")) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.hash.length < 2 || a.href.split("#")[0] !== location.href.split("#")[0]) return;
    if (!document.getElementById(a.hash.slice(1))) return;
    e.preventDefault();
    function go() {
      if (location.hash !== a.hash) location.hash = a.hash;
      land();
    }
    if (document.startViewTransition && !calm.matches) document.startViewTransition(go);
    else go();
  });

  // Late fonts change the height of the page, so a link to a section lands again until the reader moves
  var visit = performance.getEntriesByType("navigation")[0];
  if (visit && visit.type !== "navigate") return;
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach(function (n) {
    window.addEventListener(
      n,
      function () {
        moved = true;
      },
      { passive: true },
    );
  });
  function settle() {
    if (!moved) land();
  }
  settle();
  window.addEventListener("load", settle);
  if (document.fonts) document.fonts.addEventListener("loadingdone", settle);
})();
