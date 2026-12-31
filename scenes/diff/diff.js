// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Diff scene: a change to a file. The file stands as it was (`before`); at
// each hunk's cue its removed lines are struck through and its new lines open
// between the others, until the file reads as `after`. Notes stand beside the
// hunks they explain. Both texts are checked against the docs like terminal
// output, so they must be copied from the page.
//
// Geometry comes from the format: format.json "scenes.diff".
(function (global) {
  "use strict";
  const A = (global.Avatars = global.Avatars || {});
  const S = (global.Scenes = global.Scenes || {});

  const linesOf = (text) => String(text || "").replace(/\n+$/, "").split("\n");

  // The rows of the change from a to b: { kind: "same" | "del" | "add", text },
  // by the longest common subsequence; removed lines come first in a hunk.
  function diffLines(a, b) {
    const common = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = b.length - 1; j >= 0; j--) common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
    const rows = [];
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) {
        rows.push({ kind: "same", text: a[i] });
        i++;
        j++;
      } else if (i < a.length && (j >= b.length || common[i + 1][j] >= common[i][j + 1])) rows.push({ kind: "del", text: a[i++] });
      else rows.push({ kind: "add", text: b[j++] });
    }
    return rows;
  }

  A.scenes.register("diff", function diff(ctx, o) {
    const { h } = ctx;
    const T = ctx.tokens;
    const { clamp, smooth } = A.math;
    const G = ctx.format.scenes.diff;
    const f = ctx.slideFrame("diff", o);
    S.checkOptions(ctx, "the scene", o, [...S.SCENE_OPTIONS, "file", "lang", "before", "after", "at", "notes"]);
    (o.notes || []).forEach((v, i) => S.checkOptions(ctx, `note ${i + 1}`, v, ["hunk", "text", "icon", "id", "at"]));
    const area = G.areas[ctx.shot] || G.areas.wide;
    const name = o.title || o.chapter || f.el.id;
    const r1 = (v) => Math.round(v * 10) / 10;
    const r4 = (v) => Math.round(v * 10000) / 10000;

    const before = linesOf(o.before);
    const after = linesOf(o.after);
    const rows = diffLines(before, after);
    let hunks = 0;
    rows.forEach((r, i) => {
      if (r.kind === "same") return;
      if (i === 0 || rows[i - 1].kind === "same") hunks++;
      r.hunk = hunks;
    });
    if (!hunks) throw new Error(`diff "${name}": before and after are the same`);

    const notes = o.notes || [];
    // Notes stand beside the window, or below it where the format says so.
    const below = !!G.note.below;
    const noteW = notes.length ? G.note.width : 0;
    const width = area.w - (noteW && !below ? noteW + G.note.gap : 0);
    const notesH = below ? notes.length * (G.note.height + G.note.gap) : 0;
    const bar = T.num("window.bar-height");
    const padY = T.num("code.pad-y");
    const sign = T.num("diff.sign-width");
    const cols = Math.max(20, ...rows.map((r) => r.text.length));
    const fitW = Math.floor((width - sign - 2 * T.num("code.pad-x")) / (cols * T.num("font.mono-advance")));
    const fitH = Math.floor((area.h - notesH - bar - 2 * padY) / (rows.length * G.line));
    const font = Math.max(G.min, Math.min(G.max, fitW, fitH));
    if (fitW < G.min || fitH < G.min) console.warn(`diff "${name}": ${rows.length} lines of ${cols} columns do not fit at ${G.min}px; shorten the file or show a part of it`);
    const lh = r1(font * G.line);

    const plain = A.highlight.get("text") || A.highlight.esc;
    const paint = A.highlight.get(o.lang) || plain;
    const els = rows.map((r) =>
      h("div", { class: `diff-row diff-${r.kind}` }, [h("span", { class: "diff-bg" }), h("span", { class: "diff-sign", text: r.kind === "add" ? "+" : r.kind === "del" ? "−" : "" }), h("span", { class: "diff-txt", html: paint(r.text) || "&nbsp;" })])
    );
    const body = h("div", { class: "diff-body", style: `font-size:${font}px;line-height:${lh}px` }, els);
    const panel = h("div", { class: "code-panel", style: `left:${area.x}px;top:${area.y}px;width:${width}px;height:${bar + 2 * padY + rows.length * lh}px` }, [ctx.windowBar(o.file || ""), body]);
    f.el.append(panel);
    for (const [text, what] of [[o.before, "before"], [o.after, "after"]]) ctx.shown.push({ out: linesOf(text).join("\n"), at: f.t, code: `${o.file || "diff"} (${what})` });

    // Notes beside their hunk, where it stands once every line is open.
    const noteEls = notes.map((n, i) => {
      const hunk = n.hunk || 1;
      const mine = rows.map((r, i) => (r.hunk === hunk ? i : -1)).filter((i) => i >= 0);
      if (!mine.length) throw new Error(`diff "${name}": a note names hunk ${hunk}, but the change has ${hunks}`);
      const x = below ? area.x : area.x + width + G.note.gap;
      const y = below
        ? area.y + bar + 2 * padY + rows.length * lh + G.note.gap + i * (G.note.height + G.note.gap)
        : area.y + bar + padY + ((mine[0] + mine[mine.length - 1] + 1) / 2) * lh - G.note.height / 2;
      const el = h("div", { class: "code-note diff-note", style: `left:${x}px;top:${r1(y)}px;max-width:${noteW}px` }, [ctx.icon(n.icon || "check"), h("span", { text: n.text })]);
      ctx.object(n.id || `note-${hunk}`, { x: x + noteW / 2, y: y + G.note.height / 2 });
      return el;
    });
    f.el.append(...noteEls);
    for (let k = 1; k <= hunks; k++) {
      const i = rows.findIndex((r) => r.hunk === k);
      ctx.object(`hunk-${k}`, { x: area.x + width / 2, y: area.y + bar + padY + (i + 0.5) * lh });
    }

    f.narrate();
    // `at`: one cue per hunk, or one for all.
    const cues = [].concat(o.at == null ? [] : o.at);
    const at = Array.from({ length: hunks }, (_, k) => f.cue({ at: cues.length === 1 ? cues[0] : cues[k] }, k + 1));
    at.forEach((t, k) => ctx.glanceTo(t, { x: area.x + width / 2, y: area.y + bar + padY + (rows.findIndex((r) => r.hunk === k + 1) + 0.5) * lh }, 0.9));
    const noteAt = notes.map((n) => (n.at != null ? ctx.due(n.at, `the note "${n.text}"`) - 0.15 : at[(n.hunk || 1) - 1] + 0.4));

    ctx.renderers.push((t) => {
      const k = (start, d) => smooth(clamp((t - start) / d, 0, 1));
      const inY = k(f.t + 0.6, 0.5);
      panel.style.opacity = r4(inY);
      panel.style.transform = `translateY(${r1((1 - inY) * 40)}px)`;
      let y = 0;
      rows.forEach((r, i) => {
        const p = r.hunk ? k(at[r.hunk - 1], 0.45) : 0;
        const open = r.kind === "add" ? p : 1;
        const el = els[i];
        el.style.top = `${r1(y)}px`;
        el.style.height = `${r1(lh * open)}px`;
        el.style.opacity = r4(r.kind === "add" ? clamp(p * 2 - 0.6, 0, 1) : 1);
        if (r.hunk) el.firstChild.style.opacity = r4(p);
        if (r.kind === "del") {
          el.children[1].style.opacity = r4(p);
          el.classList.toggle("struck", p > 0.5);
        }
        y += lh * open;
      });
      noteEls.forEach((el, i) => {
        const p = k(noteAt[i], 0.45);
        el.style.opacity = r4(p);
        el.style.transform = `translateX(${r1((1 - p) * -40)}px)`;
      });
    });
  });
})(typeof window !== "undefined" ? window : globalThis);
