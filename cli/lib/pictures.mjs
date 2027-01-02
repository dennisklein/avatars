// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Pictures of an episode that a render would leave empty: files that are
// missing, that the browser cannot read as an image, or that are outside the
// episode's directory. HyperFrames serves only that directory, and a symbolic
// link counts as the file it points to, so a page opened from the disk shows
// pictures that its video lacks.
import { existsSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileOf, launch, openEpisode } from "./browser.mjs";

const within = (dir, file) => {
  const rel = path.relative(dir, file);
  return rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
};

// In the page: the images of the document that do not load, each with the
// scene that shows it. Every address is loaded anew, because an image with
// loading="lazy" has not been loaded, and an SVG <image> does not tell.
async function unreadable() {
  const found = new Map();
  for (const e of document.querySelectorAll("img, svg image")) {
    const src = e instanceof HTMLImageElement ? e.currentSrc || e.src : e.href.baseVal && new URL(e.href.baseVal, document.baseURI).href;
    const scene = e.closest("[data-scene]");
    if (src && !found.has(src)) found.set(src, scene ? scene.dataset.scene : "");
  }
  const loads = (src) =>
    new Promise((done) => {
      const img = new Image();
      img.onload = () => done(true);
      img.onerror = () => done(false);
      img.src = src;
    });
  const all = await Promise.all([...found].map(async ([src, scene]) => ({ src, scene, ok: await loads(src) })));
  return all.filter((p) => !p.ok).map(({ src, scene }) => ({ src, scene }));
}

// One message per picture of the page that openEpisode opened from `dir`.
export async function pictureProblems(page, log, dir) {
  const broken = await page.evaluate(unreadable);
  const out = [];
  const told = new Set();
  const root = realpathSync(dir);
  for (const file of log.images) {
    const rel = path.relative(dir, file);
    if (!existsSync(file)) out.push(`missing file: ${rel}`);
    else if (!within(dir, file)) out.push(`picture ${rel} is outside the episode's directory, where a render does not find it; copy it into the directory`);
    else if (!within(root, realpathSync(file))) out.push(`picture ${rel} is a link to a file outside the episode's directory, which a render does not follow; copy the file into the directory`);
    else continue;
    told.add(file);
  }
  for (const { src, scene } of broken) {
    const file = fileOf(src);
    if (file && told.has(file)) continue;
    const name = file ? path.relative(dir, file) : src.length > 80 ? `${src.slice(0, 79)}…` : src;
    out.push(`${scene ? `${scene}: ` : ""}picture ${name} does not load: ${file ? "the browser cannot read it as an image" : "its address gives no image"}`);
  }
  return out;
}

// Throws when a render of the episode in `dir` would lack a picture.
export async function requirePictures(dir) {
  const browser = await launch();
  let problems;
  try {
    const { page, log } = await openEpisode(browser, dir);
    problems = await pictureProblems(page, log, dir);
  } finally {
    await browser.close();
  }
  if (problems.length) throw new Error(`${path.basename(dir)}: ${problems.join("; ")}`);
}
