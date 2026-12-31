// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Effect scene: a command and what it does. A terminal on the left, a picture
// of the system on the right; when the command runs, the parts it touches
// change, with an arrow from the terminal to each part it changes directly.
// With `messages`, the window on the left is a chat with an assistant, whose
// tool calls change the picture.
// The picture is a canvas (Scenes.canvas) whose world is the page itself, so
// nodes, edges, items, moves, changes and the camera work as they do there.
//
// Geometry comes from the format: format.json "scenes.effect".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  A.scenes.register("effect", function effect(ctx, o) {
    const G = ctx.format.scenes.effect;
    const { area, terminal: win, card } = G;
    const f = ctx.slideFrame("effect", Object.assign({ shot: "mini" }, o));
    const name = o.title || o.chapter || f.el.id;
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, ...S.canvas.PARTS, "grid", "steps", "window", "prompt", "cps", "recording", "messages", "wps"]);
    if (o.messages && (o.steps || o.recording)) throw new Error(`effect "${name}": the window is a terminal (steps, recording) or a chat (messages), not both`);
    if (!["mini", "hidden"].includes(ctx.shot)) console.warn(`effect "${name}": the ${ctx.shot} presenter covers the picture, which lays out for mini`);

    // Nodes sit on a grid over the area beside the terminal, sized to its cells.
    const specs = o.nodes || [];
    const cols = (o.grid && o.grid[0]) || Math.max(1, ...specs.map((n) => Math.floor(n.pos ? n.pos[0] : 0) + 1));
    const rows = (o.grid && o.grid[1]) || Math.max(1, ...specs.map((n) => Math.floor(n.pos ? n.pos[1] : 0) + 1));
    const cw = area.w / cols;
    const width = Math.min(card.width, cw - card.gap);
    const height = Math.min(width < card.stack ? card.tall : card.height, area.h / rows - card.gap);
    const nodes = specs.map((n) => {
      const pos = n.pos || [0, 0];
      return Object.assign({ size: [width, height] }, n, { pos: [area.x + (pos[0] + 0.5) * cw, area.y + ((pos[1] + 0.5) * area.h) / rows] });
    });
    const id = o.messages ? "chat" : "terminal";
    nodes.unshift({
      id,
      pos: [win.left + win.width / 2, win.top + win.height / 2],
      size: [win.width, win.height],
      ...(o.messages ? { chat: { title: o.window, messages: o.messages, wps: o.wps } } : { terminal: { title: o.window, steps: o.steps, prompt: o.prompt, cps: o.cps, recording: o.recording } }),
    });
    // `cause: true`: the command, or the tool call, did it.
    const changes = (o.changes || []).map((c) => (c.cause === true ? Object.assign({}, c, { cause: id }) : c));

    // The world is the page: at home the camera shows it one to one.
    const page = { x: 0, y: 0, w: ctx.format.width, h: ctx.format.height };
    const home = { x: page.w / 2, y: page.h / 2, zoom: 1 };
    const picture = S.canvas(ctx, f.el, Object.assign({}, o, { nodes, changes }), { kind: "effect", name, area: page, home, font: win });
    f.narrate();
    picture.run(f.t);
  });
})(typeof window !== "undefined" ? window : globalThis);
