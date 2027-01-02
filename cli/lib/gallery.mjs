// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// `avatars gallery --out DIR`: the catalogue of the library. For every avatar
// and look of this package and of the project's library it writes avatar
// sheets (moods, mouth shapes and gestures) and a script that draws them live; if the
// package has a demo project (examples/demo), it adds a still per scene and
// contact sheets of each demo episode in every theme and, with --videos, the
// published video of each voiced demo episode in every theme, or only in
// those that --video-themes names.
//
//   DIR/index.html                                             the page (gallery-page.mjs)
//   DIR/gallery.json                                           what it shows, as data
//   DIR/avatars/<avatar>-<look>-expr.png, -visemes.png, -gestures.png
//   DIR/live/avatars.js                                        the live presenters
//   DIR/live/<avatar>.webm                                     (--videos) the avatar's voice sample
//   DIR/episodes/<theme>/<episode>/scene-<n>-<scene>.jpg
//   DIR/episodes/<theme>/<episode>/contact-sheet-*.jpg
//   DIR/episodes/<theme>/<episode>/<episode>.webm, .jpg, .vtt   (--videos)
//
// Avatar sheets must succeed; demo stills and videos are best effort and
// reported. A run replaces DIR/avatars, DIR/live and DIR/episodes, and refuses
// to when they hold files it did not write. With --store, videos are kept in a
// store directory, one entry per theme, episode and render, so a run renders
// only what changed and removes the entries it did not use.
import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { launch, openEpisode } from "./browser.mjs";
import { bundleFiles, writeVendor } from "./bundle.mjs";
import { fixtureLine, writeFixtureVoice } from "./fixture-voice.mjs";
import { galleryPage } from "./gallery-page.mjs";
import { episodeFiles, renderHash } from "./hash.mjs";
import { liveBundle, liveRole, vocabulary } from "./live.mjs";
import { prepareMusic } from "./music.mjs";
import { requirePictures } from "./pictures.mjs";
import { PKG, episodeIds, fontFaceCss, loadProject, locate, parseSvg, readJson, resolveEpisode } from "./project.mjs";
import { MEDIA, publishEpisode } from "./publish.mjs";
import { ffmpeg, voiceTool } from "./run.mjs";
import { buildSheet, shootSheet } from "./sheet.mjs";
import { snapshot, stillTimes } from "./stills.mjs";
import { narrationProblem } from "./voice.mjs";

export const DEMO = path.join(PKG, "examples", "demo");
const SHEETS = ["expr", "visemes", "gestures"];

const dirsIn = (d) =>
  existsSync(d)
    ? readdirSync(d, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort()
    : [];
const jsonIn = (d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).sort() : []);

// Every avatar and look in the package and the project library; an avatar
// of the project library shadows a package avatar of the same id.
export function avatarLooks(project) {
  const lookup = lookupOf(project);
  const roots = project ? [project.lib, PKG] : [PKG];
  const ids = [...new Set(roots.flatMap((r) => dirsIn(path.join(r, "avatars"))))].sort();
  const out = [];
  for (const id of ids) {
    const hit = locate(lookup, `avatars/${id}/avatar.json`);
    if (!hit) continue;
    const avatar = readJson(hit.path);
    const looks = [...new Set(roots.flatMap((r) => jsonIn(path.join(r, "avatars", id, "looks"))))].sort();
    for (const f of looks) {
      const look = readJson(locate(lookup, `avatars/${id}/looks/${f}`).path);
      out.push({ avatar: id, look: f.replace(/\.json$/, ""), name: avatar.name || id, title: look.title || look.id, from: hit.label.startsWith("project:") ? "project" : "package" });
    }
  }
  return out;
}

// The value of --video-themes: names with commas between them.
export const themeNames = (list) => (list ? list.split(",").map((t) => t.trim()).filter(Boolean) : undefined);

// Every theme of the package and of a project's library.
function themeIds(project) {
  const roots = project ? [project.lib, PKG] : [PKG];
  return [...new Set(roots.flatMap((r) => dirsIn(path.join(r, "themes")).filter((t) => existsSync(path.join(r, "themes", t, "theme.json")))))].sort();
}

// An episode page whose head declares the given fonts instead of its own.
export function withFonts(html, fonts) {
  const rules = fontFaceCss(fonts);
  let placed = false;
  const out = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, open, css, close) => {
    let body = css.replace(/^[ \t]*@font-face\s*\{[^}]*\}[ \t]*\r?\n/gm, "").replace(/@font-face\s*\{[^}]*\}/g, "");
    if (!placed) {
      body = `\n${rules}${body.startsWith("\n") ? "" : "\n"}${body}`;
      placed = true;
    }
    return open + body + close;
  });
  return placed ? out : out.replace(/<\/head>/i, `<style>\n${rules}\n</style>\n</head>`);
}

const GENERATED = new Set(["vendor", "snapshots", "renders", ".hyperframes", "node_modules"]);

// Store entries a gallery run writes; a run uses them or removes them.
const STORE_ENTRY = /^gallery-/;

// The store entry of an episode's video in a theme: the render hash (which
// covers the theme through the vendor bundle) and the narration's files,
// which the render hash covers only through their cache keys.
function videoKey(r, id, theme) {
  const h = createHash("sha256");
  h.update(renderHash(r));
  const voice = path.join(r.dir, "assets", "voice");
  for (const rel of episodeFiles(voice)) {
    h.update(`\0${rel}\0`);
    h.update(readFileSync(path.join(voice, rel)));
  }
  return `gallery-${theme}-${id}-${h.digest("hex").slice(0, 16)}`;
}

// The published video of the episode in `dir` into outDir, from the store
// when it has the entry; returns the manifest and the store key.
async function themedVideo(r, id, theme, outDir, store) {
  let from;
  let key = null;
  if (store) {
    key = videoKey(r, id, theme);
    from = path.join(store, key);
    // An entry without its manifest is a leftover of an interrupted run.
    if (!existsSync(path.join(from, `${id}.json`))) {
      const tmp = `${from}.tmp`;
      rmSync(tmp, { recursive: true, force: true });
      await requirePictures(r.dir);
      await prepareMusic(r);
      await publishEpisode(r.dir, id, { static: tmp, data: tmp });
      rmSync(from, { recursive: true, force: true });
      renameSync(tmp, from);
    } else {
      console.log(`video: ${id} in ${theme}: from the store`);
    }
  } else {
    from = path.join(r.dir, "publish");
    await requirePictures(r.dir);
    await prepareMusic(r);
    await publishEpisode(r.dir, id, { static: from, data: from });
  }
  mkdirSync(outDir, { recursive: true });
  for (const ext of MEDIA) cpSync(path.join(from, `${id}.${ext}`), path.join(outDir, `${id}.${ext}`));
  return { manifest: readJson(path.join(from, `${id}.json`)), key };
}

// A still of every scene of the composition open in `tab` into outDir, late in
// the scene, when its items have landed; returns [{ scene, title, start, file }].
// The timeline is sampled for the topmost visible scene section, because
// window.__episode lists chapters, not scenes.
const STILL_WIDTH = 1280;
async function sceneStills(tab, format, outDir) {
  const spans = await tab.evaluate(() => {
    const tl = window.__timelines.main;
    const duration = tl.duration();
    const sections = [...document.querySelectorAll("section.scene")];
    const out = [];
    for (let t = 0; t < duration; t += 0.25) {
      tl.seek(t);
      const top = sections.findLast((s) => getComputedStyle(s).visibility !== "hidden" && Number(getComputedStyle(s).opacity) > 0.5);
      if (!top) continue;
      const last = out[out.length - 1];
      if (last && last.id === top.id) last.end = t;
      else out.push({ id: top.id, start: t, end: t });
    }
    // The section of a wide terminal is named terminal-wide.
    const names = window.Avatars.scenes.names();
    for (const s of out) {
      const kind = s.id.replace(/^s\d+-/, "");
      s.scene = names.includes(kind) ? kind : names.find((n) => kind.startsWith(`${n}-`)) || kind;
      const chapter = window.__episode.chapters.findLast((c) => c.start <= s.end);
      s.title = chapter ? chapter.title : "";
    }
    return out;
  });
  await tab.setViewport({ width: format.width, height: format.height, deviceScaleFactor: STILL_WIDTH / format.width });
  const out = [];
  for (const s of spans) {
    // The first and last scene end with the presenter leaving and a fade.
    const edge = s === spans[0] || s === spans[spans.length - 1];
    // No return value: seek returns the timeline, which does not serialise.
    await tab.evaluate((t) => void window.__timelines.main.seek(t), s.start + (s.end - s.start) * (edge ? 0.6 : 0.88));
    const file = `scene-${out.length + 1}-${s.scene}.jpg`;
    await tab.screenshot({ path: path.join(outDir, file), type: "jpeg", quality: 84 });
    out.push({ scene: s.scene, title: s.title, start: s.start, file });
  }
  return out;
}

// Stills of a demo episode in a theme into outDir, and with opts.videos its
// video; returns { title, scenes, sheets, format, video } with video
// { manifest, key }, or { error } when only the video failed.
async function themedEpisode(demo, id, theme, outDir, opts) {
  const tmp = mkdtempSync(path.join(tmpdir(), "avatars-gallery-"));
  // A browser of its own: only one tab of a browser draws at a time.
  const browser = await launch();
  try {
    const src = path.join(demo.episodesDir, id);
    const dir = path.join(tmp, id);
    cpSync(src, dir, { recursive: true, filter: (p) => !GENERATED.has(path.basename(p)) });
    // The gallery's theme applies; an episode's own theme would win over it.
    const epFile = path.join(dir, "episode.json");
    if (existsSync(epFile)) {
      const ep = readJson(epFile);
      delete ep.theme;
      writeFileSync(epFile, JSON.stringify(ep, null, 2) + "\n");
    }
    if (!existsSync(path.join(dir, "assets/voice/lines.js"))) writeFixtureVoice(path.join(dir, "script.json"), path.join(dir, "assets/voice"));
    const r = resolveEpisode(Object.assign({}, demo, { config: Object.assign({}, demo.config, { theme }), episodesDir: tmp }), id);
    writeVendor(dir, bundleFiles(r));
    const page = path.join(dir, "index.html");
    writeFileSync(page, withFonts(readFileSync(page, "utf8"), r.fonts));
    const { page: tab, log } = await openEpisode(browser, dir, { width: r.format.width, height: r.format.height });
    const ep = await tab.evaluate(() => window.__episode || null);
    mkdirSync(outDir, { recursive: true });
    const scenes = ep ? await sceneStills(tab, r.format, outDir) : [];
    await tab.close();
    if (!ep) throw new Error(`no window.__episode${log.errors.length ? `: ${log.errors.join("; ")}` : ""}`);
    const sheets = await snapshot(dir, stillTimes(ep), path.join(dir, "snapshots"));
    for (const f of sheets) cpSync(path.join(dir, "snapshots", f), path.join(outDir, f));
    const out = { title: ep.title, scenes, sheets, format: r.format, video: null };
    if (opts.videos) {
      try {
        out.video = await themedVideo(r, id, theme, outDir, opts.store);
      } catch (e) {
        out.video = { error: e.message };
      }
    }
    return out;
  } finally {
    await browser.close();
    rmSync(tmp, { recursive: true, force: true });
  }
}

// Remove the store entries a gallery run writes that this run did not use.
export function pruneStore(store, used) {
  for (const name of readdirSync(store)) {
    if (!STORE_ENTRY.test(name) || used.has(name)) continue;
    rmSync(path.join(store, name), { recursive: true, force: true });
    console.log(`store: removed ${name}`);
  }
}

// What a gallery run writes under DIR, which the next run clears: anything
// else there is someone's work (`--out` at a project root would otherwise
// clear its episodes/, at this package's root its avatars/).
const OWN_DIR = /^episodes\/[^/]+(\/[^/]+)?$/;
const OWN_FILE = new RegExp(`^(avatars/[^/]+-(${SHEETS.join("|")})\\.png|live/(avatars\\.js|[^/]+\\.webm)|episodes/[^/]+/[^/]+/(contact-sheet[^/]*|[^/]+\\.(${MEDIA.join("|")})))$`);
const OWN_DIRS = ["avatars", "live", "episodes"];

// The first entry under outDir/rel that no gallery run writes, or null.
function strayEntry(outDir, rel) {
  for (const e of readdirSync(path.join(outDir, rel), { withFileTypes: true })) {
    const p = `${rel}/${e.name}`;
    if (e.isDirectory() && OWN_DIR.test(p)) {
      const inner = strayEntry(outDir, p);
      if (inner) return inner;
    } else if (!e.isFile() || !OWN_FILE.test(p)) {
      return p;
    }
  }
  return null;
}

// Clear the directories of an earlier run; refuse to clear any when one holds
// anything a run does not write.
export function clearOutput(outDir) {
  const dirs = OWN_DIRS.filter((d) => existsSync(path.join(outDir, d)));
  for (const d of dirs) {
    const dir = path.join(outDir, d);
    const stray = lstatSync(dir).isDirectory() ? strayEntry(outDir, d) : d;
    if (stray) throw new Error(`${dir} holds files avatars gallery did not write (${stray}); choose an empty or gallery output directory`);
  }
  for (const d of dirs) rmSync(path.join(outDir, d), { recursive: true, force: true });
}

// The voice sample of an avatar: its voice.json's text spoken by the voice
// tool into DIR/live/<avatar>.webm, or with made-up timings and no audio.
function voiceSample(project, id, outDir, voiced, notes) {
  const hit = locate(lookupOf(project), `avatars/${id}/avatar.json`);
  const avatar = readJson(hit.path);
  const dir = path.dirname(hit.path);
  const voices = avatar.voice ? path.join(dir, avatar.voice) : null;
  const text = (voices && readJson(voices).sample) || `Hi, I'm ${avatar.name || id}!`;
  const fixture = () => ({ line: slim(fixtureLine(text)), audio: null });
  if (!voiced || !voices) return fixture();
  const tmp = mkdtempSync(path.join(tmpdir(), "avatars-sample-"));
  try {
    const base = path.join(tmp, "sample");
    voiceTool(["say", text, "-o", base, "--voices", voices, ...(avatar.lexicon ? ["--lexicon", path.join(dir, avatar.lexicon)] : [])]);
    const audio = `live/${id}.webm`;
    ffmpeg(["-i", `${base}.wav`, "-c:a", "libopus", "-b:a", "48k", "-ac", "1", path.join(outDir, audio)]);
    return { line: slim(readJson(`${base}.json`)), audio };
  } catch (e) {
    notes.push(`voice sample of ${id}: ${e.message}`);
    return fixture();
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
const slim = ({ text, duration, words, visemes, envelope }) => ({ text, duration, words, visemes, envelope });

// Without a project, ids resolve in this package alone.
const lookupOf = (project) => project || { lib: path.join(PKG, ".no-library"), config: { library: "library" } };

// Icons by pack: { pack: { name: inner markup } }.
function iconPacks(project) {
  const roots = project ? [PKG, project.lib] : [PKG];
  const packs = {};
  for (const root of roots) {
    for (const pack of dirsIn(path.join(root, "icons"))) {
      packs[pack] = {};
      const dir = path.join(root, "icons", pack);
      for (const f of readdirSync(dir).filter((n) => n.endsWith(".svg")).sort()) packs[pack][f.slice(0, -4)] = parseSvg(readFileSync(path.join(dir, f), "utf8"), f).body;
    }
  }
  return packs;
}

// The gallery of the library: writes the media into `out` and returns the
// model of the page with the failures and notes of the run.
export async function galleryMedia(project, out, opts = {}) {
  const unknown = (opts.videoThemes || []).filter((t) => !themeIds(project).includes(t));
  if (unknown.length) throw new Error(`no theme ${unknown.join(", ")} for the videos; there are ${themeIds(project).join(", ")}`);
  const outDir = path.resolve(out);
  mkdirSync(outDir, { recursive: true });
  clearOutput(outDir);
  const theme = opts.theme || (project && project.config.theme) || "midnight";
  const failures = [];
  const notes = [];
  const themes = themeIds(project).map((id) => ({ id, title: readJson(locate(lookupOf(project), `themes/${id}/theme.json`).path).title || id }));
  const words = vocabulary(PKG);
  const model = { theme, themes, moods: Object.keys(words.moods), visemes: Object.keys(words.visemes), avatars: [], episodes: [], icons: iconPacks(project), live: null, notes: [] };
  const browser = await launch();
  try {
    // Avatar sheets.
    const drawn = [];
    for (const al of avatarLooks(project)) {
      let a = model.avatars.find((x) => x.id === al.avatar);
      if (!a) model.avatars.push((a = { id: al.avatar, name: al.name, look: readJson(locate(lookupOf(project), `avatars/${al.avatar}/avatar.json`).path).look, from: al.from, moods: [], gestures: [], looks: [] }));
      const look = { id: al.look, title: al.title, sheets: {} };
      a.looks.push(look);
      let sheet = null;
      try {
        sheet = buildSheet(project, { avatar: al.avatar, look: al.look, theme });
        const host = sheet.r.cast.host;
        a.moods = [...model.moods, ...Object.keys(host.moods).filter((m) => !model.moods.includes(m))];
        a.gestures = sheet.r.bases[host.base].gestures || [];
        look.parts = host.parts.map((p) => p.id);
        for (const mode of SHEETS) {
          const f = `avatars/${al.avatar}-${al.look}-${mode}.png`;
          await shootSheet(browser, sheet.dir, mode, path.join(outDir, f));
          look.sheets[mode] = f;
        }
        drawn.push(al);
        console.log(`sheet: ${al.avatar}/${al.look}`);
      } catch (e) {
        failures.push(`${al.avatar}/${al.look}: ${e.message}`);
      } finally {
        if (sheet) sheet.remove();
      }
    }

    // Default looks first: a page that names no look gets one of these.
    for (const a of model.avatars) a.looks.sort((x, y) => (y.id === a.look) - (x.id === a.look));
    const isDefault = (d) => model.avatars.find((a) => a.id === d.avatar).look === d.look;
    drawn.sort((x, y) => isDefault(y) - isDefault(x));

    // The live presenters of the looks that draw.
    if (drawn.length) {
      mkdirSync(path.join(outDir, "live"), { recursive: true });
      writeFileSync(path.join(outDir, "live", "avatars.js"), liveBundle(project, drawn, themes.map((t) => t.id)));
      model.live = "live/avatars.js";
      for (const a of model.avatars) {
        a.sample = voiceSample(project, a.id, outDir, opts.videos, notes);
        for (const l of a.looks) if (drawn.some((d) => d.avatar === a.id && d.look === l.id)) l.roles = Object.fromEntries(themes.map((t) => [t.id, liveRole(t.id, a.id, l.id)]));
      }
    }

    // Demo episodes in every theme.
    let stills = 0;
    let videos = 0;
    if (existsSync(path.join(DEMO, "avatars.json"))) {
      const demo = loadProject(DEMO);
      const ids = episodeIds(demo).filter((id) => existsSync(path.join(demo.episodesDir, id, "index.html")));
      if (!ids.length) notes.push("examples/demo has no episodes");
      const store = opts.videos && opts.store ? path.resolve(opts.store) : null;
      if (store) mkdirSync(store, { recursive: true });
      const unvoiced = opts.videos ? ids.filter((id) => narrationProblem(path.join(demo.episodesDir, id), id)) : [];
      if (unvoiced.length) notes.push(`no videos of ${unvoiced.join(", ")}: the narration is not voiced (run: avatars voice --all --project examples/demo)`);
      const used = new Set();
      let complete = !unvoiced.length;
      model.episodes = ids.map((id) => ({ id, title: id, themes: {} }));
      const demoThemes = themeIds(demo);
      const videoThemes = opts.videoThemes || demoThemes;
      const jobs = demoThemes.flatMap((t) => model.episodes.map((ep) => ({ t, ep })));
      await pool(opts.videos ? 1 : JOBS, jobs, async ({ t, ep }) => {
        const { id } = ep;
        const rel = `episodes/${t}/${id}`;
        try {
          const got = await themedEpisode(demo, id, t, path.join(outDir, rel), { videos: opts.videos && videoThemes.includes(t) && !unvoiced.includes(id), store });
          stills += got.scenes.length + got.sheets.length;
          console.log(`stills: ${id} in ${t}`);
          ep.title = got.title;
          ep.themes[t] = {
            width: got.format.width,
            height: got.format.height,
            scenes: got.scenes.map((s) => Object.assign({}, s, { file: `${rel}/${s.file}` })),
            sheets: got.sheets.map((f) => `${rel}/${f}`),
            video: null,
          };
          const v = got.video;
          if (v && v.error) {
            complete = false;
            notes.push(`video of ${id} in theme ${t}: ${v.error}`);
          } else if (v) {
            videos++;
            if (v.key) used.add(v.key);
            ep.themes[t].video = { base: `${rel}/${id}`, length: v.manifest.length, chapters: v.manifest.chapters };
          }
        } catch (e) {
          complete = false;
          notes.push(`stills of ${id} in theme ${t}: ${e.message}`);
        }
      });
      // Jobs end in any order; the page and gallery.json do not.
      for (const ep of model.episodes) ep.themes = Object.fromEntries(demoThemes.filter((t) => ep.themes[t]).map((t) => [t, ep.themes[t]]));
      // A run that left out a video does not know which entries are stale.
      if (store && complete) pruneStore(store, used);
    } else {
      notes.push("no demo project (examples/demo), so no episode stills");
    }

    model.notes = [...failures, ...notes];
    writeFileSync(path.join(outDir, "gallery.json"), JSON.stringify(model, null, 1) + "\n");
    for (const n of notes) console.log(`note: ${n}`);
    for (const f of failures) console.error(`error: ${f}`);
    const looks = model.avatars.reduce((n, a) => n + a.looks.length, 0);
    console.log(`gallery: ${looks - failures.length} of ${looks} avatar looks, ${stills} stills${opts.videos ? `, ${videos} videos` : ""}: ${outDir}`);
    return { model, failures, notes };
  } finally {
    await browser.close();
  }
}

// Demo episodes drawn at the same time.
const JOBS = 4;
async function pool(size, items, fn) {
  const queue = items.slice();
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

export async function buildGallery(project, out, opts = {}) {
  const got = await galleryMedia(project, out, opts);
  writeFileSync(path.join(path.resolve(out), "index.html"), galleryPage(got.model));
  return got;
}
