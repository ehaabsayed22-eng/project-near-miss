(function () {
  "use strict";
  const R = window.NM_RESULTS,
    S = R.satellites,
    canvas = document.getElementById("globe");
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const flagged = R.pairs.find((p) => p.original.flagged),
    blue = css("--object-a"),
    red = css("--object-b"),
    tracks = [];
  const metres = (p) => p.tracks.map((t) => Float32Array.from(t, (v) => v * 1000));
  const spin = (t) =>
    (((280.46061837 + 360.98564736629 * (Date.parse(t) / 86400000 + 2440587.5 - 2451545)) % 360) *
      Math.PI) /
    180;
  R.pairs.forEach((p) => {
    if (p !== flagged)
      metres(p).forEach((t) => tracks.push({ pts: t, color: css("--line-strong"), width: 1 }));
  });
  const [a, b] = metres(flagged);
  tracks.push({ pts: a, color: blue, width: 2 }, { pts: b, color: red, width: 2, dash: [7, 6] });
  const globe = new window.Globe(canvas, {
    az: Math.atan2(a[1], a[0]) - 0.5,
    el: Math.max(-0.6, Math.min(0.6, Math.asin(a[2] / Math.hypot(a[0], a[1], a[2])) + 0.1)),
    range: 7.9e6,
  });
  globe.set({
    spin: spin(flagged.sgp4.time),
    tracks,
    points: [
      { at: b, color: red, shape: "diamond", size: 7, label: S[flagged.b].name, dy: 20 },
      { at: a, color: blue, size: 4.5, label: S[flagged.a].name, dy: -8 },
    ],
  });
})();
