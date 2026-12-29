// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Calm anime eyes: lower and narrower than the large ones, a gradient iris with
// two highlights, a plain upper lash without a wing, a lower lid that rises
// when squinting, and closed and happy (^) lids for blinks, winks and joy.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  // Eye geometry in local coordinates (eye center at 0,0; outer corner on -x).
  const EYE_WHITE = "M-41,4 C-36,-19 -12,-31 14,-30 C31,-29 40,-18 41,-6 C41,14 30,31 4,33 C-20,35 -37,22 -41,4 Z";
  // A little larger than the white, so no rim of it shows under a raised lid.
  const LID_AREA = "M-44,4 C-39,-21 -13,-34 14,-33 C33,-32 43,-20 44,-6 C44,16 32,34 4,36 C-22,38 -40,24 -44,4 Z";
  const UPPER_LASH = "M-45,6 C-40,-20 -13,-34 14,-33 C31,-32 41,-20 42,-8";
  const LOWER_LASH = "M-22,32 C-10,37 6,37 20,31";
  const CLOSED_LID = "M-44,8 C-28,24 -2,28 20,23 C31,20 38,14 41,7";
  const HAPPY_LID = "M-41,18 C-27,-8 17,-10 36,14";

  A.parts.register("eyes/anime-calm", {
    build(ctx) {
      const { el } = ctx;
      const c = (role) => ctx.color(role);
      const irisGrad = el("linearGradient", { id: ctx.id("iris"), x1: 0, y1: 0, x2: 0, y2: 1 }, ctx.defs);
      el("stop", { offset: "0", "stop-color": c("eyes.iris-top") }, irisGrad);
      el("stop", { offset: "0.55", "stop-color": c("eyes.iris-mid") }, irisGrad);
      el("stop", { offset: "1", "stop-color": c("eyes.iris-low") }, irisGrad);
      const eyeClip = el("clipPath", { id: ctx.id("clip") }, ctx.defs);
      el("path", { d: EYE_WHITE }, eyeClip);
      el("path", { d: LID_AREA }, el("clipPath", { id: ctx.id("lid") }, ctx.defs));

      const slot = ctx.slot("eyes");
      const eyes = [];
      for (const side of ["L", "R"]) {
        const cx = side === "L" ? 226 : 374;
        const flip = side === "L" ? 1 : -1;
        const pos = el("g", { transform: `translate(${cx},328) scale(${flip},1)` }, slot);
        const open = el("g", {}, pos);
        el("path", { d: EYE_WHITE, fill: c("eyes.white") }, open);
        const irisWrap = el("g", { "clip-path": ctx.url("clip") }, open);
        const iris = el("g", {}, irisWrap);
        el("ellipse", { cx: 0, cy: 1, rx: 25, ry: 30, fill: ctx.url("iris") }, iris);
        el("ellipse", { cx: 0, cy: 1, rx: 25, ry: 30, fill: "none", stroke: c("eyes.pupil"), "stroke-width": 2.5 }, iris);
        const pupil = el("ellipse", { cx: 0, cy: 2, rx: 11, ry: 14, fill: c("eyes.pupil") }, iris);
        el("path", { d: "M-18,15 C-9,27 9,27 18,15", fill: "none", stroke: c("eyes.glint"), "stroke-width": 3, opacity: 0.6 }, iris);
        // Highlights keep their side on screen, as reflections of one light do.
        el("ellipse", { cx: -9 * flip, cy: -11, rx: 7, ry: 8, fill: c("eyes.highlight") }, iris);
        el("circle", { cx: 9 * flip, cy: 13, r: 3.5, fill: c("eyes.highlight"), opacity: 0.9 }, iris);
        // Shadow of the upper lid on the eyeball.
        el("path", { d: "M-46,8 C-40,-12 -12,-23 14,-22 C31,-21 40,-12 45,0 L45,-40 L-46,-40 Z", fill: c("eyes.lid-shadow"), opacity: 0.2 }, irisWrap);
        // Lower lid (skin) that rises when squinting.
        const lowerLid = el("path", { d: "M-48,56 L-48,32 C-28,26 20,26 48,23 L48,56 Z", fill: c("skin.base") }, el("g", { "clip-path": ctx.url("lid") }, open));
        el("path", { d: UPPER_LASH, fill: "none", stroke: c("eyes.lash"), "stroke-width": 6, "stroke-linecap": "round" }, open);
        const lowerLash = el("path", { d: LOWER_LASH, fill: "none", stroke: c("eyes.lash"), "stroke-width": 2, "stroke-linecap": "round", opacity: 0.5 }, open);
        const closed = el("path", { d: CLOSED_LID, fill: "none", stroke: c("eyes.lash"), "stroke-width": 5.5, "stroke-linecap": "round", opacity: 0 }, pos);
        const happy = el("path", { d: HAPPY_LID, fill: "none", stroke: c("eyes.lash"), "stroke-width": 6, "stroke-linecap": "round", opacity: 0 }, pos);
        eyes.push({ side, flip, open, iris, pupil, lowerLid, lowerLash, closed, happy });
      }
      return eyes;
    },

    update(ctx, pose, eyes) {
      const { clamp, smooth, f1 } = ctx.math;
      const e = pose.expr;
      const gz = pose.gaze;
      for (const eye of eyes) {
        const wink = eye.side === "L" ? e.winkL || 0 : e.winkR || 0;
        // No alpha blending on the eyes (it reads as ghosting): the open eye
        // squashes shut, then swaps to a closed or happy (^) line.
        const happy = Math.max(e.happyEyes, wink);
        const openK = clamp(e.eye * (1 - pose.blink) * (1 - smooth(happy * 2)), 0, 1.2);
        const isOpen = openK >= 0.18;
        const isHappy = !isOpen && happy >= 0.5;
        eye.open.setAttribute("opacity", isOpen ? "1" : "0");
        eye.open.setAttribute("transform", `translate(0,22) scale(1,${Math.max(openK, 0.05).toFixed(3)}) translate(0,-22)`);
        eye.closed.setAttribute("opacity", !isOpen && !isHappy ? "1" : "0");
        eye.happy.setAttribute("opacity", isHappy ? "1" : "0");
        // Gaze: iris offset in the eye's local frame (mirrored for the right eye).
        eye.iris.setAttribute("transform", `translate(${f1((gz.x * 12 + pose.head.yaw * 3) * eye.flip)},${f1(gz.y * 6)})`);
        eye.pupil.setAttribute("rx", f1(11 * e.pupil));
        eye.pupil.setAttribute("ry", f1(14 * e.pupil));
        const sq = e.squint * 20;
        eye.lowerLid.setAttribute("transform", `translate(0,${f1(13 - sq)})`);
        eye.lowerLash.setAttribute("transform", `translate(0,${f1(-sq * 0.85)})`);
      }
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
