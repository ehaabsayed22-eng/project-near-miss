(function () {
  "use strict";
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var seen = new IntersectionObserver(
    function (list) {
      list.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.remove("wait");
          seen.unobserve(e.target);
        }
      });
    },
    { rootMargin: "0px 0px -12% 0px" },
  );
  document.querySelectorAll("main > .section + .section").forEach(function (s) {
    s.classList.add("wait");
    seen.observe(s);
  });

  document.querySelectorAll(".qa details").forEach(function (box) {
    var head = box.querySelector("summary"),
      run = null;
    head.addEventListener("click", function (e) {
      e.preventDefault();
      var from = box.offsetHeight,
        closing = box.open && !box.classList.contains("closing");
      if (run) run.cancel();
      box.open = true;
      box.classList.toggle("closing", closing);
      var to = closing ? head.offsetHeight + 1 : box.offsetHeight;
      run = box.animate(
        { height: [from + "px", to + "px"] },
        { duration: 350, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
      );
      run.onfinish = function () {
        run = null;
        if (closing) {
          box.open = false;
          box.classList.remove("closing");
        }
      };
    });
  });
})();
