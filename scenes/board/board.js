// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Board scene: a whiteboard that fills while the presenter talks. Boxes,
// arrows, circles, underlines and words are drawn by hand, stroke by stroke,
// each at its cue. The wobble of the strokes is seeded by the item's number,
// and everything that moves is a function of time.
//
// Geometry comes from the format: format.json "scenes.board".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  // The options of each type of item, beside type, id, at and point.
  const ITEM = {
    box: ["title", "text", "pos", "size", "accent"],
    text: ["text", "pos", "size", "accent", "mark"],
    arrow: ["from", "to", "text", "bend"],
    underline: ["under", "text"],
    circle: ["around", "text"],
  };

  A.scenes.register("board", function board(ctx, o) {
    const { h, svg } = ctx;
    const { clamp, smooth, mulberry32 } = A.math;
    const G = ctx.format.scenes.board;
    const f = ctx.slideFrame("board", o);
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "items", "grid"]);
    (o.items || []).forEach((it, i) => S.checkOptions(ctx, `item "${it.id || `item-${i + 1}`}"`, it, ["type", "id", "at", "point", ...(ITEM[it.type] || Object.keys(it))]));
    const area = G.areas[ctx.shot] || G.areas.wide;
    const name = o.title || o.chapter || f.el.id;
    const fail = (msg) => {
      throw new Error(`board "${name}": ${msg}`);
    };
    const r1 = (v) => Math.round(v * 10) / 10;
    const r4 = (v) => Math.round(v * 10000) / 10000;

    const specs = o.items || [];
    const placed = specs.filter((s) => s.type === "box" || s.type === "text");
    const cols = (o.grid && o.grid[0]) || Math.max(1, ...placed.map((s) => Math.floor((s.pos || [0, 0])[0]) + 1));
    const rows = (o.grid && o.grid[1]) || Math.max(1, ...placed.map((s) => Math.floor((s.pos || [0, 0])[1]) + 1));

    const layer = svg("svg", { class: "board-svg", width: ctx.format.width, height: ctx.format.height });
    f.el.append(layer);
    const boxes = new Map(); // id -> { x, y, w, h }
    const boxOf = (id, what) => boxes.get(id) || fail(`${what} names no box or text "${id}"`);

    const items = specs.map((s, i) => {
      const rnd = mulberry32(i + 7);
      const wob = (by) => (rnd() - 0.5) * 2 * by;
      const strokes = [];
      const words = [];
      const stroke = (d, cls) => {
        const path = svg("path", { d, class: `board-stroke ${cls || ""}` });
        layer.append(path);
        strokes.push({ path, L: path.getTotalLength() });
      };
      const word = (x, y, cls, text, width) => {
        const el = h("div", { class: `board-word ${cls}`, "data-id": s.id || `item-${i + 1}`, style: `left:${r1(x - width / 2)}px;top:${r1(y)}px;width:${r1(width)}px` }, [h("span", { text })]);
        f.el.append(el);
        words.push(el);
      };
      // A line from a to b that bows a little.
      const bowed = (a, b, sag) => `Q${r1((a[0] + b[0]) / 2 + wob(sag))},${r1((a[1] + b[1]) / 2 + wob(sag))} ${r1(b[0])},${r1(b[1])}`;
      let at;
      if (s.type === "box" || s.type === "text") {
        const [c, r] = s.pos || [0, 0];
        const x = area.x + ((c + 0.5) * area.w) / cols;
        const y = area.y + ((r + 0.5) * area.h) / rows;
        // Boxes in a narrow grid leave room for an arrow between them.
        const cell = area.w / cols;
        const words = Math.max(S.labelSize(s.title || s.id || "", ctx.tokens.num("board.title-size"), 18, 0).w, S.labelSize(s.text || "", ctx.tokens.num("board.text-size"), 18, 0).w);
        const [w, ht] = s.size || [Math.min(G.box.width, cell - 24, Math.max(cell - 130, words)), Math.min(G.box.height, area.h / rows - 90)];
        const b = { x, y, w, h: s.type === "text" ? 80 : ht };
        if (s.id) boxes.set(s.id, b);
        if (s.type === "box") {
          const p = (dx, dy) => [x + (dx * w) / 2 + wob(7), y + (dy * ht) / 2 + wob(7)];
          const [p0, p1, p2, p3] = [p(-1, -1), p(1, -1), p(1, 1), p(-1, 1)];
          stroke(`M${r1(p0[0])},${r1(p0[1])} ${bowed(p0, p1, 9)} ${bowed(p1, p2, 9)} ${bowed(p2, p3, 9)} ${bowed(p3, [p0[0] + wob(6), p0[1] - 8], 9)}`, s.accent ? "accent" : "");
          word(x, y - (s.text ? 52 : 30), "board-title", s.title || s.id || "", w - 20);
          if (s.text) word(x, y + 14, "board-text", s.text, w - 20);
        } else {
          word(x, y - 28, `board-title${s.accent ? " accent" : ""}${s.mark ? " mark" : ""}`, s.text || "", (s.size && s.size[0]) || area.w / cols);
        }
        at = { x, y };
      } else if (s.type === "arrow") {
        const a = boxOf(s.from, "an arrow");
        const b = boxOf(s.to, "an arrow");
        const edge = (from, to, gap) => {
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const k = Math.min(dx ? (from.w / 2 + gap) / Math.abs(dx) : Infinity, dy ? (from.h / 2 + gap) / Math.abs(dy) : Infinity);
          return [from.x + dx * k, from.y + dy * k];
        };
        let p0 = edge(a, b, 22);
        let p1 = edge(b, a, 26);
        if ((p1[0] - p0[0]) * (b.x - a.x) + (p1[1] - p0[1]) * (b.y - a.y) <= 0 || Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 34) {
          console.warn(`board "${name}": there is no room for the arrow from "${s.from}" to "${s.to}"; use fewer columns (grid), another row (pos) or smaller boxes (size)`);
          [p0, p1] = [edge(a, b, 2), edge(b, a, 2)];
        }
        const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
        const bend = s.bend != null ? s.bend : len * 0.12;
        const q = [(p0[0] + p1[0]) / 2 - ((p1[1] - p0[1]) / len) * bend + wob(8), (p0[1] + p1[1]) / 2 + ((p1[0] - p0[0]) / len) * bend + wob(8)];
        stroke(`M${r1(p0[0])},${r1(p0[1])} Q${r1(q[0])},${r1(q[1])} ${r1(p1[0])},${r1(p1[1])}`, "arrow");
        const angle = Math.atan2(p1[1] - q[1], p1[0] - q[0]);
        const wing = (side) => `${r1(p1[0] - 34 * Math.cos(angle + side * 0.5) + wob(3))},${r1(p1[1] - 34 * Math.sin(angle + side * 0.5) + wob(3))}`;
        stroke(`M${wing(1)} L${r1(p1[0])},${r1(p1[1])} L${wing(-1)}`, "arrow");
        const mid = [0.25 * p0[0] + 0.5 * q[0] + 0.25 * p1[0], 0.25 * p0[1] + 0.5 * q[1] + 0.25 * p1[1]];
        // The label stands beside the curve, on the side it bows to.
        const side = bend < 0 ? -1 : 1;
        const n = [(-(p1[1] - p0[1]) / len) * side, ((p1[0] - p0[0]) / len) * side];
        const half = (s.text || "").length * 8;
        // Further out where it would cover a box, and then above, because an
        // underline may stand below.
        let off = 46;
        const hits = () => [...boxes.values()].some((x) => Math.abs(mid[0] + n[0] * (half + off - 22) - x.x) < half + x.w / 2 && Math.abs(mid[1] + n[1] * off - x.y) < 24 + x.h / 2);
        if (hits() && n[1] > 0.5) n.forEach((v, k) => (n[k] = -v));
        while (off < 260 && hits()) off += 6;
        if (off >= 260) off = 46;
        if (s.text) word(mid[0] + n[0] * (half + off - 22), mid[1] + n[1] * off - 20, "board-text", s.text, 2 * half + 80);
        at = { x: mid[0], y: mid[1] };
      } else if (s.type === "underline") {
        const b = boxOf(s.under, "an underline");
        const y = b.y + b.h / 2 + 30;
        const p0 = [b.x - b.w / 2 - 10, y + wob(6)];
        const p1 = [b.x + b.w / 2 + 10, y + wob(6)];
        stroke(`M${r1(p0[0])},${r1(p0[1])} ${bowed(p0, p1, 22)}`, "mark");
        if (s.text) word(b.x, y + 26, "board-text mark", s.text, Math.max(b.w, 520));
        at = { x: b.x, y };
      } else if (s.type === "circle") {
        const b = boxOf(s.around, "a circle");
        const rx = b.w / 2 + 40;
        const ry = b.h / 2 + 36;
        const points = Array.from({ length: 11 }, (_, j) => {
          const t = -2.2 + (j / 10) * 2 * Math.PI * 1.08;
          return [b.x + rx * Math.cos(t) + wob(9), b.y + ry * Math.sin(t) + wob(9)];
        });
        let d = `M${r1(points[0][0])},${r1(points[0][1])}`;
        for (let j = 1; j < points.length - 1; j++) d += ` Q${r1(points[j][0])},${r1(points[j][1])} ${r1((points[j][0] + points[j + 1][0]) / 2)},${r1((points[j][1] + points[j + 1][1]) / 2)}`;
        stroke(d, "mark");
        if (s.text) word(b.x, b.y + ry + 16, "board-text mark", s.text, Math.max(b.w, 520));
        at = { x: b.x, y: b.y };
      } else fail(`unknown item type "${s.type}" (box, text, arrow, underline, circle)`);
      ctx.object(s.id || `item-${i + 1}`, at);
      return { spec: s, strokes, words, at };
    });

    f.narrate();
    const at = items.map((it, i) => f.cue(it.spec, i));
    items.forEach((it, i) => {
      if (it.spec.point) ctx.point(at[i], it.spec.id || `item-${i + 1}`);
      else if (it.spec.at != null) ctx.glanceTo(at[i], it.at);
    });
    const spans = items.map((it) => clamp(it.strokes.reduce((sum, s) => sum + s.L, 0) / 1600, 0.3, 1));
    ctx.renderers.push((t) => {
      items.forEach((it, i) => {
        const total = it.strokes.reduce((sum, s) => sum + s.L, 0) || 1;
        // The strokes are drawn one after another, at one pace.
        let drawn = smooth(clamp((t - at[i]) / spans[i], 0, 1)) * total;
        for (const s of it.strokes) {
          const part = clamp(drawn, 0, s.L);
          drawn -= s.L;
          s.path.setAttribute("opacity", part > 0 ? 1 : 0);
          s.path.setAttribute("stroke-dasharray", `${r1(part)} ${r1(s.L + 40)}`);
        }
        // Words are written from the left after their strokes.
        const from = at[i] + (it.strokes.length ? spans[i] * 0.6 : 0);
        it.words.forEach((el, j) => {
          const p = clamp((t - from - j * 0.25) / 0.6, 0, 1);
          el.style.opacity = p > 0 ? 1 : 0;
          el.firstChild.style.clipPath = `inset(-20% ${r4(100 * (1 - p))}% -20% -5%)`;
        });
      });
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
