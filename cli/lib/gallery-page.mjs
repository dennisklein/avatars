// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The gallery page of a gallery model (gallery.mjs, gallery.json): one HTML
// file with its styles and script inline that links the media beside it. The
// documentation site puts the same body into its own frame.
//
//   galleryPage(model)          the standalone page: gallery/index.html filled
//   galleryBody(model, links)   its <main> content; links.scene(id) and
//                               links.avatar(id) give documentation pages
//   galleryAssets()             { css, js }
//   siteColors()                the page colours as custom properties, from
//                               the daylight and midnight themes
import { readFileSync } from "node:fs";
import path from "node:path";
import { PKG, resolveEpisode } from "./project.mjs";
import { VIDEO_TYPE } from "./publish.mjs";
import { standInProject } from "./sheet.mjs";

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// JSON inside a <script> element.
export const dataScript = (name, data) => `<script>window.${name} = ${JSON.stringify(data).replace(/</g, "\\u003c")};</script>`;
const file = (name) => readFileSync(path.join(PKG, "gallery", name), "utf8");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const icon = (body) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

// The library's own light and dark themes, so the pages look like the videos.
const COLORS = {
  bg: ["color.surface", "color.bg"],
  alt: ["color.bg-alt", "color.bg-alt"],
  ink: ["color.text-strong", "color.text-strong"],
  text: ["color.text", "color.text"],
  muted: ["color.text-muted", "color.text-muted"],
  line: ["color.border-subtle", "color.border"],
  accent: ["color.accent-soft", "color.accent-soft"],
  solid: ["color.accent-strong", "color.accent"],
  "on-solid": ["color.on-accent", "color.on-accent"],
  field: ["color.teal.200", "color.teal.950"],
  "field-deep": ["color.teal.300", "color.teal.900"],
  "field-ink": ["color.teal.950", "color.teal.50"],
  code: ["color.surface-sunken", "color.surface-sunken"],
};
export function siteColors() {
  const [light, dark] = ["daylight", "midnight"].map((theme) => resolveEpisode(standInProject(null, PKG, { avatar: "sindy", theme }), ".").tokens);
  const rows = Object.entries(COLORS).map(([name, [l, d]]) => `  --${name}: light-dark(${light[l]}, ${dark[d]});`);
  return `:root {\n${rows.join("\n")}\n}\n`;
}

const FONT = (family, weight, name) => `@font-face { font-family: "${family}"; font-weight: ${weight}; font-display: swap; src: url("{{root}}fonts/${name}") format("woff2"); }`;
export const FONTS = [
  ["Inter", "400", "inter-400.woff2", "@fontsource/inter/files/inter-latin-400-normal.woff2"],
  ["Inter", "600", "inter-600.woff2", "@fontsource/inter/files/inter-latin-600-normal.woff2"],
  ["Inter", "700 800", "inter-800.woff2", "@fontsource/inter/files/inter-latin-800-normal.woff2"],
  ["JetBrains Mono", "400 700", "jetbrains-mono-400.woff2", "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2"],
];
export const fontCss = (root = "") => FONTS.map(([f, w, n]) => FONT(f, w, n).replace("{{root}}", root)).join("\n");

export const galleryAssets = () => ({ css: file("base.css") + file("gallery.css"), js: file("gallery.js") });

const chips = (name, values, checked, label = (v) => v) =>
  values.map((v) => `<label><input type="radio" name="${name}" value="${esc(v)}"${v === checked ? " checked" : ""} /><span>${esc(label(v))}</span></label>`).join("");

function stage(model, links) {
  const live = model.avatars.filter((a) => a.looks.some((l) => l.roles));
  if (!live.length) return "";
  const a = live[0];
  const pick = live.length > 1 ? `<fieldset><legend>Avatar</legend><div class="chips">${chips("avatar", live.map((x) => x.id), a.id, (id) => live.find((x) => x.id === id).name)}</div></fieldset>` : "";
  return `<section class="stage" id="avatars" aria-labelledby="stage-title">
  <div class="stage-in">
    <div class="stage-figure" data-stage></div>
    <form class="stage-controls">
      <h1 id="stage-title">Meet <span data-name>${esc(a.name)}</span></h1>
      <p>This is the presenter that the videos use, drawn live in your browser. The eyes follow your pointer.</p>
      ${pick}
      <fieldset><legend>Look</legend><div class="chips" data-looks></div></fieldset>
      <fieldset><legend>Mood</legend><div class="chips" data-moods></div></fieldset>
      <fieldset><legend>Mouth shape</legend><div class="chips small" data-visemes></div></fieldset>
      <div class="actions" data-actions></div>
      <p class="caption" data-caption aria-live="polite"></p>
      <figure class="snippet"><figcaption>Use this look in <code>avatars.json</code></figcaption><pre><code data-snippet></code></pre></figure>
      <p class="more" data-more>${links.avatar ? `<a data-avatar-link href="${esc(links.avatar(a.id))}">Parts, palette and voice</a>` : ""}<a data-sheet="expr" href="#">Mood sheet (PNG)</a><a data-sheet="visemes" href="#">Mouth sheet (PNG)</a><a data-sheet="gestures" href="#">Gesture sheet (PNG)</a></p>
    </form>
  </div>
</section>`;
}

// One card per scene kind, moment and episode, with its picture in each theme.
function sceneCards(model, links) {
  const cards = [];
  for (const ep of model.episodes) {
    const themes = Object.keys(ep.themes);
    if (!themes.length) continue;
    const first = ep.themes[themes.includes(model.theme) ? model.theme : themes[0]];
    first.scenes.forEach((s, i) => {
      const files = Object.fromEntries(themes.map((t) => [t, (ep.themes[t].scenes[i] || {}).file]).filter(([, f]) => f));
      cards.push({ scene: s.scene, title: s.title, episode: ep.id, files, file: s.file, w: first.width, h: first.height });
    });
  }
  const order = [...new Set(cards.map((c) => c.scene))];
  cards.sort((x, y) => order.indexOf(x.scene) - order.indexOf(y.scene));
  const html = cards
    .map((c) => {
      const doc = links.scene && links.scene(c.scene);
      return `<li data-find="${esc(`${c.scene} ${c.title} ${c.episode}`.toLowerCase())}">
      <button type="button" class="shot" data-zoom data-caption="${esc(`${c.scene}: ${c.title}`)}"><img src="${esc(c.file)}" alt="${esc(`The ${c.scene} scene, ${c.title}`)}" width="${c.w}" height="${c.h}" loading="lazy" /></button>
      <p><strong>${doc ? `<a href="${esc(doc)}">${esc(c.scene)}</a>` : esc(c.scene)}</strong> ${esc(c.title)}</p>
    </li>`;
    })
    .join("\n    ");
  return { html, files: cards.map((c) => c.files) };
}

function episodes(model) {
  return model.episodes
    .filter((ep) => Object.keys(ep.themes).length)
    .map((ep) =>
      Object.entries(ep.themes)
        .map(([t, e]) => {
          const v = e.video;
          const sheets = e.sheets.map((f, i) => `<a href="${esc(f)}">Contact sheet ${i + 1}</a>`).join("");
          const player = v
            ? `<div class="player"><video controls preload="none" poster="${esc(v.base)}.jpg" width="${e.width}" height="${e.height}"><source src="${esc(v.base)}.webm" type="${esc(VIDEO_TYPE)}" /><track kind="captions" label="Captions" src="${esc(v.base)}.vtt" default /></video><p class="unsupported" hidden>This browser cannot play AV1 video, which Chrome, Edge and Firefox can. <a href="${esc(v.base)}.webm" download>Download the video</a> to watch it in another player.</p></div>`
            : `<div class="player"><img src="${esc((e.scenes[0] || {}).file || e.sheets[0] || "")}" alt="" width="${e.width}" height="${e.height}" loading="lazy" /></div>`;
          const chapters = v ? `<ol class="chapters">${v.chapters.map((c) => `<li><button type="button" data-seek="${c.start}"><span>${esc(c.time)}</span> ${esc(c.title)}</button></li>`).join("")}</ol>` : "<p>The video is not rendered here; the contact sheets show each chapter.</p>";
          return `<article class="episode" data-theme-of="${esc(t)}"${t === model.theme ? "" : " hidden"}>
      ${player}
      <div><h3>${esc(ep.title)}</h3>${chapters}<p class="more">${sheets}</p></div>
    </article>`;
        })
        .join("\n    ")
    )
    .join("\n    ");
}

const icons = (model) =>
  Object.entries(model.icons)
    .map(([pack, set]) => `<h3>${esc(cap(pack))}</h3>\n  <ul class="icons">${Object.entries(set).map(([n, body]) => `<li data-find="icon ${esc(`${pack} ${n}`)}"><button type="button" data-copy="${esc(n)}">${icon(body)}<span>${esc(n)}</span></button></li>`).join("")}</ul>`)
    .join("\n  ");

export function galleryBody(model, links = {}) {
  const { html: cards, files: shots } = sceneCards(model, links);
  const data = { theme: model.theme, moods: model.moods, visemes: model.visemes, avatars: model.avatars, avatarDocs: links.avatar ? Object.fromEntries(model.avatars.map((a) => [a.id, links.avatar(a.id)])) : {}, shots };
  const eps = episodes(model);
  return `${stage(model, links)}
<div class="toolbar" role="group" aria-label="Filter the gallery">
  <div class="wrap">
    <input type="search" id="gallery-filter" placeholder="Find a scene or an icon" aria-label="Find a scene or an icon" />
    <fieldset class="chips" aria-label="Theme">${chips("theme", model.themes.map((t) => t.id), model.theme, (id) => model.themes.find((t) => t.id === id).title)}</fieldset>
    <nav aria-label="On this page"><a href="#scenes">Scenes</a><a href="#videos">Videos</a><a href="#icons">Icons</a></nav>
  </div>
</div>
<section class="wrap" id="scenes">
  <h2>Scenes</h2>
  <p>Each part of a video is one scene call. The pictures come from the demo episodes.</p>
  ${cards ? `<ul class="shots">\n    ${cards}\n  </ul>` : '<p class="empty">No demo stills.</p>'}
  <p class="empty" data-none hidden>No scene matches.</p>
</section>
<section class="wrap" id="videos">
  <h2>Demo videos</h2>
  ${eps || '<p class="empty">No demo episodes.</p>'}
</section>
<section class="wrap" id="icons">
  <h2>Icons</h2>
  <p>Select an icon to copy its name.</p>
  ${icons(model)}
</section>
${model.notes.length ? `<section class="wrap notes"><h2>Notes of this build</h2><ul>${model.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></section>` : ""}
<dialog class="zoom" aria-label="Scene"><img alt="" /><p></p><div class="actions"><button type="button" data-step="-1">Previous</button><button type="button" data-step="1">Next</button><button type="button" data-close>Close</button></div></dialog>
${dataScript("GALLERY", data)}
${model.live ? `<script src="${esc(model.live)}"></script>` : ""}`;
}

export function galleryPage(model) {
  const { css, js } = galleryAssets();
  const vars = { title: "avatars gallery", css: siteColors() + css, body: galleryBody(model), js };
  return file("index.html").replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
}
