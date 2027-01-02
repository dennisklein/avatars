// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// `avatars check`: load an episode's composition outside the render runtime
// and report what an author cannot see in a still: the timeline, console
// warnings, page errors, missing files, pictures that a render would lack and network fetches, narration that
// is never said, changed since it was voiced or voiced with other settings,
// dead air, monotony (monotony.mjs), text without time to read it (reading.mjs), clipped diagram text, a wordmark that runs under the presenter,
// terminal and code content that is not grounded in the episode's pages,
// the project's own checks, then lint and two stills per chapter as contact
// sheets. Before loading it validates the project's and the episode's
// manifests, rebuilds a stale vendor/, and compares the page's @font-face
// rules with the theme's fonts; it also checks the theme's contrast pairs
// and gestures the presenter's base cannot perform.
// Errors fail the command; warnings do not.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { launch, openEpisode } from "./browser.mjs";
import { groundingPages, ungrounded } from "./grounding.mjs";
import { STEP, monotony, samplePicture } from "./monotony.mjs";
import { prepareMusic } from "./music.mjs";
import { pictureProblems } from "./pictures.mjs";
import { posterOf } from "./publish.mjs";
import { fontFaceCss, readJson, resolveEpisode } from "./project.mjs";
import { LOOK, reading, sampleText } from "./reading.mjs";
import { hyperframes } from "./run.mjs";
import { snapshot, stillTimes } from "./stills.mjs";
import { contrast } from "./tokens.mjs";
import { projectManifests, uniqueItems, validateItems } from "./validate.mjs";
import { refreshVendor } from "./vendor.mjs";
import { voiceKeys } from "./voice.mjs";

// m:ss.s, rounded first so that 59.96 s prints as 1:00.0, not 0:60.0.
export const clock = (t) => {
  const d = Math.round(t * 10) / 10;
  return `${Math.floor(d / 60)}:${(d % 60).toFixed(1).padStart(4, "0")}`;
};
// Longest pause between two lines before it counts as dead air (s).
const DEAD_AIR = 2.5;

// The @font-face rules of a page's inline styles, as "family|weight|url".
export function pageFontFaces(html) {
  const out = [];
  for (const [, css] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    for (const [, body] of css.matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
      const prop = (name) => {
        const m = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, "i").exec(body);
        return m ? m[1].trim() : "";
      };
      const family = prop("font-family").replace(/^["']|["']$/g, "");
      const weight = prop("font-weight").replace(/\s+/g, " ");
      const url = /url\(\s*["']?([^"')]+?)["']?\s*\)/i.exec(prop("src"));
      out.push(`${family}|${weight}|${url ? url[1] : ""}`);
    }
  }
  return out;
}

export const themeFontFaces = (fonts) => fonts.map((f) => `${f.family}|${String(f.weight).replace(/\s+/g, " ")}|vendor/fonts/${f.file}`);

// Problems with a page head's @font-face rules: it must declare exactly the
// theme's fonts, because HyperFrames' lint reads only inline styles.
export function fontFaceProblems(html, fonts, themeId) {
  const have = pageFontFaces(html);
  const want = themeFontFaces(fonts);
  const label = (k) => {
    const [family, weight, url] = k.split("|");
    return `${family} ${weight || "(no weight)"} (${url || "no url"})`;
  };
  return [
    ...want.filter((k) => !have.includes(k)).map((k) => `the page head lacks the @font-face rule of theme ${themeId} for ${label(k)}`),
    ...have.filter((k) => !want.includes(k)).map((k) => `the page head declares @font-face ${label(k)}, which theme ${themeId} does not have`),
  ];
}

// Contrast of the theme's text pairs with this episode's tokens; semi-
// transparent backgrounds are composited over color.bg.
export function contrastProblems(theme, tokens) {
  const out = [];
  for (const [fg, bg, min] of theme.contrast || []) {
    const a = tokens[fg];
    const b = tokens[bg];
    if (a == null || b == null) {
      out.push(`contrast pair ${fg} on ${bg}: ${a == null ? fg : bg} is not a token`);
      continue;
    }
    let ratio;
    try {
      ratio = contrast(a, b, tokens["color.bg"]);
    } catch (e) {
      out.push(`contrast pair ${fg} on ${bg}: ${e.message}`);
      continue;
    }
    if (ratio + 1e-9 < min) out.push(`${fg} (${a}) on ${bg} (${b}) has contrast ${ratio.toFixed(2)}, below ${min}`);
  }
  return out;
}

// Runs in the page before its scripts: records the role and gesture names
// of every presenter the page creates, by wrapping Avatars.createPresenter
// when the runtime defines it. The namespace object itself is unchanged.
function recordPresenters() {
  const calls = (window.__avatarsPresenters = []);
  const wrapped = new WeakSet();
  const wrap = (A) => {
    if (!A || typeof A !== "object" || wrapped.has(A)) return;
    wrapped.add(A);
    let fn;
    Object.defineProperty(A, "createPresenter", {
      configurable: true,
      enumerable: true,
      get: () => fn,
      set: (f) => {
        fn =
          typeof f !== "function"
            ? f
            : function (role, container, tracks) {
                calls.push({ role, gestures: ((tracks && tracks.gestures) || []).map((g) => g && g.name) });
                return f.apply(this, arguments);
              };
      },
    });
  };
  let ns;
  Object.defineProperty(window, "Avatars", {
    configurable: true,
    enumerable: true,
    get: () => ns,
    set: (v) => {
      ns = v;
      wrap(v);
    },
  });
}

// Gestures a presenter asks for that its base does not animate (the rig ignores them).
export function gestureProblems(calls, data) {
  const out = [];
  for (const c of calls || []) {
    const member = ((data && data.cast) || {})[c.role];
    if (!member) continue;
    const supported = (((data.bases || {})[member.base] || {}).gestures || []);
    for (const g of [...new Set(c.gestures)]) {
      if (g && !supported.includes(g)) out.push(`gesture "${g}" of the ${c.role} is ignored: base ${member.base} of ${member.avatar} animates ${supported.length ? supported.join(", ") : "no gestures"}`);
    }
  }
  return out;
}

// The manifests of the project that a video of this episode depends on: not
// those of other episodes, or of avatars, themes and formats it does not use.
function manifestsOf(project, dir) {
  const { cast, theme, format } = project.config;
  let ep = {};
  try {
    ep = JSON.parse(readFileSync(path.join(dir, "episode.json"), "utf8")) || {};
  } catch {
    // None, or one whose problem is reported.
  }
  const used = new Set([theme, format, ep.theme, ep.format, ...[cast, ep.cast].flatMap((c) => Object.values(c || {}).map((m) => m && m.avatar))]);
  const within = (file, d) => file.startsWith(d + path.sep);
  return projectManifests(project).filter(({ file }) => {
    if (within(file, project.episodesDir)) return within(file, dir);
    const [group, name] = path.relative(project.lib, file).split(path.sep);
    return !within(file, project.lib) || !["avatars", "themes", "formats"].includes(group) || used.has(name);
  });
}

// Whether a script.json can be read as one; its problems are listed anyway.
function isScript(file) {
  try {
    const { lines } = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(lines) && lines.every((l) => l && typeof l === "object");
  } catch {
    return false;
  }
}

function printTimeline(id, ep) {
  console.log(`\n${id}: ${clock(ep.duration)} (${ep.duration.toFixed(1)} s), ${ep.chapters.length} chapters, ${ep.lines.length} lines`);
  ep.chapters.forEach((c, i) => {
    const end = i + 1 < ep.chapters.length ? ep.chapters[i + 1].start : ep.duration;
    console.log(`  ${clock(c.start).padStart(6)}  ${(end - c.start).toFixed(1).padStart(5)} s  ${c.title}`);
    for (const l of ep.lines.filter((l) => l.start >= c.start && l.start < end)) {
      console.log(`  ${clock(l.start).padStart(14)}  ${l.id.padEnd(12)} ${l.text.length > 64 ? l.text.slice(0, 63) + "…" : l.text}`);
    }
  });
}

// Check one episode; prints a report and returns true when it has no errors.
export async function checkEpisode(project, id, opts = {}) {
  const dir = path.join(project.episodesDir, id);
  const errors = [];
  const warnings = [];
  const notes = [];
  const rel = (p) => path.relative(project.root, p) || ".";
  const report = () => {
    warnings.forEach((w) => console.log(`  warning: ${w}`));
    errors.forEach((e) => console.error(`  error: ${e}`));
    notes.forEach((n) => console.error(n));
    const n = (k, word) => `${k} ${word}${k === 1 ? "" : "s"}`;
    console.log(`${id}: ${n(errors.length, "error")}, ${n(warnings.length, "warning")}`);
    return errors.length === 0;
  };

  // Manifests first: a schema error explains most failures that follow.
  const items = [{ kind: "project", file: project.file }];
  if (typeof project.config.brand === "string") items.push({ kind: "brand", file: path.resolve(project.root, project.config.brand) });
  for (const [kind, f] of [["episode", "episode.json"], ["script", "script.json"]]) {
    if (existsSync(path.join(dir, f))) items.push({ kind, file: path.join(dir, f) });
  }
  for (const f of manifestsOf(project, dir)) items.push(f);
  const found = validateItems(uniqueItems(items));
  const broken = found.map((p) => p.file);
  for (const p of found) errors.push(`${rel(p.file)}: ${p.message}`);

  let r;
  if (items.some(({ kind, file }) => kind === "script" && !isScript(file))) {
    console.log(`\n${id}:`);
    return report();
  }
  try {
    r = resolveEpisode(project, id);
  } catch (e) {
    console.log(`\n${id}:`);
    // Not a manifest's problem a second time, which its file or a failure in
    // the code tells.
    const again = broken.some((f) => e.message.includes(rel(f))) || (broken.length && e instanceof TypeError);
    if (!again) errors.push(e.message);
    return report();
  }
  if (refreshVendor(r)) console.log(`${id}: vendor/ was out of date; rebuilt`);
  if (!existsSync(path.join(dir, "assets/voice/lines.js"))) {
    console.log(`\n${id}:`);
    errors.push(`no narration, run: avatars voice ${id} (or avatars fixture-voice ${id} for layout work)`);
    return report();
  }

  const fontProblems = fontFaceProblems(readFileSync(path.join(dir, "index.html"), "utf8"), r.fonts, r.config.theme);
  errors.push(...fontProblems);
  if (fontProblems.length) notes.push(`  the page head declares the theme's fonts with:\n  <style>\n${fontFaceCss(r.fonts, "    ")}\n  </style>`);
  warnings.push(...r.warnings);
  warnings.push(...contrastProblems(r.theme, r.tokens));

  // The composition, loaded as a browser would.
  let ep = null;
  let voiced = {};
  let samples = [];
  let texts = [];
  const browser = await launch();
  try {
    const { page, log } = await openEpisode(browser, dir, { width: r.format.width, height: r.format.height, init: [recordPresenters] });
    ep = await page.evaluate(() => window.__episode || null);
    const presenters = await page.evaluate(() => window.__avatarsPresenters || []);
    warnings.push(...gestureProblems(presenters, r));
    // The renderer takes the canvas size from the page, the layout from the format.
    const size = await page.evaluate(() => {
      const root = document.querySelector("#root");
      return root && [Number(root.dataset.width), Number(root.dataset.height)];
    });
    const { width, height } = r.format;
    if (size && (size[0] !== width || size[1] !== height)) {
      errors.push(`index.html is ${size[0]}x${size[1]} (data-width, data-height on #root), but the format is ${width}x${height}; set the same size there and in the viewport meta tag`);
    }
    // Text that does not fit its box is cut off with an ellipsis.
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll(".dnode .t1, .dnode .t2, .cv-title, .cv-text, .seq-title, .seq-text, .seq-label, .board-title, .board-text, .gallery-title, .gallery-text, .quiz-text, .quiz-note")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => {
        const of = (attr) => (e.closest(`[${attr}]`) || e).getAttribute(attr);
        return { scene: of("data-scene"), id: of("data-id"), text: e.textContent };
      })
    );
    const widen = { diagram: "widen it (width: 400) or ", canvas: "widen it (size: [width, height]) or ", effect: "widen it (size: [width, height]), leave out its icon (icon: false) or ", board: "widen it (size: [width, height]) or ", gallery: "show fewer cols or " };
    for (const { scene, id, text } of clipped) warnings.push(`${scene ? `${scene}: ` : ""}text cut off in ${id ? `"${id}"` : "a node"}: "${text}"; ${widen[(/^\w+/.exec(scene) || [])[0]] || ""}shorten the text`);
    // What runs into something else or off the page: a title of too many lines,
    // labels that do not break, and columns under the presenter's bubble.
    const crowded = await page.evaluate(() => {
      const out = [];
      const say = (el, msg) => out.push(`${el.closest(".scene").dataset.scene}: ${msg}`);
      const over = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
      // Boxes as laid out, without the moves of an entrance.
      const laid = (e) => ({ left: e.offsetLeft, top: e.offsetTop, right: e.offsetLeft + e.offsetWidth, bottom: e.offsetTop + e.offsetHeight });
      for (const title of document.querySelectorAll(".slide-title")) {
        const box = laid(title);
        const rest = [...title.parentElement.children].filter((e) => e instanceof HTMLElement && e !== title && !e.matches(".bg-glow, .bg-grid, .cv-dots, .chapter") && e.offsetHeight);
        if (rest.some((e) => over(box, laid(e)))) say(title, "the title takes too many lines and runs into what is below it; shorten it");
      }
      const charts = new Set(); // one message for all labels of an axis
      for (const label of document.querySelectorAll(".seq-label, .chart-label span, .chart-big, .dlabel, .board-word span")) {
        const r = document.createRange();
        r.selectNodeContents(label);
        const b = r.getBoundingClientRect();
        const axis = label.closest(".chart-y") ? label.closest(".scene") : label;
        if (b.width && !charts.has(axis) && (b.left < 0 || b.right > document.documentElement.clientWidth) && charts.add(axis)) say(label, `"${label.textContent}" runs off the page; shorten it${label.closest(".chart-y") ? " (unit)" : ""}`);
      }
      for (const chart of document.querySelectorAll(".chart-svg")) {
        const all = [...chart.parentElement.querySelectorAll(".chart-x span")];
        if (all.some((e, i) => i && e.getBoundingClientRect().left < all[i - 1].getBoundingClientRect().right + 6)) say(chart, "the labels below the chart run into each other; shorten them or show fewer");
      }
      const { layouts, duration } = window.__episode || { layouts: [] };
      const tl = window.__timelines && window.__timelines.main;
      const scenes = [...document.querySelectorAll(".scene")];
      let k = -1;
      for (const [i, l] of layouts.entries()) {
        if (!l.name.includes(":")) k++;
        if (l.name !== "compare" || !tl || !scenes[k]) continue;
        const cmp = scenes[k].querySelector(".cmp");
        tl.pause();
        tl.totalTime((i + 1 < layouts.length ? layouts[i + 1].start : duration) - 0.6);
        const f = document.querySelector('.presenter-frame[data-role="host"]');
        if (cmp && f && [...cmp.children].some((c) => over(c.getBoundingClientRect(), f.getBoundingClientRect()))) say(cmp, "the presenter covers a part of the columns; use fewer or shorter rows, or shot: \"hidden\"");
      }
      for (const cmp of document.querySelectorAll(".cmp")) if (cmp.offsetTop + cmp.offsetHeight > document.documentElement.clientHeight) say(cmp, "the columns run off the page; use fewer or shorter rows");
      if (tl) tl.totalTime(0);
      return [...new Set(out)];
    });
    warnings.push(...crowded);
    // A message taller than the chat's window never shows whole.
    const tall = await page.evaluate(() =>
      [...document.querySelectorAll(".chat-message")].filter((e) => e.offsetHeight > e.closest(".chat-log").clientHeight).map((e) => ({ scene: e.closest(".scene").dataset.scene, id: e.dataset.id }))
    );
    for (const { scene, id } of tall) warnings.push(`${scene}: "${id}" is taller than the chat's window; shorten it, or show it in two messages`);
    // The intro draws the brand's wordmark at a fixed size next to the hero shot's presenter.
    const hero = ((r.format.shots || {}).hero || {}).frame;
    const marks = await page.evaluate(() =>
      [...document.querySelectorAll(".scene-intro .wordmark")].map((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const box = range.getBoundingClientRect();
        return { text: e.textContent, right: box.width ? box.right : null, top: box.top, bottom: box.bottom };
      })
    );
    for (const m of hero ? marks : []) {
      if (m.right != null && m.right > r.format.width + 0.5) {
        warnings.push(`wordmark "${m.text}" runs off the canvas (it ends at x=${Math.round(m.right)}, the canvas is ${r.format.width} wide); shorten brand.wordmark or set a smaller intro.wordmark-size in the brand's tokens`);
      } else if (m.right != null && m.right > hero.left + 0.5 && m.bottom > hero.top + 0.5) {
        warnings.push(`wordmark "${m.text}" runs under the presenter (it ends at x=${Math.round(m.right)}, the presenter starts at x=${hero.left}); shorten brand.wordmark or set a smaller intro.wordmark-size in the brand's tokens`);
      }
    }
    // Fixture narration (fixture-voice) has timings but no audio files.
    const fixture = new Set(await page.evaluate(() => Object.keys(window.AVATAR_LINES || {}).filter((k) => window.AVATAR_LINES[k] && window.AVATAR_LINES[k].fixture)));
    const silent = (f) => {
      const rel = path.relative(dir, f).split(path.sep).join("/");
      // The music bed is made from this page's timeline, after it loads.
      if (r.music && rel === "assets/music/bed.wav") return true;
      const m = /^assets\/voice\/(.+)\.wav$/.exec(rel);
      return m && fixture.has(m[1]);
    };
    if (fixture.size) warnings.push(`${fixture.size} lines have fixture narration without audio; run: avatars voice ${id} before rendering`);
    voiced = await page.evaluate(() => {
      const L = window.AVATAR_LINES || {};
      return Object.fromEntries(Object.keys(L).filter((k) => L[k] && !L[k].fixture).map((k) => [k, { text: L[k].text, hash: L[k].hash }]));
    });
    if (ep) {
      samples = await page.evaluate(samplePicture, STEP);
      texts = await page.evaluate(sampleText, LOOK);
    }
    const pictures = await pictureProblems(page, log, dir);
    for (const w of log.warnings) warnings.push(`console: ${w}`);
    for (const e of log.errors) errors.push(`page error: ${e}`);
    for (const f of log.missing) if (!silent(f) && !log.images.has(f)) errors.push(`missing file: ${path.relative(dir, f)}`);
    errors.push(...pictures);
    for (const u of log.network) errors.push(`fetches from the network (renders must not): ${u}`);
  } finally {
    await browser.close();
  }
  if (!ep) {
    console.log(`\n${id}:`);
    errors.push("no window.__episode: the page must end with Episode.create(...)...done()");
    return report();
  }
  printTimeline(id, ep);
  if (ep.id && ep.id !== id) warnings.push(`window.__episode.id is "${ep.id}", but the episode directory is "${id}"; publish uses "${id}"`);
  try {
    posterOf(dir, ep.duration);
  } catch (e) {
    errors.push(e.message);
  }

  // Narration: every script line voiced, up to date and used.
  const scriptFile = path.join(dir, "script.json");
  if (!existsSync(scriptFile)) errors.push("no script.json: the narration has no source");
  const script = existsSync(scriptFile) ? readJson(scriptFile) : { lines: [] };
  for (const line of script.lines) {
    const said = ep.lines.find((l) => l.id === line.id);
    if (!said) warnings.push(`line "${line.id}" is in script.json but never said`);
    else if (said.text !== line.text) errors.push(`line "${line.id}" changed since it was voiced, run: avatars voice ${id}`);
  }
  // A voiced line whose cache key changed (the preset, the lexicon entries
  // its words use, its lead) would sound different voiced again. The keys
  // come from the voice tool, so fixture narration needs no Python.
  const keyed = script.lines.filter((l) => Object.hasOwn(voiced, l.id) && voiced[l.id].text === l.text);
  if (keyed.length) {
    let keys = null;
    try {
      keys = voiceKeys(r);
    } catch (e) {
      errors.push(`cannot compare the narration with its voice keys: ${e.message}`);
    }
    for (const line of keys ? keyed : []) {
      if (voiced[line.id].hash !== keys[line.id]) errors.push(`line "${line.id}" is stale (its voice, lexicon entries or lead changed), run: avatars voice ${id}`);
    }
  }
  for (let i = 1; i < ep.lines.length; i++) {
    // Less the silence a scene means (time to read, a quiz's time to think).
    const [from, to] = [ep.lines[i - 1].end, ep.lines[i].start];
    const meant = (ep.pauses || []).reduce((sum, p) => sum + Math.max(0, Math.min(p.end, to) - Math.max(p.start, from)), 0);
    const gap = to - from - meant;
    if (gap > DEAD_AIR) warnings.push(`${gap.toFixed(1)} s without narration before "${ep.lines[i].id}" at ${clock(ep.lines[i].start)}`);
  }

  warnings.push(...monotony(ep, samples, clock));
  warnings.push(...reading(ep, texts, clock));

  // Terminal and code content must come from the pages that embed the episode.
  const grounding = project.config.grounding;
  if (grounding && (!Array.isArray(grounding.sources) || typeof grounding.embed !== "string")) {
    errors.push('grounding needs { "sources": [directories], "embed": "snippet with {id}" }');
  } else if (grounding) {
    const pages = groundingPages(project.root, grounding, id);
    if (!pages.length) warnings.push(`no page under ${grounding.sources.join(", ")} embeds ${grounding.embed.split("{id}").join(id)}`);
    else warnings.push(...ungrounded(ep.terminal, pages, clock));
  }

  // The project's own checks.
  for (const mod of project.config.checks || []) {
    const file = path.resolve(project.root, mod);
    try {
      const m = await import(pathToFileURL(file).href);
      if (typeof m.default !== "function") throw new Error("has no default export function");
      await m.default({
        id,
        dir,
        episode: ep,
        project,
        warn: (msg) => warnings.push(`${mod}: ${msg}`),
        error: (msg) => errors.push(`${mod}: ${msg}`),
      });
    } catch (e) {
      errors.push(`check ${mod}: ${e.message}`);
    }
  }

  if (!opts.quick) {
    try {
      await prepareMusic(r, ep);
    } catch (e) {
      errors.push(`music: ${e.message}`);
    }
    try {
      hyperframes(["lint"], dir);
    } catch {
      errors.push("hyperframes lint failed");
    }
    // Two stills per chapter: mid-way and fully built just before the next one.
    const out = path.join(dir, "snapshots");
    try {
      const sheets = await snapshot(dir, stillTimes(ep), out);
      console.log(`stills, two per chapter (middle, end): ${sheets.map((f) => rel(path.join(out, f))).join(", ")}`);
    } catch (e) {
      errors.push(`hyperframes snapshot failed: ${e.message}`);
    }
  }
  return report();
}
