// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Manga symbols: stars, a question mark, short strokes of resolve, a tear, a
// drop of sweat, rising z's and blush lines. Each grows and shrinks with its
// expression parameter and moves a little with time.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  const STAR = "M0,-34 C4,-8 8,-4 34,0 C8,4 4,8 0,34 C-4,8 -8,4 -34,0 C-8,-4 -4,-8 0,-34 Z";
  const DROP = "M0,-34 C18,-4 22,8 22,18 A22,22 0 0 1 -22,18 C-22,8 -18,-4 0,-34 Z";
  // Position, size and a phase for the twinkle or the strokes.
  const STARS = [[96, 128, 0.95, 0], [496, 84, 1.25, 2.1], [532, 196, 0.75, 4.2]];
  const STROKES = [[78, 176, -58], [62, 240, -82], [70, 306, -106]];

  A.parts.register("symbols/anime", {
    build(ctx) {
      const { el } = ctx;
      const slot = ctx.slot("symbols");
      const c = (name) => ctx.color(`symbol.${name}`);
      const group = (key) => el("g", { "data-symbol": key, display: "none" }, slot);
      const r = {};

      r.sparkle = group("sparkle");
      r.stars = STARS.map(() => el("path", { d: STAR, fill: c("sparkle") }, r.sparkle));

      r.question = group("question");
      r.mark = el("g", {}, r.question);
      el("path", { d: "M-24,-30 C-24,-62 26,-62 26,-28 C26,-4 0,-4 0,24", fill: "none", stroke: c("question"), "stroke-width": 19, "stroke-linecap": "round", "stroke-linejoin": "round" }, r.mark);
      el("circle", { cx: 0, cy: 54, r: 11.5, fill: c("question") }, r.mark);

      r.resolve = group("resolve");
      r.strokes = STROKES.map(() => el("rect", { x: -5, y: -40, width: 10, height: 44, rx: 5, fill: c("resolve") }, r.resolve));

      r.tear = group("tear");
      r.tearDrop = el("path", { d: DROP, fill: c("tear") }, r.tear);
      r.sweat = group("sweat");
      r.sweatDrop = el("path", { d: DROP, fill: c("sweat") }, r.sweat);

      r.doze = group("doze");
      r.zs = [0, 1].map(() => el("path", { d: "M-20,-22 L20,-22 L-20,22 L20,22", fill: "none", stroke: c("doze"), "stroke-width": 12, "stroke-linecap": "round", "stroke-linejoin": "round" }, r.doze));

      r.flush = group("flush");
      for (const x of [192, 208, 224, 376, 392, 408]) el("path", { d: `M${x},384 l-8,17`, fill: "none", stroke: c("flush"), "stroke-width": 4.5, "stroke-linecap": "round" }, r.flush);
      return r;
    },

    update(ctx, pose, r) {
      const { clamp, f1 } = ctx.math;
      const e = pose.expr;
      const t = pose.t;
      const amount = Object.assign({ flush: (e.blush - 1) / 0.8 }, e);
      const k = {};
      for (const key of ["sparkle", "question", "resolve", "tear", "sweat", "doze", "flush"]) {
        k[key] = clamp(amount[key] || 0, 0, 1);
        r[key].setAttribute("display", k[key] > 0.02 ? "inline" : "none");
      }
      const place = (node, x, y, rot, scale) => node.setAttribute("transform", `translate(${f1(x)},${f1(y)}) rotate(${f1(rot)}) scale(${Math.max(scale, 0.01).toFixed(3)})`);
      STARS.forEach(([x, y, size, phase], i) => place(r.stars[i], x, y, Math.sin(t * 1.7 + phase) * 8, k.sparkle * size * (0.86 + 0.14 * Math.sin(t * 4 + phase))));
      place(r.mark, 498, 122, 14 + Math.sin(t * 2.2) * 5, k.question * 0.95);
      STROKES.forEach(([x, y, rot], i) => place(r.strokes[i], x, y, rot, k.resolve * (0.94 + 0.06 * Math.sin(t * 7 + i))));
      place(r.tearDrop, 200, 392 + Math.sin(t * 1.6) * 3, 0, k.tear * 0.62);
      place(r.sweatDrop, 482, 168 + Math.sin(t * 1.9) * 5, 14, k.sweat * 1.15);
      // Each z rises, grows and starts again; the two are half a cycle apart.
      r.zs.forEach((z, i) => {
        const p = (t / 2.6 + i * 0.5) % 1;
        place(z, 440 + p * 78, 128 - p * 92, 8, k.doze * (0.45 + 0.75 * p) * clamp(Math.min(p / 0.15, (1 - p) / 0.15), 0, 1));
      });
      r.flush.setAttribute("opacity", k.flush.toFixed(2));
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
