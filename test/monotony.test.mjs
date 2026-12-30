// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The monotony check (cli/lib/monotony.mjs) on made-up episodes: a layout
// that runs too long, a layout that fills most of the episode, and a picture
// in which nothing changes.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { STEP, monotony } from "../cli/lib/monotony.mjs";

const clock = (t) => `${t}s`;
// An episode from [layout, seconds] pairs.
const episode = (...parts) => {
  let t = 0;
  const layouts = parts.map(([name, d]) => {
    const l = { name, start: t };
    t += d;
    return l;
  });
  return { duration: t, layouts };
};
const warnings = (ep, samples) => monotony(ep, samples, clock);

describe("monotony", () => {
  test("a varied episode has no warnings", () => {
    assert.deepEqual(warnings(episode(["intro", 5], ["canvas", 20], ["canvas:all", 20], ["terminal", 25], ["outro", 8])), []);
  });

  test("scenes of one layout in a row count as one run", () => {
    const [w, ...rest] = warnings(episode(["intro", 5], ["terminal", 16], ["terminal", 16], ["slide", 20], ["terminal", 5], ["outro", 20]));
    assert.match(w, /^monotony: 32 s of "terminal" without another layout from 5s;/);
    assert.deepEqual(rest, []);
  });

  test("one layout fills most of an episode, unless the episode is short", () => {
    const parts = (d) => [["terminal", d], ["slide", 5], ["terminal", d], ["outro", 5]];
    assert.deepEqual(warnings(episode(...parts(20))), [], "50 s");
    const [w, ...rest] = warnings(episode(...parts(28)));
    assert.match(w, /^monotony: 85 % of the episode is "terminal";/);
    assert.deepEqual(rest, []);
  });

  test("a picture that does not change for more than ten seconds", () => {
    const ep = episode(["slide", 25], ["outro", 25]);
    const samples = Array.from({ length: 50 / STEP }, () => true);
    // Changes at 5 s and at 15 s: ten seconds are fine.
    for (let i = 5 / STEP + 1; i < 15 / STEP; i++) samples[i] = false;
    assert.deepEqual(warnings(ep, samples), []);
    samples[15 / STEP] = false;
    assert.match(warnings(ep, samples)[0], /^monotony: nothing changes beside the presenter for 11 s from 5s;/);
    // A silence that the scene means does not count.
    assert.deepEqual(warnings({ ...ep, pauses: [{ start: 12, end: 15 }] }, samples), []);
    // Also up to the end of the episode.
    samples.fill(true).fill(false, 30 / STEP + 1);
    assert.match(warnings(ep, samples)[0], /for 20 s from 30s;/);
  });
});
