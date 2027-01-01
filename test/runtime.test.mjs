// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Runtime scripts in a Node vm, without a browser: the performer warns once
// per unknown mood and shows it as neutral (DESIGN.md "Performer and pose"),
// and the terminal scene highlights its marks in the raw text, one span per
// match, so marks never nest or match inside markup or entities.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import vm from "node:vm";
import { REPO } from "./helpers.mjs";

// A context with the runtime files loaded in bundle order, the tokens the
// terminal reads, and console.warn recorded.
function runtime() {
  const warnings = [];
  const ctx = vm.createContext({ console: { log() {}, warn: (m) => warnings.push(String(m)) } });
  ctx.globalThis = ctx;
  ctx.Avatars = { data: { tokens: { "terminal.cps": 32, "terminal.blink": 2, "terminal.ff-hold": 1.8 } }, scenes: { register() {} } };
  for (const f of ["core/determinism.js", "core/tokens.js", "core/planner.js", "core/captions.js", "core/labels.js", "core/performer.js", "scenes/terminal/terminal.js"]) {
    vm.runInContext(readFileSync(path.join(REPO, f), "utf8"), ctx, { filename: f });
  }
  return { A: ctx.Avatars, S: ctx.Scenes, warnings };
}

describe("captions", () => {
  const split = (text, opts) => {
    const words = text.split(" ").map((w, i) => ({ text: w, start: i, end: i + 0.9 }));
    return Array.from(runtime().S.phrasesOf([{ line: { words }, start: 0 }], opts), (p) => p.words.map((w) => w.text).join(" "));
  };
  test("no word stands alone where another split is possible", () => {
    assert.deepEqual(split("Git stash puts your changes on a shelf, so the folder is clean."), ["Git stash puts your", "changes on a shelf,", "so the folder is clean."]);
    assert.deepEqual(split("First, open the page."), ["First, open the page."]);
    assert.deepEqual(split("Open the page, please."), ["Open the page, please."]);
    assert.deepEqual(split("Done. Next one."), ["Done.", "Next one."]);
    assert.deepEqual(split("Use e.g. Git at 3 p.m. on Monday."), ["Use e.g. Git at", "3 p.m. on Monday."]);
    assert.deepEqual(split("Ask Mr. Smith. It ends at 3 p.m. Then go."), ["Ask Mr. Smith.", "It ends at 3 p.m.", "Then go."]);
  });
  test("a cut does not part an article or \"that\" from what follows", () => {
    assert.deepEqual(split("So you can ping a node by its full name."), ["So you can ping", "a node by its full name."]);
    assert.deepEqual(split("and it writes the whole configuration for you."), ["and it writes", "the whole configuration for you."]);
    assert.deepEqual(split("The queue shows the user and the account."), ["The queue shows", "the user and the account."]);
    // Seven words on each side leave no room to move, so there are three parts.
    const long = split("one two three four five six the eight nine ten eleven twelve thirteen fourteen");
    assert.equal(long.length, 3);
    for (const p of long) assert.doesNotMatch(p, / the$/);
    // Only articles: every word stays, in parts that fit.
    assert.deepEqual(split(Array(9).fill("the").join(" ")).map((p) => p.split(" ").length), [5, 4]);
  });
  test("a phrase has at most maxWords words, whatever the length", () => {
    for (let n = 1; n < 40; n++) for (const maxWords of [4, 7]) {
      const parts = split(Array(n).fill("w").join(" "), { maxWords }).map((p) => p.split(" ").length);
      assert.equal(parts.reduce((a, b) => a + b), n);
      assert.ok(Math.max(...parts) <= maxWords && Math.max(...parts) - Math.min(...parts) <= 1, `${n}: ${parts}`);
    }
  });
});

describe("labels of edges", () => {
  // A straight edge, as an SVG path measures it.
  const line = (x0, y0, x1, y1) => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    return { getTotalLength: () => L, getPointAtLength: (l) => ({ x: x0 + ((x1 - x0) * l) / L, y: y0 + ((y1 - y0) * l) / L }) };
  };
  const box = (x, y) => ({ x, y, w: 200, h: 100 });
  const place = (a, b, path, w, more = []) => {
    const { S } = runtime();
    return S.placeLabel({ path, size: { w, h: 40 }, a, b, nodes: [a, b, ...more], labels: [], page: null });
  };
  const apart = (p, n) => Math.abs(p.box.x - n.x) >= (p.box.w + n.w) / 2 || Math.abs(p.box.y - n.y) >= (p.box.h + n.h) / 2;
  test("on a line that stays visible, above one that it would hide, beside one between rows", () => {
    const row = (gap) => [box(0, 0), box(200 + gap, 0), line(100, 0, 100 + gap, 0)];
    assert.equal(place(...row(300), 120).side, "on");
    for (const gap of [40, 80, 150]) {
      const [a, b, path] = row(gap);
      const p = place(a, b, path, 160);
      assert.deepEqual([p.side, p.free, apart(p, a), apart(p, b)], ["above", true, true, true], `gap ${gap}`);
    }
    const p = place(box(0, 0), box(0, 160), line(0, 50, 0, 110), 80);
    assert.deepEqual([p.side, p.free], ["right", true]);
  });
  test("the labels of a hub stand at their own lines, clear of the others", () => {
    const { S } = runtime();
    const hub = box(0, 0);
    const ends = [-260, 0, 260].map((x) => box(x, 170));
    const paths = ends.map((e) => line(e.x / 4, 54, (e.x * 3) / 4, 116));
    const labels = [];
    ends.forEach((b, i) => {
      const others = paths.filter((_, k) => k !== i);
      const p = S.placeLabel({ path: paths[i], size: { w: 90, h: 36 }, a: hub, b, nodes: [hub, ...ends], labels, others, page: null });
      const { box: at } = p;
      labels.push(at);
      const gap = Math.min(...Array.from({ length: 21 }, (_, k) => paths[i].getPointAtLength((paths[i].getTotalLength() * k) / 20)).map((q) => Math.max(Math.abs(q.x - at.x) - at.w / 2, Math.abs(q.y - at.y) - at.h / 2)));
      assert.ok(p.free && gap < 30, `label ${i} is ${gap} px from its line`);
    });
  });
  test("says when there is no free place", () => {
    const [a, b] = [box(0, 0), box(240, 0)];
    assert.equal(place(a, b, line(100, 0, 140, 0), 160, [{ x: 120, y: -110, w: 600, h: 100 }, { x: 120, y: 110, w: 600, h: 100 }]).free, false);
  });
});

describe("performer", () => {
  test("an unknown mood shows as neutral and warns once per name", () => {
    const { A, warnings } = runtime();
    const p = A.performer.create({
      expressions: [{ t: 0, name: "neutral" }, { t: 1, name: "hapy" }, { t: 2, name: "hapy" }, { t: 3, name: "happy" }, { t: 4, name: "toString" }],
    });
    assert.deepEqual(warnings, ['mood "hapy" is unknown and shows as neutral', 'mood "toString" is unknown and shows as neutral']);
    // Rounded: a blend from neutral to neutral leaves float noise.
    const expr = (t) => Object.fromEntries(Object.entries(p.exprAt(t)).map(([k, v]) => [k, Math.round(v * 1e9) / 1e9]));
    assert.deepEqual(expr(2.5), expr(0.5), "hapy looks like neutral");
    assert.deepEqual(expr(4.5), expr(0.5), "an inherited object key is no mood");
  });

  test("the library's moods and the cast's own moods do not warn", () => {
    const { A, warnings } = runtime();
    const names = [...Object.keys(A.performer.MOODS), "proud"];
    A.performer.create({ expressions: names.map((name, i) => ({ t: i, name })), moods: { proud: { eye: 0.3 } } });
    assert.deepEqual(warnings, []);
  });

  test("no blink overlaps a wink, and the other blinks stay", () => {
    const { create } = runtime().A.performer;
    const at = (expressions) => {
      const p = create({ expressions, seed: 11, maxDuration: 60 });
      return Array.from({ length: 6000 }, (_, i) => p.poseAt(i / 100).blink);
    };
    const plain = at([{ t: 0, name: "happy" }]);
    const wink = at([{ t: 0, name: "happy" }, { t: 20, name: "wink" }, { t: 40, name: "happy" }]);
    assert.ok(plain.slice(2050, 4000).some((b) => b > 0.9), "blinks without the wink");
    assert.ok(wink.slice(2000, 4030).every((b) => b === 0));
    assert.deepEqual(wink.slice(0, 1950), plain.slice(0, 1950));
    assert.deepEqual(wink.slice(4060), plain.slice(4060));
  });

  test("one gesture at a time: a gesture ends where the next one starts", () => {
    const { A } = runtime();
    const p = A.performer.create({ gestures: [{ t: 1, name: "wave", dur: 3 }, { t: 2, name: "count", count: 3 }] });
    const at = (t) => p.poseAt(t).gestures.map((g) => [g.name, g.dur, g.count]);
    assert.deepEqual(JSON.parse(JSON.stringify([at(0.9), at(1.9), at(2), at(3.9)])), [[], [["wave", 1, null]], [["count", 1.8, 3]], []]);
  });

  test("aimed gestures in close succession join and move between their targets", () => {
    const { A } = runtime();
    const point = (t, x, side = "left") => ({ t, name: "point", dur: 1, side, aim: () => [x, 0] });
    const p = A.performer.create({ gestures: [point(1, -100), point(2.3, -300), point(6, -100), point(7.1, 900, "right")] });
    const at = (t) => p.poseAt(t).gestures[0];
    assert.equal(at(2.2).held, true, "the arm stays up in the gap");
    assert.deepEqual([...at(2.3).aim], [-100, 0], "it starts at the first target");
    assert.deepEqual([...at(3.2).aim], [-300, 0]);
    assert.equal(at(3.2).held, undefined);
    assert.equal(at(6.5).held, undefined, "the other arm does not join");
  });
});

describe("terminal marks", () => {
  // The HTML of the first line of a terminal with these steps at time t.
  const firstLine = (steps, t = 2) => {
    const { S } = runtime();
    const body = { innerHTML: "" };
    S.terminal({ querySelector: (s) => (s === ".term-body" ? body : null) }, steps, {})(t);
    return body.innerHTML.split("</div>")[0] + "</div>";
  };
  const out = (text, ...marks) => firstLine([{ at: 0, out: text }, ...marks.map((mark) => ({ at: 1, mark }))]);
  const line = (html) => `<div class="term-line term-out">${html}</div>`;
  const hl = (html) => `<span class="term-hl">${html}</span>`;

  test("one mark highlights every match and escapes the text", () => {
    assert.equal(out("x <y> & y y", "y"), line(`x &lt;${hl("y")}&gt; &amp; ${hl("y")} ${hl("y")}`));
    assert.equal(out("x <y> z", "<y>"), line(`x ${hl("&lt;y&gt;")} z`));
    assert.equal(out("a.b (c) [d] a+b", "(c)", "a+b"), line(`a.b ${hl("(c)")} [d] ${hl("a+b")}`), "marks are text, not patterns");
    assert.equal(firstLine([{ at: 0, out: "x y" }, { at: 1, mark: "y" }], 0.5), line("x y"), "not before the mark's time");
  });

  test("several marks give one span per match, never one inside another", () => {
    assert.equal(out("status: active class A", "active", "class"), line(`status: ${hl("active")} ${hl("class")} A`));
    assert.equal(out("storageclass standard", "standard", "class"), line(`storage${hl("class")} ${hl("standard")}`));
    assert.equal(out("a b", "a", "a"), line(`${hl("a")} b`), "a repeated mark");
    assert.equal(out("abc", "b", "abc"), line(hl("abc")), "the longer mark first");
  });

  test("a mark never matches inside an entity", () => {
    assert.equal(out("a & b", "amp"), line("a &amp; b"));
    assert.equal(out("x < y", "lt"), line("x &lt; y"));
  });
});
