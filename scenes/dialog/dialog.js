// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Dialog scene: two presenters who talk with each other, the host on the left
// and a second role of the cast (`guest`) on the right. Each narration line is
// spoken by the role script.json gives it, and shows as that one's speech
// bubble. They look at each other while they talk.
//
// Geometry comes from the format: format.json "scenes.dialog" and the shots
// duoL and duoR.
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  A.scenes.register("dialog", function dialog(ctx, o) {
    const { h } = ctx;
    const { clamp, smooth } = A.math;
    const G = ctx.format.scenes.dialog;
    const role = o.guest || "guest";
    const member = A.data && A.data.cast && A.data.cast[role];
    const name = o.chapter || "dialog";
    if (!member) throw new Error(`dialog "${name}": the cast has no role "${role}"; add it in avatars.json or episode.json: "cast": { "${role}": { "avatar": "…" } }`);
    const { el, t } = ctx.begin("dialog", o, { transition: "push", shot: "duoL" });
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "guest"]);
    el.append(...[h("div", { class: "bg-glow" }), h("div", { class: "bg-grid" }), ctx.chapterLabel(o)].filter(Boolean));
    ctx.addPresenter(role, el, "duoR");
    const r1 = (v) => Math.round(v * 10) / 10;
    const r4 = (v) => Math.round(v * 10000) / 10000;

    ctx.P.wait(o.lead != null ? o.lead : 0.6);
    const names = { host: ctx.presenter.name, [role]: member.name };
    const sides = { host: "host", [role]: "guest" };
    const turns = [];
    const list = [].concat(o.say || []);
    list.forEach((item, i) => {
      const spec = typeof item === "string" ? { id: item } : item;
      const [said] = ctx.say(Object.assign({ gap: i === list.length - 1 ? 0.2 : 0.35 }, spec), o.mood || null);
      const who = said.line.role || "host";
      if (!sides[who]) throw new Error(`dialog "${name}": line "${spec.id}" is spoken by the ${who}, not by the host or the ${role}`);
      // The speaker turns to the listener, and the listener to the speaker.
      ctx.look(said.start, who === "host" ? 0.5 : 0.7, 0, "host");
      ctx.look(said.start, who === "host" ? -0.7 : -0.5, 0, role);
      const bubble = spec.bubble === false ? null : spec.bubble || said.line.text;
      turns.push({ who, at: said.start, text: bubble });
    });
    ctx.look(ctx.P.t, 0, 0, "host");
    ctx.look(ctx.P.t, 0, 0, role);

    const bubbles = turns
      .filter((turn) => turn.text)
      .map((turn) => {
        const geo = G[sides[turn.who]];
        const box = h("div", { class: `dialog-bubble ${sides[turn.who]}`, style: `left:${geo.x}px;top:${geo.y}px;width:${geo.width}px` }, [h("div", { class: "dialog-box" }, [h("b", { text: names[turn.who] }), h("span", { text: turn.text })])]);
        el.append(box);
        return { turn, box };
      });

    ctx.renderers.push((now) => {
      for (const b of bubbles) {
        // A bubble gives way to its speaker's next one and dims while the other talks.
        const own = bubbles.find((n) => n.turn.who === b.turn.who && n.turn.at > b.turn.at);
        const other = turns.find((n) => n.who !== b.turn.who && n.at > b.turn.at);
        const k = (start, d) => smooth(clamp((now - start) / d, 0, 1));
        const p = k(b.turn.at, 0.35) * (own ? 1 - k(own.turn.at - 0.2, 0.2) : 1);
        b.box.style.opacity = r4(p * (other ? 1 - 0.45 * k(other.at, 0.3) : 1));
        b.box.style.transform = `translateY(${r1((1 - k(b.turn.at, 0.35)) * 30)}px)`;
      }
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
