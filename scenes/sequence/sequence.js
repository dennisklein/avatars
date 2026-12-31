// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Sequence scene: who talks to whom, in order. Actors stand as columns with
// lifelines, and each message is an arrow from one lifeline to another that
// draws itself at its cue, with a dot travelling along it. The actor a request
// reaches stays active until it replies. Everything that moves is a function
// of time, computed by one renderer.
//
// Geometry comes from the format: format.json "scenes.sequence".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  A.scenes.register("sequence", function sequence(ctx, o) {
    const { h, svg } = ctx;
    const { clamp, smooth } = A.math;
    const G = ctx.format.scenes.sequence;
    const f = ctx.slideFrame("sequence", o);
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "actors", "messages"]);
    (o.actors || []).forEach((v, i) => S.checkOptions(ctx, `actor ${i + 1}`, v, ["id", "title", "text", "accent", "at"]));
    (o.messages || []).forEach((v, i) => S.checkOptions(ctx, `message ${i + 1}`, v, ["id", "from", "to", "text", "reply", "accent", "active", "point", "at"]));
    const area = G.areas[ctx.shot] || G.areas.wide;
    const name = o.title || o.chapter || f.el.id;
    const fail = (msg) => {
      throw new Error(`sequence "${name}": ${msg}`);
    };
    const r1 = (v) => Math.round(v * 10) / 10;
    const r4 = (v) => Math.round(v * 10000) / 10000;

    const actors = (o.actors || []).map((a, i) => Object.assign({ id: `a${i}` }, a));
    if (actors.length < 2) fail("needs at least two actors");
    const col = area.w / actors.length;
    const headW = Math.min(G.head.width, col - G.head.gap);
    const byId = new Map(actors.map((a, i) => [a.id, Object.assign(a, { x: area.x + (i + 0.5) * col })]));
    const actor = (id, what) => byId.get(id) || fail(`${what} names no actor "${id}"`);

    const messages = (o.messages || []).map((m, i) => Object.assign({ id: `m${i + 1}` }, m, { from: actor(m.from, "a message"), to: actor(m.to, "a message") }));
    const top = area.y + G.head.height + 30;
    const [minRow, maxRow] = G.row;
    const row = Math.min(maxRow, (area.y + area.h - top) / Math.max(1, messages.length));
    if (row < minRow) console.warn(`sequence "${name}": ${messages.length} messages do not fit; use at most ${Math.floor((area.y + area.h - top) / minRow)}, or split the scene`);
    messages.forEach((m, i) => (m.y = top + (i + 0.75) * row));

    // Active spans: from a request into an actor until it replies, else until
    // the last message it takes part in.
    const bars = [];
    messages.forEach((m, i) => {
      if (m.reply || m.from === m.to || m.active === false) return;
      const rest = messages.slice(i + 1);
      const reply = rest.find((n) => n.reply && n.from === m.to);
      const last = reply || rest.filter((n) => n.from === m.to || n.to === m.to).pop();
      bars.push({ actor: m.to, start: i, end: last ? messages.indexOf(last) : i });
    });

    const H = area.y + area.h;
    const layer = svg("svg", { class: "seq-svg", width: ctx.format.width, height: ctx.format.height });
    f.el.append(layer);
    const lifelines = actors.map((a) => svg("line", { class: "seq-life", x1: r1(a.x), x2: r1(a.x), y1: area.y + G.head.height, y2: H }));
    const barEls = bars.map((b) => svg("rect", { class: "seq-bar" + (b.actor.accent ? " accent" : ""), x: r1(b.actor.x - G.bar / 2), width: G.bar, rx: G.bar / 4, y: r1(messages[b.start].y - 4), height: 0 }));
    layer.append(...lifelines, ...barEls);

    const busy = (a, i) => (bars.some((b) => b.actor === a && b.start <= i && b.end >= i) ? G.bar / 2 : 0);
    const arrows = messages.map((m, i) => {
      let d;
      let head;
      let box;
      if (m.from === m.to) {
        const x = m.from.x + busy(m.from, i);
        const [lw, lh] = G.loop;
        d = `M${r1(x)},${r1(m.y - lh / 2)} h${lw} v${lh} h${-lw + 14}`;
        head = `translate(${r1(x + 2)} ${r1(m.y + lh / 2)}) rotate(180)`;
        box = { x: x + lw + 12, y: m.y, anchor: "start" };
      } else {
        const s = Math.sign(m.to.x - m.from.x);
        const x0 = m.from.x + s * busy(m.from, i);
        const x1 = m.to.x - s * busy(m.to, i);
        d = `M${r1(x0)},${r1(m.y)} L${r1(x1 - s * 14)},${r1(m.y)}`;
        head = `translate(${r1(x1 - s * 2)} ${r1(m.y)}) rotate(${s > 0 ? 0 : 180})`;
        box = { x: (x0 + x1) / 2, y: m.y - 30, anchor: "middle" };
      }
      const cls = `seq-msg${m.reply ? " reply" : ""}${m.accent ? " accent" : ""}`;
      const path = svg("path", { d, class: "seq-line" });
      const tip = svg("path", { d: "M0,0 L-18,-10 L-18,10 Z", class: "seq-head", transform: head });
      const dot = svg("circle", { class: "seq-dot", r: 13 });
      const g = svg("g", { class: cls }, [path, tip, dot]);
      layer.append(g);
      const label = m.text
        ? h("div", { class: "seq-label-at" + (box.anchor === "start" ? " left" : ""), "data-id": m.id, style: `left:${r1(box.x)}px;top:${r1(box.y)}px` }, [h("span", { class: "seq-label", text: m.text })])
        : null;
      return { m, path, tip, dot, g, label, L: path.getTotalLength() };
    });
    const heads = actors.map((a) =>
      h("div", { class: "seq-actor" + (a.accent ? " accent" : ""), "data-id": a.id, style: `left:${r1(a.x - headW / 2)}px;top:${area.y}px;width:${r1(headW)}px;height:${G.head.height}px` }, [
        h("div", { class: "seq-title", text: a.title || a.id }),
        a.text ? h("div", { class: "seq-text", text: a.text }) : null,
      ])
    );
    f.el.append(...arrows.map((a) => a.label).filter(Boolean), ...heads);
    actors.forEach((a) => ctx.object(a.id, { x: a.x, y: area.y + G.head.height / 2 }));
    messages.forEach((m) => ctx.object(m.id, { x: (m.from.x + m.to.x) / 2, y: m.y }));

    f.narrate();
    const headAt = actors.map((a, i) => (a.at != null ? ctx.due(a.at, `actor "${a.id}"`) - 0.15 : f.t + 0.7 + i * 0.12));
    const at = messages.map((m, i) => f.cue(m, i));
    const dur = arrows.map((a) => clamp(0.35 + a.L / 1500, 0.45, 0.9));
    messages.forEach((m, i) => {
      if (m.point) ctx.point(at[i], m.id);
      else if (m.at != null) ctx.glanceTo(at[i], { x: (m.from.x + m.to.x) / 2, y: m.y });
    });

    ctx.renderers.push((t) => {
      const k = (start, d) => smooth(clamp((t - start) / d, 0, 1));
      heads.forEach((el, i) => {
        const p = k(headAt[i], 0.4);
        el.style.opacity = r4(p);
        el.style.transform = `translateY(${r1((1 - p) * 24)}px)`;
        lifelines[i].setAttribute("opacity", r4(p));
      });
      bars.forEach((b, i) => {
        const end = messages[b.end].y + 14;
        const grow = k(at[b.start] + dur[b.start] * 0.8, 0.3);
        // It stretches down to each later message as that one comes.
        let y = messages[b.start].y + 14;
        for (let j = b.start + 1; j <= b.end; j++) y += (messages[j].y - messages[j - 1].y) * k(at[j] - 0.2, 0.4);
        barEls[i].setAttribute("height", r1(Math.max(0, Math.min(y, end) - messages[b.start].y + 4) * grow));
      });
      arrows.forEach((a, i) => {
        const p = k(at[i], dur[i]);
        const seen = t >= at[i] ? 1 : 0;
        a.g.setAttribute("opacity", seen);
        // A dashed line cannot also hide its rest, so it fades in.
        if (a.m.reply) a.path.setAttribute("opacity", r4(p));
        else a.path.setAttribute("stroke-dasharray", `${r1(a.L * p)} ${r1(a.L + 40)}`);
        a.tip.setAttribute("opacity", r4(clamp(p * 8 - 7, 0, 1)));
        const q = a.path.getPointAtLength(a.L * p);
        a.dot.setAttribute("cx", r1(q.x));
        a.dot.setAttribute("cy", r1(q.y));
        a.dot.setAttribute("opacity", r4(seen * (1 - clamp((t - at[i] - dur[i]) / 0.3, 0, 1))));
        if (a.label) a.label.style.opacity = r4(k(at[i] + 0.1, 0.35));
      });
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
