// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Quiz scene: a question as the title and up to four answers. The presenter
// reads it (`say`), a ring counts down the time to think, then the right
// answer lights up and the others fade, and the presenter explains (`then`).
//
// Geometry comes from the format: format.json "scenes.quiz".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  A.scenes.register("quiz", function quiz(ctx, o) {
    const { h, svg } = ctx;
    const { clamp, smooth } = A.math;
    const G = ctx.format.scenes.quiz;
    const f = ctx.slideFrame("quiz", o);
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "options", "answer", "think", "note", "then"]);
    (o.options || []).forEach((v, i) => typeof v === "string" || S.checkOptions(ctx, `answer ${i + 1}`, v, ["text", "code", "id"]));
    const area = G.area;
    const name = o.title || o.chapter || f.el.id;
    const r1 = (v) => Math.round(v * 10) / 10;
    const r4 = (v) => Math.round(v * 10000) / 10000;

    const options = (o.options || []).map((v) => (typeof v === "string" ? { text: v } : v));
    if (options.length < 2 || options.length > 4) throw new Error(`quiz "${name}": needs 2 to 4 options`);
    const answer = o.answer;
    if (!(Number.isInteger(answer) && answer >= 1 && answer <= options.length)) throw new Error(`quiz "${name}": answer is the number of the right option, 1 to ${options.length}`);
    if (ctx.shot === "cornerL") console.warn(`quiz "${name}": the cornerL bubble covers the answers, which lay out for cornerR`);

    const n = options.length;
    const height = Math.min(G.option.height, (area.h - (n - 1) * G.option.gap) / n);
    const rows = options.map((opt, i) => {
      const y = area.y + i * (height + G.option.gap);
      const note = i === answer - 1 && o.note ? h("span", { class: "quiz-note", text: o.note }) : null;
      const el = h("div", { class: "quiz-option", style: `left:${area.x}px;top:${r1(y)}px;width:${area.w}px;height:${r1(height)}px` }, [
        h("span", { class: "quiz-key", text: "ABCD"[i] }),
        h("span", { class: opt.code ? "quiz-text code" : "quiz-text", text: opt.text }),
        note,
      ]);
      ctx.object(opt.id || `option-${i + 1}`, { x: area.x + area.w / 2, y: y + height / 2 });
      return { el, y, note };
    });

    const { x, y, size } = G.ring;
    const radius = size / 2 - 10;
    const round = 2 * Math.PI * radius;
    const track = svg("circle", { class: "quiz-track", cx: size / 2, cy: size / 2, r: radius });
    const left = svg("circle", { class: "quiz-left", cx: size / 2, cy: size / 2, r: radius, transform: `rotate(-90 ${size / 2} ${size / 2})` });
    const count = h("div", { class: "quiz-count" });
    const timer = h("div", { class: "quiz-timer", style: `left:${x}px;top:${y}px;width:${size}px;height:${size}px` }, [svg("svg", { width: size, height: size }, [track, left]), count]);
    f.el.append(...rows.map((r) => r.el), timer);

    f.narrate();
    const asked = ctx.P.t;
    const think = o.think != null ? o.think : 3;
    const reveal = asked + think;
    ctx.P.wait(think);
    ctx.pause(asked, reveal);
    ctx.feel(asked, "thinking");
    ctx.gesture(asked + 0.1, "think", Math.max(0.8, think - 0.3));
    for (let at = asked; at < reveal - 0.5; at += 1) ctx.sound(at, "tick");
    ctx.sound(reveal, "done");
    ctx.feel(reveal, "joy");
    ctx.glanceTo(reveal, { x: area.x + area.w / 2, y: rows[answer - 1].y + height / 2 }, 1);
    ctx.layouts.push({ name: "quiz:answer", start: reveal });
    ctx.say(o.then, "happy");

    ctx.renderers.push((t) => {
      const k = (start, d) => smooth(clamp((t - start) / d, 0, 1));
      const shown = k(reveal, 0.4);
      rows.forEach((r, i) => {
        const p = k(f.t + 0.7 + i * 0.15, 0.4);
        const right = i === answer - 1;
        r.el.style.opacity = r4(p * (right ? 1 : 1 - 0.6 * shown));
        r.el.style.transform = `translateX(${r1((1 - p) * -60)}px) scale(${r4(1 + (right ? 0.02 * shown : 0))})`;
        r.el.classList.toggle("right", right && t >= reveal);
        if (r.note) r.note.style.opacity = r4(k(reveal + 0.3, 0.4));
      });
      const rest = clamp((reveal - t) / Math.max(think, 0.001), 0, 1);
      timer.style.opacity = r4(k(asked - 0.3, 0.3) * (1 - shown));
      left.setAttribute("stroke-dasharray", `${r1(round * rest)} ${r1(round + 1)}`);
      const number = String(Math.ceil(rest * think));
      if (count.textContent !== number) count.textContent = number;
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
