// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Terminal scene: commands typed on cue and their output, in a window beside
// the presenter's corner bubble (or fullscreen with `wide: true`). The
// window's content is a pure function of time: Scenes.terminal returns a
// renderer that the episode clock calls every frame.
//
// Geometry (window rects, font limits) comes from the format:
// format.json "scenes.terminal".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // The HTML of a line with every occurrence of the marks in a highlight.
  // Marks match the raw text in one pass, longest first, and each piece is
  // escaped once, so a mark never matches markup or an entity.
  function highlight(text, marks) {
    const list = [...new Set(marks.filter(Boolean))].sort((a, b) => b.length - a.length);
    if (!list.length) return esc(text);
    const re = new RegExp(`(${list.map(reEsc).join("|")})`);
    return text
      .split(re)
      .map((s, i) => (i % 2 ? `<span class="term-hl">${esc(s)}</span>` : esc(s)))
      .join("");
  }

  // steps: [{ at, cmd } | { at, out } | { at, prompt: true } | { at, ff, hold? } | { at, mark, until? } | { at, clear: true }]
  // cmd lines are typed (deterministic per-char timing), out lines appear at once.
  function terminal(el, steps, opts) {
    opts = opts || {};
    const T = A.tokens;
    const prompt = opts.prompt || "$ ";
    const cps = opts.cps || T.num("terminal.cps"); // typing speed, chars per second
    const blink = T.num("terminal.blink");
    const hold = T.num("terminal.ff-hold");
    const rows = opts.rows || 14;
    const sorted = steps.slice().sort((a, b) => a.at - b.at);
    const body = el.querySelector(".term-body");
    const badge = el.querySelector(".term-ff");
    let lastKey = "";

    return function render(t) {
      const lines = [];
      let typing = false;
      let ff = null;
      const marks = [];
      let running = false;
      for (const s of sorted) {
        if (s.at > t) break;
        // A command that keeps running (a server) gets no fresh prompt;
        // marks and badges on its output keep it that way.
        if (s.cmd != null || s.out != null || s.prompt) running = !!s.running;
        if (s.clear) lines.length = 0;
        // A finished silent command: show a fresh, empty prompt.
        if (s.prompt) lines.push({ kind: "cmd", text: "", idle: true });
        if (s.cmd != null) {
          if (lines.length && lines[lines.length - 1].idle) lines.pop();
          const n = Math.floor((t - s.at) * cps);
          const shown = s.cmd.slice(0, clamp(n, 0, s.cmd.length));
          if (n < s.cmd.length) typing = true;
          lines.push({ kind: "cmd", text: shown });
        }
        if (s.out != null) {
          for (const l of s.out.split("\n")) lines.push({ kind: "out", text: l });
        }
        if (s.ff && t - s.at < (s.hold || hold)) ff = s.ff;
        if (s.mark && (s.until == null || t < s.until)) marks.push(s.mark);
      }
      const last = lines[lines.length - 1];
      // Once output follows a command, show a fresh prompt.
      if (!running && (!last || last.kind === "out")) lines.push({ kind: "cmd", text: "" });
      const cursorOn = typing || Math.floor(t * blink) % 2 === 0;
      const view = lines.slice(-rows);
      const key = JSON.stringify([view, cursorOn, ff, marks]);
      if (key === lastKey) return;
      lastKey = key;
      body.innerHTML = view
        .map((l, i) => {
          const html = highlight(l.text, marks);
          const isLast = i === view.length - 1;
          const cur = isLast && cursorOn ? '<span class="term-cursor"></span>' : "";
          return l.kind === "cmd"
            ? `<div class="term-line"><span class="term-prompt">${esc(prompt)}</span>${html}${cur}</div>`
            : `<div class="term-line term-out">${html || "&nbsp;"}</div>`;
        })
        .join("");
      if (badge) {
        badge.style.display = ff ? "block" : "none";
        if (ff) badge.textContent = ff;
      }
    };
  }
  S.terminal = terminal;

  // Key clicks while a command is typed, and one for its Enter.
  function typingSounds(ctx, cmd, at, cps, enter) {
    for (let j = 0; j < cmd.length; j += 2) ctx.sound(at + (j + 1) / cps, "key");
    ctx.sound(enter, "enter");
  }

  // A scene that plays a recording of `avatars record` (Avatars.data.recordings)
  // instead of typed output. Steps: { run: n } plays the nth command of the
  // recording, with `show: "end"` only its last screen, and with `recording`
  // that of another one; { mark }, { ff } and { clear } work as for typed steps.
  // Without a run step every command plays, one after another.
  function playRecording(ctx, o, el, geo, t, glance) {
    const T = ctx.tokens;
    const recordingOf = (name) => {
      const rec = ((A.data || {}).recordings || {})[name];
      if (!rec) throw new Error(`terminal: no recording "${name}"${S.known((A.data || {}).recordings, "recordings")}; record it with: avatars record <episode> ${name}`);
      return rec;
    };
    const main = o.recording && recordingOf(o.recording);
    const cps = o.cps || T.num("terminal.cps");
    const given = o.steps || [];
    for (const st of given) {
      if (st.cmd != null || st.out != null || st.prompt) throw new Error("terminal: a scene with a recording takes run, mark, ff and clear steps, not cmd, out or prompt");
      if (st.run == null && (st.recording || st.show)) throw new Error(`terminal: ${st.recording ? "recording" : "show"} belongs to a run step: { run: 0, ${st.recording ? `recording: "${st.recording}"` : `show: "${st.show}"`} }`);
      if (st.show != null && st.show !== "end") throw new Error(`terminal: unknown show "${st.show}" of a run step (end)`);
    }
    const steps = given.some((st) => st.run != null) ? given : main.commands.map((c, i) => ({ run: i, after: i ? 1 : 0 })).concat(given);

    const limits = { cps, maxReal: T.num("terminal.max-real"), endWait: T.num("terminal.end-wait") };
    const runs = [];
    const marks = [];
    const badges = [];
    const clears = [];
    let prevEnd = t + 1;
    for (const st of steps) {
      const at = st.at != null ? ctx.time(st.at) + (st.delay || 0) : prevEnd + (st.after != null ? st.after : 0.3);
      prevEnd = at;
      if (st.run != null) {
        const name = st.recording || o.recording;
        if (!name) throw new Error(`terminal: { run: ${st.run} } plays a command of a recording; name it with recording`);
        const rec = recordingOf(name);
        const command = rec.commands[st.run];
        if (!command) throw new Error(`terminal: recording "${name}" has no command ${st.run} (it has ${rec.commands.length})`);
        // The prompt it is typed at is the one that the command before it left.
        const before = runs.length ? runs[runs.length - 1].rec : rec;
        const run = { command, at, step: steps.indexOf(st) + 1, speed: st.speed, maxReal: st.maxReal, end: st.show === "end", name, rec, prompt: before.prompt, promptLines: before.promptLines };
        const [span] = A.vt.schedule([run], limits).spans;
        prevEnd = span.end;
        runs.push(run);
        if (command.cmd != null) {
          ctx.shown.push({ cmd: command.cmd, at });
          if (glance) glance(at, Math.max(0.8, span.typed - at + 0.4));
        }
      }
      if (st.run == null) ctx.due(at, `terminal step ${steps.indexOf(st) + 1} (${["mark", "ff", "clear", "sound"].find((k) => st[k])})`);
      if (st.mark) marks.push({ at, text: st.mark, until: st.until != null ? ctx.time(st.until) : null });
      if (st.ff) badges.push({ at, text: st.ff, hold: st.hold || T.num("terminal.ff-hold") });
      if (st.clear) {
        // On a run step it comes as the command starts.
        if (st.run != null) runs[runs.length - 1].clear = true;
        else clears.push(at);
      }
      if (st.sound) ctx.sound(at, st.sound);
    }
    // Commands of several recordings share one screen: as tall as the tallest,
    // and each command at the width it was recorded at. It starts with the
    // prompt of the first one.
    const used = [...new Map(runs.map((r) => [r.name, r.rec]))];
    if (used.length > 1) for (const r of runs) r.cols = r.rec.cols;
    const names = used.map(([name]) => `"${name}"`).join(" and ");
    const most = (key) => Math.max(...used.map(([, rec]) => rec[key]));
    const rec = used.length > 1 ? { cols: most("cols"), rows: most("rows"), intro: used[0][1].intro } : used[0][1];
    // A clear at the time of a command comes before all that the command writes.
    for (const at of clears) for (const r of runs) if (r.at === at) r.clear = true;
    const plan = A.vt.schedule(runs, limits);
    // A clear keeps the line of the prompt and of a command being typed, but not
    // the one that a running command writes.
    const promptAt = (at) => {
      const { prompt, promptLines } = (runs.findLast((r) => r.at < at) || runs[0]).rec;
      return { clear: promptLines, prompt };
    };
    const cleared = clears
      .filter((at) => !runs.some((r) => r.at === at))
      .map((at) => (plan.spans.some((s) => at >= s.typed && at < s.end) ? [at, "\x1b[H\x1b[2J"] : [at, "", promptAt(at)]));
    plan.feed = plan.feed.concat(cleared).sort((a, b) => a[0] - b[0]);
    for (const s of plan.spans) if (s.cmd != null) typingSounds(ctx, s.cmd, s.at, cps, s.typed);
    plan.spans.forEach((s, i) => {
      const { step, command } = runs[i];
      ctx.due(s.at, `run step ${step}${command.cmd ? ` (${command.cmd})` : ""}`, s.shown);
    });

    // Fit the font to the recorded screen, or with geo.crop or a command that
    // shows only its end or starts in an empty window to the part of it that this playback writes on.
    const [cols, rows] = geo.crop || runs.some((r) => r.end || r.clear) ? A.vt.extent(rec, plan) : [rec.cols, rec.rows];
    const advance = T.num("font.mono-advance");
    const inner = geo.width - 2 * T.num("terminal.pad-x");
    const height = geo.height - T.num("window.bar-height") - 2 * T.num("terminal.pad-y");
    const fit = Math.floor(Math.min(inner / (cols * advance), height / (rows * T.num("terminal.line-height"))));
    const font = Math.max(geo.min, Math.min(geo.max, fit));
    if (fit < geo.min) console.warn(`terminal: the ${cols}x${rows} screen of ${names} does not fit at ${geo.min}px; ${geo.hint || "record a smaller terminal"}`);
    el.querySelector(".term-body").style.fontSize = `${font}px`;
    ctx.renderers.push(A.vt.player(el, rec, plan, { blink: T.num("terminal.blink"), marks, badges }));
  }

  // Whether a terminal plays recordings: its own, or one that a step names.
  const plays = (o) => !!o.recording || (o.steps || []).some((st) => st.recording);

  // What a step takes, typed or recorded.
  const STEP = ["at", "delay", "after", "until", "cmd", "out", "prompt", "running", "ff", "hold", "mark", "clear", "sound", "run", "recording", "show", "speed", "maxReal"];

  // A terminal window on the episode's timeline, at a place and in a size of
  // the caller's choosing: the scene below, and scenes that show a terminal as
  // a part of a larger picture. o: { title, steps, prompt, cps }; geo: { width,
  // height, max, min } with the font limits in px. Returns { el, run(t, glance) }:
  // place el, narrate, then run() resolves the steps' times (they may name words
  // of that narration; t is the scene's start), fits the font and renders.
  // glance(at, hold), if given, is called for every typed command. With
  // o.recording, or a step's, the window plays recordings instead of typed steps; its
  // font fits the recorded screen, or with geo.crop only the used part of it.
  function terminalWindow(ctx, o, geo) {
    const { h } = ctx;
    const T = ctx.tokens;
    const body = h("div", { class: "term-body" });
    // The title of the first recording that plays is the window's, unless it has one.
    const played = o.recording || ((o.steps || []).find((st) => st.recording) || {}).recording;
    const recorded = (((A.data || {}).recordings || {})[played] || {}).title;
    const el = h("div", { class: "term" }, [ctx.windowBar(o.title || recorded || "~/work — bash"), body]);
    el.firstChild.append(h("div", { class: "term-ff" }));

    function run(t, glance) {
      (o.steps || []).forEach((st, i) => S.checkOptions(ctx, `terminal step ${i + 1}`, st, STEP));
      if (plays(o)) return playRecording(ctx, o, el, geo, t, glance);
      // Resolve step times: `at` is absolute, `after` follows the previous step.
      const prompt = o.prompt || "$ ";
      const cps = o.cps || T.num("terminal.cps");
      let prevEnd = t + 1;
      const steps = (o.steps || []).map((st, i) => {
        const at = st.at != null ? ctx.time(st.at) + (st.delay || 0) : prevEnd + (st.after != null ? st.after : 0.3);
        if (st.run != null) throw new Error(`terminal: { run: ${st.run} } plays a command of a recording; name it with recording`);
        const step = Object.assign({}, st, { at });
        if (st.until != null) step.until = ctx.time(st.until);
        delete step.after;
        delete step.delay;
        if (st.cmd != null) typingSounds(ctx, st.cmd, at, cps, at + st.cmd.length / cps);
        if (st.sound) ctx.sound(at, st.sound);
        const what = ["cmd", "out", "prompt", "mark", "ff", "clear", "sound"].find((k) => st[k] != null);
        ctx.due(at, `terminal step ${i + 1}${what ? ` (${what})` : ""}`, st.cmd != null ? at + st.cmd.length / cps : at);
        prevEnd = st.cmd != null ? at + st.cmd.length / cps : at;
        if (st.cmd != null && glance) glance(at, Math.max(0.8, st.cmd.length / cps + 0.4));
        return step;
      });

      // Fit the font to the longest line.
      const cols = Math.max(20, ...steps.flatMap((s) => (s.cmd != null ? [prompt.length + s.cmd.length + 1] : s.out != null ? s.out.split("\n").map((l) => l.length) : [])));
      const advance = T.num("font.mono-advance");
      const inner = geo.width - 2 * T.num("terminal.pad-x");
      const font = Math.max(geo.min, Math.min(geo.max, Math.floor(inner / (cols * advance))));
      if (inner / (cols * advance) < geo.min) console.warn(`terminal: ${cols} columns do not fit at ${geo.min}px; ${geo.hint || "shorten the lines"}`);
      body.style.fontSize = `${font}px`;
      const rows = Math.floor((geo.height - T.num("window.bar-height") - 2 * T.num("terminal.pad-y")) / (font * T.num("terminal.line-height")));
      ctx.renderers.push(terminal(el, steps, { prompt, cps, rows }));
      for (const st of steps) {
        if (st.cmd != null) ctx.shown.push({ cmd: st.cmd, at: st.at });
        if (st.out != null) ctx.shown.push({ out: st.out, at: st.at });
      }
      return steps;
    }
    return { el, run };
  }
  S.terminalWindow = terminalWindow;

  A.scenes.register("terminal", function terminalScene(ctx, o) {
    const { tl, h } = ctx;
    const G = ctx.format.scenes.terminal;
    const wide = !!o.wide;
    const shot = o.avatar === "none" ? "hidden" : wide ? "mini" : "cornerR";
    const { el, t } = ctx.begin(wide ? "terminal-wide" : "terminal", o, { transition: "push", shot });
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "wide", "avatar", "steps", "prompt", "cps", "glance", "recording"]);
    // The window lays out beside the right-hand bubble; `shot` only moves the presenter.
    if (ctx.shot === "cornerL") console.warn("terminal: the cornerL bubble covers the window, which lays out for cornerR");
    const geo = wide ? G.wide : G.normal;
    // The wide terminal goes smaller before a line no longer fits.
    const win = terminalWindow(ctx, o, Object.assign({ hint: "use wide: true or shorten the lines" }, geo));
    if (wide) win.el.classList.add("wide");
    win.el.setAttribute("style", `left:${geo.left}px;top:${geo.top}px;width:${geo.width}px;height:${geo.height}px`);
    el.append(...[h("div", { class: "bg-glow" }), ctx.chapterLabel(o), win.el].filter(Boolean));
    S.enter(tl, win.el, t + 0.4, { y: 40 });
    ctx.P.wait(o.lead != null ? o.lead : 0.6);
    ctx.say(o.say, o.mood || "happy", 0.3);
    win.run(t, o.glance !== false && shot !== "hidden" ? (at, hold) => ctx.glance(at, hold, wide ? -0.5 : -0.8, 0.2) : null);
  });
})(typeof window !== "undefined" ? window : globalThis);
