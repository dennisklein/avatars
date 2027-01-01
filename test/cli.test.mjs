// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The command line (cli/avatars.mjs): exit codes and messages of usage
// errors and failures, `avatars new` with the package's templates, what
// render, publish and gallery refuse before they open a browser, the
// gallery's output and store housekeeping, the marks that capture warns
// about, and the poster and WebVTT captions of publish. Commands that load pages are covered by
// browser.test.mjs.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import { markProblems } from "../cli/lib/capture.mjs";
import { fontFaceProblems } from "../cli/lib/check.mjs";
import { clearOutput, galleryMedia, pruneStore } from "../cli/lib/gallery.mjs";
import { loadProject, resolveEpisode } from "../cli/lib/project.mjs";
import { posterOf, webVtt } from "../cli/lib/publish.mjs";
import { titleOf } from "../cli/lib/templates.mjs";
import { DEMO, copyProject, fixture, outputOf, runCli, tempDir, walkFiles } from "./helpers.mjs";

describe("exit codes", () => {
  test("help prints the usage and exits 0", () => {
    const r = runCli(["--help"]);
    assert.equal(r.status, 0, outputOf(r));
    assert.match(r.stdout, /^usage: avatars <command> \[options\] \[--project DIR\]/);
  });

  test("usage errors exit 2 with the message and the usage", () => {
    for (const [args, message] of [
      [[], null],
      [["frobnicate"], 'avatars: unknown command "frobnicate"'],
      [["hash", "--project", DEMO], "avatars: name one or more episodes, or pass --all"],
      [["hash", "tour", "--all", "--project", DEMO], "avatars: pass episode ids or --all, not both"],
      [["ci", "--all", "--project", DEMO], "avatars: ci needs --store DIR"],
      [["gallery", "--out", "x", "--store", "s"], "avatars: gallery --store needs --videos"],
      [["gallery", "--out", "x", "--video-themes", "midnight"], "avatars: gallery --video-themes needs --videos"],
      [["sheet", "sindy"], "avatars: sheet AVATAR [--look L] [--mode M] [--theme T] -o PNG"],
      [["sheet", "sindy", "--mode", "side", "-o", "x.png"], "avatars: --mode is one of expr, visemes, gaze, gestures, big"],
      [["new", "thing", "x"], "avatars: new project DIR, or new episode ID"],
      [["validate", "extra"], "avatars: validate takes no arguments"],
      [["vendor", "--bogus"], "avatars: Unknown option '--bogus'"],
    ]) {
      const r = runCli(args);
      assert.equal(r.status, 2, `${args.join(" ")}: ${outputOf(r)}`);
      if (message) assert.ok(r.stderr.startsWith(message), `${args.join(" ")}: ${r.stderr}`);
      assert.match(r.stderr, /usage: avatars <command>/);
    }
  });

  test("failures exit 1 with one line", (t) => {
    const empty = tempDir(t);
    for (const [args, re] of [
      [["vendor", "nope", "--project", DEMO], /^avatars: no episode nope \(expected .*index\.html\)\n$/],
      [["vendor", "--all"], /^avatars: no avatars\.json in the working directory or above; pass --project <dir>\n$/],
      [["vendor", "--all", "--project", fixture("broken")], /^avatars: no episodes with index\.html in .*\n$/],
    ]) {
      const r = runCli(args, { cwd: empty });
      assert.equal(r.status, 1, `${args.join(" ")}: ${outputOf(r)}`);
      assert.match(r.stderr, re, args.join(" "));
    }
  });

  test("an episode that does not resolve fails with the resolver's message", (t) => {
    const root = copyProject(fixture("studio"), path.join(tempDir(t), "studio"));
    // vendor needs an index.html to accept the episode.
    writeFileSync(path.join(root, "episodes", "two-tops", "index.html"), "<!doctype html>\n");
    const r = runCli(["vendor", "two-tops", "--project", root]);
    assert.equal(r.status, 1, outputOf(r));
    assert.equal(r.stderr, "avatars: kit/two-tops: parts tops/box-shirt and tops/box-vest are both tops\n");
  });
});

describe("avatars new", () => {
  const PLACEHOLDER = /\{\{(id|title|font-faces)\}\}/;

  test("titleOf turns an id into words", () => {
    assert.equal(titleOf("first-steps"), "First steps");
    assert.equal(titleOf("my_videos.v2"), "My videos v2");
  });

  test("new project copies the template, fills its placeholders and validates", (t) => {
    const root = path.join(tempDir(t), "my-videos");
    let r = runCli(["new", "project", root]);
    assert.equal(r.status, 0, outputOf(r));
    const files = walkFiles(root);
    for (const f of ["avatars.json", "package.json", ".gitignore", "README.md", "lexicon.json", "brand/brand.json", "brand/emblem.svg", "brand/emblem-badge.svg", "episodes/hello/script.json", "episodes/hello/index.html", "episodes/hello/hyperframes.json"]) {
      assert.ok(files.includes(f.split("/").join(path.sep)), `${f} in ${files.join(", ")}`);
    }
    assert.ok(!files.includes("gitignore"), "gitignore is renamed to .gitignore");
    for (const f of files) assert.doesNotMatch(readFileSync(path.join(root, f), "utf8"), PLACEHOLDER, f);
    assert.equal(JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).name, "my-videos");
    assert.equal(JSON.parse(readFileSync(path.join(root, "brand", "brand.json"), "utf8")).name, "My videos");
    // The render store of avatars ci (the GitHub action's default) is build output.
    assert.match(readFileSync(path.join(root, ".gitignore"), "utf8"), /^\.avatars-store\/$/m);
    // The page head declares exactly the theme's fonts.
    const project = loadProject(root);
    const ep = resolveEpisode(project, "hello");
    assert.deepEqual(fontFaceProblems(readFileSync(path.join(root, "episodes", "hello", "index.html"), "utf8"), ep.fonts, ep.config.theme), []);
    r = runCli(["validate", "--project", root]);
    assert.equal(r.status, 0, outputOf(r));
    // A second time into a directory that is not empty fails.
    r = runCli(["new", "project", root]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /exists and is not empty/);
  });

  test("new episode adds an episode with its id and title", (t) => {
    const root = path.join(tempDir(t), "videos");
    assert.equal(runCli(["new", "project", root, "--title", "Our videos"]).status, 0);
    let r = runCli(["new", "episode", "second-steps", "--project", root]);
    assert.equal(r.status, 0, outputOf(r));
    assert.equal(r.stdout, `created ${path.join("episodes", "second-steps")}\n`);
    const dir = path.join(root, "episodes", "second-steps");
    for (const f of ["script.json", "index.html", "hyperframes.json"]) assert.ok(existsSync(path.join(dir, f)), f);
    const page = readFileSync(path.join(dir, "index.html"), "utf8");
    assert.doesNotMatch(page, PLACEHOLDER);
    assert.match(page, /id: "second-steps", title: "Second steps"/);
    assert.doesNotMatch(readFileSync(path.join(dir, "script.json"), "utf8"), PLACEHOLDER);
    r = runCli(["new", "episode", "Second Steps", "--project", root]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /must be lowercase letters, digits, dots, dashes and underscores/);
    r = runCli(["new", "episode", "second-steps", "--project", root]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /already exists/);
    assert.equal(runCli(["validate", "--project", root]).status, 0);
  });

  test("titles and directory names go into JSON, HTML and scripts, so they hold no quotes, backslashes, < > or control characters", (t) => {
    const tmp = tempDir(t);
    for (const title of ['The "Q" show', "Back\\slash", "line\nbreak", "a </script> b"]) {
      const root = path.join(tmp, "titled");
      const r = runCli(["new", "project", root, "--title", title]);
      assert.equal(r.status, 2, `${title}: ${outputOf(r)}`);
      assert.ok(r.stderr.startsWith('avatars: --title must not contain " \\ < > or control characters\n'), r.stderr);
      assert.ok(!existsSync(root), "nothing created");
    }
    let r = runCli(["new", "project", path.join(tmp, 'q"dir')]);
    assert.equal(r.status, 1, outputOf(r));
    assert.match(r.stderr, /becomes its id and must not contain/);
    // & is text in HTML and harmless in JSON and scripts.
    const root = path.join(tmp, "qa");
    r = runCli(["new", "project", root, "--title", "Q&A sessions"]);
    assert.equal(r.status, 0, outputOf(r));
    r = runCli(["new", "episode", "two", "--title", 'Say "hi"', "--project", root]);
    assert.equal(r.status, 2, outputOf(r));
    assert.ok(!existsSync(path.join(root, "episodes", "two")));
    assert.equal(runCli(["validate", "--project", root]).status, 0);
  });
});

describe("refusals before a browser starts", () => {
  test("render and publish refuse fixture narration, which has no audio", (t) => {
    const root = path.join(tempDir(t), "videos");
    assert.equal(runCli(["new", "project", root]).status, 0);
    let r = runCli(["render", "hello", "--draft", "--project", root]);
    assert.equal(r.status, 1, outputOf(r));
    assert.equal(r.stderr, "avatars: hello: no narration, run: avatars voice hello\n");
    r = runCli(["fixture-voice", "hello", "--project", root]);
    assert.equal(r.status, 0, outputOf(r));
    for (const args of [["render", "hello", "--draft"], ["publish", "hello"]]) {
      r = runCli([...args, "--project", root]);
      assert.equal(r.status, 1, `${args.join(" ")}: ${outputOf(r)}`);
      assert.equal(r.stderr, "avatars: hello: fixture narration has no audio, run: avatars voice hello\n", args.join(" "));
    }
    assert.ok(!existsSync(path.join(root, "renders")), "no render started");
  });

  test("gallery refuses an output directory that holds files it did not write", (t) => {
    const tmp = tempDir(t);
    const root = copyProject(DEMO, path.join(tmp, "demo"));
    const r = runCli(["gallery", "--out", root], { cwd: tmp });
    assert.equal(r.status, 1, outputOf(r));
    assert.match(r.stderr, /^avatars: .*episodes holds files avatars gallery did not write \(episodes\/[^)]+\); choose an empty or gallery output directory\n$/);
    for (const f of ["episodes/tour/index.html", "episodes/wardrobe/script.json", "avatars.json"]) assert.ok(existsSync(path.join(root, f)), `${f} is kept`);
  });
});

describe("gallery housekeeping", () => {
  const touch = (root, rel) => {
    mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    writeFileSync(path.join(root, rel), "x");
  };

  test("an earlier run's sheets, stills and videos are cleared; anything else is refused and kept", (t) => {
    const root = tempDir(t);
    const own = ["avatars/sindy-hoodie-expr.png", "live/avatars.js", "live/sindy.webm", "episodes/midnight/tour/scene-1-intro.jpg", "episodes/midnight/tour/contact-sheet-1.jpg", "episodes/midnight/tour/tour.webm", "episodes/midnight/tour/tour.jpg", "episodes/midnight/tour/tour.vtt"];
    for (const f of own) touch(root, f);
    clearOutput(root);
    assert.deepEqual(readdirSync(root), []);
    for (const f of [...own, "episodes/midnight/tour/notes.txt"]) touch(root, f);
    assert.throws(() => clearOutput(root), /episodes holds files avatars gallery did not write \(episodes\/midnight\/tour\/notes\.txt\)/);
    for (const f of own) assert.ok(existsSync(path.join(root, f)), `${f} is kept`);
  });

  test("the gallery refuses videos in a theme that does not exist, before it writes", async (t) => {
    const out = path.join(tempDir(t), "gallery");
    await assert.rejects(galleryMedia(null, out, { videos: true, videoThemes: ["midnight", "noon"] }), /^Error: no theme noon for the videos; there are .*midnight/);
    assert.ok(!existsSync(out));
  });

  test("the store loses the gallery entries a run did not use, and nothing else", (t) => {
    const store = tempDir(t);
    for (const name of ["gallery-midnight-tour-0123456789abcdef", "gallery-midnight-tour-fedcba9876543210", "gallery-daylight-tour-0123456789abcdef.tmp", "tour-0123456789abcdef"]) {
      mkdirSync(path.join(store, name));
    }
    pruneStore(store, new Set(["gallery-midnight-tour-fedcba9876543210"]));
    assert.deepEqual(readdirSync(store).sort(), ["gallery-midnight-tour-fedcba9876543210", "tour-0123456789abcdef"]);
  });
});

describe("capture", () => {
  test("marks outside the viewport are named, a pixel over the edge is not", () => {
    const marks = { in: [0, 0, 1600, 900], border: [-1, 0, 1602, 40], low: [240, 1200, 300, 60], cut: [240, 880, 300, 60] };
    assert.deepEqual(markProblems("first", marks, [1600, 900]), [
      'the mark "low" of "first" (240, 1200, 300, 60) is outside the 1600x900 viewport; scroll to it first, or make the viewport larger',
      'the mark "cut" of "first" (240, 880, 300, 60) is partly outside the 1600x900 viewport; scroll to it first, or make the viewport larger',
    ]);
  });
});

describe("publish", () => {
  test("the poster is a time or an image of episode.json, else the frame at 2.6 s", (t) => {
    const dir = tempDir(t);
    const poster = (v) => writeFileSync(path.join(dir, "episode.json"), JSON.stringify({ poster: v }));
    assert.deepEqual(posterOf(dir, 60), { at: 2.6 });
    assert.deepEqual(posterOf(dir, 2), { at: 1.5 });
    poster(0);
    assert.deepEqual(posterOf(dir, 60), { at: 0 });
    poster(26.2);
    assert.deepEqual(posterOf(dir, 60), { at: 26.2 });
    assert.throws(() => posterOf(dir, 20), /the poster is at 26\.2 s, but the episode ends at 20 s/);
    poster("poster.png");
    assert.throws(() => posterOf(dir, 60), /the poster poster\.png does not exist/);
    writeFileSync(path.join(dir, "poster.png"), "");
    assert.deepEqual(posterOf(dir, 60), { image: path.join(dir, "poster.png") });
  });

  test("WebVTT cue text escapes &, < and >, so text such as <Enter> or --> stays text", () => {
    const vtt = webVtt([
      { start: 0, end: 1.5, text: "Press <Enter> & x --> y" },
      { start: 1.5, end: 3, text: "Q&amp;A" },
    ]);
    assert.equal(vtt, "WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.500\nPress &lt;Enter&gt; &amp; x --&gt; y\n\n2\n00:00:01.500 --> 00:00:03.000\nQ&amp;amp;A\n");
  });
});
