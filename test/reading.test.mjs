// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The reading-time check (cli/lib/reading.mjs) on made-up text: a scene that
// ends too soon, text that comes and goes, typed commands and marked lines.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { LOOK, reading } from "../cli/lib/reading.mjs";

const clock = (t) => `${t}s`;
// n short words, unlike those of another name.
const words = (name, n) => Array.from({ length: n }, (_, i) => `${name}${"x".repeat(i % 8)}`).join(" ");
// Text on screen from one time to another; o: { block, line, marked, section }.
let block = 0;
const text = (t, from, to, o) => {
  const on = [];
  for (let i = from / LOOK; i < to / LOOK; i++) on.push(i);
  return Object.assign({ scene: 'slide "S"', section: 1, block: `own${block++}`, line: false, text: t, marked: false, on }, o);
};
const line = (t, from, to, o) => text(t, from, to, Object.assign({ block: "term", line: true }, o));
const warnings = (units, cmds = []) => reading({ terminal: cmds.map((cmd) => ({ cmd, at: 0 })) }, units, clock);

describe("reading time", () => {
  test("a scene with time for its text has no warning, one that ends too soon has one", () => {
    // 25 words: 7 s.
    assert.deepEqual(warnings([text(words("a", 25), 2, 9)]), []);
    const [w, ...rest] = warnings([text(words("a", 10), 2, 6), text(words("b", 15), 2, 6)]);
    assert.match(w, /^slide "S" at 2s: the text needs 7\.0 s to read, but there is time for 4\.0 s \(unread from "b bx /);
    assert.deepEqual(rest, []);
  });

  test("text that appears late leaves only the time after it", () => {
    const units = (at) => [text(words("a", 5), 0, 10), text(words("b", 20), at, 10)];
    assert.deepEqual(warnings(units(4)), []);
    assert.match(warnings(units(7))[0], /needs 7\.0 s to read, but there is time for 4\.4 s/);
  });

  test("a little unread text is within the precision of the rates", () => {
    assert.deepEqual(warnings([text(words("a", 25), 0, 6)]), [], "1 s of 7 s");
    assert.deepEqual(warnings([text(words("a", 100), 0, 26)]), [], "2 s of 28 s");
    assert.equal(warnings([text(words("a", 100), 0, 24)]).length, 1, "4 s of 28 s");
  });

  test("text can be read in every span in which it is on screen", () => {
    const away = text(words("a", 25), 0, 4);
    away.on.push(...text("", 10, 14).on);
    assert.deepEqual(warnings([away]), []);
  });

  test("scenes of one name are read on their own", () => {
    const at = warnings([text(words("a", 25), 0, 3), text(words("a", 25), 3, 6, { section: 2 })]).map((w) => /at (\S+):/.exec(w)[1]);
    assert.deepEqual(at, ["0s", "3s"]);
  });

  test("a command counts by its characters, once, while it is typed", () => {
    const cmd = "tool --with-a-long-option=value/of/some/length input.file"; // 57 characters: 4.1 s
    const typed = [line("tool", 0, 1), line("tool --with-a-long", 1, 2)];
    assert.deepEqual(warnings([...typed, line(cmd, 2, 5)], [cmd]), []);
    assert.match(warnings([...typed, line(cmd, 2, 2.75)], [cmd])[0], /needs 4\.1 s to read, but there is time for 2\.8 s/);
    // A recorded prompt, and a command that goes on in the next line.
    const wrapped = [line("~/dir $ tool --with-a-long-option=value/of/", 0, 2), line("some/length input.file", 0, 2)];
    assert.match(warnings(wrapped, [cmd])[0], /needs 4\.\d s to read/);
  });

  test("a number that counts is one text, and a flash is none", () => {
    const counting = [1, 2, 3, 4, 5, 6, 7, 8].map((n, i) => text(`${n} of 8 ${words("done", 3)}`, i, i + 1, { block: "count" }));
    assert.deepEqual(warnings([...counting, text(words("a", 20), 0, 8)]), []);
    assert.deepEqual(warnings([text(words("a", 25), 0, 0.5)]), []);
  });

  test("beside marked lines the others of an output count a quarter, another output in full", () => {
    const output = (from, to, marked) => [0, 1, 2, 3].map((i) => line(words(`${"klmn"[i]}${from ? "p" : "q"}`, 10), from, to, { marked: marked && i === 2 }));
    assert.equal(warnings([line("one -a", 0, 4), ...output(0, 4, false)], ["one -a"]).length, 1);
    // 0.4 s for the command, 2.8 s for the marked line and 2.1 s for the three others.
    assert.deepEqual(warnings([line("one -a", 0, 4.5), ...output(0, 4.5, true)], ["one -a"]), []);
    assert.match(warnings([line("one -a", 0, 4), ...output(0, 4, true)], ["one -a"])[0], /needs 5\.3 s to read, but there is time for 4\.0 s/);
    assert.match(warnings([line("one -a", 0, 8), ...output(0, 4, false), line("two -b", 4, 8), ...output(4, 8, true)], ["one -a", "two -b"])[0], /needs 17\.0 s/);
  });

  test("a text that a scene shows in several places is read once, in any of them", () => {
    const label = words("a", 10); // 2.8 s
    assert.deepEqual(warnings([0, 1, 2, 3].map(() => text(label, 0, 3))), []);
    assert.deepEqual(warnings([text(label, 0, 1.5), text(label, 3, 4.5)]), []);
    assert.equal(warnings([0, 1, 2, 3].map((i) => text(words("klmn"[i], 10), 0, 3))).length, 1);
  });

  test("a line that its program erases within 3 s is not there to be read", () => {
    const steps = (o, dur = 2) => [0, 1, 2].flatMap((i) => [0, 1].map((n) => line(words("klmnop"[2 * i + n], 15), i * dur, (i + 1) * dur, o((i + 1) * dur))));
    const erased = (to) => ({ erased: to / LOOK - 1 });
    assert.deepEqual(warnings(steps(erased)), []);
    assert.equal(warnings(steps(() => ({}))).length, 1, "lines that scroll away");
    assert.equal(warnings(steps((to) => ({ ...erased(to), marked: true }))).length, 1, "marked lines");
    assert.equal(warnings(steps(erased, 3)).length, 1, "lines that stand for 3 s");
    // It came back after it was erased, and stayed.
    assert.equal(warnings([line(words("a", 25), 0, 3, { erased: 3 })]).length, 1);
  });

  // The seconds that a warning says a text needs.
  const need = (units, cmds) => Number(/needs ([\d.]+) s/.exec(warnings(units, cmds)[0])[1]);

  test("labels that differ only in a number count in full once, the others a quarter", () => {
    const labels = (at, o) => Array.from({ length: 8 }, (_, i) => at(`${words("t", 9)} ${i + 1}`, 0, 1, o));
    assert.equal(need(labels(text)), 7.7); // 2.8 s and 7 times 0.7 s
    assert.equal(need(labels(line)), 22.4, "lines of an output are no labels");
    assert.equal(need([..."klmnopqr"].map((c) => text(`${words(c, 9)} 1`, 0, 1))), 22.4, "other words");
  });

  test("a prompt without a command does not count", () => {
    const out = line(words("a", 25), 0, 1);
    assert.equal(need([out, line("[root@submitter data]#", 0, 1), line("me@host:~/a b$", 0, 1)]), 7);
    // A prompt without a user is known from the line of a command.
    assert.equal(need([line("in my dir > go on", 0, 1), out, line("in my dir >", 1, 2)], ["go on"]), 7.4);
    assert.equal(need([out, line("in my dir >", 0, 1)]), 7.8);
  });

  test("a long word of a file or an output takes longer, up to a limit", () => {
    const uses = "an-owner/an-action@v12"; // 0.28 s, and 12 characters more than 10
    const rest = words("a", 20); // 5.6 s, and the longest words
    assert.equal((need([line(`${rest} ${uses}`, 0, 1)]) - need([line(rest, 0, 1)])).toFixed(1), "1.1");
    assert.equal((need([text(`${rest} ${uses}`, 0, 1)]) - need([text(rest, 0, 1)])).toFixed(1), "0.3");
    assert.equal((need([line(`${rest} ${"f".repeat(64)}`, 0, 1)]) - need([line(rest, 0, 1)])).toFixed(1), "2.4");
  });
});
