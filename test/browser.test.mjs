// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Pages in Chrome: every avatar and look of the package builds a presenter in
// every theme and renders frames that depend only on time; the demo episodes
// render the same DOM in any seek order (cli/tools/frame-diff.mjs); a render
// worker that starts inside back-to-back moves renders what one from 0
// renders; the format's shots stay as they are and the intro ignores `shot`;
// `avatars check --quick` passes on the demo and on a project made from the
// template, and reports what scenes, moods, the wordmark and stale narration
// warn or fail about.
// The suites share one browser; they skip when no browser is found
// (HYPERFRAMES_BROWSER_PATH, the Playwright headless shell, google-chrome).
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { DEMO, REPO, copyProject, findBrowser, fixture, outputOf, pythonAvailable, runCli, runNode, suiteDir } from "./helpers.mjs";

const BROWSER = findBrowser();
// The CLI's own browser lookup and every child process use the same one.
if (BROWSER) process.env.HYPERFRAMES_BROWSER_PATH = BROWSER;
const SKIP = BROWSER ? false : "no browser: set HYPERFRAMES_BROWSER_PATH or run npx hyperframes browser ensure (AVATARS_TEST_BROWSER=0 skips on purpose)";
const FRAME_DIFF = path.join(REPO, "cli", "tools", "frame-diff.mjs");
const THEMES = readdirSync(path.join(REPO, "themes")).sort();

// A mono 16-bit WAV of silence, seconds long at 24 kHz.
function silentWav(seconds) {
  const data = Math.round(seconds * 24000) * 2;
  const b = Buffer.alloc(44 + data);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + data, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(24000, 24);
  b.writeUInt32LE(48000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(data, 40);
  return b;
}

// In the page: a presenter with speech, moods, gaze and every gesture its
// base animates, rendered at times forward and backward. A frame is the
// presenter's whole SVG markup, hidden groups included: every attribute must
// follow from the pose at that time. Returns what the test asserts on.
function renderFrames() {
  const A = window.Avatars;
  const member = A.data.cast.host;
  const base = A.data.bases[member.base];
  const box = document.createElement("div");
  box.style.cssText = "width: 300px; height: 400px";
  document.body.appendChild(box);
  const p = A.createPresenter("host", box, {
    speech: { offset: 0.2, visemes: [[0, 0.3, "aa"], [0.3, 0.6, "oh"], [0.6, 0.9, "mbp"], [0.9, 1.4, "ee"], [1.4, 1.6, "nonsense"]] },
    expressions: [{ t: 0, name: "happy" }, { t: 1.5, name: "surprised" }, { t: 3, name: "wink" }, { t: 4.5, name: "concerned" }],
    gaze: [{ t: 0, x: -1, y: 0 }, { t: 2, x: 0.8, y: 0.4 }],
    gestures: (base.gestures || []).map((name, i) => ({ t: 0.5 + i * 2.2, name, dur: 2, near: i % 2 === 1, aim: [-400, 200] })),
  });
  const times = [0, 0.35, 0.8, 1.6, 2.4, 3.3, 5.1, 6.4, 7.9, 9.7, 12.5, 14.6, 31.4];
  const shown = (n) => {
    const attrs = [...n.attributes].map((a) => ` ${a.name}="${a.value}"`).join("");
    return `<${n.tagName}${attrs}>${[...n.children].map(shown).join("")}</${n.tagName}>`;
  };
  const at = (t) => {
    p.render(t);
    return shown(p.svg);
  };
  const forward = times.map(at);
  const backward = [...times].reverse().map(at).reverse();
  const bbox = p.svg.getBBox();
  const pose = p.poseAt(1.6);
  return {
    frames: times.length,
    distinct: new Set(forward).size,
    sameBackward: forward.every((s, i) => s === backward[i]),
    nodes: p.svg.querySelectorAll("*").length,
    size: [bbox.width, bbox.height],
    canvas: base.canvas,
    poseKeys: Object.keys(pose).sort(),
    moods: Object.keys(A.performer.MOODS),
    visemes: Object.keys(A.performer.VISEMES),
    sheetMoods: new Set([...Object.keys(A.performer.MOODS), ...Object.keys(member.moods || {})]).size,
    sheet: window.__sheet,
  };
}

describe("in a browser", { skip: SKIP }, () => {
  let browser;
  let lib;
  const tmp = suiteDir(before, after, "avatars-browser-");
  before(async () => {
    // Imported here so a skipped run never loads puppeteer.
    const [{ STABLE_ARGS, launch, openEpisode }, sheet, project, gallery, voice] = await Promise.all(
      ["browser.mjs", "sheet.mjs", "project.mjs", "gallery.mjs", "voice.mjs"].map((m) => import(`../cli/lib/${m}`))
    );
    lib = { openEpisode, ...sheet, ...project, ...gallery, voiceKeys: voice.voiceKeys };
    browser = await launch({ args: STABLE_ARGS });
  });
  after(async () => {
    if (browser) await browser.close();
  });

  // Build a sheet, open it, render frames; assert a clean page.
  async function presenter(project, opts, mode = "expr") {
    const sheet = lib.buildSheet(project, opts);
    try {
      const { page, log } = await lib.openEpisode(browser, sheet.dir, { query: `mode=${mode}`, width: 1300, height: 900 });
      try {
        assert.deepEqual(log.errors, [], "page errors while loading");
        const result = await page.evaluate(renderFrames);
        assert.deepEqual(log.errors, [], "page errors");
        assert.deepEqual(log.warnings, [], "console warnings");
        assert.deepEqual(log.missing, [], "missing files");
        assert.deepEqual(log.network, [], "network requests");
        return { result, r: sheet.r };
      } finally {
        await page.close();
      }
    } finally {
      sheet.remove();
    }
  }
  const assertFrames = (result, what) => {
    assert.ok(result.sheet && result.sheet.cells > 0, `${what}: the sheet drew its cells`);
    assert.ok(result.nodes > 10, `${what}: ${result.nodes} SVG nodes`);
    assert.ok(result.size[0] > result.canvas[0] / 4 && result.size[1] > result.canvas[1] / 4, `${what}: drawn ${result.size.join("x")} on ${result.canvas.join("x")}`);
    assert.ok(result.distinct >= result.frames - 2, `${what}: ${result.distinct} distinct frames of ${result.frames}`);
    assert.ok(result.sameBackward, `${what}: a frame depends on the frames rendered before it`);
    // The vocabulary and the pose of DESIGN.md ("Performer and pose").
    assert.deepEqual(result.poseKeys, ["blink", "breath", "expr", "gaze", "gestures", "head", "headLag", "mouth", "t"]);
    assert.deepEqual(result.moods, ["neutral", "happy", "joy", "surprised", "thinking", "concerned", "smug", "wink", "excited", "confused", "determined", "sad", "embarrassed", "sleepy"]);
    assert.deepEqual(result.visemes, "sil mbp aa ah ee ih oh ou fv th cdg sz ch l r w".split(" "));
  };

  describe("presenters", () => {
    test("every avatar and look of the package, in every theme, with the demo's brand marks", async (t) => {
      const demo = lib.loadProject(DEMO);
      const looks = lib.avatarLooks(null);
      assert.ok(looks.length >= 2, looks.map((l) => `${l.avatar}/${l.look}`).join(", "));
      for (const { avatar, look } of looks) {
        for (const theme of THEMES) {
          await t.test(`${avatar}/${look} in ${theme}`, async () => {
            const { result, r } = await presenter(demo, { avatar, look, theme });
            assert.equal(r.cast.host.look, look);
            assert.equal(r.config.theme, theme);
            assert.deepEqual(r.warnings, []);
            assert.equal(result.sheet.cells, result.sheetMoods, "one cell per mood");
            assertFrames(result, `${avatar}/${look}/${theme}`);
          });
        }
      }
    });

    test("the gallery's live bundle draws every look in every theme without scenes and GSAP", async () => {
      const { liveBundle, liveRole } = await import("../cli/lib/live.mjs");
      const looks = lib.avatarLooks(null);
      const page = await browser.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      try {
        await page.addScriptTag({ content: liveBundle(lib.loadProject(DEMO), looks, THEMES) });
        const drawn = await page.evaluate(() =>
          Object.keys(window.Avatars.data.cast).map((role) => {
            window.Avatars.createPresenter(role, document.body, {}).render(1);
            return role;
          })
        );
        assert.deepEqual(drawn.sort(), THEMES.flatMap((t) => looks.map((l) => liveRole(t, l.avatar, l.look))).sort());
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    });

    test("an avatar without a project: no brand, so its emblem parts draw nothing", async () => {
      const { result, r } = await presenter(null, { avatar: "sindy" }, "big");
      assert.ok(r.warnings.length > 0, "the missing marks are reported");
      assertFrames(result, "sindy without a project");
      assert.equal(result.sheet.cells, 2);
    });

    test("a project-library avatar on its own base (test/fixtures/studio)", async () => {
      const { result, r } = await presenter(lib.loadProject(fixture("studio")), { avatar: "kit" }, "big");
      assert.equal(r.cast.host.base, "box-200x200");
      assertFrames(result, "kit");
    });
  });

  describe("the demo project", () => {
    let root;
    before(() => {
      root = copyProject(DEMO, path.join(tmp.path, "demo"));
      const r = runCli(["fixture-voice", "--all", "--project", root]);
      assert.equal(r.status, 0, outputOf(r));
    });

    test("avatars check --all --quick passes", () => {
      const r = runCli(["check", "--all", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 0, outputOf(r));
      for (const id of ["tour", "assistant", "change", "explain", "record", "short", "wardrobe"]) assert.match(r.stdout, new RegExp(`^${id}: 0 errors, \\d+ warnings?$`, "m"));
      // Only the reminder that fixture narration has no audio: no console
      // output, ignored gestures, clipped text, low contrast or ungrounded
      // terminal and code lines.
      const warnings = r.stdout.split("\n").filter((l) => l.startsWith("  warning: "));
      assert.deepEqual(warnings.filter((w) => !/lines have fixture narration without audio/.test(w)), []);
    });

    // Frames every few seconds plus every chapter start, in order, in
    // reverse and in order again: the DOM must not depend on the seek order.
    // Wardrobe's 2 s step puts neighbouring frames inside one caption phrase,
    // so state left over from a later frame of the same phrase shows. The
    // tour, twice as long, keeps a coarse step within the time budget.
    for (const [id, step] of [["wardrobe", 2], ["change", 3], ["tour", 15], ["acting", 3], ["record", 2], ["explain", 5], ["short", 2], ["assistant", 2]]) {
      test(`${id} renders the same DOM in any seek order`, () => {
        const r = runNode(FRAME_DIFF, [id, "--project", root, "--step", String(step)], { timeout: 300000 });
        assert.equal(r.status, 0, outputOf(r));
        assert.match(r.stdout, new RegExp(`^${id}: \\d+ frames`, "m"));
        assert.match(r.stdout, /identical in order|0 with a DOM that depends on the seek order/);
      });
    }
  });

  // Episodes that exercise edges of the runtime, in a project from the
  // template: moves of one element right after another, a shot set without a
  // move, and the warnings of scenes and the performer.
  describe("edge cases of the runtime", () => {
    let root;
    const LINES = [
      { id: "a", text: "Hello there. One two three four five." },
      { id: "b", text: "This is a slide with one bullet point here." },
      { id: "c", text: "Now a terminal, one command, without me." },
      { id: "d", text: "And some code with the bubble on the left side." },
      { id: "e", text: "Thanks for watching, see you soon!" },
    ];
    const FILE = Array.from({ length: 40 }, (_, i) => `key${i + 1}: value ${i + 1}`).join("\n");
    const bullet = (title) => ({ icon: "check", title });
    // Scene chains by episode id, between Episode.create(…) and .done().
    const EPISODES = {
      // Two scrolls of one code panel, half a second apart.
      scroll: `.intro({ title: "Scroll", say: "a" })
        .code({ chapter: "Code", title: "Code", file: "big.yaml", lang: "yaml", text: ${JSON.stringify(FILE)}, say: "d", marks: [{ line: 35, at: "d:some" }, { line: 2, at: "d:code" }] })
        .outro({ chapter: "Bye", say: "e" })`,
      // A slide without narration, shorter than a presenter move, then another shot.
      quick: `.intro({ title: "Quick", say: "a" })
        .talk({ chapter: "Talk", title: "Talk", say: "b" })
        .slide({ chapter: "Interlude", title: "Interlude" })
        .slide({ chapter: "Slide", title: "Slide", shot: "mini", say: "c" })
        .outro({ chapter: "Bye", say: "e" })`,
      // The intro ignores shot; the outro moves to left.
      shots: `.intro({ shot: "left", title: "Shots", say: "a" })
        .slide({ chapter: "Slide", title: "Slide", say: "b", bullets: [${JSON.stringify(bullet("x"))}] })
        .outro({ chapter: "Bye", say: "e" })`,
      // The same without shot.
      plain: `.intro({ title: "Shots", say: "a" })
        .slide({ chapter: "Slide", title: "Slide", say: "b", bullets: [${JSON.stringify(bullet("x"))}] })
        .outro({ chapter: "Bye", say: "e" })`,
      five: `.intro({ title: "Five", say: "a" })
        .slide({ chapter: "Slide", title: "Slide", say: "b", bullets: ${JSON.stringify(["One", "Two", "Three", "Four", "Five"].map(bullet))} })
        .outro({ chapter: "Bye", say: "e" })`,
      corner: `.intro({ title: "Corner", say: "a" })
        .terminal({ chapter: "Term", shot: "cornerL", say: "c", steps: [{ cmd: "ls", at: "c:one" }] })
        .code({ chapter: "Code", shot: "cornerL", title: "Code", file: "x.yaml", lang: "yaml", text: "a: 1", say: "d" })
        .outro({ chapter: "Bye", say: "e" })`,
      // A canvas: an item goes to a place and into a card, under a camera.
      picture: `.intro({ title: "Picture", say: "a" })
        .canvas({ chapter: "Picture", say: ["b", "c"],
          nodes: [{ id: "left", place: true, pos: [0, 0] }, { id: "mid", place: true, title: "Mid", pos: [900, 300] }, { id: "right", pos: [1700, 0] }],
          edges: [{ from: "left", to: "mid" }, { from: "mid", to: "right", at: "c:terminal", flow: true }],
          items: [{ id: "x", in: "left" }, { id: "y", in: "left" }],
          moves: [{ item: ["x", "y"], to: "mid", at: "b:slide" }, { item: "x", to: "right", at: "c:one" }],
          changes: [{ on: "mid", state: "ok", text: "full", at: "b:bullet", until: "c:command", cause: "left" }],
          camera: [{ to: "left" }, { to: "mid", at: "b:one", chapter: "Mid" }, { to: "all", at: "c:Now" }] })
        .outro({ chapter: "Bye", say: "e" })`,
      crowded: `.intro({ title: "Crowded", say: "a" })
        .canvas({ chapter: "Crowded", say: "b", camera: [{ to: "all" }],
          nodes: [{ id: "p", place: true, size: [300, 150], pos: [0, 0] }, { id: "q", pos: [100, 0] }, { id: "far", pos: [5000, 0] }],
          items: [{ id: "x", in: "p" }, { id: "y", in: "p" }] })
        .effect({ chapter: "Effect", shot: "cornerR", title: "Effect", say: "c", steps: [{ cmd: "ls", at: "c:one" }], nodes: [{ id: "n" }] })
        .outro({ chapter: "Bye", say: "e" })`,
      still: `.intro({ title: "Still", say: "a" })
        .slide({ chapter: "Slide", title: "Slide", say: ["b", "c", "d", "b", "c", "d", "b", "c", "d", "b", "c", "d"] })
        .outro({ chapter: "Bye", say: "e" })`,
      // Lenses on marks as wide as the page and partly outside it.
      lens: `.intro({ title: "Lens", say: "a" })
        .browser({ chapter: "Page", capture: "page", wide: true, say: { id: "b", read: 3 }, steps: [{ lens: "bar", at: "b:slide", until: "b:one" }, { lens: "bar", scale: 2, at: "b:one", until: "b:bullet" }, { lens: "edge", at: "b:bullet" }, { lens: "small", scale: 1.5, after: 0.5 }] })
        .outro({ chapter: "Bye", say: "e" })`,
      below: `.intro({ title: "Below", say: "a" })
        .browser({ chapter: "Page", capture: "page", say: "b", steps: [{ lens: "off", at: "b:slide" }] })
        .outro({ chapter: "Bye", say: "e" })`,
      typos: `.intro({ title: "Typos", say: "a" })
        .effect({ chapter: "Effect", title: "Typos", say: "c", steps: [{ cmd: "ls", at: "c:one", dealy: 1 }], grid: [2, 2], gird: [2, 2],
          nodes: [{ id: "n", icon: "nosuch", pos: [0, 0] }, { id: "m", icon: "nosuch", title: "A title far too long for its node", pos: [1, 0] }, { id: "k", pos: [0, 1], untill: "c:command" }],
          edges: [{ from: "n", to: "k", flow: { evry: 1 } }],
          changes: [{ on: "k", icon: "nochange", at: "c:command" }] })
        .outro({ chapter: "Bye", say: "e" })`,
      // One unknown option (xx) on everything that takes options.
      misspelt: `.intro({ title: "Misspelt", say: "a", xx: 1 })
        .talk({ title: "x", say: "b", nameTag: { xx: 1 }, xx: 1 })
        .slide({ title: "x", say: "b", bullets: [{ icon: "check", title: "x", xx: 1 }], xx: 1 })
        .diagram({ title: "x", say: "b", nodes: [{ id: "p", xx: 1 }, { id: "q", pos: [1, 0] }], edges: [{ from: "p", to: "q", xx: 1 }], groups: [{ around: ["p"], xx: 1 }], pulse: [{ node: "p", at: "b:slide", xx: 1 }], svg: "<circle r='1'/>", reveal: [{ el: "circle", xx: 1 }], xx: 1 })
        .code({ title: "x", say: "b", panels: [{ text: "a: 1", xx: 1 }], reveal: [{ lines: [1, 1], at: "b:slide", xx: 1 }], marks: [{ line: 1, at: "b:slide", xx: 1 }], notes: [{ text: "x", xx: 1 }], xx: 1 })
        .compare({ title: "x", say: "b", columns: [{ title: "x", icon: false, rows: [{ text: "x", xx: 1 }], xx: 1 }, { title: "y", icon: false }], xx: 1 })
        .diff({ title: "x", say: "b", before: "a", after: "b", notes: [{ text: "x", xx: 1 }], xx: 1 })
        .browser({ capture: "page", say: "b", steps: [{ point: "bar", xx: 1 }], xx: 1 })
        .board({ title: "x", say: "b", items: [{ type: "box", id: "p", xx: 1 }, { type: "circle", around: "p", title: "x" }], xx: 1 })
        .chart({ title: "x", say: "b", labels: ["x"], series: [{ values: [1], xx: 1 }], highlight: { index: 1, xx: 1 }, xx: 1 })
        .sequence({ title: "x", say: "b", actors: [{ id: "p", xx: 1 }, { id: "q" }], messages: [{ from: "p", to: "q", xx: 1 }], xx: 1 })
        .quiz({ title: "x", say: "b", options: ["x", { text: "y", xx: 1 }], answer: 1, xx: 1 })
        .gallery({ title: "x", say: "b", items: [{ src: "captures/page/000.jpg", xx: 1 }], xx: 1 })
        .chat({ say: "b", messages: [{ ask: "x", xx: 1 }], xx: 1 })
        .terminal({ say: "b", steps: [{ cmd: "ls", xx: 1 }], xx: 1 })
        .outro({ say: "e", xx: 1 })`,
      // A recording beside its effect: a node goes with its edge, another one
      // takes its place, and the presenter points.
      leaves: `.intro({ title: "Leaves", say: "a" })
        .effect({ chapter: "Leaves", title: "Leaves", recording: "session", say: [{ id: "b", gestures: { slide: { name: "present", at: "dir" } } }, "c"],
          steps: [{ run: 0, at: "b:This" }, { run: 1, at: "c:Now" }], grid: [2, 1],
          nodes: [{ id: "dir", pos: [0, 0] }, { id: "old", pos: [1, 0], until: "c:command" }, { id: "new", pos: [1, 0], at: "c:command" }],
          edges: [{ from: "dir", to: "old", label: "has", flow: true }],
          changes: [{ on: "old", state: "danger", at: "b:bullet", cause: true, point: true }] })
        .outro({ chapter: "Bye", say: "e" })`,
      // The same window with more output than there is time for.
      brief: `.intro({ title: "Brief", say: "a" })
        .effect({ chapter: "Brief", title: "Brief", recording: "session", say: ["c", "b"], steps: [{ run: 2, at: "c:Now" }, { clear: true, at: "c:without" }], nodes: [{ id: "n" }] })
        .effect({ chapter: "Short", title: "Short", say: ["c", "b"], grid: [1, 2],
          nodes: [{ id: "x", size: [800, 120], text: "a text of many words that nobody can read in the little time it has", at: "c:Now", until: "c:command" }, { id: "y", pos: [0, 1] }] })
        .outro({ chapter: "Bye", say: "e" })`,
      // One scene alone, whose command redraws its progress.
      alone: `.effect({ chapter: "Alone", title: "Alone", recording: "session", say: ["c", "b"], steps: [{ run: 0, at: "c:Now" }], nodes: [{ id: "n" }] })`,
      // Only the end of that command, then one of another recording.
      ends: `.effect({ chapter: "Ends", title: "Ends", recording: "session", say: ["c", "b", "d"],
          steps: [{ run: 0, at: "c:Now", show: "end" }, { run: 1, recording: "other", at: "b:slide" }], nodes: [{ id: "n" }] })`,
      // Tool calls beside what they change.
      calls: `.intro({ title: "Calls", say: "a" })
        .effect({ chapter: "Calls", title: "Calls", window: "Helper", say: ["b", "c", { id: "d", read: 4 }], grid: [1, 2],
          messages: [{ ask: "Try it?", at: "b:slide" }, { tool: "make", args: "try", at: "b:bullet", done: "c:Now", id: "make", point: true }, { tool: "remove", args: "try", at: "d:And", dnoe: 1 }, { answer: "It works.", at: "d:bubble" }],
          nodes: [{ id: "own" }, { id: "try", pos: [0, 1], at: "c:Now", until: "d:code" }],
          changes: [{ on: "try", state: "ok", at: "c:command", cause: true }] })
        .outro({ chapter: "Bye", say: "e" })`,
      // What comes too late for its scene, a window that a recording names and
      // a scene of the page's own.
      late: `.intro({ title: "Late", say: "a" })
        .terminal({ chapter: "Run", say: "b", recording: "session", steps: [{ run: 0, at: "b:This" }, { run: 1, at: "b:slide+20" }, { mark: "old", at: "b:slide+21" }] })
        .slide({ chapter: "Slide", title: "Slide", say: "b", bullets: [{ icon: "check", title: "Late bullet", at: "b:slide+20" }] })
        .terminal({ chapter: "Named", say: "b", recording: "session", title: "mine", steps: [{ run: 2, at: "b:here" }] });
      const own = ep.custom("mine", { chapter: "Own label" });
      own.el.innerHTML = "<p>own</p>";
      ep.say("c");
      ep.custom("bare", { chapter: "Listed", label: "" });
      ep.say("c");
      ep.outro({ chapter: "Bye", say: "e" })`,
      // Labels of edges in rows and between them, in both kinds of picture.
      labels: `.intro({ title: "Labels", say: "a" })
        .effect({ chapter: "Effect", title: "Effect", say: "b", steps: [{ cmd: "ls", at: "b:slide" }], grid: [2, 3],
          nodes: [{ id: "a", title: "a", pos: [0, 0] }, { id: "k", title: "k", pos: [1, 0] }, { id: "m", pos: [0, 1] }, { id: "n", pos: [1, 1] }],
          edges: [{ from: "a", to: "k", label: "same row" }, { from: "a", to: "m", label: "up" }, { from: "n", to: "m", label: "a longer label" }] })
        .canvas({ chapter: "Canvas", say: "b", nodes: [{ id: "p", title: "Place", place: true, pos: [0, 0], size: [480, 300] }, { id: "r", pos: [440, -60] }, { id: "s", pos: [800, -60] }], edges: [{ from: "p", to: "r", label: "starts" }, { from: "r", to: "s", label: "same row" }] })
        .diagram({ chapter: "Diagram", title: "Diagram", say: "b", grid: [4, 2], nodes: [{ id: "a", pos: [0, 0] }, { id: "b", pos: [1, 0] }, { id: "c", pos: [1, 1] }], edges: [{ from: "a", to: "b", label: "same row" }, { from: "b", to: "c", label: "has" }] })
        .outro({ chapter: "Bye", say: "e" })`,
      // Text that runs into something else, beside scenes where all fits.
      wide: `.intro({ title: "Wide", say: "a" })
        .canvas({ chapter: "Fits", title: "A canvas", say: "b", nodes: [{ id: "p", pos: [0, 0] }, { id: "q", pos: [500, 0] }], edges: [{ from: "p", to: "q", label: "asks" }, { from: "q", to: "p", label: "answers" }] })
        .slide({ chapter: "Long", title: "A title that is long enough to need a second line on the page of this video format", say: "b", bullets: [{ icon: "check", title: "one" }, { icon: "check", title: "two" }] })
        .compare({ chapter: "Rows", title: "Rows", say: "b", columns: [0, 1].map((c) => ({ title: "c" + c, icon: false, rows: Array.from({ length: 9 }, (_, i) => ({ text: "row " + i })) })) })
        .chart({ chapter: "Chart", title: "Chart", say: "c", labels: ["1", "2"], values: [100, 900], unit: "requests per second and node", at: "c:me", highlight: { label: "2" } })
        .outro({ chapter: "Bye", say: "e" })`,
      // The presenter points at messages of a chat beside a picture.
      points: `.intro({ title: "Points", say: "a" })
        .effect({ chapter: "Points", title: "Points", say: ["b", "c", { id: "d", read: 3 }],
          messages: [{ tool: "exec", args: "try -- sinfo", at: "b:slide", point: true, out: "no such cluster" }, { answer: "It failed.", at: "c:command", point: true }],
          nodes: [{ id: "n" }] })
        .outro({ chapter: "Bye", say: "e" })`,
      // A command in an empty window, a long call in a chat and short edges.
      tight: `.intro({ title: "Tight", say: "a" })
        .terminal({ chapter: "Clear", title: "Clear", recording: "other", say: ["c", "b"],
          steps: [{ run: 0, after: 0 }, { run: 0, recording: "session", at: "c:command", show: "end", clear: true }] })
        .effect({ chapter: "Call", title: "Call", say: ["d", { id: "e", read: 2 }], grid: [2, 3],
          messages: [{ tool: "sind_exec", args: "try -- sacct -X --format=JobName,State a/${"b".repeat(60)}", at: "d:And" }],
          nodes: [{ id: "a", pos: [1, 1] }, { id: "c", pos: [0.5, 2] }, { id: "up", pos: [1, 0] }], edges: [{ from: "a", to: "c", label: "has" }, { from: "a", to: "up" }] })
        .canvas({ chapter: "Titled", say: "b", nodes: [{ id: "p", pos: [0, 0] }, { id: "q", place: true, title: "Q", pos: [60, 300], size: [480, 360] }], edges: [{ from: "p", to: "q" }] })
        .outro({ chapter: "Bye", say: "e" })`,
      // Text that goes away too soon, with a long gap, and with time to read.
      ...Object.fromEntries(
        [["hasty", "gap: 3"], ["patient", "read: 12"]].map(([id, pause]) => [
          id,
          `.intro({ title: "Read", say: "a" })
        .terminal({ chapter: "Output", title: "Output", say: [{ id: "c", ${pause} }, "b"], steps: [{ cmd: "ls -l", at: "c:one" }, { out: ${JSON.stringify(Array.from({ length: 8 }, (_, i) => `line ${"abcdefgh"[i]} has six more words`).join("\n"))}, at: "c:without" }, { clear: true, at: "b:This" }] })
        .outro({ chapter: "Bye", say: "e" })`,
        ])
      ),
      // A chat longer than its window, and pictures.
      chat: `.intro({ title: "Chat", say: "a" })
        .chat({ chapter: "Chat", say: ["b", "c", { id: "d", read: 4 }], messages: [
          { ask: "Is it ready?", at: "b:slide" },
          { tool: "look", args: "at: it", at: "b:bullet", done: "c:Now", state: "error", out: ${JSON.stringify(Array.from({ length: 12 }, (_, i) => `row ${i}`).join("\n"))} },
          { tool: "look", args: "again", at: "c:one", done: "c:without", id: "again" },
          { answer: "Yes, it is ready for you.", at: "d:some" },
          { tool: "wait", state: "running", after: 0.2 }] })
        .outro({ chapter: "Bye", say: "e" })`,
      gallery: `.intro({ title: "Gallery", say: "a" })
        .gallery({ chapter: "Seven", title: "Seven", say: { id: "b", read: 3 }, items: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ src: "still.jpg", title: "No. " + n, at: n === 7 ? "b:bullet" : undefined })) })
        .gallery({ chapter: "Cut", title: "Cut", say: { id: "c", read: 6 }, cols: 5, items: [{ src: "still.jpg", id: "long", title: "A title that is far too long for a picture of this size" }] })
        .chat({ chapter: "Tall", say: { id: "d", read: 60 }, messages: [{ ask: ${JSON.stringify(Array.from({ length: 30 }, (_, i) => `line ${i}`).join("\n"))} }] })
        .outro({ chapter: "Bye", say: "e" })`,
      pictures: `.intro({ title: "Pictures", say: "a" })
        .gallery({ chapter: "Six", title: "Six", say: { id: "b", read: 3 }, items: ["still.jpg", "inside.jpg", "linked.jpg", "../gallery/still.jpg", "broken.jpg", "gone.jpg"].map((src) => ({ src, title: src })) })
        .outro({ chapter: "Bye", say: "e" })`,
      nosrc: `.intro({ title: "No src", say: "a" }).gallery({ title: "Empty", say: "b", items: [{ title: "x" }] }).outro({ say: "e" })`,
      jumbled: `.intro({ title: "Jumbled", say: "a" }).chat({ chapter: "Jumbled", say: "b", messages: [{ ask: "x", at: "b:bullet" }, { answer: "y", at: "b:slide" }] }).outro({ say: "e" })`,
      mood: `.intro({ title: "Mood", say: "a" })
        .talk({ chapter: "Talk", title: "Talk", say: { id: "b", mood: "exited", cues: { slide: "thinkin" } } })
        .outro({ chapter: "Bye", say: "e" })`,
    };
    before(() => {
      root = path.join(tmp.path, "edges");
      let r = runCli(["new", "project", root]);
      assert.equal(r.status, 0, outputOf(r));
      // A brand of its own: the template's placeholders are a warning.
      const brand = path.join(root, "brand", "brand.json");
      writeFileSync(brand, JSON.stringify(Object.assign(JSON.parse(readFileSync(brand, "utf8")), { wordmark: "edge", tagline: "Edge cases", links: [["home", "edge.example.org"]] })));
      for (const [id, chain] of Object.entries(EPISODES)) {
        r = runCli(["new", "episode", id, "--project", root]);
        assert.equal(r.status, 0, outputOf(r));
        const dir = path.join(root, "episodes", id);
        writeFileSync(path.join(dir, "script.json"), JSON.stringify({ lines: LINES }, null, 2));
        const page = readFileSync(path.join(dir, "index.html"), "utf8");
        const create = `const ep = Episode.create({ tl, id: "${id}", title: "Edge", series: "Edge" })`;
        writeFileSync(path.join(dir, "index.html"), page.replace(/Episode\.create\([\s\S]*?\.done\(\);/, () => `${create}\n        ${chain}\n    .done();`));
      }
      const still = path.join(DEMO, "episodes", "record", "captures", "status", "000.jpg");
      const marks = { bar: [240, 642, 1336, 50], edge: [1400, 850, 300, 100], small: [100, 100, 200, 60], off: [240, 1200, 300, 60] };
      for (const id of ["lens", "below", "misspelt"]) {
        const dir = path.join(root, "episodes", id, "captures", "page");
        mkdirSync(dir, { recursive: true });
        cpSync(still, path.join(dir, "000.jpg"));
        writeFileSync(path.join(dir, "capture.json"), JSON.stringify({ viewport: [1600, 900], shots: { first: { images: ["captures/page/000.jpg"], marks, address: "localhost" } } }));
      }
      // Eight lines of six words that arrive at once, on a screen far wider than they are.
      const long = Array.from({ length: 8 }, (_, i) => `line ${"abcdefgh"[i]} has six more words\r\n`).join("");
      const cast = [{ version: 3, title: "~/shop — bash", term: { cols: 100, rows: 20 }, tags: ["avatars:line-input"] }, [0, "o", "$ "], [0, "i", "ls"], [0.1, "o", "old\r\n$ "], [0, "i", "mv old new"], [0.1, "o", "$ "], [0, "i", "cat all"], [0.1, "o", `${long}$ `]];
      for (const id of ["leaves", "brief", "late"]) {
        const dir = path.join(root, "episodes", id, "recordings");
        mkdirSync(dir, { recursive: true });
        writeFileSync(path.join(dir, "session.cast"), cast.map((l) => JSON.stringify(l)).join("\n"));
      }
      // Four lines that a program draws anew every second, then its result.
      const draw = (i) => ["net", "mesh", "web", "db"].map((n) => `${n} ${"abcd"[i]}${n} waits for all of the others to start\r\n`).join("");
      const live = [cast[0], [0, "o", "$ "], [0, "i", "up"], [0.1, "o", draw(0)], ...[1, 2, 3].map((i) => [1, "o", `\x1b[4A\x1b[J${draw(i)}`]), [1, "o", "\x1b[4A\x1b[Jdone\r\n$ "]];
      for (const id of ["alone", "ends", "tight"]) {
        mkdirSync(path.join(root, "episodes", id, "recordings"), { recursive: true });
        writeFileSync(path.join(root, "episodes", id, "recordings", "session.cast"), live.map((l) => JSON.stringify(l)).join("\n"));
      }
      for (const id of ["ends", "tight"]) writeFileSync(path.join(root, "episodes", id, "recordings", "other.cast"), cast.map((l) => JSON.stringify(l)).join("\n"));
      cpSync(still, path.join(root, "episodes", "gallery", "still.jpg"));
      const pictures = path.join(root, "episodes", "pictures");
      cpSync(still, path.join(pictures, "still.jpg"));
      symlinkSync("still.jpg", path.join(pictures, "inside.jpg"));
      symlinkSync("../gallery/still.jpg", path.join(pictures, "linked.jpg"));
      writeFileSync(path.join(pictures, "broken.jpg"), "not an image");
      const ids = Object.keys(EPISODES);
      for (const cmd of ["fixture-voice", "vendor"]) {
        r = runCli([cmd, ...ids, "--project", root]);
        assert.equal(r.status, 0, outputOf(r));
      }
    });
    const open = (id) => lib.openEpisode(browser, path.join(root, "episodes", id));

    // In the page: the spans in which a move of an element of `sels` starts
    // less than 0.1 s after the previous move of that element ends, or
    // before; there a `to` tween starts from what the previous one left.
    function moveSpans(sels) {
      const tl = window.__timelines.main;
      const els = new Set(sels.flatMap((s) => [...document.querySelectorAll(s)]));
      const moves = new Map();
      for (const tw of tl.getChildren(true, true, false)) {
        if (!(tw.duration() > 0)) continue;
        let start = tw.startTime();
        for (let p = tw.parent; p && p !== tl; p = p.parent) start += p.startTime();
        for (const el of tw.targets()) if (els.has(el)) (moves.get(el) || moves.set(el, []).get(el)).push([start, start + tw.duration()]);
      }
      const spans = [];
      for (const list of moves.values()) {
        list.sort((a, b) => a[0] - b[0]);
        for (let i = 1; i < list.length; i++) if (list[i][0] < list[i - 1][1] + 0.1) spans.push([list[i - 1][0], Math.max(list[i - 1][1], list[i][1])]);
      }
      return spans.sort((a, b) => a[0] - b[0]);
    }
    // In the page, as a render worker: totalTime(0, true) once, then every
    // frame from `from` to `to`; the inline styles of `sels` from frame `keep` on.
    function worker(sels, from, to, keep) {
      const tl = window.__timelines.main;
      tl.pause();
      tl.totalTime(0, true);
      const out = {};
      for (let f = from; f <= to; f++) {
        tl.totalTime(f / 30);
        if (f >= keep) out[f] = sels.map((s) => [...document.querySelectorAll(s)].map((e) => e.getAttribute("style")).join(" | ")).join(" || ");
      }
      return out;
    }

    test("a render worker that starts inside back-to-back moves renders what one from 0 renders", async (t) => {
      for (const [id, sels] of [["scroll", [".code-lines"]], ["quick", [".presenter-frame", ".presenter-stage", ".presenter-ring"]]]) {
        await t.test(id, async () => {
          let { page } = await open(id);
          const spans = await page.evaluate(moveSpans, sels);
          assert.ok(spans.length > 0, "the episode has back-to-back moves");
          const first = Math.floor(spans[0][0] * 30);
          const last = Math.ceil(Math.max(...spans.map((s) => s[1])) * 30);
          const ref = await page.evaluate(worker, sels, 0, last, first);
          await page.close();
          const differ = [];
          for (const [a, b] of spans) {
            // A worker per chunk start, on a fresh page as HyperFrames' workers are.
            for (let start = Math.floor(a * 30); start <= Math.ceil(b * 30); start++) {
              ({ page } = await open(id));
              const got = await page.evaluate(worker, sels, start, Math.ceil(b * 30), start);
              await page.close();
              for (const [f, style] of Object.entries(got)) if (style !== ref[f]) differ.push(`from ${(start / 30).toFixed(3)} s, frame ${(f / 30).toFixed(3)} s`);
            }
          }
          assert.deepEqual(differ.slice(0, 5), [], `${differ.length} frames differ from a worker that starts at 0`);
        });
      }
    });

    test("shots stay as the format defines them, and the intro ignores shot", async () => {
      const format = JSON.parse(readFileSync(path.join(REPO, "formats", "landscape-1080p", "format.json"), "utf8"));
      // GSAP adds its tween settings to a vars object it is given, such as
      // its timeline as parent, which JSON shows as a string.
      const shots = (page) => page.evaluate(() => JSON.parse(JSON.stringify(Avatars.data.format.shots, (k, v) => (k === "parent" ? "a timeline" : v))));
      // In the page: the presenter frame's and stage's widths at the start,
      // middle and end of the last presenter move (the outro's, into left),
      // and their inline styles every 0.1 s.
      const presenter = () => {
        const tl = window.__timelines.main;
        const frame = document.querySelector(".presenter-frame");
        const stage = document.querySelector(".presenter-stage");
        const moves = tl.getChildren(true, true, false).filter((tw) => tw.duration() > 0 && tw.targets().includes(stage));
        const last = moves[moves.length - 1];
        const widths = (t) => {
          tl.totalTime(t);
          return [frame, stage].map((e) => e.getBoundingClientRect().width);
        };
        tl.pause();
        tl.totalTime(0, true);
        const move = [widths(last.startTime()), widths(last.startTime() + last.duration() / 2), widths(last.endTime())];
        const styles = [];
        for (let t = 0; t < tl.duration(); t += 0.1) {
          tl.totalTime(t);
          styles.push(`${t.toFixed(1)} s: ${frame.getAttribute("style")} | ${stage.getAttribute("style")}`);
        }
        return { move, styles };
      };
      const seen = {};
      for (const id of ["shots", "plain"]) {
        const { page } = await open(id);
        try {
          assert.deepEqual(await shots(page), format.shots, `${id}: after the timeline is built`);
          seen[id] = await page.evaluate(presenter);
          assert.deepEqual(await shots(page), format.shots, `${id}: after seeking`);
        } finally {
          await page.close();
        }
      }
      // The frame and the stage glide together into the outro's shot.
      for (const i of [0, 1]) {
        const [a, mid, b] = seen.shots.move.map((w) => w[i]);
        assert.ok(a !== b && Math.min(a, b) < mid && mid < Math.max(a, b), `${["frame", "stage"][i]} width ${a} → ${mid} → ${b}`);
      }
      const differ = seen.shots.styles.filter((st, i) => st !== seen.plain.styles[i]);
      assert.deepEqual(differ.slice(0, 3), [], `${differ.length} of ${seen.shots.styles.length} times differ from the episode without shot`);
    });

    test("a canvas moves items between its nodes under the camera", async () => {
      const { page, log } = await open("picture");
      try {
        assert.deepEqual([log.errors, log.warnings], [[], []]);
        const got = await page.evaluate(() => {
          const ep = window.__episode;
          const tl = window.__timelines.main;
          const line = (id) => ep.lines.find((l) => l.id === id);
          const [left, mid] = document.querySelectorAll(".cv-place");
          const [x, y] = document.querySelectorAll(".cv-item");
          const inside = (a, b) => {
            const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
            return p.left >= q.left && p.right <= q.right && p.top >= q.top && p.bottom <= q.bottom;
          };
          const look = (t) => {
            tl.totalTime(t);
            const b = mid.getBoundingClientRect();
            return { left: [x, y].map((i) => inside(i, left)), mid: [x, y].map((i) => inside(i, mid)), x: +x.style.opacity, text: mid.querySelector(".cv-text").textContent, centre: [(b.left + b.right) / 2, (b.top + b.bottom) / 2].map(Math.round), label: document.querySelector(".scene-canvas .chapter b").textContent };
          };
          tl.pause();
          const times = [line("b").start, line("b").end, line("c").end];
          return { frames: times.map(look), chapters: ep.chapters.map((c) => c.title), layouts: ep.layouts.map((l) => l.name) };
        });
        const [start, mid, end] = got.frames;
        assert.deepEqual([start.left, start.mid], [[true, true], [false, false]]);
        assert.deepEqual([mid.left, mid.mid], [[false, false], [true, true]]);
        assert.equal(end.x, 0, "the card took the item in");
        assert.deepEqual([start.text, mid.text, end.text], ["", "full", ""]);
        assert.deepEqual([start.label, mid.label], [" · Picture", " · Mid"]);
        // The place and the title above it fill the camera's view.
        assert.equal(mid.centre[0], 960);
        assert.deepEqual(got.chapters, ["Intro", "Picture", "Mid", "Bye"]);
        assert.deepEqual(got.layouts, ["intro", "canvas", "canvas:mid", "canvas:all", "outro"]);
      } finally {
        await page.close();
      }
    });

    test("an effect plays a recording, and a node goes away with its edge", async () => {
      const { page, log } = await open("leaves");
      try {
        assert.deepEqual([log.errors, log.warnings], [[], []]);
        const got = await page.evaluate(() => {
          const ep = window.__episode;
          const tl = window.__timelines.main;
          const [b, c] = ["b", "c"].map((id) => ep.lines.find((l) => l.id === id));
          tl.pause();
          const shown = (sel) => {
            const e = document.querySelector(sel);
            return Number(e.getAttribute("opacity") ?? e.style.opacity);
          };
          const look = (t) => {
            tl.totalTime(t);
            const old = document.querySelector('[data-id="old"]').getBoundingClientRect();
            const marks = [...document.querySelectorAll(".cv-pointer")].map((m) => {
              const [, x, y] = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(m.getAttribute("transform")) || [];
              return { on: Number(m.getAttribute("opacity")), gap: Math.hypot(Math.max(old.left - x, 0, x - old.right), Math.max(old.top - y, 0, y - old.bottom)) };
            });
            return { old: shown('[data-id="old"]'), next: shown('[data-id="new"]'), edge: shown(".cv-edge"), label: shown(".cv-label-at"), marks, text: document.querySelector(".term-body").textContent };
          };
          return {
            frames: [b.start + 0.2, b.end + 0.8, c.end].map(look),
            commands: ep.terminal.map((s) => s.cmd),
            font: parseFloat(document.querySelector(".term-body").style.fontSize),
          };
        });
        const [start, points, end] = got.frames;
        assert.deepEqual([start.old, start.edge, start.next], [1, 1, 0]);
        assert.ok(points.marks[1].on > 0.9 && points.marks[1].gap > 3 && points.marks[1].gap < 40, `the arrow is at the node: ${JSON.stringify(points.marks)}`);
        assert.equal(points.marks.length, 2, "one for present, one for point");
        assert.deepEqual([end.old, end.edge, end.label, end.next], [0, 0, 0, 1]);
        assert.deepEqual(end.marks.map((m) => m.on), [0, 0]);
        assert.match(end.text, /\$ ls\s*old\s*\$ mv old new\s*\$/);
        assert.deepEqual(got.commands, ["ls", "mv old new"]);
        assert.equal(got.font, 32, "the font fits what the recording shows, not its 100 columns");
      } finally {
        await page.close();
      }
    });

    test("names what is still used after it has gone", async () => {
      const { page } = await open("picture");
      try {
        const errors = await page.evaluate(() => {
          const build = (o) => {
            const root = document.body.appendChild(document.createElement("div"));
            root.setAttribute("data-composition-id", "x");
            const nodes = [{ id: "p", place: true, pos: [0, 0] }, { id: "q", place: true, pos: [900, 0], until: 5 }];
            try {
              window.Episode.create({ tl: window.gsap.timeline({ paused: true }), root }).canvas(Object.assign({ nodes }, o));
              return null;
            } catch (e) {
              return e.message;
            } finally {
              root.remove();
            }
          };
          const items = [{ id: "i", in: "q" }];
          return [
            build({ changes: [{ on: "q", state: "ok", at: 6 }] }),
            build({ items, moves: [{ item: "i", to: "p", at: 6 }] }),
            build({ items: [{ id: "i", in: "p" }], moves: [{ item: "i", to: "q", at: 4 }] }),
            build({ edges: [{ from: "p", to: "q", at: 7 }] }),
            build({ items: [{ id: "i", in: "p", until: 2 }, { id: "j", in: "q" }], moves: [{ item: "j", to: "p", at: 3 }] }),
          ];
        });
        const expected = [/the change on "q" shows at 6\.0 s, but it has gone at 5\.0 s/, /item "i" moves at 6\.0 s, after "q" with it has gone/, /item "i" moves to "q", which has gone when it arrives at 5\.3 s/, /edge "p-q" goes at 5\.0 s, before it appears at 7\.0 s/];
        expected.forEach((e, i) => assert.match(errors[i], e));
        assert.equal(errors[4], null);
      } finally {
        await page.close();
      }
    });

    test("check counts recorded output and the text of a node that goes", () => {
      const r = runCli(["check", "brief", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 0, outputOf(r));
      const warnings = r.stdout.split("\n").filter((l) => /^ {2}warning: .*the text needs/.test(l)).map((l) => l.slice(11));
      assert.equal(warnings.length, 2, outputOf(r));
      assert.match(warnings[0], /^effect "Brief" at .*: the text needs [\d.]+ s to read, .*\(unread from "line [a-h] has six more words"\)/);
      assert.match(warnings[1], /^effect "Short" at .*\(unread from "a text of many words/);
    });

    test("check reports crowded canvases, a presenter over an effect, and monotony", () => {
      const r = runCli(["check", "crowded", "still", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 0, outputOf(r));
      const warnings = r.stdout.split("\n").filter((l) => /^ {2}warning: (console|monotony): /.test(l)).map((l) => l.slice(11));
      const expected = [
        /^console: canvas "Crowded": item "y" does not fit in "p"/,
        /^console: canvas "Crowded": nodes "p" and "q" overlap/,
        /^console: canvas "Crowded": the camera shows everything at zoom 0\.\d+, too small to read/,
        /^console: effect "Effect": the cornerR presenter covers the picture/,
        /^monotony: \d+ s of "slide" without another layout/,
        /^monotony: nothing changes beside the presenter for \d+ s/,
      ];
      assert.equal(warnings.length, expected.length, warnings.join("\n"));
      warnings.sort().forEach((w, i) => assert.match(w, expected[i]));
    });

    test("check reports text without time to read it, and takes read for a pause that is meant", () => {
      const r = runCli(["check", "hasty", "patient", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 0, outputOf(r));
      const [hasty, patient] = r.stdout.split(/^hasty: \d+ errors?.*$/m).map((s) => s.split("\n").filter((l) => /^ {2}warning: (?!\d+ lines have fixture|line "d")/.test(l)).map((l) => l.slice(11)));
      assert.equal(hasty.length, 2, hasty.join("\n"));
      assert.match(hasty[0], /^3\.0 s without narration before "b"/);
      assert.match(hasty[1], /^terminal "Output" at \d:[\d.]+: the text needs [\d.]+ s to read, but there is time for [\d.]+ s \(unread from "line [a-h] has six more words"\)/);
      assert.deepEqual(patient, []);
    });

    test("a lens shows its whole mark, and of a mark at the edge the part inside the page", async () => {
      const { page, log } = await open("lens");
      try {
        assert.deepEqual(log.errors, []);
        assert.deepEqual(log.warnings.sort(), [
          'browser: the lens on "bar" shows it at scale 1.17, not 2, which would cut it off',
          'browser: the mark "edge" of the still "first" (1400, 850, 300, 100) is partly outside the 1600x900 page; only the part inside shows',
        ]);
        // What each lens shows, in page pixels: [x, y, w, h].
        const seen = await page.evaluate(() =>
          [...document.querySelectorAll(".web-lens")].map((e) => {
            const [, x, y, s] = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/.exec(e.querySelector("img").style.transform).map(Number);
            return [-x / s, -y / s, e.clientWidth / s, e.clientHeight / s].map(Math.round);
          })
        );
        const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= 1, `${a} is not ${b}`));
        assert.equal(seen.length, 4);
        [[240, 642, 1336, 50], [240, 642, 1336, 50], [1400, 850, 200, 50], [100, 100, 200, 60]].forEach((want, i) => near(seen[i], want));
      } finally {
        await page.close();
      }
    });

    test("check fails on a mark outside the page, and on a poster after the end", () => {
      const file = path.join(root, "episodes", "plain", "episode.json");
      writeFileSync(file, JSON.stringify({ poster: 999 }));
      const r = runCli(["check", "below", "plain", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 1, outputOf(r));
      assert.match(r.stderr, /error: page error: browser: the mark "off" of the still "first" \(240, 1200, 300, 60\) is outside the 1600x900 page/);
      assert.match(r.stderr, /error: episode\.json: the poster is at 999 s, but the episode ends at [\d.]+ s/);
    });

    test("a single scene has no GSAP warnings, and progress that is redrawn is no text to read", async () => {
      const { page, log } = await open("alone");
      try {
        assert.deepEqual([log.errors, log.warnings], [[], []]);
        const { LOOK, reading, sampleText } = await import("../cli/lib/reading.mjs");
        const units = await page.evaluate(sampleText, LOOK);
        const erased = units.filter((u) => u.erased != null && u.erased === u.on.at(-1) && / waits /.test(u.text));
        assert.equal(erased.length, 16, JSON.stringify(units.map((u) => [u.text, u.erased])));
        const ep = await page.evaluate(() => window.__episode);
        assert.deepEqual(reading(ep, units, String), []);
        assert.equal(reading(ep, units.map((u) => ({ ...u, erased: undefined })), String).length, 1);
      } finally {
        await page.close();
      }
    });

    test("a run shows only its end, and the next one plays another recording", async () => {
      const { page, log } = await open("ends");
      try {
        assert.deepEqual([log.errors, log.warnings], [[], []]);
        const { LOOK, reading, sampleText } = await import("../cli/lib/reading.mjs");
        const units = await page.evaluate(sampleText, LOOK);
        assert.deepEqual(units.filter((u) => / waits /.test(u.text)), []);
        const ep = await page.evaluate(() => window.__episode);
        assert.deepEqual(reading(ep, units, String), []);
        assert.deepEqual(ep.terminal.map((s) => s.cmd), ["up", "mv old new"]);
        const got = await page.evaluate((t) => {
          window.__timelines.main.totalTime(t);
          const body = document.querySelector(".term-body");
          return { text: [...body.children].map((l) => l.textContent.trim()).filter(Boolean), font: parseFloat(body.style.fontSize) };
        }, ep.duration - 0.5);
        assert.deepEqual(got, { text: ["$ up", "done", "$ mv old new", "$"], font: 32 });
        const errors = await page.evaluate(() => {
          const build = (o) => {
            const root = document.body.appendChild(document.createElement("div"));
            root.setAttribute("data-composition-id", "x");
            try {
              window.Episode.create({ tl: window.gsap.timeline({ paused: true }), root }).effect(Object.assign({ nodes: [{ id: "n" }] }, o));
              return null;
            } catch (e) {
              return e.message;
            } finally {
              root.remove();
            }
          };
          return [
            build({ steps: [{ run: 0, recording: "none" }] }),
            build({ steps: [{ run: 0, recording: "other" }, { run: 0 }] }),
            build({ recording: "session", steps: [{ run: 0, show: "last" }] }),
            build({ recording: "session", steps: [{ mark: "up", recording: "other" }] }),
            build({ recording: "session", messages: [] }),
            build({ steps: [{ run: 0, recording: "other", show: "end" }] }),
          ];
        });
        const expected = [/no recording "none"/, /\{ run: 0 \} plays a command of a recording/, /unknown show "last"/, /recording belongs to a run step/, /a terminal \(steps, recording\) or a chat \(messages\), not both/];
        expected.forEach((e, i) => assert.match(errors[i], e));
        assert.equal(errors[5], null);
      } finally {
        await page.close();
      }
    });

    test("an effect shows a chat beside what its tool calls change", async () => {
      const { page, log } = await open("calls");
      try {
        assert.deepEqual(log.errors, []);
        assert.equal(log.warnings.length, 1, log.warnings.join("\n"));
        assert.match(log.warnings[0], /effect "Calls": message 3 has no option "dnoe"/);
        const got = await page.evaluate(() => {
          const tl = window.__timelines.main;
          const [b, c, d] = ["b", "c", "d"].map((id) => window.__episode.lines.find((l) => l.id === id));
          tl.pause();
          const look = (t) => {
            tl.totalTime(t);
            const call = document.querySelector('[data-id="make"] .chat-tool').getBoundingClientRect();
            const arrow = document.querySelector(".cv-pointer");
            const [, x, y] = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(arrow.getAttribute("transform"));
            return {
              shown: [...document.querySelectorAll(".chat-message")].filter((m) => Number(m.style.opacity) === 1).length,
              node: Number(document.querySelector('[data-id="try"]').style.opacity),
              arrow: Number(arrow.getAttribute("opacity")) > 0.9 && Math.hypot(Math.max(call.left - x, 0, x - call.right), Math.max(call.top - y, 0, y - call.bottom)) < 40,
            };
          };
          return { frames: [b.start, b.end, c.end, d.end + 2].map(look), title: document.querySelector(".chat .title").textContent, commands: window.__episode.terminal.map((s) => s.cmd), causes: document.querySelectorAll(".cv-cause").length };
        });
        assert.deepEqual(got.frames.map((f) => [f.shown, f.node]), [[0, 0], [2, 0], [2, 1], [4, 0]]);
        assert.ok(got.frames[1].arrow, "the arrow is at the tool call");
        assert.deepEqual([got.title, got.commands, got.causes], ["Helper", ["try", "try"], 1]);
      } finally {
        await page.close();
      }
    });

    test("a cleared window keeps the prompt, a badge covers no line, calls wrap at spaces and short edges point at their node", async () => {
      const { page, log } = await open("tight");
      try {
        assert.deepEqual([log.errors, log.warnings], [[], []]);
        const got = await page.evaluate(() => {
          const tl = window.__timelines.main;
          tl.pause();
          const body = document.querySelector(".term-body");
          const badge = document.querySelector(".term-ff");
          const at = window.__episode.terminal.find((s) => s.cmd === "up").at;
          const text = (t) => (tl.totalTime(t), [...body.children].map((l) => l.textContent.trim()).filter(Boolean));
          const screens = [at - 0.05, at + 0.01, at + 0.6, at + 2.5].map(text);
          tl.totalTime(at + 0.8);
          const over = badge.style.display === "block" && badge.getBoundingClientRect().bottom <= body.getBoundingClientRect().top;
          tl.totalTime(window.__episode.duration - 0.1);
          const args = document.querySelector(".chat-args").firstChild;
          const lines = [];
          let y = null;
          for (let i = 0; i < args.length; i++) {
            const r = document.createRange();
            r.setStart(args, i);
            r.setEnd(args, i + 1);
            const b = r.getBoundingClientRect();
            if (!b.width) continue;
            if (y === null || b.top > y + 5) lines.push("");
            y = b.top;
            lines[lines.length - 1] += args.data[i];
          }
          const edges = [...document.querySelectorAll(".cv-edge .cv-line")].map((p) => p.getAttribute("d").match(/-?[\d.]+/g).map(Number));
          const label = document.querySelector(".cv-label").offsetLeft + parseFloat(document.querySelector(".cv-label-at").style.left);
          return { label, screens, over, lines: lines.map((l) => l.trim()), edges };
        });
        assert.deepEqual(got.screens, [["$ ls", "old", "$"], ["$"], ["$ up"], ["$ up", "done", "$"]]);
        assert.ok(got.over, "the badge is above the lines");
        assert.equal(got.lines[0], "try -- sacct -X", JSON.stringify(got.lines));
        assert.equal(got.lines[1], "--format=JobName,State");
        assert.ok(got.lines.length === 4 && got.lines[2].startsWith("a/b"), "a word longer than the line breaks");
        const [[x0, y0, x1, y1]] = got.edges;
        assert.ok(got.edges[0].length === 4 && Math.abs(x1 - x0) < 1 && y1 > y0 + 20, `straight down: ${got.edges[0]}`);
        assert.ok(got.label > x0 + 5, "the label is beside the edge");
        const titled = got.edges[2];
        assert.ok(titled.at(-1) > titled[1] + 20, `down to a titled place: ${titled}`);
      } finally {
        await page.close();
      }
    });

    test("what comes after the end of its scene is a warning, a recording names its window, and custom scenes have a label", async () => {
      const { page, log } = await open("late");
      try {
        assert.deepEqual(log.errors, []);
        const want = [/^slide "Slide": item 1 \("Late bullet"\) comes at [\d.]+ s, but the scene ends at/, /^terminal "Run": run step 2 \(mv old new\) comes at/, /^terminal "Run": terminal step 3 \(mark\) comes at/];
        const late = log.warnings.filter((w) => !/does not fit at/.test(w));
        assert.equal(late.length, want.length, late.join("\n"));
        late.sort().forEach((w, i) => assert.match(w, want[i]));
        const got = await page.evaluate(() => ({
          titles: [...document.querySelectorAll(".scene-terminal .term-bar")].map((e) => e.textContent),
          labels: ["mine", "bare"].map((k) => (document.querySelector(`.scene-${k} .chapter b`) || {}).textContent || null),
        }));
        assert.ok(got.titles[0].includes("~/shop — bash"), got.titles.join("|"));
        assert.ok(got.titles[got.titles.length - 1].includes("mine"), got.titles.join("|"));
        assert.deepEqual(got.labels, [" · Own label", null]);
      } finally {
        await page.close();
      }
    });

    test("the label of an edge hides neither its arrow nor a node", async () => {
      const { page, log } = await open("labels");
      try {
        assert.deepEqual([log.errors, log.warnings], [[], []]);
        const bad = await page.evaluate(() => {
          const ep = window.__episode;
          const tl = window.__timelines.main;
          tl.pause();
          const out = [];
          let seen = 0;
          for (const [kind, label, node, edge] of [["effect", ".cv-label", ".cv-node", ".cv-line"], ["canvas", ".cv-label", ".cv-node", ".cv-line"], ["diagram", ".dlabel", ".dnode", ".dedge"]]) {
            const scene = document.querySelector(`.scene-${kind}`);
            tl.totalTime(ep.layouts[ep.layouts.findIndex((l) => l.name === kind) + 1].start - 0.5);
            const rect = (e) => e.getBoundingClientRect();
            const over = (p, q) => Math.min(Math.min(p.right, q.right) - Math.max(p.left, q.left), Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top));
            for (const l of scene.querySelectorAll(label)) {
              seen++;
              for (const n of scene.querySelectorAll(node)) if (over(rect(l), rect(n)) > 24) out.push(`${kind}: "${l.textContent}" covers a node`);
            }
            for (const p of scene.querySelectorAll(edge)) {
                            const m = p.getScreenCTM();
              const L = p.getTotalLength();
              const end = p.getPointAtLength(L).matrixTransform(m);
              for (const l of scene.querySelectorAll(label)) {
                const r = rect(l);
                if (end.x > r.left && end.x < r.right && end.y > r.top && end.y < r.bottom) out.push(`${kind}: "${l.textContent}" covers the end of an edge`);
              }
            }
          }
          return { out, seen };
        });
        assert.equal(bad.seen, 7);
        assert.deepEqual(bad.out, []);
      } finally {
        await page.close();
      }
    });

    test("check names what runs into something else or off the page, and nothing that fits", () => {
      const r = runCli(["check", "wide", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 0, outputOf(r));
      const got = r.stdout.split("\n").filter((l) => /^ {2}warning: (?!\d+ lines have|line "|monotony)/.test(l)).map((l) => l.slice(11)).sort();
      const want = [/^chart "Chart": "0 requests per second and node" runs off the page/, /^compare "Rows": the columns run off the page/, /^console: chart "Chart": the highlight (comes at|is still going on)/, /^slide "A title that is long.*: the title takes too many lines/];
      for (const w of want) assert.ok(got.some((g) => w.test(g)), `${w} in\n${got.join("\n")}`);
      assert.ok(!got.some((g) => /canvas/.test(g)), got.join("\n"));
    });

    test("an arrow at a message covers no message, and its ring is around the text", async () => {
      const { page, log } = await open("points");
      try {
        assert.deepEqual([log.errors, log.warnings], [[], []]);
        const got = await page.evaluate(() => {
          const tl = window.__timelines.main;
          tl.pause();
          const out = [];
          for (let t = 0; t < tl.duration(); t += 0.2) {
            tl.totalTime(t);
            const on = [...document.querySelectorAll(".cv-pointer")].findIndex((m) => Number(m.getAttribute("opacity")) > 0.95);
            if (on < 0) continue;
            const a = document.querySelectorAll(".cv-pointer")[on].getBoundingClientRect();
            const texts = [...document.querySelectorAll(".chat-tool, .chat-answer")].filter((e) => Number(getComputedStyle(e.closest(".chat-message")).opacity) > 0.9);
            for (const e of texts) {
              const r = e.getBoundingClientRect();
              const cover = Math.min(Math.min(a.right, r.right) - Math.max(a.left, r.left), Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top));
              out.push({ on, t, text: e.textContent, cover });
            }
            const ring = document.querySelectorAll(".cv-ring")[on].getBoundingClientRect();
            out.push({ on, t, ring: ring.width });
          }
          return { out, answer: document.querySelector(".chat-answer").getBoundingClientRect().width };
        });
        assert.deepEqual([...new Set(got.out.map((o) => o.on))], [0, 1], "both gestures show an arrow");
        assert.deepEqual(got.out.filter((o) => o.cover > 4), []);
        assert.ok(got.out.filter((o) => o.on === 1 && o.ring).every((o) => o.ring < got.answer + 60), "the ring is around the text, not the line");
      } finally {
        await page.close();
      }
    });

    test("the outro's wink ends, lasts as long as asked, or is left out", async () => {
      const { page } = await open("plain");
      try {
        const got = await page.evaluate(() => {
          const build = (o) => {
            const root = document.body.appendChild(document.createElement("div"));
            root.setAttribute("data-composition-id", "x");
            const { createPresenter } = window.Avatars;
            let moods;
            window.Avatars.createPresenter = (role, el, tracks, layers) => {
              moods = tracks.expressions.map((m) => [m.name, m.t]);
              return createPresenter(role, el, tracks, layers);
            };
            window.Episode.create({ tl: window.gsap.timeline({ paused: true }), root }).outro(Object.assign({ say: "e" }, o)).done();
            window.Avatars.createPresenter = createPresenter;
            root.remove();
            const { end } = window.__episode.lines[0];
            return moods.filter(([, t]) => t > end).map(([name, t]) => `${name} ${(t - end).toFixed(1)}`);
          };
          return [build(), build({ wink: 1 }), build({ wink: false })];
        });
        assert.deepEqual(got, [["wink 0.2", "happy 0.8"], ["wink 0.2", "happy 1.2"], []]);
      } finally {
        await page.close();
      }
    });

    test("check names the scene and the node of unknown icons, unknown options and cut text", () => {
      const r = runCli(["check", "typos", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 0, outputOf(r));
      const warnings = r.stdout.split("\n").filter((l) => /^ {2}warning: .*effect "Typos"/.test(l)).map((l) => l.slice(11));
      const expected = [
        /^console: effect "Typos": node "k" has no option "untill" \(options: id, title, .*until/,
        /^console: effect "Typos": terminal step 1 has no option "dealy"/,
        /^console: effect "Typos": the flow of edge "n-k" has no option "evry"/,
        /^console: effect "Typos": the scene has no option "gird"/,
        /^console: effect "Typos": unknown icon "nochange" shows as a check mark \(icons: check, cooling, /,
        /^console: effect "Typos": unknown icon "nosuch" shows as a check mark/,
        /^effect "Typos": text cut off in "m": "A title far too long for its node"/,
      ];
      assert.equal(warnings.length, expected.length, warnings.join("\n"));
      warnings.sort().forEach((w, i) => assert.match(w, expected[i]));
    });

    test("every scene warns about unknown options of itself and of what it shows", async () => {
      const { page, log } = await open("misspelt");
      try {
        assert.deepEqual(log.errors, []);
        const got = {};
        for (const w of log.warnings) {
          const [, kind, what] = /^(\S+) "[^"]*": (.*) has no option "(?:xx|title)" \(options: /.exec(w) || assert.fail(w);
          (got[kind] ||= []).push(what);
        }
        for (const list of Object.values(got)) assert.equal(list.shift(), "the scene");
        assert.deepEqual(got, {
          intro: [],
          talk: ["the name tag"],
          slide: ["bullet 1"],
          diagram: ["group 1", "pulse 1", "reveal 1", 'node "p"', 'edge "p-q"'],
          code: ["panel 1", "reveal 1", "mark 1", "note 1"],
          compare: ["column 1", "row 1 of column 1"],
          diff: ["note 1"],
          browser: ["step 1"],
          board: ['item "p"', 'item "item-2"'],
          chart: ["series 1", "the highlight"],
          sequence: ["actor 1", "message 1"],
          quiz: ["answer 2"],
          gallery: ["item 1"],
          chat: ["message 1"],
          terminal: ["terminal step 1"],
          outro: [],
        });
      } finally {
        await page.close();
      }
    });

    test("a chat shows each message at its time and scrolls to the latest one", async () => {
      const { page, log } = await open("chat");
      try {
        assert.deepEqual([log.errors, log.warnings], [[], []]);
        const frames = await page.evaluate(() => {
          const tl = window.__timelines.main;
          const line = (id) => window.__episode.lines.find((l) => l.id === id);
          const box = document.querySelector(".chat-log").getBoundingClientRect.bind(document.querySelector(".chat-log"));
          const messages = [...document.querySelectorAll(".chat-message")];
          const look = (t) => {
            tl.totalTime(t);
            const shown = messages.filter((m) => Number(m.style.opacity) === 1);
            const last = shown[shown.length - 1];
            const answer = document.querySelector(".chat-answer");
            return {
              shown: shown.length,
              states: [...document.querySelectorAll(".chat-state")].map((s) => s.dataset.state),
              out: Number(document.querySelector(".chat-out").style.opacity),
              answer: answer.firstChild.data,
              whole: answer.textContent,
              inside: !last || last.getBoundingClientRect().bottom <= box().bottom,
            };
          };
          tl.pause();
          const said = line("d").start + 0.05;
          const from = [...Array(200).keys()].map((i) => said + i * 0.05).find((t) => look(t).answer);
          return [line("b").start, line("b").end, line("c").end, from + 0.1, line("d").end + 3].map(look);
        });
        assert.deepEqual(frames.map((f) => f.shown), [0, 2, 3, 3, 5]);
        assert.deepEqual(frames.map((f) => f.states.join(" ")), ["running running running", "running running running", "error ok running", "error ok running", "error ok running"]);
        assert.deepEqual(frames.map((f) => f.out), [0, 0, 1, 1, 1]);
        assert.ok(frames.slice(2).every((f) => f.inside), "the latest message is inside the window");
        const whole = "Yes, it is ready for you.";
        assert.ok(frames.every((f) => f.whole === whole), "the answer is laid out in full");
        assert.ok(frames[3].answer.length < whole.length && whole.startsWith(frames[3].answer), frames[3].answer);
        assert.equal(frames[4].answer, whole);
        // The reading check takes the words of the answer as they appear.
        const { LOOK, sampleText } = await import("../cli/lib/reading.mjs");
        const units = (await page.evaluate(sampleText, LOOK)).filter((u) => whole.startsWith(u.text));
        assert.ok(units.length > 1, "it appears in steps");
        assert.equal(units[units.length - 1].text, whole);
        units.slice(1).forEach((u, i) => assert.equal(u.on[0], units[i].on.at(-1) + 1));
      } finally {
        await page.close();
      }
    });

    test("a gallery picks the grid with the largest pictures, each at its cue", async () => {
      const { page, log } = await open("gallery");
      try {
        assert.deepEqual(log.errors, []);
        const got = await page.evaluate(() => {
          const tl = window.__timelines.main;
          const b = window.__episode.lines.find((l) => l.id === "b");
          const tiles = [...document.querySelectorAll(".gallery-item")].slice(0, 7);
          const look = (t) => {
            tl.totalTime(t);
            return tiles.filter((e) => Number(e.style.opacity) > 0).length;
          };
          tl.pause();
          return { shown: [look(b.start), look(b.end + 1)], tops: tiles.map((e) => e.offsetTop), ends: tiles.map((e) => [e.offsetLeft + e.offsetWidth, e.offsetTop + e.offsetHeight]), loaded: tiles.every((e) => e.querySelector("img").naturalWidth > 0) };
        });
        assert.ok(got.shown[0] < 7, "the last picture waits for its word");
        assert.equal(got.shown[1], 7);
        assert.equal(got.tops.filter((y) => y === got.tops[0]).length, 4, "four columns");
        assert.ok(got.ends.every(([x, y]) => x <= 1460 && y <= 910), "inside the area beside the bubble");
        assert.ok(got.loaded);
      } finally {
        await page.close();
      }
    });

    test("check reports a cut title, a message taller than the chat, and wrong galleries and chats", () => {
      const r = runCli(["check", "gallery", "nosrc", "jumbled", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 1, outputOf(r));
      assert.match(r.stdout, /warning: gallery "Cut": text cut off in "long": "A title that is far too long/);
      assert.match(r.stdout, /warning: chat "Tall": "message-1" is taller than the chat's window/);
      assert.match(r.stderr, /error: page error: gallery "Empty": item 1 has no src/);
      assert.match(r.stderr, /error: page error: chat "Jumbled": message 2 \(answer\) comes before message 1/);
    });

    test("check and render fail for every picture that a render would lack", async () => {
      const problems = [
        "picture linked.jpg is a link to a file outside the episode's directory, which a render does not follow; copy the file into the directory",
        "picture ../gallery/still.jpg is outside the episode's directory, where a render does not find it; copy it into the directory",
        "missing file: gone.jpg",
        'gallery "Six": picture broken.jpg does not load: the browser cannot read it as an image',
      ];
      const r = runCli(["check", "pictures", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 1, outputOf(r));
      assert.deepEqual(r.stderr.split("\n").filter((l) => l.startsWith("  error: ")).sort(), problems.map((p) => `  error: ${p}`).sort());
      const { requirePictures } = await import("../cli/lib/pictures.mjs");
      await assert.rejects(requirePictures(path.join(root, "episodes", "pictures")), (e) => problems.every((p) => e.message.includes(p)));
      await requirePictures(path.join(root, "episodes", "gallery"));
    });

    test("check reports more than four bullets, the cornerL bubble over code and terminal, and unknown moods", () => {
      const r = runCli(["check", "five", "corner", "mood", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 0, outputOf(r));
      const warnings = r.stdout.split("\n").filter((l) => l.startsWith("  warning: console: "));
      assert.deepEqual(warnings.sort(), [
        '  warning: console: code x.yaml: the cornerL bubble covers the panels, which lay out for cornerR',
        '  warning: console: mood "exited" is unknown and shows as neutral',
        '  warning: console: mood "thinkin" is unknown and shows as neutral',
        '  warning: console: slide "Slide": 5 bullets; at most 4 fit above the captions',
        "  warning: console: terminal: the cornerL bubble covers the window, which lays out for cornerR",
      ]);
    });
  });

  describe("capture", () => {
    test("type with into replaces the text of the field, without into it writes at the cursor", async () => {
      const { act } = await import("../cli/lib/capture.mjs");
      const page = await browser.newPage();
      try {
        await page.setContent(`<input id="name" value="hpc"><input id="count" type="number" value="12"><textarea id="text">one\n\ntwo</textarea>
          <div id="rich" contenteditable><p>one</p><p>two</p></div><label id="label">Label <input id="labelled" value="old"></label><input id="empty" value="old">`);
        for (const [into, type] of [["#name", "lab"], ["#count", "7"], ["#text", "new"], ["#rich", "new"], ["#label", "new"], ["#empty", ""]]) await act(page, "about:blank", { type, into });
        const values = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[id]:not(label)")].map((e) => [e.id, e.value ?? e.innerText.trim()])));
        assert.deepEqual(await values(), { name: "lab", count: "7", text: "new", rich: "new", labelled: "new", empty: "" });
        await act(page, "about:blank", { click: "#name" });
        await act(page, "about:blank", { press: "End" });
        await act(page, "about:blank", { type: "-2" });
        assert.equal((await values()).name, "lab-2");
      } finally {
        await page.close();
      }
    });
  });

  describe("a project from the template", () => {
    let root;
    before(() => {
      root = path.join(tmp.path, "my-videos");
      let r = runCli(["new", "project", root, "--title", "My videos"]);
      assert.equal(r.status, 0, outputOf(r));
      r = runCli(["new", "episode", "second-steps", "--project", root]);
      assert.equal(r.status, 0, outputOf(r));
      r = runCli(["fixture-voice", "--all", "--project", root]);
      assert.equal(r.status, 0, outputOf(r));
    });
    const brand = () => path.join(root, "brand", "brand.json");

    test("new project, new episode, fixture-voice and check --quick pass", () => {
      const r = runCli(["check", "--all", "--quick", "--project", root], { timeout: 180000 });
      assert.equal(r.status, 0, outputOf(r));
      for (const id of ["hello", "second-steps"]) assert.match(r.stdout, new RegExp(`^${id}: 0 errors, \\d+ warnings?$`, "m"));
      // The template's wordmark fits beside the presenter.
      assert.doesNotMatch(r.stdout, /warning: wordmark/);
    });

    test("check warns about a wordmark that runs under the presenter", () => {
      const original = readFileSync(brand(), "utf8");
      writeFileSync(brand(), JSON.stringify(Object.assign(JSON.parse(original), { wordmark: "my-videos" })));
      try {
        const r = runCli(["check", "hello", "--quick", "--project", root]);
        assert.equal(r.status, 0, outputOf(r));
        assert.match(r.stdout, /^ {2}warning: wordmark "my-videos" runs under the presenter \(it ends at x=\d+, the presenter starts at x=1080\)/m);
      } finally {
        writeFileSync(brand(), original);
      }
    });

    // Voiced narration without the model: lines.js as the voice tool writes
    // it (each line's cache key as hash, no fixture flag) and silent WAVs.
    test("check reports a voiced line whose cache key changed", { skip: pythonAvailable() ? false : "needs python3 (or AVATARS_PYTHON) for the voice tool's keys" }, () => {
      const id = "second-steps";
      const dir = path.join(root, "episodes", id);
      const voice = path.join(dir, "assets", "voice");
      const script = path.join(dir, "script.json");
      const original = readFileSync(script, "utf8");
      const lines = JSON.parse(readFileSync(path.join(voice, "lines.js"), "utf8").replace(/^window\.AVATAR_LINES = /, "").replace(/;\s*$/, ""));
      const r0 = lib.resolveEpisode(lib.loadProject(root), id);
      const hash = lib.voiceKeys(r0);
      for (const [line, json] of Object.entries(lines)) {
        delete json.fixture;
        json.hash = hash[line];
        writeFileSync(path.join(voice, `${line}.wav`), silentWav(json.duration));
      }
      writeFileSync(path.join(voice, "lines.js"), `window.AVATAR_LINES = ${JSON.stringify(lines)};\n`);
      let r = runCli(["check", id, "--quick", "--project", root]);
      assert.equal(r.status, 0, outputOf(r));
      assert.match(r.stdout, new RegExp(`^${id}: 0 errors`, "m"));
      const spec = JSON.parse(original);
      spec.lines[1].lead = 1;
      writeFileSync(script, JSON.stringify(spec, null, 2));
      try {
        r = runCli(["check", id, "--quick", "--project", root]);
        assert.equal(r.status, 1, outputOf(r));
        assert.deepEqual(r.stderr.split("\n").filter((l) => l.startsWith("  error: ")), [`  error: line "${spec.lines[1].id}" is stale (its voice, lexicon entries or lead changed), run: avatars voice ${id}`]);
      } finally {
        writeFileSync(script, original);
      }
    });
  });
});
