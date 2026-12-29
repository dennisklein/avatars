// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Anime hands for the gestures: an open hand, a pointing finger, a thumbs-up and
// one to five raised fingers. The wrist is at the hand bone's origin and the
// fingers point up; the base turns the hand and says in pose.arms which one shows.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  // Fingers from the index to the little one: x at the knuckles, length, turn.
  const SPREAD = [[-18, 42, -10], [-5, 50, -2], [8, 47, 4], [21, 37, 11]];
  const KNUCKLES = -48;
  const PALM = "M-25,6 C-30,-18 -30,-42 -25,-54 C-10,-60 14,-60 27,-54 C32,-38 31,-16 25,6 Z";
  const THUMB_OUT = "M-22,2 C-34,-20 -54,-32 -58,-46 C-60,-56 -48,-60 -41,-51 C-32,-40 -26,-36 -18,-32 Z";
  const THUMB_IN = "M-27,-14 C-30,-32 -12,-36 8,-30 C16,-26 14,-16 4,-16 C-8,-16 -14,-8 -27,-14 Z";
  const THUMB_UP = "M-20,-46 C-25,-66 -22,-92 -13,-104 C-4,-110 5,-102 3,-90 C1,-76 4,-62 8,-50 Z";
  const FIST = "M-28,4 C-32,-20 -32,-44 -24,-54 L26,-54 C32,-40 32,-14 26,4 Z";

  A.parts.register("hands/anime", {
    build(ctx) {
      const { el } = ctx;
      const skin = { fill: ctx.color("skin.base"), stroke: ctx.color("skin.line"), "stroke-width": 2.5, "stroke-linejoin": "round" };
      const path = (d, g) => el("path", Object.assign({ d }, skin), g);
      const finger = ([x, len, rot], g) => el("rect", Object.assign({ x: x - 7.5, y: KNUCKLES - len, width: 15, height: len + 14, rx: 7.5, transform: `rotate(${rot},${x},${KNUCKLES})` }, skin), g);
      const folded = (x, g) => el("rect", Object.assign({ x: x - 7.5, y: -60, width: 15, height: 30, rx: 7.5 }, skin), g);
      const crease = (g) => el("path", { d: "M-10,-32 C0,-27 10,-27 17,-32", fill: "none", stroke: ctx.color("skin.line"), "stroke-width": 2, opacity: 0.7 }, g);

      const draw = {
        open(g) {
          path(THUMB_OUT, g);
          SPREAD.forEach((f) => finger(f, g));
          path(PALM, g);
          crease(g);
        },
        point(g) {
          finger([-17, 58, -2], g);
          path(PALM, g);
          [-3, 10, 22].forEach((x) => folded(x, g));
          path(THUMB_IN, g);
        },
        thumb(g) {
          path(THUMB_UP, g);
          path(FIST, g);
          for (const y of [-46, -32, -18, -4]) el("rect", Object.assign({ x: -4, y: y - 7, width: 40, height: 15, rx: 7.5 }, skin), g);
        },
      };
      // One to four fingers from the index on; five is the open hand.
      const RAISED = [[-17, 54, -9], [-3, 58, 4], [10, 53, 11], [22, 42, 19]];
      for (let n = 1; n <= 4; n++) {
        draw[`count-${n}`] = (g) => {
          RAISED.slice(0, n).forEach((f) => finger(f, g));
          path(PALM, g);
          RAISED.slice(n).forEach((f) => folded(f[0], g));
          path(THUMB_IN, g);
        };
      }

      const hands = [];
      for (const [side, slot] of [["left", "hand-left"], ["right", "hand"]]) {
        const shapes = {};
        for (const name in draw) draw[name]((shapes[name] = el("g", { display: "none" }, ctx.slot(slot))));
        hands.push({ side, shapes });
      }
      return hands;
    },

    update(ctx, pose, hands) {
      for (const { side, shapes } of hands) {
        const arm = (pose.arms || {})[side];
        let show = arm && arm.shape;
        if (show === "count") show = arm.count >= 5 ? "open" : `count-${Math.max(1, Math.round(arm.count))}`;
        for (const name in shapes) shapes[name].setAttribute("display", name === show ? "inline" : "none");
      }
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
