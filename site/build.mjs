// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The documentation site: the gallery, the guides (docs/), the reference
// (written from the manifests, schemas and scene files by lib/reference.mjs)
// and the pages for agents (skills/, integrations/), as static files with
// relative links.
//
//   node site/build.mjs --out site/out                       everything but videos
//   node site/build.mjs --out site/out --reuse               keep the gallery media of the last run
//   node site/build.mjs --out site/out --videos --store DIR  with the voiced videos
//     --video-themes T,T                                   the demo videos in these themes only
//
//   OUT/<page>.html and .md     each page for people and for agents
//   OUT/llms.txt, llms-full.txt the index for agents, and every page in one file
//   OUT/gallery/                what `avatars gallery` writes
//   OUT/videos/                 the explainer videos (site/videos), with --videos;
//                               a line <!-- video: ID --> in a guide shows one
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { FONTS, esc, fontCss, galleryAssets, galleryBody, siteColors } from "../cli/lib/gallery-page.mjs";
import { ciEpisode } from "../cli/lib/ci.mjs";
import { DEMO, galleryMedia, themeNames } from "../cli/lib/gallery.mjs";
import { PKG, episodeIds, loadProject, readJson, removeAll } from "../cli/lib/project.mjs";
import { VIDEO_TYPE } from "../cli/lib/publish.mjs";
import { REPO, docPage, outFile, rootOf, shell } from "./lib/layout.mjs";
import { codeBlock, render } from "./lib/markdown.mjs";
import { referencePages } from "./lib/reference.mjs";

const SITE = path.join(PKG, "site");
const read = (p) => readFileSync(path.join(PKG, p), "utf8");
const require = createRequire(import.meta.url);

// The guides, in reading order; a guide in docs/ that is not here comes last.
const GUIDES = [
  ["Start", ["first-video", "how-it-works"]],
  ["Make videos", ["authoring", "voice", "pipeline", "pitfalls"]],
  ["Change the look", ["design-system", "avatars"]],
  ["More", ["background"]],
];

const firstLine = (md) => {
  const p = md.replace(/^---[\s\S]*?\n---\n/, "").split(/\n\s*\n/).find((b) => /^[\p{L}`[]/u.test(b.trim())) || "";
  return p.replace(/\s+/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").split(/(?<=[.?])\s(?=\p{Lu})/u)[0].replace(/`/g, "");
};
const titleOf = (md) => /^# (.+)$/m.exec(md)[1].replace(/`/g, "");
const fromFile = (source, page) => {
  const md = read(source);
  return Object.assign({ source, title: titleOf(md), summary: firstLine(md), md }, page);
};

function guidePages() {
  const known = GUIDES.flatMap(([, ids]) => ids);
  const all = readdirSync(path.join(PKG, "docs")).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
  const groups = [...GUIDES.slice(0, -1), ["More", [...GUIDES.at(-1)[1], ...all.filter((id) => !known.includes(id)).sort()]]];
  return groups.flatMap(([group, ids]) => ids.filter((id) => all.includes(id)).map((id) => fromFile(`docs/${id}.md`, { path: `guides/${id}`, group })));
}

function agentPages() {
  const skills = readdirSync(path.join(PKG, "skills")).sort().map((id) => {
    const md = read(`skills/${id}/SKILL.md`);
    const [, front, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(md);
    const about = /^description: (.*)$/m.exec(front)[1];
    return { path: `agents/${id}`, source: `skills/${id}/SKILL.md`, group: "Skills", title: titleOf(body), nav: id, summary: about.split(/ — |\. /)[0], md: body.trim() + "\n" };
  });
  const tools = [["claude-code", "integrations/claude-code"], ["github-actions", "integrations/github/render"], ["hugo", "integrations/hugo"]];
  return [
    { path: "agents/", source: "site/agents.md", group: "Start", title: "Use avatars with a coding agent", nav: "Set up your agent", summary: "A prompt, the plugin and the plain-text documentation for coding agents.", md: read("site/agents.md") },
    ...skills,
    ...tools.map(([id, dir]) => fromFile(`${dir}/README.md`, { path: `agents/${id}`, group: "Integrations" })),
  ];
}

const index = (path_, title, intro, pages) => ({
  path: path_,
  title,
  summary: intro,
  group: "",
  nav: "Overview",
  md: `# ${title}\n\n${intro}\n\n${Object.entries(Object.groupBy(pages, (p) => p.group)).map(([g, l]) => `## ${g}\n\n${l.map((p) => `- [${p.nav || p.title}](${p.path.slice(path_.length)}.md): ${p.summary}`).join("\n")}\n`).join("\n")}`,
});

// Links ---------------------------------------------------------------------
// A Markdown link of a page as { page, hash } of the site, or { url }.
function linker(pages) {
  const bySource = new Map(pages.filter((p) => p.source).map((p) => [p.source, p]));
  for (const p of pages) {
    const m = /^avatars\/([^/]+)\/avatar\.json$/.exec(p.source || "");
    if (m) bySource.set(`avatars/${m[1]}/CHARACTER.md`, p);
  }
  const byPath = new Map(pages.map((p) => [p.path, p]));
  return (page, href) => {
    if (/^[a-z]+:/i.test(href) || href.startsWith("#")) return { url: href };
    const [rel, hash] = href.split("#");
    const base = page.base ?? path.posix.dirname(page.source || `${page.path}x`);
    const target = path.posix.normalize(path.posix.join(base, rel)).replace(/\/$/, "");
    const hit = bySource.get(target) || bySource.get(`${target}/README.md`) || byPath.get(target.replace(/\.md$/, "")) || byPath.get(`${target.replace(/\/?index\.md$/, "")}/`);
    if (hit) return { page: hit, hash };
    if (!existsSync(path.join(PKG, target))) throw new Error(`${page.source || page.path}: broken link ${href}`);
    return { url: `${REPO}/blob/main/${target}${hash ? `#${hash}` : ""}`, file: target };
  };
}
const toPage = (from, hit, ext) => `${rootOf(from.path)}${outFile(hit.page.path).replace(/html$/, ext)}${hit.hash ? `#${hit.hash}` : ""}`;

// The explainer videos, voiced and rendered on a miss in the store, into
// OUT/videos; entries of the store that no video uses go.
async function explainers(out, store) {
  const project = loadProject(path.join(SITE, "videos"));
  const ids = episodeIds(project);
  const dir = path.join(out, "videos");
  const used = path.join(out, "videos-used.txt");
  rmSync(dir, { recursive: true, force: true });
  rmSync(used, { force: true });
  for (const id of ids) await ciEpisode(project, id, { store, used, out: { static: dir, data: dir } });
  const keys = readFileSync(used, "utf8").split("\n");
  rmSync(used);
  for (const e of readdirSync(store)) if (!e.startsWith("gallery-") && !keys.includes(e)) rmSync(path.join(store, e), { recursive: true, force: true });
}

// The player of an explainer video, or nothing before it is rendered.
function player(out, root, id) {
  if (!existsSync(path.join(SITE, "videos/episodes", id))) throw new Error(`no video ${id} in site/videos`);
  const file = path.join(out, "videos", `${id}.json`);
  if (!existsSync(file)) return "";
  const m = readJson(file);
  const src = `${root}videos/${id}`;
  return `<figure class="player"><video controls preload="none" poster="${src}.jpg" width="1920" height="1080"><source src="${src}.webm" type="${esc(VIDEO_TYPE)}" /><track kind="captions" label="Captions" src="${src}.vtt" default /></video><figcaption>${esc(m.title)}, ${esc(m.length)}. ${esc(m.presenter.disclosure)}. If the video does not play, <a href="${src}.webm" download>download it</a>.</figcaption></figure>`;
}

export async function buildSite(opts) {
  const out = path.resolve(opts.out);
  const media = path.join(out, "gallery");
  mkdirSync(media, { recursive: true });
  let gallery;
  if (opts.reuse && existsSync(path.join(media, "gallery.json"))) gallery = readJson(path.join(media, "gallery.json"));
  else {
    const got = await galleryMedia(loadProject(DEMO), media, { theme: "midnight", videos: opts.videos, videoThemes: themeNames(opts["video-themes"]), store: opts.store });
    if (got.failures.length) throw new Error(`the gallery failed: ${got.failures.join("; ")}`);
    gallery = got.model;
  }
  if (opts.videos) {
    if (!opts.store) throw new Error("--videos needs --store DIR");
    mkdirSync(opts.store, { recursive: true });
    await explainers(out, path.resolve(opts.store));
  }
  // Pages of an earlier run may name files that are gone.
  for (const d of ["guides", "reference", "agents", "assets"]) rmSync(path.join(out, d), { recursive: true, force: true });
  const write = (rel, body) => {
    mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
    writeFileSync(path.join(out, rel), body);
  };

  const parts = [
    ["guides/", "Guides", "How the stack works, and how to make, voice and publish videos.", guidePages()],
    ["reference/", "Reference", "Every scene, avatar, token, file and command. A script writes these pages from the library.", referencePages(gallery)],
  ].map(([p, title, intro, pages]) => [index(p, title, intro, pages), ...pages]);
  parts.push(agentPages());
  const pages = parts.flat();
  const resolve = linker(pages);
  const search = [];
  const problems = [];

  for (const siblings of parts) {
    for (const page of siblings) {
      const root = rootOf(page.path);
      const picture = (files, alt) => {
        const [light, dark] = [files.daylight, files.midnight];
        const img = (f) => `<img src="${root}gallery/${f}" alt="${esc(alt)}" width="1280" height="720" loading="lazy" />`;
        return light && dark ? `<picture><source srcset="${root}gallery/${dark}" media="(prefers-color-scheme: dark)" />${img(light)}</picture>` : img(Object.values(files)[0]);
      };
      const got = render(page.md, {
        link: (href) => {
          const hit = resolve(page, href);
          return hit.page ? toPage(page, hit, "html") : hit.url;
        },
        image: (src, alt) => {
          const hit = resolve(page, src);
          if (!hit.file) return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" />`;
          // Diagrams go into the page, so they take its colours.
          if (hit.file.endsWith(".svg")) return `</p><figure class="diagram" tabindex="0">${removeAll(read(hit.file), /<!--[\s\S]*?(?:-->|$)/g).replace(/<style>[\s\S]*?<\/style>/, "").trim()}</figure><p>`;
          mkdirSync(path.join(out, "assets"), { recursive: true });
          copyFileSync(path.join(PKG, hit.file), path.join(out, "assets", path.basename(hit.file)));
          return `<img src="${root}assets/${path.basename(hit.file)}" alt="${esc(alt)}" loading="lazy" />`;
        },
      });
      page.html = got.html.replace(/<p>\s*<\/p>/g, "").replace(/<p>\{\{embed:(\w+)\}\}<\/p>/g, (m, name) => page.embeds[name]({ picture, root })).replace(/<!-- video: ([\w-]+) -->/g, (m, id) => player(out, root, id));
      page.headings = got.headings;
      page.live = page.html.includes("data-pose=");
      for (const s of got.sections) search.push([outFile(page.path) + (s.id ? `#${s.id}` : ""), s.title, page.title, s.text.slice(0, 400)]);
    }
  }
  // Every link between pages must reach a heading that exists.
  const ids = new Map(pages.map((p) => [p, new Set(p.headings.map((h) => h.id))]));
  for (const page of pages) {
    for (const [, href] of page.md.replace(/```[\s\S]*?```/g, "").matchAll(/\]\(([^)\s]+)\)/g)) {
      const hit = href.startsWith("#") ? { page, hash: href.slice(1) } : resolve(page, href);
      if (hit.page && hit.hash && !ids.get(hit.page).has(hit.hash)) problems.push(`${page.source || page.path}: no heading for ${href}`);
    }
  }
  if (problems.length) throw new Error(problems.join("\n"));

  // The Markdown of a page: links lead to the other pages' Markdown.
  const plain = (page) =>
    page.md
      .replace(/^<!-- video: [\w-]+ -->\n\n?/gm, "")
      .replace(/^\{\{embed:\w+\}\}\n\n?/gm, "")
      .replace(/<span class="swatch"[^>]*><\/span>/g, "")
      .replace(/(\]\()([^)\s]+)(\))/g, (m, a, href, b) => {
        if (/^[a-z]+:|^#/i.test(href)) return m;
        let hit;
        try {
          hit = resolve(page, href);
        } catch {
          return m; // a link in a code sample
        }
        return a + (hit.page ? toPage(page, hit, "md") : hit.url) + b;
      });
  for (const siblings of parts) {
    for (const page of siblings) {
      write(outFile(page.path), docPage(page, siblings));
      write(outFile(page.path).replace(/html$/, "md"), plain(page));
    }
  }

  // Gallery and start page.
  const links = { scene: (id) => (pages.some((p) => p.path === `reference/scenes/${id}`) ? `../reference/scenes/${id}.html` : null), avatar: (id) => `../reference/avatars/${id}.html` };
  write("gallery/index.html", shell({ path: "gallery/", title: "Gallery", summary: "The presenters, scenes, demo videos and icons of the avatars library.", wide: true, body: galleryBody(gallery, links), scripts: '<script src="../gallery.js"></script>' }));
  write("index.html", home(gallery));
  const { css, js } = galleryAssets();
  write("site.css", `${fontCss()}\n${siteColors()}${css}${readFileSync(path.join(SITE, "site.css"), "utf8")}`);
  write("gallery.js", js);
  write("site.js", readFileSync(path.join(SITE, "site.js"), "utf8"));
  write("search.js", `window.SEARCH = ${JSON.stringify(search)};\n`);
  cpSync(path.join(SITE, "icon.svg"), path.join(out, "icon.svg"));
  mkdirSync(path.join(out, "fonts"), { recursive: true });
  for (const [, , name, src] of FONTS) cpSync(require.resolve(src), path.join(out, "fonts", name));

  // For agents.
  const url = opts.url.replace(/\/?$/, "/");
  const about = readFileSync(path.join(SITE, "llms.txt"), "utf8");
  write("llms.txt", `${about.trim()}\n\n${parts.map((l, i) => `## ${["Guides", "Reference", "Skills and integrations"][i]}\n\n${l.filter((p) => p.nav !== "Overview").map((p) => `- [${p.title}](${url}${outFile(p.path).replace(/html$/, "md")}): ${p.summary}`).join("\n")}\n`).join("\n")}`);
  write("llms-full.txt", pages.filter((p) => p.nav !== "Overview").map((p) => `<!-- ${url}${outFile(p.path)} -->\n\n${plain(p)}`).join("\n\n"));
  write(".nojekyll", "");
  console.log(`site: ${pages.length + 2} pages: ${path.join(out, "index.html")}`);
  return { pages, gallery };
}

// The start page shows a scene of the demo tour as its source and its picture.
function home(gallery) {
  const page = read("examples/demo/episodes/tour/index.html");
  const call = /^ {4}(\.slide\(\{[\s\S]*?\n {4}\}\))/m.exec(page)[1].replace(/^ {4}/gm, "");
  const said = [...call.matchAll(/\{ id: "(\w+)", mood/g)].map((m) => m[1]);
  const lines = readJson(path.join(DEMO, "episodes/tour/script.json")).lines.filter((l) => said.includes(l.id));
  const tour = gallery.episodes.find((e) => e.id === "tour");
  const shot = Object.fromEntries(Object.entries(tour ? tour.themes : {}).map(([t, e]) => [t, (e.scenes.find((s) => s.scene === "slide") || {}).file]));
  const agents = read("site/agents.md");
  const prompt = /```text\n([\s\S]*?)\n```/.exec(agents)[1];
  const vars = {
    script: codeBlock(lines.map((l) => JSON.stringify({ id: l.id, text: l.text }, null, 1).replace(/\n\s*/g, " ")).join(",\n"), "json"),
    call: codeBlock(call, "js"),
    light: `gallery/${shot.daylight}`,
    dark: `gallery/${shot.midnight}`,
    prompt: esc(prompt),
    promptBlock: codeBlock(prompt, "text"),
  };
  const body = readFileSync(path.join(SITE, "home.html"), "utf8").replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
  return shell({ path: "", title: "avatars: tutorial videos from text files", summary: "Animated presenters, scenes and a design system for tutorial videos that coding agents write.", wide: true, body, scripts: '<script src="gallery/live/avatars.js"></script><script src="gallery.js"></script><script>startHero();</script>' });
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(SITE, "build.mjs")) {
  const { values } = parseArgs({ options: { out: { type: "string", default: path.join(SITE, "out") }, reuse: { type: "boolean" }, videos: { type: "boolean" }, "video-themes": { type: "string" }, store: { type: "string" }, url: { type: "string", default: "https://dennisklein.github.io/avatars/" } } });
  buildSite(values).catch((e) => {
    console.error(`site: ${e.message}`);
    process.exit(1);
  });
}
