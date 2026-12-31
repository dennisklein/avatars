// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Recordings: reading asciicast files, the terminal emulator and its
// playback, and what `avatars record` writes.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import vm from "node:vm";
import { LINE_INPUT, parseCast } from "../cli/lib/asciicast.mjs";
import { REPO, pythonAvailable, tempDir } from "./helpers.mjs";

const cast = (events, tags = [LINE_INPUT]) => [JSON.stringify({ version: 3, term: { cols: 20, rows: 4 }, tags }), "# a comment", ...events.map((e) => JSON.stringify(e))].join("\n");

function vt() {
  const ctx = vm.createContext({});
  ctx.globalThis = ctx;
  vm.runInContext(readFileSync(path.join(REPO, "core/vt.js"), "utf8"), ctx, { filename: "core/vt.js" });
  return ctx.Avatars.vt;
}

describe("asciicast", () => {
  test("splits a line-input recording into commands timed from their input", () => {
    const r = parseCast(cast([[0, "o", "$ "], [1, "i", "ls"], [0.5, "o", "a\r\n"], [0.25, "o", "$ "], [2, "i", "pwd"], [0.1, "o", "/\r\n"]]), "x");
    assert.equal(r.intro, "$ ");
    assert.deepEqual(r.commands.map((c) => [c.cmd, c.events]), [
      ["ls", [[0.5, "a\r\n"], [0.75, "$ "]]],
      ["pwd", [[0.1, "/\r\n"]]],
    ]);
  });

  test("splits another recording at its markers and ignores its input", () => {
    const r = parseCast(cast([[0, "o", "$ "], [1, "m", "first"], [1, "i", "l"], [0.1, "o", "l"]], []), "x");
    assert.deepEqual(r.commands.map((c) => [c.cmd, c.events]), [[null, [[1.1, "l"]]]]);
  });

  test("names what is wrong with a file", () => {
    assert.throws(() => parseCast('{"version": 2}', "x"), /not an asciicast v3 file/);
    assert.throws(() => parseCast(`${cast([])}\nnope`, "x"), /is not JSON/);
  });
});

describe("terminal emulator", () => {
  test("colours, carriage returns, erase, wrap and scroll", () => {
    const { Screen } = vt();
    const s = new Screen(5, 2);
    s.write("\x1b[31mred\x1b[0m\r\n10%\r\x1b[K100%");
    assert.deepEqual([...s.text()], ["red", "100%"]);
    assert.match(s.html(false), /color:var\(--av-terminal-ansi-red\)">red</);
    s.write("\r\nabcdefg");
    assert.deepEqual([...s.text()], ["abcde", "fg"]);
  });

  test("a sequence split across chunks, and marks", () => {
    const { Screen } = vt();
    const s = new Screen(10, 1);
    s.write("\x1b[3");
    s.write("2mok <x>");
    assert.match(s.html(false, ["ok <"]), /<span class="term-hl">ok &lt;<\/span><span style="color:var\(--av-terminal-ansi-green\)">x&gt;<\/span>/);
  });

  test("schedules typing, then output, compressing what takes long", () => {
    const { schedule } = vt();
    const command = { cmd: "ab", events: [[60, "done"]] };
    const { feed, spans } = schedule([{ command, at: 1 }], { cps: 10, maxReal: 6 });
    assert.deepEqual(Array.from(feed).slice(0, 2).map((f) => f[1]), ["a", "b"]);
    assert.ok(spans[0].speed > 4, `speed ${spans[0].speed}`);
    assert.ok(spans[0].end - spans[0].typed < 14);
  });

  test("maxReal of a run is the longest time that its output takes", () => {
    const { schedule } = vt();
    const of = (real, run) => schedule([{ command: { cmd: "ab", events: [[real, "done\r\n$ "]] }, at: 0, ...run }], { cps: 10, maxReal: 6 }).spans[0];
    const took = (s) => Math.round((s.end - s.typed) * 100) / 100;
    assert.equal(took(of(36, { maxReal: 2 })), 2);
    assert.equal(took(of(1, { maxReal: 2 })), 1);
    assert.ok(took(of(36, {})) > 6, "the default grows with the length");
  });

  test("knows when the last output is there: not the prompt, and nothing after ^C", () => {
    const { schedule } = vt();
    const shown = (events) => {
      const [s] = schedule([{ command: { cmd: "x", events }, at: 0 }], { cps: 10, maxReal: 60 }).spans;
      return Math.round((s.shown - s.typed) * 100) / 100;
    };
    assert.equal(shown([[1, "out\r\n"], [5, "\x1b[1;36m$ \x1b[0m"]]), 1);
    assert.equal(shown([[1, "listening\r\n"], [5, "^C"], [5.1, "\r\n$ "]]), 1);
    assert.equal(shown([[2, "out\r\n$ "]]), 2);
    assert.equal(shown([]), 0);
    assert.equal(shown([[1, "\r50%"], [3, "\r100%"], [3.1, "\r\n$ "]]), 3, "a percentage is no prompt");
  });

  test("shows only the last screen of a command, after a wait of its own", () => {
    const { schedule, extent, Screen } = vt();
    // Six lines on a screen of four, erased one by one, then a short result.
    const tree = Array.from({ length: 3 }, (_, i) => `step ${i} is running\r\n`).join("");
    const command = { cmd: "ab", events: [[0, tree], [20, `\x1b[3A${"\x1b[2K\r\n".repeat(3)}\x1b[3Adone\r\n$ `]] };
    const rec = { cols: 30, rows: 4, intro: "$ ", commands: [command] };
    const of = (run) => schedule([{ command, at: 0, ...run }], { cps: 10, maxReal: 6, endWait: 1.5 });
    const plan = of({ end: true });
    const { typed, end, speed } = plan.spans[0];
    assert.deepEqual([end - typed, Math.round(speed)], [1.5, 13]);
    assert.equal(of({ end: true, maxReal: 3 }).spans[0].end - typed, 3);
    assert.ok(!plan.feed.some(([t, text]) => t > typed && t < end && text), "nothing appears before the end");
    assert.deepEqual([...extent(rec, plan)], [5, 3], "the size of the result, not of the steps");
    assert.deepEqual([...extent(rec, of({}))], [17, 4]);
    const s = new Screen(30, 4);
    s.write("$ ");
    for (const entry of plan.feed) s.feed(entry);
    assert.deepEqual([...s.text()], ["$ ab", "done", "$ ", ""], "the lines that it erased do not push the command away");
  });

  test("a clear keeps the prompt, and the old lines stay away", () => {
    const { Screen } = vt();
    const s = new Screen(20, 5);
    s.write("$ ls\r\na\r\nb\r\n$ ");
    s.feed([0, "", { clear: true }]);
    assert.deepEqual([...s.text()], ["$ ", "", "", "", ""]);
    s.write("up\r\n");
    s.feed([1, "1\r\n2\r\n\x1b[2A\x1b[Jdone\r\n$ ", { last: true }]);
    assert.deepEqual([...s.text()], ["$ up", "done", "$ ", "", ""]);
  });

  test("a clear takes output without a final newline that stands before the prompt", () => {
    const { Screen } = vt();
    const s = new Screen(30, 4);
    s.write("no newline~/x $ ");
    s.feed([0, "", { clear: 1, prompt: "~/x $ " }]);
    s.write("ls");
    assert.deepEqual([...s.text()].filter(Boolean), ["~/x $ ls"]);
  });

  test("a clear keeps every line of a prompt that has more than one", () => {
    const { Screen, schedule } = vt();
    const s = new Screen(20, 6);
    s.write("old\r\nme@host ~/x\r\n$ ");
    s.feed([0, "", { clear: 2 }]);
    assert.deepEqual([...s.text()].filter(Boolean), ["me@host ~/x", "$ "]);
    const run = { command: { cmd: "a", events: [] }, at: 0, clear: true, promptLines: 2 };
    assert.equal(schedule([run], { cps: 10, maxReal: 6 }).feed[0][2].clear, 2);
  });

  test("a clear keeps a prompt that wraps, and a redraw from the top is a clear", () => {
    const { Screen } = vt();
    const s = new Screen(6, 4);
    s.write("old\r\nuser:/x $ ");
    s.feed([0, "", { clear: true }]);
    assert.deepEqual([...s.text()], ["user:/", "x $ ", "", ""]);
    s.write("1\r\n2\r\n3\r\n4\r\n5\r\n");
    for (const n of ["a", "b"]) {
      s.write(`\x1b[H\x1b[J${n}\r\n`);
      assert.deepEqual([...s.text()], [n, "", "", ""]);
    }
  });

  test("a run that clears the screen does so before its own output", () => {
    const { schedule, Screen } = vt();
    const s = new Screen(20, 4);
    s.write("old\r\n$ ");
    for (const e of schedule([{ command: { cmd: null, events: [[0, "ls\r\nresult\r\n$ "]] }, at: 1, clear: true }], { cps: 10, maxReal: 6 }).feed) s.feed(e);
    assert.deepEqual([...s.text()], ["$ ls", "result", "$ ", ""]);
  });

  test("plays each command at the width of its own recording", () => {
    const { schedule, Screen } = vt();
    const run = (cols) => ({ command: { cmd: "x", events: [[0, "abcdef\r\n$ "]] }, at: 0, cols });
    const s = new Screen(20, 9);
    s.write("$ ");
    for (const entry of schedule([run(4), run(8)], { cps: 10, maxReal: 6 }).feed) s.feed(entry);
    assert.deepEqual([...s.text()].filter(Boolean), ["$ x", "abcd", "ef", "$ x", "abcdef", "$ "]);
  });

  test("measures the part of the screen that a schedule writes on", () => {
    const { schedule, extent } = vt();
    const commands = [{ cmd: "ab", events: [[0, "a longer line\r\nx\r\n$ "]] }, { cmd: "cd", events: [[0, "$ "]] }];
    const rec = { cols: 80, rows: 5, intro: "$ ", commands };
    const of = (...runs) => [...extent(rec, schedule(runs.map((i) => ({ command: commands[i], at: 0 })), { cps: 10, maxReal: 6 }))];
    assert.deepEqual(of(0), [13, 4]);
    assert.deepEqual(of(1), [5, 2]);
    assert.deepEqual(of(0, 0), [13, 5], "a screen that scrolls uses every row");
  });
});

test("avatars record writes what the commands printed", { skip: !pythonAvailable() || process.platform === "win32" }, (t) => {
  const dir = tempDir(t);
  const spec = path.join(dir, "s.json");
  writeFileSync(spec, JSON.stringify({ cols: 40, rows: 6, steps: [{ run: "echo hello" }, { hidden: "echo secret" }, { run: "printf 'bye\\n'" }] }));
  const out = path.join(dir, "s.cast");
  const r = spawnSync(process.env.AVATARS_PYTHON || "python3", [path.join(REPO, "cli/lib/record.py"), spec, out], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const got = parseCast(readFileSync(out, "utf8"), out);
  assert.deepEqual(got.commands.map((c) => c.cmd), ["echo hello", "printf 'bye\\n'"]);
  assert.match(got.commands[0].events.map((e) => e[1]).join(""), /^hello\r\n/);
  assert.doesNotMatch(readFileSync(out, "utf8"), /secret/);
});

test("avatars record keeps the title, and a prompt of two lines before every command", { skip: !pythonAvailable() || process.platform === "win32" }, (t) => {
  const dir = tempDir(t);
  const spec = path.join(dir, "s.json");
  writeFileSync(spec, JSON.stringify({ title: "~/x — bash", cols: 44, rows: 9, prompt: "alice@login ~/x\n$ ", steps: [{ run: "echo one" }, { hidden: "true" }, { run: "echo two" }] }));
  const out = path.join(dir, "s.cast");
  const r = spawnSync(process.env.AVATARS_PYTHON || "python3", [path.join(REPO, "cli/lib/record.py"), spec, out], { encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const got = parseCast(readFileSync(out, "utf8"), out);
  const prompt = /^\x1b\[1;36malice@login ~\/x\r?\n\$ \x1b\[0m$/;
  assert.match(got.intro, prompt);
  assert.match(got.commands[0].events.map((e) => e[1]).join("").replace(/^one\r\n/, ""), prompt);
  assert.deepEqual([got.title, got.promptLines], ["~/x — bash", 2]);
});
