// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Gallery scene: pictures in a grid below the slide title, each landing on its
// cue word. The grid takes the number of columns that makes the pictures
// largest, and each picture fills a tile of one shape. The images are files of
// the episode, loaded when the scene is built.
//
// Geometry comes from the format: format.json "scenes.gallery".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  A.scenes.register("gallery", function gallery(ctx, o) {
    const { h } = ctx;
    const T = ctx.tokens;
    const { clamp, smooth } = A.math;
    const G = ctx.format.scenes.gallery;
    const f = ctx.slideFrame("gallery", o);
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "items", "cols", "ratio", "fit"]);
    (o.items || []).forEach((v, i) => S.checkOptions(ctx, `item ${i + 1}`, v, ["id", "src", "title", "text", "at", "point"]));
    const area = G.areas[ctx.shot] || G.areas.wide;
    const name = o.title || o.chapter || f.el.id;
    const fail = (msg) => {
      throw new Error(`gallery "${name}": ${msg}`);
    };
    const items = o.items || [];
    items.forEach((it, i) => {
      if (!it.src) fail(`item ${i + 1} has no src, the path of an image in the episode's directory`);
    });
    if (o.cols != null && !(Number.isInteger(o.cols) && o.cols > 0)) fail(`cols is a number of columns, not ${JSON.stringify(o.cols)}`);
    const fit = o.fit || "cover";
    if (!["cover", "contain"].includes(fit)) fail(`unknown fit "${fit}" (cover, contain)`);

    // The words below a picture take the same height in every tile.
    const line = (key) => Math.ceil(T.num(`gallery.${key}-size`) * 1.3);
    const words = (items.some((it) => it.title) ? line("title") : 0) + (items.some((it) => it.text) ? line("text") : 0);
    const below = words ? words + G.words : 0;
    const [rw, rh] = o.ratio || [16, 9];
    // The width of a tile when the grid has this many columns.
    const widthAt = (cols) => {
      const rows = Math.ceil(items.length / cols);
      return Math.floor(Math.min((area.w - (cols - 1) * G.gap) / cols, (((area.h - (rows - 1) * G.gap) / rows - below) * rw) / rh));
    };
    let cols = o.cols || 1;
    if (!o.cols) for (let c = 2; c <= items.length; c++) if (widthAt(c) > widthAt(cols)) cols = c;
    const width = widthAt(cols);
    if (items.length && width < G.min) console.warn(`gallery "${name}": ${items.length} pictures are only ${Math.max(0, width)} px wide; show fewer, or use shot: "mini" for more room`);
    const height = Math.round((width * rh) / rw);

    const tiles = items.map((it, i) => {
      const x = area.x + (i % cols) * (width + G.gap);
      const y = area.y + Math.floor(i / cols) * (height + below + G.gap);
      const id = it.id || `item-${i + 1}`;
      const tile = h("div", { class: "gallery-item", "data-id": id, style: `left:${x}px;top:${y}px;width:${width}px` }, [
        h("div", { class: "gallery-picture", style: `height:${height}px;margin-bottom:${G.words}px` }, [h("img", { src: it.src, alt: it.title || "", decoding: "sync", style: `object-fit:${fit}` })]),
        it.title && h("div", { class: "gallery-title", text: it.title }),
        it.text && h("div", { class: "gallery-text", text: it.text }),
      ]);
      f.el.append(tile);
      const at = { x: x + width / 2, y: y + height / 2, w: width, h: height };
      ctx.object(id, at);
      return { tile, id, at };
    });

    f.narrate();
    const cues = items.map((it, i) => f.cue(it, i));
    items.forEach((it, i) => {
      if (it.point) ctx.point(cues[i], tiles[i].id);
      else if (it.at != null) ctx.glanceTo(cues[i], tiles[i].at);
    });
    ctx.renderers.push((t) => {
      tiles.forEach(({ tile }, i) => {
        const p = smooth(clamp((t - cues[i]) / 0.45, 0, 1));
        tile.style.opacity = String(Math.round(p * 1000) / 1000);
        tile.style.transform = `translateY(${Math.round((1 - p) * 240) / 10}px) scale(${Math.round((0.94 + 0.06 * p) * 1000) / 1000})`;
      });
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
