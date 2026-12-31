// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Publish an episode for a docs site: a web-sized WebM (AV1 video and Opus
// audio, free codecs that browsers decode without extra packages) without
// burned-in captions, a poster, WebVTT captions, and a JSON manifest with the
// presenter and the chapters (DESIGN.md, "CLI").
//
//   <static>/<id>.webm, <id>.jpg, <id>.vtt     <data>/<id>.json
//
// The composition must end with Episode.create(...)...done(), which
// publishes window.__episode (id, title, duration, chapters, caption cues).
// This file is part of the render hash (hash.mjs): changing it re-renders
// every episode in CI.
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { launch, openEpisode } from "./browser.mjs";
import { isFile, readJson } from "./project.mjs";
import { ffmpeg, hyperframes } from "./run.mjs";

const POSTER_AT = 2.6; // seconds: past the intro's logo animation
// SVT-AV1 preset 10 at CRF 40, tuned for visual quality: about 3 MB per
// minute, smaller and closer to the master than H.264 at CRF 28, and about
// real time on 4 vCPUs.
const PRESET = 10;
const CRF = 40;
// The published files, and the type a player's <source> gives the video.
export const MEDIA = ["webm", "jpg", "vtt"];
export const VIDEO_TYPE = 'video/webm; codecs="av01.0.08M.08, opus"';

// Episode metadata, read from the composition outside the render runtime,
// and the presenter: the page's own, else the host of Avatars.data.cast.
export async function readEpisode(dir) {
  const browser = await launch();
  try {
    const { page, log } = await openEpisode(browser, dir);
    const got = await page.evaluate(() => {
      const A = window.Avatars;
      const host = A && A.data && A.data.cast && A.data.cast.host;
      return { ep: window.__episode || null, host: host ? { name: host.name || "", disclosure: host.disclosure || "" } : null };
    });
    if (!got.ep) throw new Error(`no window.__episode in ${path.join(dir, "index.html")}${log.errors.length ? `: ${log.errors.join("; ")}` : ""}`);
    const p = got.ep.presenter;
    const presenter = p ? { name: p.name || "", disclosure: p.disclosure || "" } : got.host;
    return { ep: got.ep, presenter };
  } finally {
    await browser.close();
  }
}

const stamp = (t) => {
  const ms = Math.round(t * 1000);
  const h = String(Math.floor(ms / 3600000)).padStart(2, "0");
  const m = String(Math.floor(ms / 60000) % 60).padStart(2, "0");
  const s = String(Math.floor(ms / 1000) % 60).padStart(2, "0");
  return `${h}:${m}:${s}.${String(ms % 1000).padStart(3, "0")}`;
};

// Cue text is markup in WebVTT: "<" opens a tag, "&" an escape, and a line
// with "-->" is a timing line, so all three are escaped.
const cueText = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function webVtt(cues) {
  const vtt = ["WEBVTT", ""];
  cues.forEach((c, i) => vtt.push(String(i + 1), `${stamp(c.start)} --> ${stamp(c.end)}`, cueText(c.text), ""));
  return vtt.join("\n");
}

export const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export function manifestOf(ep, bytes, presenter) {
  const manifest = { title: ep.title, duration: ep.duration, length: clock(ep.duration), bytes };
  if (presenter) manifest.presenter = presenter;
  manifest.chapters = ep.chapters.map((c) => ({ title: c.title, start: c.start, time: clock(c.start) }));
  return manifest;
}

// The poster of the episode in `dir`: { image } or { at }, from "poster" in
// episode.json, else the frame at POSTER_AT, earlier in shorter episodes.
export function posterOf(dir, duration) {
  const file = path.join(dir, "episode.json");
  const poster = existsSync(file) ? readJson(file).poster : undefined;
  if (typeof poster === "string") {
    const image = path.resolve(dir, poster);
    if (!isFile(image)) throw new Error(`episode.json: the poster ${poster} does not exist in ${dir}`);
    return { image };
  }
  if (poster == null) return { at: Math.min(POSTER_AT, Math.max(0, duration - 0.5)) };
  if (poster >= duration) throw new Error(`episode.json: the poster is at ${poster} s, but the episode ends at ${duration} s`);
  // The last frame starts before the end.
  return { at: Math.min(poster, Math.max(0, duration - 0.1)) };
}

// Publish the episode in `dir` as `id` into out = { static, data }.
// opts: { master } an existing master render to encode instead of rendering one.
export async function publishEpisode(dir, id, out, opts = {}) {
  const { ep, presenter } = await readEpisode(dir);
  if (ep.id && ep.id !== id) console.warn(`warning: ${id}: window.__episode.id is "${ep.id}"; publishing as "${id}"`);
  const poster = posterOf(dir, ep.duration); // before the render, which takes minutes

  // Master render without burned-in captions (the player shows the WebVTT track).
  let master = opts.master;
  let tmp = null;
  if (!master) {
    tmp = mkdtempSync(path.join(tmpdir(), "avatars-"));
    master = path.join(tmp, "master.mp4");
    hyperframes(["render", "-q", "standard", "--variables", JSON.stringify({ captions: false }), "-o", master], dir);
  }
  try {
    mkdirSync(out.static, { recursive: true });
    mkdirSync(out.data, { recursive: true });
    const file = (ext) => path.join(out.static, `${id}.${ext}`);
    // The cues (the seek index) go to the front, so a player seeks before the
    // whole file has loaded.
    // FFmpeg adds the channels of a stereo master up when it mixes them down in
    // floating point, 3 dB louder and past full scale; rematrix_maxval=1 makes
    // it take their mean, which plays as loud as the master.
    ffmpeg(["-i", master, "-c:v", "libsvtav1", "-preset", String(PRESET), "-crf", String(CRF), "-svtav1-params", "tune=0", "-pix_fmt", "yuv420p",
      "-af", "aresample=ochl=mono:rematrix_maxval=1", "-c:a", "libopus", "-b:a", "64k", "-cues_to_front", "1", file("webm")]);
    ffmpeg([...(poster.image ? ["-i", poster.image] : ["-ss", String(poster.at), "-i", master]), "-frames:v", "1", "-vf", "scale='if(gt(iw,ih),1280,-2)':'if(gt(iw,ih),-2,1280)'", "-q:v", "3", file("jpg")]);
    writeFileSync(file("vtt"), webVtt(ep.cues));
    const manifest = manifestOf(ep, statSync(file("webm")).size, presenter);
    writeFileSync(path.join(out.data, `${id}.json`), JSON.stringify(manifest, null, 2) + "\n");
    console.log(`published ${id}: ${clock(ep.duration)}, ${(manifest.bytes / 1048576).toFixed(1)} MB, ${ep.cues.length} cues, ${ep.chapters.length} chapters`);
    return manifest;
  } finally {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }
}
