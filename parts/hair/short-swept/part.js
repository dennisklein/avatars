// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Short hair: cropped sides, the top swept up and to the viewer's right in
// pointed locks, with a highlight along the sweep.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  const BACK = "M144,300 C130,220 140,130 200,96 C260,64 350,64 404,100 C462,138 470,220 456,300 Z";
  const FRONT = "M152,304 Q140,284 138,262 Q132,232 134,206 Q130,196 118,190 Q134,184 142,170 Q138,156 130,146 Q150,144 164,130 Q160,114 160,98 Q180,104 200,98 Q198,80 206,62 Q226,74 246,74 Q250,52 266,34 Q284,54 302,58 Q312,42 334,26 Q344,52 352,60 Q370,50 396,42 Q402,72 404,84 Q424,80 446,82 Q446,108 438,122 Q456,130 476,138 Q474,162 460,176 Q470,190 482,204 Q476,218 466,226 Q466,268 448,304 L432,300 C436,262 430,226 418,202 Q400,214 384,206 Q372,200 362,182 Q352,204 326,216 Q334,200 330,186 Q300,218 252,222 Q268,210 272,198 Q232,218 182,206 C170,226 164,262 168,300 Z";
  // The hairline, lowered onto the forehead as a shadow.
  const SHADOW = "M140,120 L460,120 L432,300 C436,262 430,226 418,202 Q400,214 384,206 Q372,200 362,182 Q352,204 326,216 Q334,200 330,186 Q300,218 252,222 Q268,210 272,198 Q232,218 182,206 C170,226 164,262 168,300 Z";
  const STRANDS = ["M196,196 Q246,176 272,122", "M272,198 Q306,170 322,112", "M330,186 Q352,150 354,104", "M418,202 Q420,160 400,120", "M362,182 Q374,160 376,132", "M156,232 Q158,196 178,166", "M446,236 Q450,200 438,166"];

  A.parts.register("hair/short-swept", {
    build(ctx) {
      const { el } = ctx;
      const grad = el("linearGradient", { id: ctx.id("front"), x1: 0, y1: 0, x2: 0, y2: 1 }, ctx.defs);
      el("stop", { offset: "0", "stop-color": ctx.color("hair.light") }, grad);
      el("stop", { offset: "0.6", "stop-color": ctx.color("hair.base") }, grad);
      el("stop", { offset: "1", "stop-color": ctx.color("hair.dark") }, grad);

      el("path", { d: BACK, fill: ctx.color("hair.dark") }, ctx.slot("hair-back"));
      el("path", { d: SHADOW, fill: ctx.color("skin.shade"), transform: "translate(0,10)" }, ctx.slot("face-shadow"));
      const front = ctx.slot("hair-front");
      el("path", { d: FRONT, fill: ctx.url("front"), stroke: ctx.color("hair.dark"), "stroke-width": 2, "stroke-linejoin": "round" }, front);
      for (const d of STRANDS) el("path", { d, fill: "none", stroke: ctx.color("hair.dark"), "stroke-width": 2.5, "stroke-linecap": "round", opacity: 0.5 }, front);
      el("path", { d: "M214,136 C236,112 264,98 296,92", fill: "none", stroke: ctx.color("hair.shine"), "stroke-width": 7, "stroke-linecap": "round", opacity: 0.45 }, front);
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
