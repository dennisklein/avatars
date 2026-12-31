// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Chat scene: a conversation with an AI assistant in a window. A question
// stands on the right, the assistant's tool calls show their name, arguments
// and state, and the answer appears word by word. The conversation scrolls up
// when it is longer than the window.
//
// Every message is laid out in full from the start and only becomes visible
// at its time, so the scroll and the frames are functions of time alone.
//
// Geometry comes from the format: format.json "scenes.chat".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});
  const KINDS = ["ask", "tool", "answer"];
  const STATES = ["ok", "error", "running"];
  const MESSAGE = ["ask", "tool", "answer", "args", "out", "done", "state", "at", "after", "point", "id"];

  // Text that wraps at its spaces, and inside a word only when the word is
  // longer than a line: word joiners forbid the breaks after a hyphen or slash.
  const SIGN = "[!-/:-@\\[-`{-~\\u2010-\\u2014]";
  const JOINT = new RegExp(`(?<=${SIGN})(?=[^\\s\\p{M}])|(?<=\\S)(?=${SIGN})`, "gu");
  const unbroken = (text) => text.replace(JOINT, "\u2060");

  // A chat window on the episode's timeline, at a place and in a size of the
  // caller's choosing: the scene below, and scenes that show a chat as a part
  // of a larger picture. o: { title, messages, wps }; name: the scene in
  // messages. Returns { el, run(t) }: place el, narrate, then run() resolves
  // the times of the messages (t is the scene's start), fills the window and
  // renders it. It returns the messages in order: { id, kind, at, point, el,
  // done, box(now), out(now) }, where box is { x, y, w, h } of a message without
  // the output of its tool: its middle, in px from the window's top left corner,
  // and size; out is the box of that output, or null.
  function chatWindow(ctx, o, name) {
    const { h, svg } = ctx;
    const T = ctx.tokens;
    const { clamp, smooth } = A.math;
    const fail = (msg) => {
      throw new Error(`${name}: ${msg}`);
    };
    const wps = o.wps || T.num("chat.wps");
    const thread = h("div", { class: "chat-list" });
    const log = h("div", { class: "chat-log" }, [thread]);
    const el = h("div", { class: "chat" }, [ctx.windowBar(o.title || "Assistant"), log]);

    function run(t) {
      // ---- the times of the messages ----
      let prevEnd = t + 0.4;
      let prevAt = t;
      const list = (o.messages || []).map((m, i) => {
        S.checkOptions(ctx, `message ${i + 1}`, m, MESSAGE);
        const kinds = KINDS.filter((k) => m[k] != null);
        if (kinds.length !== 1) fail(`message ${i + 1} needs one of ${KINDS.join(", ")}`);
        const [kind] = kinds;
        const at = m.at != null ? ctx.time(m.at) - 0.15 : prevEnd + (m.after != null ? m.after : 0.6);
        if (at < prevAt) fail(`message ${i + 1} (${kind}) comes before message ${i}; list the messages in the order of their times`);
        const msg = { kind, spec: m, at, id: m.id || `message-${i + 1}`, end: at + 0.4 };
        if (kind === "answer") {
          msg.words = m.answer.match(/\s*\S+/g) || [];
          msg.end = at + msg.words.length / wps;
        } else if (kind === "tool") {
          msg.state = m.state || "ok";
          if (!STATES.includes(msg.state)) fail(`unknown state "${msg.state}" of the tool "${m.tool}" (${STATES.join(", ")})`);
          if (m.args != null && typeof m.args !== "string") fail(`the args of the tool "${m.tool}" are text, shown as written`);
          if (msg.state === "running") {
            if (m.done != null || m.out != null) fail(`the tool "${m.tool}" keeps running, so it has no done and no out`);
          } else {
            msg.done = m.done != null ? ctx.time(m.done) - 0.15 : at + 1;
            if (msg.done < at) fail(`the tool "${m.tool}" is done before it starts`);
            msg.end = msg.done + 0.3;
          }
          // For the grounding check: what the tool gets and what it returns.
          if (m.args) ctx.shown.push({ cmd: m.args, at });
          if (m.out) ctx.shown.push({ out: m.out, at: msg.done });
        }
        if (kind === "ask") ctx.sound(at, "enter");
        if (msg.done != null) ctx.sound(msg.done, msg.state === "error" ? "fail" : "tick");
        prevAt = at;
        prevEnd = msg.end;
        return msg;
      });
      if (list.length) ctx.due(prevAt, `message ${list.length}`, prevEnd);

      // ---- the messages ----
      for (const msg of list) {
        const m = msg.spec;
        const parts = [];
        if (msg.kind === "ask") parts.push(h("div", { class: "chat-bubble", text: m.ask }));
        if (msg.kind === "answer") {
          msg.text = document.createTextNode("");
          msg.rest = h("span", { class: "chat-rest" });
          const answer = h("div", { class: "chat-answer" });
          answer.append(msg.text, msg.rest);
          parts.push(answer);
        }
        if (msg.kind === "tool") {
          const path = (cls, d) => svg("path", { class: cls, d });
          msg.icon = svg("svg", { class: "chat-state", viewBox: "0 0 24 24" }, [path("running", "M12 3a9 9 0 1 0 9 9"), path("ok", "M5 12.5l4.5 4.5L19 7.5"), path("error", "M6.5 6.5l11 11M17.5 6.5l-11 11")]);
          parts.push(h("div", { class: "chat-tool" }, [msg.icon, h("div", { class: "chat-call" }, [h("b", { text: m.tool }), ...(m.args ? [h("wbr"), h("span", { class: "chat-args", text: unbroken(m.args) })] : [])])]));
          if (m.out) parts.push((msg.out = h("div", { class: "chat-out", text: m.out })));
        }
        msg.el = h("div", { class: `chat-message ${msg.kind}`, "data-id": msg.id }, parts);
      }
      thread.append(...list.map((msg) => msg.el));

      // ---- per frame ----
      // The conversation scrolls when a message, or a tool's output, appears
      // below the window's lower edge.
      const keys = list
        .flatMap((msg) => [{ at: msg.at, bottom: () => msg.el.offsetTop + (msg.out ? msg.out.offsetTop : msg.el.offsetHeight) }].concat(msg.out ? [{ at: msg.done, bottom: () => msg.el.offsetTop + msg.el.offsetHeight }] : []))
        .sort((a, b) => a.at - b.at);
      const scroll = (now) => {
        const room = log.clientHeight - T.num("chat.pad");
        let from = 0;
        let to = 0;
        let at = -Infinity;
        const value = (time) => from + (to - from) * smooth(clamp((time - at) / 0.5, 0, 1));
        for (const k of keys) {
          if (k.at > now) break;
          from = value(k.at);
          to = Math.max(to, k.bottom() - room);
          at = k.at;
        }
        return Math.round(value(now) * 10) / 10;
      };
      const r3 = (v) => String(Math.round(v * 1000) / 1000);
      const part = (now, at, dur) => smooth(clamp((now - at) / dur, 0, 1));
      ctx.renderers.push((now) => {
        for (const msg of list) {
          const p = part(now, msg.at, 0.35);
          msg.el.style.opacity = r3(p);
          msg.el.style.transform = `translateY(${r3((1 - p) * 18)}px)`;
          if (msg.words) {
            const n = clamp(Math.floor((now - msg.at) * wps) + 1, 0, msg.words.length);
            msg.text.data = msg.words.slice(0, n).join("");
            msg.rest.textContent = msg.words.slice(n).join("");
          }
          if (msg.icon) {
            const state = msg.done != null && now >= msg.done ? msg.state : "running";
            msg.icon.setAttribute("data-state", state);
            msg.icon.style.transform = state === "running" ? `rotate(${Math.round((((now - msg.at) * 300) % 360) * 10) / 10}deg)` : "none";
          }
          if (msg.out) msg.out.style.opacity = r3(part(now, msg.done, 0.3));
        }
        thread.style.transform = `translateY(${-scroll(now)}px)`;
      });

      const boxOf = (msg, el, now) => ({
        x: msg.el.offsetLeft + el.offsetLeft + el.offsetWidth / 2,
        y: log.offsetTop + msg.el.offsetTop + el.offsetTop + el.offsetHeight / 2 - scroll(now),
        w: el.offsetWidth,
        h: el.offsetHeight,
      });
      return list.map((msg) => ({
        id: msg.id,
        kind: msg.kind,
        at: msg.at,
        done: msg.done,
        point: !!msg.spec.point,
        el: msg.el,
        box: (now) => boxOf(msg, msg.el.firstChild, now),
        out: (now) => (msg.out ? boxOf(msg, msg.out, now) : null),
      }));
    }
    return { el, run };
  }
  S.chatWindow = chatWindow;

  A.scenes.register("chat", function chat(ctx, o) {
    const { tl, h } = ctx;
    const G = ctx.format.scenes.chat;
    const { el, t } = ctx.begin("chat", o, { transition: "push", shot: "cornerR" });
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "messages", "wps"]);
    const area = G.areas[ctx.shot] || G.areas.wide;
    const win = chatWindow(ctx, o, `chat "${o.chapter || el.id}"`);
    win.el.setAttribute("style", `left:${area.x}px;top:${area.y}px;width:${area.w}px;height:${area.h}px`);
    el.append(...[h("div", { class: "bg-glow" }), ctx.chapterLabel(o), win.el].filter(Boolean));
    S.enter(tl, win.el, t + 0.4, { y: 40 });
    ctx.P.wait(o.lead != null ? o.lead : 0.6);
    ctx.say(o.say, o.mood || "happy", 0.3);
    for (const msg of win.run(t)) {
      ctx.object(msg.id, (now) => ({ x: area.x + msg.box(now).x, y: area.y + msg.box(now).y }));
      if (msg.point) ctx.point(msg.at, msg.id);
      else if (ctx.shot !== "hidden" && msg.kind !== "ask") ctx.glance(msg.at, 1, -0.8, 0);
    }
  });
})(typeof window !== "undefined" ? window : globalThis);
