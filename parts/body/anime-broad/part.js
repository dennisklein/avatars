// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Broad anime body: a strong neck with the shadow under the chin.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  A.parts.register("body/anime-broad", {
    build(ctx) {
      const { el } = ctx;
      const neck = ctx.slot("neck");
      el("path", { d: "M246,430 L246,536 C240,552 226,560 210,566 L390,566 C374,560 360,552 354,536 L354,430 Z", fill: ctx.color("skin.base") }, neck);
      el("path", { d: "M246,440 L354,440 L354,494 C330,516 270,516 246,494 Z", fill: ctx.color("skin.shade") }, neck);
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
