// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Reading time: scenes whose text goes away before a viewer has read it,
// reported as warnings by `avatars check`. The page lists the text on screen
// at every look (sampleText); then a reader takes it in, one piece after
// another in the order of its appearance, while each piece is visible
// (reading).

// Seconds between two looks at the text.
export const LOOK = 0.25;
// Reading speed: seconds for a word, characters of a command in a second.
const WORD = 0.28;
const COMMAND = 14;
// Unread text that is not worth a warning, because the rates are averages: a
// part of the scene's reading time, and at least so many seconds.
const SLACK = 0.1;
const SLACK_MIN = 1;
// Text on screen for a shorter time is a step of an animation (s).
const FLASH = 0.5;

// In the page: seek through the episode and list its text as
// { scene, section, block, line, text, marked, on: [look, …] }, in the order of
// appearance (`section` tells scenes of one name apart). A
// piece is a line of a terminal, a file or a diff, else an element with text
// of its own. It is on screen while most of it is inside the page and its
// clipping ancestors, opaque enough and large enough to read. Labels that
// repeat (the chapter, a window's title bar) do not count, and captions and
// the presenter are outside the scenes. `marked` says that a highlight, or a
// diff's colour, was on the line; `block` is the window of a line, or the
// element itself.
export function sampleText(step) {
  const LINE = ".term-body > *, .code-line, .diff-row";
  const SKIP = ".chapter, .term-bar, .term-ff, .presenter-frame, svg defs, style, script";
  const MIN_FONT = 12;
  const MIN_OPACITY = 0.35;
  const tl = window.__timelines.main;
  const { duration } = window.__episode;
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const ids = new Map();
  const idOf = (el) => ids.get(el) || (ids.set(el, ids.size + 1), ids.size);
  const units = new Map();
  let states; // element -> { opacity, clip } of this look, null when hidden

  // The opacity and the clip of an element, its ancestors included.
  function state(el) {
    if (states.has(el)) return states.get(el);
    const up = el.parentElement && !el.classList.contains("scene") ? state(el.parentElement) : { opacity: 1, clip: [0, 0, width, height] };
    let s = null;
    const css = up && getComputedStyle(el);
    if (up && css.display !== "none") {
      s = { opacity: up.opacity * Number(css.opacity), clip: up.clip, visible: css.visibility === "visible" };
      if (css.overflowX !== "visible" || css.overflowY !== "visible") {
        const b = el.getBoundingClientRect();
        s.clip = [Math.max(up.clip[0], b.left), Math.max(up.clip[1], b.top), Math.min(up.clip[2], b.right), Math.min(up.clip[3], b.bottom)];
      }
    }
    states.set(el, s);
    return s;
  }
  function legible(el) {
    const s = state(el);
    if (!s || !s.visible || s.opacity < MIN_OPACITY) return false;
    const range = document.createRange();
    range.selectNodeContents(el);
    const b = range.getBoundingClientRect();
    const w = Math.min(b.right, s.clip[2]) - Math.max(b.left, s.clip[0]);
    const h = Math.min(b.bottom, s.clip[3]) - Math.max(b.top, s.clip[1]);
    if (!(w > b.width / 2 && h > b.height / 2)) return false;
    const box = el.getBoundingClientRect();
    const scale = el.offsetHeight ? box.height / el.offsetHeight : 1;
    return parseFloat(getComputedStyle(el).fontSize) * scale >= MIN_FONT;
  }
  // A part of a text that is laid out but still to come, as in a chat's answer.
  const shows = (n) => n.nodeType !== 1 || getComputedStyle(n).visibility !== "hidden";
  function visit(el, scene, look) {
    if (el.matches(SKIP)) return;
    const line = el.matches(LINE);
    if (!line && ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) {
      for (const c of el.children) visit(c, scene, look);
      return;
    }
    // A mark may start inside a word of a line; elsewhere, elements are words.
    const prompt = line && el.querySelector(".term-prompt");
    const raw = line ? el.textContent.slice(prompt ? prompt.textContent.length : 0) : [...el.childNodes].filter(shows).map((n) => n.textContent).join(" ");
    const text = raw.replace(/\s+/g, " ").trim();
    if (!/[\p{L}\p{N}]/u.test(text)) return;
    const own = (line && el.querySelector(".code-txt, .diff-txt")) || el;
    if (!legible(own)) return;
    const block = idOf(line ? el.parentElement.closest(".term-body, .code-body, .diff-body") || el.parentElement : el);
    const key = `${block}|${text}`;
    if (!units.has(key)) units.set(key, { scene: scene.dataset.scene || scene.id, section: idOf(scene), block, line, text, marked: false, on: [] });
    const u = units.get(key);
    if (u.on[u.on.length - 1] !== look) u.on.push(look);
    if (line && !u.marked) {
      const hl = el.querySelector(".code-hl");
      u.marked = !!el.querySelector(".term-hl") || el.matches(".diff-add, .diff-del") || (!!hl && Number(getComputedStyle(hl).opacity) > 0.5);
    }
  }
  tl.pause();
  for (let look = 0; look * step < duration; look++) {
    tl.totalTime(look * step);
    states = new Map();
    for (const s of document.querySelectorAll(".scene")) {
      if (getComputedStyle(s).visibility !== "hidden") visit(s, s, look);
    }
  }
  return [...units.values()];
}

const isWord = (w) => /[\p{L}\p{N}]/u.test(w);
const words = (text) => text.split(" ").filter(isWord).length;
const skeleton = (text) => text.replace(/\d+/g, "0");

// The part of a terminal line that is a typed command, "" for output. A
// recorded line starts with its own prompt, and a long command goes on in the
// next lines: `typed.rest` is what is still to come of the latest command.
function commandPart(text, commands, typed) {
  if (typed.rest && typed.rest.startsWith(text)) {
    typed.rest = typed.rest.slice(text.length).trim();
    return text;
  }
  for (const c of commands) {
    if (text.endsWith(c)) {
      typed.rest = "";
      return c;
    }
  }
  // The start of a command: at least two words, so output rarely looks like one.
  for (const c of commands) {
    for (let n = c.length - 1; n > c.indexOf(" ") + 1 && c.includes(" "); n--) {
      if (!text.endsWith(c.slice(0, n))) continue;
      typed.rest = c.slice(n).trim();
      return c.slice(0, n);
    }
  }
  return "";
}

// What a viewer has to read of the text on screen: { text, cost, on }. Text
// that is typed, or a number that counts, is one piece. A mark tells the
// viewer where to look, so of a command's output, a file or a diff with marked
// lines only those count.
function pieces(units, commands) {
  const all = [];
  for (const u of units) {
    const before = all.findLast((p) => p.block === u.block && p.on[p.on.length - 1] === u.on[0] - 1 && (u.text.startsWith(p.text) || skeleton(u.text) === skeleton(p.text)));
    if (before) {
      before.text = u.text;
      before.on.push(...u.on);
      before.marked = before.marked || u.marked;
    } else {
      all.push({ ...u, on: [...u.on] });
    }
  }
  const blocks = new Map(); // block -> { rest, output: what the latest command prints }
  for (const p of all) {
    if (!blocks.has(p.block)) blocks.set(p.block, { rest: "", output: { marked: false } });
    const b = blocks.get(p.block);
    p.command = p.line ? commandPart(p.text, commands, b) : "";
    if (p.command) b.output = { marked: false };
    else if (p.marked) b.output.marked = true;
    p.output = b.output;
  }
  return all
    .filter((p) => p.on.length * LOOK > FLASH && (p.command || p.marked || !p.output.marked))
    .map((p) => ({ text: p.text, on: p.on, cost: p.command ? p.command.length / COMMAND : words(p.text) * WORD }));
}

// Warnings for an episode (window.__episode) and its text (sampleText), one
// for each scene that leaves too little time. clock formats a time.
export function reading(ep, units, clock) {
  const out = [];
  const commands = (ep.terminal || []).filter((s) => s.cmd).map((s) => s.cmd.replace(/\s+/g, " ").trim());
  const scenes = new Map();
  for (const u of units) scenes.set(u.section, [...(scenes.get(u.section) || []), u]);
  for (const list of scenes.values()) {
    const todo = pieces(list, commands).map((p) => ({ ...p, left: p.cost, looks: new Set(p.on) }));
    const from = Math.min(...todo.map((p) => p.on[0]));
    const to = Math.max(...todo.map((p) => p.on[p.on.length - 1]));
    for (let look = from; look <= to; look++) {
      let time = LOOK;
      for (const p of todo) {
        if (!p.looks.has(look)) continue;
        const d = Math.min(time, p.left);
        p.left -= d;
        time -= d;
      }
    }
    const need = todo.reduce((s, p) => s + p.cost, 0);
    const missed = todo.reduce((s, p) => s + p.left, 0);
    if (missed <= Math.max(SLACK_MIN, SLACK * need) + 1e-6) continue;
    const { text } = todo.find((p) => p.left > 1e-6);
    const quote = text.length > 48 ? `${text.slice(0, 47)}…` : text;
    out.push(
      `${list[0].scene} at ${clock(from * LOOK)}: the text needs ${need.toFixed(1)} s to read, but there is time for ${(need - missed).toFixed(1)} s (unread from "${quote}"); ` +
        "add a pause to a line (read: 3), mark the lines that matter, or show less"
    );
  }
  return out;
}
