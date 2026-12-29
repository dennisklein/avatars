// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Anime face with a broad jaw, a flat chin and ears. Defines the base clip
// "face", which keeps the features and the hair's shadow inside the outline.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  const FACE = "M148,250 C148,330 152,384 182,422 C208,454 252,482 300,482 C348,482 392,454 418,422 C448,384 452,330 452,250 C452,140 384,92 300,92 C216,92 148,140 148,250 Z";
  // The viewer's left ear; the right one mirrors it.
  const EAR = "M154,300 C140,280 118,286 119,314 C120,342 136,368 158,368 Z";

  A.parts.register("face/anime-square", {
    build(ctx) {
      const { el } = ctx;
      el("path", { d: FACE }, ctx.clip("face"));

      const blushGrad = el("radialGradient", { id: ctx.id("blush") }, ctx.defs);
      el("stop", { offset: "0", "stop-color": ctx.color("skin.blush"), "stop-opacity": "0.5" }, blushGrad);
      el("stop", { offset: "1", "stop-color": ctx.color("skin.blush"), "stop-opacity": "0" }, blushGrad);

      const face = ctx.slot("face");
      const W = ctx.base.canvas[0];
      for (const g of [el("g", {}, face), el("g", { transform: `translate(${W},0) scale(-1,1)` }, face)]) {
        el("path", { d: EAR, fill: ctx.color("skin.base"), stroke: ctx.color("skin.line"), "stroke-width": 2.5, "stroke-linejoin": "round" }, g);
        el("path", { d: "M148,306 C136,298 128,306 131,320 C134,326 140,326 142,334", fill: "none", stroke: ctx.color("skin.shade"), "stroke-width": 5, "stroke-linecap": "round" }, g);
      }
      el("path", { d: FACE, fill: ctx.color("skin.base") }, face);
      el("path", { d: "M150,320 C153,366 162,396 182,422 C208,454 252,482 300,482 C348,482 392,454 418,422 C438,396 447,366 450,320", fill: "none", stroke: ctx.color("skin.line"), "stroke-width": 2.5, "stroke-linecap": "round", opacity: 0.55 }, face);

      const blush = ctx.slot("blush");
      return ["212", "388"].map((cx) => el("ellipse", { cx, cy: 384, rx: 36, ry: 15, fill: ctx.url("blush") }, blush));
    },

    update(ctx, pose, cheeks) {
      const bl = ctx.math.clamp(pose.expr.blush, 0, 1).toFixed(2);
      for (const c of cheeks) c.setAttribute("opacity", bl);
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
