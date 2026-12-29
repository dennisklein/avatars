// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// A short trimmed beard: sideburns, jaw, chin and moustache in one translucent
// tone. It lies in the features under the nose and the mouth, and reaches past
// the jaw, so the face clip trims it to the outline at every head turn.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});

  // From the sideburns along the cheeks to the moustache, then round the jaw.
  const BEARD =
    "M120,270 L160,270 C161,326 166,366 190,390 C210,410 238,412 256,402 C272,393 288,392 300,398 " +
    "C312,392 328,393 344,402 C362,412 390,410 410,390 C434,366 439,326 440,270 L480,270 L480,520 L120,520 Z";

  A.parts.register("hair/short-beard", {
    build(ctx) {
      ctx.el("path", { d: BEARD, fill: ctx.color("hair.beard"), opacity: 0.6 }, ctx.slot("blush"));
    },
  });
})(typeof window !== "undefined" ? window : globalThis);
