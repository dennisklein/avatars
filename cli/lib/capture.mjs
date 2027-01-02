// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// `avatars capture`: drive the HyperFrames browser through the steps of a
// capture spec and keep stills of the page with the positions of named
// elements, for the browser scene. The stills and capture.json go into
// captures/<name>/ of the episode, where they are part of it: a render reads
// them and never opens the page. This talks to the network when the page does.
import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { launch } from "./browser.mjs";

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const TIMEOUT = 30000;

const expand = (s) =>
  s.replace(/\$\{(\w+)\}/g, (_, name) => {
    if (process.env[name] == null) throw new Error(`the url needs the environment variable ${name}`);
    return process.env[name];
  });

// The address a viewer sees: no query, so tokens in it stay out.
export function shownAddress(url) {
  const u = new URL(url);
  if (u.protocol === "file:") return path.basename(u.pathname);
  return `${u.host}${u.pathname === "/" ? "" : u.pathname}`;
}

// Marks a still does not show whole: messages for marks outside its viewport.
export function markProblems(id, marks, [width, height]) {
  return Object.entries(marks).flatMap(([name, [x, y, w, h]]) => {
    const over = Math.max(-x, -y, x + w - width, y + h - height);
    if (over <= 2) return []; // a border or rounding
    const outside = x >= width || y >= height || x + w <= 0 || y + h <= 0;
    return [`the mark "${name}" of "${id}" (${[x, y, w, h].join(", ")}) is ${outside ? "" : "partly "}outside the ${width}x${height} viewport; scroll to it first, or make the viewport larger`];
  });
}

async function rects(page, marks) {
  const out = {};
  for (const [name, selector] of Object.entries(marks || {})) {
    const el = await page.waitForSelector(selector, { visible: true, timeout: TIMEOUT });
    const b = await el.boundingBox();
    out[name] = [b.x, b.y, b.width, b.height].map((v) => Math.round(v));
  }
  return out;
}

// In the page: select all text of the focused field, so that typing replaces
// it. Three clicks would select one paragraph of a field with several.
function selectField() {
  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.select();
  else if (el && el.isContentEditable) getSelection().selectAllChildren(el);
}

export async function act(page, base, step) {
  const settle = () => sleep(400);
  if (step.goto !== undefined) await page.goto(new URL(expand(step.goto), base).href, { waitUntil: "networkidle2" });
  else if (step.click !== undefined) await (await page.waitForSelector(step.click, { visible: true, timeout: TIMEOUT })).click();
  else if (step.hover !== undefined) await (await page.waitForSelector(step.hover, { visible: true, timeout: TIMEOUT })).hover();
  else if (step.type !== undefined) {
    if (step.into) {
      await (await page.waitForSelector(step.into, { visible: true, timeout: TIMEOUT })).click();
      await page.evaluate(selectField);
    }
    if (step.type) await page.keyboard.type(step.type);
    else if (step.into) await page.keyboard.press("Backspace");
  } else if (step.press !== undefined) await page.keyboard.press(step.press);
  else if (step.select !== undefined) {
    await page.waitForSelector(step.select, { visible: true, timeout: TIMEOUT });
    await page.select(step.select, step.value);
  } else if (step.scroll !== undefined) {
    if (typeof step.scroll === "number") await page.evaluate((y) => window.scrollBy(0, y), step.scroll);
    else await (await page.waitForSelector(step.scroll, { timeout: TIMEOUT })).scrollIntoView();
  } else if (step.wait !== undefined) {
    if (typeof step.wait === "number") await sleep(step.wait);
    else await page.waitForSelector(step.wait, { visible: true, timeout: TIMEOUT });
    return;
  }
  await settle();
}

// Capture <dir>/captures/<name>.json (already parsed as spec) into
// <dir>/captures/<name>/, replaced only when every step succeeded.
export async function capture(project, dir, name, spec) {
  const url = spec.url ? expand(spec.url) : pathToFileURL(path.resolve(project.root, spec.file)).href;
  const viewport = spec.viewport || [1600, 900];
  const out = path.join(dir, "captures", name);
  const tmp = `${out}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const browser = await launch({ args: ["--hide-scrollbars", "--force-color-profile=srgb"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: viewport[0], height: viewport[1], deviceScaleFactor: spec.scale || 2 });
    if (spec.colorScheme) await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: spec.colorScheme }]);
    await page.goto(url, { waitUntil: "networkidle2" });
    const shots = {};
    let n = 0;
    const still = async () => {
      const file = `${String(n++).padStart(3, "0")}.jpg`;
      await page.screenshot({ path: path.join(tmp, file), type: "jpeg", quality: 90, captureBeyondViewport: false });
      return `captures/${name}/${file}`;
    };
    for (const [i, step] of spec.steps.entries()) {
      try {
        const id = step.shot || step.watch;
        if (!id) {
          await act(page, url, step);
          continue;
        }
        if (shots[id]) throw new Error(`a second still named "${id}"`);
        const marks = await rects(page, step.marks);
        const address = spec.address || shownAddress(page.url());
        if (step.shot) shots[id] = { images: [await still()], marks, address };
        else {
          const every = step.every || 1;
          const images = [];
          for (let k = 0; k * every <= step.seconds; k++) {
            if (k) await sleep(every * 1000);
            images.push(await still());
          }
          shots[id] = { images, every, marks, address };
        }
        console.log(`  ${id}: ${shots[id].images.length} still${shots[id].images.length > 1 ? "s" : ""}`);
        for (const p of markProblems(id, marks, viewport)) console.warn(`  warning: ${p}`);
      } catch (e) {
        throw new Error(`capture ${name}, step ${i + 1} (${JSON.stringify(step)}): ${e.message}`);
      }
    }
    if (!Object.keys(shots).length) throw new Error(`capture ${name}: no step takes a still (shot or watch)`);
    writeFileSync(path.join(tmp, "capture.json"), JSON.stringify({ viewport, shots }, null, 2) + "\n");
    rmSync(out, { recursive: true, force: true });
    renameSync(tmp, out);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    await browser.close();
  }
}
