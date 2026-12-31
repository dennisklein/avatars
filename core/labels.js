// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Where the label of an edge stands in a picture of nodes and edges: on the
// line where the line stays visible on both sides of it, else beside, above or
// below and near it, where it covers no node and no other label.
//
// Boxes are { x, y, w, h } with their centre and full size. The size of a label
// is an estimate from its number of characters, so a place does not depend on
// whether the fonts have loaded when the scene is built.
(function (global) {
  "use strict";
  const S = (global.Scenes = global.Scenes || {});

  const HEAD = 26; // px of the line that stay free at each end, for the arrow head
  const LINE = 44; // px of the line that stay visible in all
  const NEAR = 130; // px from the middle of the line to that of a label that belongs to it
  const REACH = 18; // px of a node's border that a label between two rows may cover
  const GAP = 12; // px between a label and what it stands beside
  const hit = (a, b, m) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + m && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + m;

  // The estimated size of a label: its font size and its padding with border.
  const labelSize = (text, size, padX, padY) => ({ w: [...String(text)].length * size * 0.56 + 2 * padX, h: size * 1.3 + 2 * padY });

  // Where along the line to look for a place, from its middle to its ends.
  const ALONG = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];

  // o: { path: the edge's <path>, size: { w, h }, a, b: the boxes it connects
  // (titles included), nodes: every box, labels: the boxes of labels placed so
  // far, others: the <path>s of the other edges, page: { w, h } that it stays
  // inside, or null }. Returns { x, y, side, box, free }: the point it hangs at,
  // "on", "above" and "below" by its middle, "right" by its left edge and "left"
  // by its right edge. `free` is false when every place covers something.
  function placeLabel(o) {
    const { path, size, a, b } = o;
    const sample = (p, step) => {
      const L = p.getTotalLength();
      const N = Math.max(2, Math.ceil(L / step));
      return Array.from({ length: N + 1 }, (_, i) => p.getPointAtLength((L * i) / N));
    };
    const L = path.getTotalLength();
    const points = sample(path, 4);
    const N = points.length - 1;
    const lines = (o.others || []).flatMap((p) => sample(p, 12));
    const mid = path.getPointAtLength(L / 2);
    const at = (x, y) => ({ x, y, w: size.w, h: size.h });
    const covers = (box, m) => o.nodes.some((n) => hit(box, n, m)) || o.labels.some((l) => hit(box, l, 4));
    const outside = (box) => o.page && (box.x - box.w / 2 < 8 || box.y - box.h / 2 < 8 || box.x + box.w / 2 > o.page.w - 8 || box.y + box.h / 2 > o.page.h - 8);
    const crosses = (box) => lines.some((p) => Math.abs(p.x - box.x) < box.w / 2 && Math.abs(p.y - box.y) < box.h / 2);
    // The line stays visible at both ends of a label on it, and long enough.
    const seen = (box) => {
      const out = points.map((p) => Math.abs(p.x - box.x) > box.w / 2 || Math.abs(p.y - box.y) > box.h / 2);
      const ends = points.every((_, i) => out[i] || (Math.min(i, N - i) * L) / N >= HEAD);
      return ends && (out.filter(Boolean).length * L) / (N + 1) >= LINE;
    };
    const place = (side, x, y) => ({ side, x, y, box: at(side === "right" ? x + size.w / 2 : side === "left" ? x - size.w / 2 : x, y) });
    const top = (n) => n.y - n.h / 2;
    const bottom = (n) => n.y + n.h / 2;
    const [p0, p1] = [points[0], points[N]];
    const row = Math.abs(p1.x - p0.x) >= Math.abs(p1.y - p0.y); // the edge runs along a row

    const on = ALONG.map((k) => path.getPointAtLength(L * k)).map((p) => place("on", p.x, p.y)).filter((p) => seen(p.box));
    // Close beside the line, clear of the part of it that passes the label.
    const beside = (k) => {
      const p = path.getPointAtLength(L * k);
      const xs = points.filter((q) => Math.abs(q.y - p.y) <= size.h / 2 + 4).map((q) => q.x);
      const ys = points.filter((q) => Math.abs(q.x - p.x) <= size.w / 2 + 4).map((q) => q.y);
      const sides = [place("right", Math.max(...xs) + GAP, p.y), place("left", Math.min(...xs) - GAP, p.y)];
      const over = [place("above", p.x, Math.min(...ys) - GAP - size.h / 2), place("below", p.x, Math.max(...ys) + GAP + size.h / 2)];
      return (row ? [...over, ...sides] : [...sides, ...over]).filter((q) => Math.hypot(q.box.x - p.x, q.box.y - p.y) <= NEAR + size.w / 2);
    };
    const hugs = ALONG.flatMap(beside);
    const fits = (m) => (p) => !covers(p.box, p.side === "on" ? -6 : m) && !outside(p.box);
    const clear = (p) => !crosses(p.box);
    // Between two rows it may reach a little over the borders of the nodes.
    const reach = row ? [] : beside(0.5).slice(0, 2);
    // In a row, above or below both nodes, or over the one that leaves room for
    // it beside a taller one.
    const [x0, x1] = [Math.min(p0.x, p1.x), Math.max(p0.x, p1.x)];
    const over = [b, a].flatMap((n) => {
      const x = n.x > mid.x ? x0 + size.w / 2 : x1 - size.w / 2;
      return [place("above", x, top(n) - 6 - size.h / 2), place("below", x, bottom(n) + 6 + size.h / 2)];
    });
    const both = [place("above", mid.x, Math.min(top(a), top(b)) - 6 - size.h / 2), place("below", mid.x, Math.max(bottom(a), bottom(b)) + 6 + size.h / 2)];
    const around = row ? [...both, ...over].filter((p) => Math.abs(p.y - mid.y) <= NEAR) : [];

    const free =
      [...on, ...hugs, ...around].filter(clear).find(fits(2)) ||
      [...on, ...hugs].find(fits(2)) ||
      reach.find(fits(-REACH)) ||
      around.find(fits(2));
    return Object.assign(free || place("on", mid.x, mid.y), { free: !!free });
  }

  Object.assign(S, { labelSize, placeLabel });
})(typeof window !== "undefined" ? window : globalThis);
