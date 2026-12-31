// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Compare scene: two or three things side by side, each a column with a head
// and short rows. A column or row appears at its cue (`at`), and the presenter
// glances at it.
//
// Geometry comes from the format: format.json "scenes.compare".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  A.scenes.register("compare", function compare(ctx, o) {
    const { tl, h } = ctx;
    const G = ctx.format.scenes.compare;
    const f = ctx.slideFrame("compare", o);
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "columns"]);
    (o.columns || []).forEach((c, i) => {
      S.checkOptions(ctx, `column ${i + 1}`, c, ["id", "title", "code", "icon", "accent", "at", "rows"]);
      (c.rows || []).forEach((r, k) => S.checkOptions(ctx, `row ${k + 1} of column ${i + 1}`, r, ["id", "text", "at"]));
    });
    const specs = o.columns || [];
    if (specs.length < 2 || specs.length > 3) throw new Error(`compare "${o.title || o.chapter || f.el.id}": needs two or three columns`);
    if (ctx.shot === "cornerL") console.warn(`compare "${o.title || o.chapter || f.el.id}": the cornerL bubble covers the columns, which lay out for cornerR`);
    const items = [];
    const cols = specs.map((c, i) => {
      const head = h("div", { class: "cmp-head" }, [c.icon === false ? null : ctx.icon(c.icon), h("div", { class: c.code === false ? "cmp-name text" : "cmp-name", text: c.title })]);
      items.push({ spec: c, el: head, name: c.id || `column-${i + 1}` });
      const rows = (c.rows || []).map((r) => {
        const row = h("div", { class: "cmp-row" }, [h("span", { class: "cmp-dot" }), h("span", { text: r.text })]);
        items.push({ spec: r, el: row, name: r.id });
        return row;
      });
      return h("div", { class: "cmp-col" + (c.accent ? " accent" : "") }, [head, ...rows]);
    });
    f.el.append(h("div", { class: "cmp", style: `left:${G.area.x}px;top:${G.area.y}px;width:${G.area.w}px;gap:${G.gap}px;grid-template-columns:repeat(${G.stack ? 1 : cols.length}, 1fr)` }, cols));
    for (const it of items) if (it.name) ctx.object(it.name, it.el);
    S.enter(tl, cols, f.t + 0.7, { stagger: 0.15 });
    for (const it of items) tl.set(it.el, { opacity: 0 }, 0);
    f.narrate();
    items.forEach((it, i) => {
      const at = f.cue(it.spec, i);
      S.enter(tl, it.el, at, { y: 24 });
      if (it.spec.at != null) ctx.glance(at, 0.8, -0.6, 0.1);
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
