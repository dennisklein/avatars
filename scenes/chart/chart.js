// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Chart scene: a line or bar chart that draws while the presenter speaks. One
// value can be singled out (`highlight`): it is ringed and its number counts
// up. Everything that moves is a function of time.
//
// Geometry comes from the format: format.json "scenes.chart".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  // The smallest 1, 2, 2.5 or 5 times a power of ten that is at least v.
  function nice(v) {
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v - 1e-9);
  }

  A.scenes.register("chart", function chart(ctx, o) {
    const { h, svg } = ctx;
    const { clamp, smooth } = A.math;
    const G = ctx.format.scenes.chart;
    const f = ctx.slideFrame("chart", o);
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "type", "labels", "values", "series", "unit", "decimals", "max", "at", "until", "highlight", "note"]);
    (o.series || []).forEach((v, i) => S.checkOptions(ctx, `series ${i + 1}`, v, ["name", "values"]));
    S.checkOptions(ctx, "the highlight", o.highlight, ["index", "label", "series", "at", "point"]);
    const area = G.areas[ctx.shot] || G.areas.wide;
    const name = o.title || o.chapter || f.el.id;
    const fail = (msg) => {
      throw new Error(`chart "${name}": ${msg}`);
    };
    const r1 = (v) => Math.round(v * 10) / 10;
    const r4 = (v) => Math.round(v * 10000) / 10000;

    const labels = o.labels || [];
    const series = o.series || [{ values: o.values || [] }];
    if (!labels.length || series.some((s) => (s.values || []).length !== labels.length)) fail("needs labels and one value per label in every series");
    if (series.length > 2) fail("shows at most two series");
    if (o.type != null && !["line", "bar"].includes(o.type)) fail(`unknown type "${o.type}" (line, bar)`);
    const bars = o.type === "bar";
    const step = o.max != null ? o.max / 4 : nice(Math.max(1e-9, ...series.flatMap((s) => s.values)) / 4);
    const max = step * 4;
    const decimals = o.decimals != null ? o.decimals : Math.max(0, ...series.flatMap((s) => s.values).map((v) => (String(v).split(".")[1] || "").length));
    const unit = o.unit ? ` ${o.unit}` : "";
    const num = (v, d) => `${v.toFixed(d)}${unit}`;

    const X = (i) => area.x + ((i + 0.5) * area.w) / labels.length;
    const Y = (v) => area.y + area.h * (1 - clamp(v / max, 0, 1));
    const layer = svg("svg", { class: "chart-svg", width: ctx.format.width, height: ctx.format.height });
    const clipId = `${f.el.id}-draw`;
    const clip = svg("rect", { x: area.x - 40, y: area.y - 60, width: 0, height: area.h + 100 });
    layer.append(svg("defs", {}, [svg("clipPath", { id: clipId }, [clip])]));
    const texts = [];
    const text = (cls, x, y, value) => {
      const el = h("div", { class: `chart-label ${cls}`, style: `left:${r1(x)}px;top:${r1(y)}px` }, [h("span", { text: value })]);
      texts.push(el);
      return el;
    };
    for (let k = 0; k <= 4; k++) {
      layer.append(svg("line", { class: "chart-grid", x1: area.x, x2: area.x + area.w, y1: r1(Y(k * step)), y2: r1(Y(k * step)) }));
      text("chart-y", area.x - 20, Y(k * step), num(k * step, step % 1 ? Math.max(1, decimals) : 0));
    }
    labels.forEach((l, i) => text("chart-x", X(i), area.y + area.h + 36, l));

    const barW = Math.min(120, (area.w / labels.length) * 0.7) / series.length;
    const drawn = series.map((s, k) => {
      const cls = `chart-series series-${k + 1}`;
      if (bars) {
        const rects = s.values.map((v, i) => svg("rect", { class: "chart-bar", x: r1(X(i) + (k - series.length / 2) * barW + 3), width: r1(barW - 6), y: r1(Y(0)), height: 0, rx: 8 }));
        layer.append(svg("g", { class: cls }, rects));
        return { rects, s };
      }
      const points = s.values.map((v, i) => [r1(X(i)), r1(Y(v))]);
      const line = `M${points.map((p) => p.join(",")).join(" L")}`;
      const g = svg("g", { class: cls, "clip-path": `url(#${clipId})` }, [
        k === 0 ? svg("path", { class: "chart-area", d: `${line} L${points[points.length - 1][0]},${Y(0)} L${points[0][0]},${Y(0)} Z` }) : null,
        svg("path", { class: "chart-line", d: line }),
        ...points.map(([cx, cy]) => svg("circle", { class: "chart-point", cx, cy, r: 11 })),
      ]);
      layer.append(g);
      return { s };
    });
    // Names of two series, as a legend.
    const legend = series.length > 1 ? h("div", { class: "chart-legend", style: `left:${area.x}px;top:${area.y - 56}px` }, series.map((s, k) => h("span", { class: `series-${k + 1}` }, [h("i"), h("b", { text: s.name || "" })]))) : null;
    const note = o.note ? h("div", { class: "chart-note", style: `left:${area.x}px;top:${area.y - 56}px;width:${area.w}px`, text: o.note }) : null;

    // Points are named for pointing: "point-1", "point-2", …
    labels.forEach((l, i) => ctx.object(`point-${i + 1}`, { x: X(i), y: Y(series[0].values[i]) }));
    const hl = o.highlight;
    let mark = null;
    if (hl) {
      const i = hl.index != null ? hl.index - 1 : labels.indexOf(hl.label);
      const k = (hl.series || 1) - 1;
      if (i < 0 || i >= labels.length || !series[k]) fail("highlight names no value (index or label, and series)");
      const value = series[k].values[i];
      const x = bars ? X(i) + (k - series.length / 2 + 0.5) * barW : X(i);
      const ring = svg("circle", { class: "chart-mark", cx: r1(x), cy: r1(Y(value)), r: 24 });
      layer.append(ring);
      const half = Math.max(200, S.labelSize(num(value, decimals), ctx.tokens.num("chart.big-size"), 0, 0).w / 2);
      const big = h("div", { class: "chart-big", style: `left:${r1(clamp(x, area.x + half, Math.max(area.x + half, area.x + area.w - half)) - 200)}px;top:${r1(Math.max(area.y - 70, Y(value) - 140))}px` });
      mark = { ring, big, value, x, y: Y(value) };
    }
    f.el.append(...[layer, ...texts, legend, note, mark && mark.big].filter(Boolean));

    f.narrate();
    const from = o.at != null ? ctx.due(o.at, "the chart") - 0.15 : f.t + 1;
    const until = o.until != null ? Math.max(from + 0.5, ctx.due(o.until, "the end of the chart (until)")) : from + 2.5;
    ctx.glanceTo(from, { x: area.x + area.w / 2, y: area.y + area.h / 2 }, until - from);
    if (mark) {
      mark.at = hl.at != null ? ctx.time(hl.at) - 0.15 : until;
      ctx.due(mark.at, "the highlight", mark.at + 1);
      if (hl.point !== false) ctx.point(mark.at, { x: mark.x, y: mark.y });
    }

    ctx.renderers.push((t) => {
      const k = (start, d) => smooth(clamp((t - start) / d, 0, 1));
      const head = k(f.t + 0.6, 0.5);
      for (const el of texts) el.style.opacity = r4(head);
      const p = clamp((t - from) / (until - from), 0, 1);
      clip.setAttribute("width", r1((X(labels.length - 1) - area.x + 60) * p + (p >= 1 ? 40 : 0)));
      for (const d of drawn) {
        if (!d.rects) continue;
        d.rects.forEach((rect, i) => {
          const grow = smooth(clamp(p * (labels.length + 1) * 0.5 - i * 0.5, 0, 1));
          const top = Y(d.s.values[i]);
          const ht = (Y(0) - top) * grow;
          rect.setAttribute("y", r1(Y(0) - ht));
          rect.setAttribute("height", r1(ht));
        });
      }
      if (!mark) return;
      const seen = k(mark.at, 0.35);
      mark.ring.setAttribute("opacity", r4(seen));
      mark.ring.setAttribute("r", r1(24 + 30 * (1 - seen)));
      mark.big.style.opacity = r4(seen);
      const value = num(mark.value * k(mark.at, 1), decimals);
      if (mark.big.textContent !== value) mark.big.textContent = value;
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
