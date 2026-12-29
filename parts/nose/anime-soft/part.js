// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Anime nose: a side line down to the tip and a soft shadow under it.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  A.parts.register("nose/anime-soft", {
    build(ctx) {
      const slot = ctx.slot("nose");
      ctx.el("path", { d: "M286,386 C294,392 308,392 316,385 C310,397 292,397 286,386 Z", fill: ctx.color("skin.shade") }, slot);
      ctx.el("path", { d: "M308,350 C312,362 320,372 317,380 C314,387 304,388 298,386", fill: "none", stroke: ctx.color("skin.line"), "stroke-width": 3, "stroke-linecap": "round", "stroke-linejoin": "round" }, slot);
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
