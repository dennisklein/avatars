// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Read an asciicast v3 file (https://docs.asciinema.org/manual/asciicast/v3/)
// into what the terminal scene plays: the output before the first command,
// then each command with its output, timed from the command.
//
// `avatars record` tags its files "avatars:line-input": each "i" event is one
// whole command line that the scene types, and the output has no echo of it.
// Any other recording has its input echoed in the output already, so its "i"
// events are ignored and its "m" markers separate the commands.
import { readFileSync } from "node:fs";

export const LINE_INPUT = "avatars:line-input";
const round = (v) => Math.round(v * 1000) / 1000;

export function parseCast(text, what) {
  const lines = text.split("\n").filter((l) => l.trim() && !l.startsWith("#"));
  if (!lines.length) throw new Error(`${what}: empty recording`);
  const parse = (l, n) => {
    try {
      return JSON.parse(l);
    } catch {
      throw new Error(`${what}: line ${n} is not JSON`);
    }
  };
  const header = parse(lines[0], 1);
  if (header.version !== 3) throw new Error(`${what}: not an asciicast v3 file (version ${header.version})`);
  const { cols, rows } = header.term || {};
  if (!(cols > 0 && rows > 0)) throw new Error(`${what}: the header has no term.cols and term.rows`);
  const typed = (header.tags || []).includes(LINE_INPUT);

  const intro = [];
  const commands = [];
  let now = 0;
  let start = 0;
  let out = intro;
  lines.slice(1).forEach((l, i) => {
    const ev = parse(l, i + 2);
    const [dt, code, data] = Array.isArray(ev) ? ev : [];
    if (typeof dt !== "number" || typeof code !== "string") throw new Error(`${what}: line ${i + 2} is not an event`);
    now += dt;
    if (code === (typed ? "i" : "m")) {
      const command = { cmd: typed ? String(data) : null, label: typed ? undefined : String(data), events: [] };
      commands.push(command);
      out = command.events;
      start = now;
    } else if (code === "o") {
      out.push([round(now - start), String(data)]);
    }
  });
  // A recording without commands (no markers) is one.
  if (!commands.length) commands.push({ cmd: null, events: intro.splice(0) });
  const before = intro.map((e) => e[1]).join("");
  // `avatars record` starts with the prompt and nothing else, so this is its height.
  const prompt = typed ? before.replace(/\x1b\[[0-9;?]*[@-~]|\r/g, "") : "";
  return { cols, rows, title: header.title || "", intro: before, prompt, promptLines: prompt.split("\n").length, commands };
}

export const readCast = (file) => parseCast(readFileSync(file, "utf8"), file);
