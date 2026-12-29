// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Slim anime body: the neck with the shadow under the chin.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  A.parts.register("body/anime-slim", {
    build(ctx) {
      const { el } = ctx;
      const neck = ctx.slot("neck");
      el("path", { d: "M266,430 L266,548 C284,562 316,562 334,548 L334,430 Z", fill: ctx.color("skin.base") }, neck);
      el("path", { d: "M266,440 C286,476 314,476 334,440 L334,486 C314,506 286,506 266,486 Z", fill: ctx.color("skin.shade") }, neck);
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
