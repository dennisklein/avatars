// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Monotony: what makes viewers stop watching although every frame is right.
// Three things, each reported as a warning by `avatars check`: one layout
// that stays too long, one layout that fills most of the episode, and a
// picture in which nothing moves but a small presenter.

// Longest time in one layout (s). A camera move of a canvas is a new layout.
const LAYOUT_RUN = 30;
// Largest part of an episode in one layout, for episodes of at least a minute.
const LAYOUT_SHARE = 0.5;
const SHARE_FROM = 60;
// Longest time without a change beside a small presenter (s).
const STILL = 10;
// Seconds between two looks at the picture.
export const STEP = 0.5;

// In the page: seek through the episode and list, for each look, whether the
// picture differs from the one before. The picture is the markup of the
// visible scenes and the presenter's frame, so it covers every scene, the
// page's own ones too. Decoration that never rests (a blinking cursor, the
// drifting grid), captions and the presenter's acting do not count. While the
// presenter fills most of the page's height, the presenter is the picture,
// and it always moves.
export function samplePicture(step) {
  const tl = window.__timelines.main;
  const duration = window.__episode.duration;
  const height = document.documentElement.clientHeight;
  const out = [];
  let last = null;
  tl.pause();
  for (let i = 0; i * step < duration; i++) {
    tl.totalTime(i * step);
    const frame = document.querySelector('.presenter-frame[data-role="host"]');
    const box = frame && frame.getBoundingClientRect();
    const large = !!box && box.height > 0.6 * height && box.top < height;
    const scenes = [...document.querySelectorAll(".scene")].filter((s) => getComputedStyle(s).visibility !== "hidden");
    const picture = [frame ? frame.getAttribute("style") : "", ...scenes.map((s) => s.outerHTML)]
      .join("\n")
      .replace(/<span class="term-cursor"><\/span>/g, "")
      .replace(/<div class="bg-grid"[^>]*>/g, "");
    out.push(large || picture !== last);
    last = picture;
  }
  return out;
}

// Warnings for an episode (window.__episode) and its samples, one per STEP
// seconds (none leaves the picture out). clock formats a time.
export function monotony(ep, samples, clock) {
  const out = [];
  const runs = [];
  const layouts = ep.layouts || [];
  layouts.forEach((l, i) => {
    const end = i + 1 < layouts.length ? layouts[i + 1].start : ep.duration;
    const prev = runs[runs.length - 1];
    if (prev && prev.name === l.name) prev.end = end;
    else runs.push({ name: l.name, start: l.start, end });
  });
  const total = new Map();
  for (const r of runs) {
    const d = r.end - r.start;
    total.set(r.name, (total.get(r.name) || 0) + d);
    if (d > LAYOUT_RUN) out.push(`monotony: ${d.toFixed(0)} s of "${r.name}" without another layout from ${clock(r.start)}; split it with another scene, or move the camera of a canvas`);
  }
  for (const [name, d] of ep.duration >= SHARE_FROM ? total : []) {
    if (d / ep.duration > LAYOUT_SHARE) out.push(`monotony: ${Math.round((100 * d) / ep.duration)} % of the episode is "${name}"; show some of it in another scene`);
  }
  let from = 0;
  for (let i = 1; i <= (samples || []).length; i++) {
    if (i < samples.length && !samples[i]) continue;
    // Less the silences a scene means: time to read or to think.
    const meant = (ep.pauses || []).reduce((sum, p) => sum + Math.max(0, Math.min(p.end, i * STEP) - Math.max(p.start, from * STEP)), 0);
    const d = (i - from) * STEP - meant;
    if (d > STILL) out.push(`monotony: nothing changes beside the presenter for ${d.toFixed(0)} s from ${clock(from * STEP)}; add a cue (at) to something the narration names, or shorten it`);
    from = i;
  }
  return out;
}
