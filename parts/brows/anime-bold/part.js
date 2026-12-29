// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Bold anime brows: straight, thick strokes that rise, frown and tilt with the
// mood.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  A.parts.register("brows/anime-bold", {
    build(ctx) {
      const color = ctx.color("brows.color");
      const slot = ctx.slot("brows");
      return [[226, 1], [374, -1]].map(([cx, flip]) => ({
        cx,
        flip,
        node: ctx.el("path", { d: "M-42,8 C-26,-7 4,-9 34,-3 C36,2 36,6 34,9 C8,3 -20,4 -42,8 Z", fill: color, stroke: color, "stroke-width": 3, "stroke-linejoin": "round" }, slot),
      }));
    },

    update(ctx, pose, brows) {
      const { f1 } = ctx.math;
      const e = pose.expr;
      const y = 256 - e.brow * 14 + (1 - Math.min(1, e.eye)) * 4;
      const tilt = e.browTilt * 14 + (e.brow < 0 ? e.brow * 6 : 0);
      for (const b of brows) b.node.setAttribute("transform", `translate(${b.cx},${f1(y)}) scale(${b.flip},1) rotate(${(-tilt).toFixed(2)},20,0)`);
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
