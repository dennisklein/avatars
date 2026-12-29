// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Panto glasses: acetate rims, straighter on top and round below, that fade from
// a dark brow line to a light lower rim, a keyhole bridge and end pieces. The
// eyewear slot moves with the features, so the rims stay on the eyes; the
// glint keeps its angle on screen and slides against the head's turn.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  // The lens in the frame of the viewer's left eye (outer side on -x).
  const CY = 330;
  const LENS = "M-56,-34 C-42,-49 28,-52 51,-39 C61,-28 57,10 44,31 C29,54 -19,58 -38,35 C-54,16 -62,-20 -56,-34 Z";
  const LENSES = [[226, 1], [374, -1]];

  A.parts.register("eyewear/panto-glasses", {
    build(ctx) {
      const { el } = ctx;
      const c = (role) => ctx.color(role);
      const slot = ctx.slot("eyewear");
      const rim = el("linearGradient", { id: ctx.id("rim"), gradientUnits: "userSpaceOnUse", x1: 0, y1: -40, x2: 0, y2: 48 }, ctx.defs);
      el("stop", { offset: "0.35", "stop-color": c("eyewear.frame") }, rim);
      el("stop", { offset: "1", "stop-color": c("eyewear.frame-light") }, rim);
      const temple = el("linearGradient", { id: ctx.id("temple"), gradientUnits: "userSpaceOnUse", x1: -56, y1: 0, x2: -82, y2: 0 }, ctx.defs);
      el("stop", { offset: "0.4", "stop-color": c("eyewear.frame") }, temple);
      el("stop", { offset: "1", "stop-color": c("eyewear.frame"), "stop-opacity": "0" }, temple);

      const glints = [];
      for (const [cx, flip] of LENSES) {
        const at = `translate(${cx},${CY}) scale(${flip},1)`;
        const clip = el("clipPath", { id: ctx.id(`lens-${flip}`) }, ctx.defs);
        el("path", { d: LENS, transform: at }, clip);
        el("path", { d: LENS, transform: at, fill: c("eyewear.lens"), opacity: 0.1 }, slot);
        const glint = el("g", {}, el("g", { "clip-path": ctx.url(`lens-${flip}`) }, slot));
        el("path", { d: `M${cx + 4},${CY - 14} L${cx + 34},${CY - 56} L${cx + 47},${CY - 56} L${cx + 17},${CY - 14} Z`, fill: c("eyewear.glint"), opacity: 0.3 }, glint);
        glints.push({ node: glint, cx });
        const g = el("g", { transform: at }, slot);
        el("path", { d: "M-57,-29 L-86,-30", fill: "none", stroke: ctx.url("temple"), "stroke-width": 9 }, g);
        el("path", { d: LENS, fill: "none", stroke: ctx.url("rim"), "stroke-width": 7, "stroke-linejoin": "round" }, g);
        el("path", { d: "M-63,-39 L-50,-40 L-49,-22 L-61,-20 Z", fill: c("eyewear.frame"), stroke: c("eyewear.frame"), "stroke-width": 3, "stroke-linejoin": "round" }, g);
      }
      el("path", { d: `M281,${CY - 20} C289,${CY - 31} 311,${CY - 31} 319,${CY - 20}`, fill: "none", stroke: c("eyewear.frame"), "stroke-width": 7.5, "stroke-linecap": "round" }, slot);
      return glints;
    },

    update(ctx, pose, glints) {
      const { f1 } = ctx.math;
      const hd = pose.head;
      for (const g of glints) {
        g.node.setAttribute("transform", `rotate(${(-hd.rot).toFixed(2)},${g.cx},${CY}) translate(${f1(-hd.yaw * 9)},0)`);
      }
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
