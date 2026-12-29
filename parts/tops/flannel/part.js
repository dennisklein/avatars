// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Checked flannel shirt worn open over a crew-neck T-shirt: the torso on broad
// shoulders, a soft collar folded over it, the button band and shoulder seams.
// The check is one pattern in base units, turned a little on each half.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  // The viewer's left half; the right half mirrors it about the canvas centre.
  const FRONT = "M250,528 C196,540 112,552 72,602 C44,640 36,724 32,820 L262,820 C262,740 256,650 236,582 Z";
  const COLLAR = "M250,506 C232,512 214,528 206,548 L198,598 C212,606 226,600 238,588 C246,570 250,548 254,524 Z";

  A.parts.register("tops/flannel", {
    build(ctx) {
      const { el } = ctx;
      const c = (role) => ctx.color(role);
      const W = ctx.base.canvas[0];

      // One repeat of the check: broad bands, their crossings, dark and fine lines.
      const check = (name, turn) => {
        const p = el("pattern", { id: ctx.id(name), width: 96, height: 96, patternUnits: "userSpaceOnUse", patternTransform: `rotate(${turn})` }, ctx.defs);
        el("rect", { x: 0, y: 0, width: 96, height: 96, fill: c("top.light") }, p);
        el("rect", { x: 0, y: 0, width: 44, height: 96, fill: c("top.base"), opacity: 0.6 }, p);
        el("rect", { x: 0, y: 0, width: 96, height: 44, fill: c("top.base"), opacity: 0.6 }, p);
        for (const k of [4, 40]) {
          el("rect", { x: k - 2, y: 0, width: 4, height: 96, fill: c("top.stripe"), opacity: 0.65 }, p);
          el("rect", { x: 0, y: k - 2, width: 96, height: 4, fill: c("top.stripe"), opacity: 0.65 }, p);
        }
        el("rect", { x: 69, y: 0, width: 3, height: 96, fill: c("top.stripe-fine"), opacity: 0.8 }, p);
        el("rect", { x: 0, y: 69, width: 96, height: 3, fill: c("top.stripe-fine"), opacity: 0.8 }, p);
      };
      check("check", 7);
      check("collar", -24);

      const top = ctx.slot("top");
      // The T-shirt with its neck rib.
      el("path", { d: "M240,530 C250,584 350,584 360,530 L400,600 L370,820 L230,820 L200,600 Z", fill: c("top.inner") }, top);
      el("path", { d: "M242,536 C254,586 346,586 358,536", fill: "none", stroke: c("top.inner-shade"), "stroke-width": 9, "stroke-linecap": "round" }, top);

      for (const g of [el("g", {}, top), el("g", { transform: `translate(${W},0) scale(-1,1)` }, top)]) {
        el("path", { d: "M236,582 C258,650 266,740 268,820 L250,820 L230,600 Z", fill: c("top.dark"), opacity: 0.55 }, g);
        el("path", { d: FRONT, fill: ctx.url("check"), stroke: c("top.dark"), "stroke-width": 2.5, "stroke-linejoin": "round" }, g);
        // Button band.
        el("path", { d: "M216,592 C236,660 240,740 240,820", fill: "none", stroke: c("top.seam"), "stroke-width": 2.5, "stroke-dasharray": "5 4" }, g);
        // Shoulder seam and armhole.
        el("path", { d: "M200,556 C160,568 126,580 100,604 C84,640 78,690 78,740", fill: "none", stroke: c("top.dark"), "stroke-width": 3, "stroke-linecap": "round", opacity: 0.45 }, g);
        el("path", { d: COLLAR, fill: ctx.url("collar"), stroke: c("top.dark"), "stroke-width": 2.5, "stroke-linejoin": "round" }, g);
      }
      for (const y of [668, 748]) el("circle", { cx: 247 + (y - 668) * 0.05, cy: y, r: 5.5, fill: c("top.button"), stroke: c("top.dark"), "stroke-width": 1.5 }, top);

      // The sleeves, rolled at the cuff: elbow and shoulder at the origin.
      const line = { stroke: c("top.dark"), "stroke-width": 2.5, "stroke-linejoin": "round" };
      for (const suffix of ["", "-left"]) {
        // The upper arm has no line at the shoulder, where it joins the torso.
        el("path", { d: "M-42,10 L-40,-100 L40,-100 L42,10 Z", fill: ctx.url("check") }, ctx.slot("upper-arm" + suffix));
        el("path", Object.assign({ d: "M-42,10 L-40,-100 M40,-100 L42,10", fill: "none" }, line), ctx.slot("upper-arm" + suffix));
        el("path", Object.assign({ d: "M-35,-176 C-37,-110 -42,-50 -42,0 A42,42 0 0 0 42,0 C42,-50 37,-110 35,-176 Z", fill: ctx.url("check") }, line), ctx.slot("sleeve" + suffix));
        const cuff = ctx.slot("cuff" + suffix);
        el("rect", Object.assign({ x: -40, y: -14, width: 80, height: 32, rx: 9, fill: ctx.url("collar") }, line), cuff);
        el("path", { d: "M-36,10 L36,10", fill: "none", stroke: c("top.seam"), "stroke-width": 2, "stroke-dasharray": "5 4" }, cuff);
      }
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
