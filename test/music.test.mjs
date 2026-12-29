// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The music bed: the same plan gives the same file in every style, and the
// music is lowered under the narration.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { duckingAt, synthesize, wav } from "../cli/lib/music.mjs";
import { musicSettings } from "../cli/lib/project.mjs";

describe("music bed", () => {
  const plan = { duration: 6, energy: [[0, 1], [3, 3]], accents: [[1, "key"], [2, "click"], [4, "done"], [5, "whoosh"]], speech: [[2, 4]] };
  const rms = (x, from, to) => Math.sqrt(x.subarray(from * 48000, to * 48000).reduce((s, v) => s + v * v, 0) / ((to - from) * 48000));

  for (const style of ["lofi", "bright", "ambient", "drive"]) {
    test(`${style}: the same plan gives the same file`, () => {
      const settings = musicSettings({ style });
      const a = wav(synthesize(plan, settings));
      assert.equal(a.length, 44 + 6 * 48000 * 4);
      assert.ok(a.equals(wav(synthesize(plan, settings))));
    });
  }

  test("is lowered under the narration", () => {
    assert.equal(duckingAt(plan.speech, 3), 1);
    assert.equal(duckingAt(plan.speech, 0.5), 0);
    const settings = musicSettings({ accents: false, duck: 20 });
    const ducked = synthesize(plan, settings).left;
    const open = synthesize({ ...plan, speech: [] }, settings).left;
    assert.ok(rms(ducked, 2.5, 3.5) < rms(open, 2.5, 3.5) * 0.15);
  });

  test("settings have defaults and known styles", () => {
    assert.equal(musicSettings(null), null);
    assert.deepEqual(musicSettings(true), { style: "lofi", level: -24, duck: 8, accents: true });
    assert.throws(() => musicSettings({ style: "polka" }), /music.style/);
  });
});
