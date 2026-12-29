// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The frame of every page: head, top bar, side navigation, contents, footer.
import { esc } from "../../cli/lib/gallery-page.mjs";

export const REPO = "https://github.com/dennisklein/avatars";
const TOP = [["gallery/", "Gallery"], ["guides/", "Guides"], ["reference/", "Reference"], ["agents/", "Agents"]];
const file = (p) => (p === "" || p.endsWith("/") ? `${p}index.html` : `${p}.html`);
export const outFile = file;

// `root` leads from a page to the site's root: "", "../", "../../".
export const rootOf = (path) => "../".repeat(path.split("/").length - 1);

export function shell({ path, title, summary, body, wide, scripts = "" }) {
  const root = rootOf(path);
  const top = TOP.map(([p, label]) => `<a href="${root}${file(p)}"${path.startsWith(p) ? ' aria-current="true"' : ""}>${label}</a>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(path ? `${title} · avatars` : title)}</title>
<meta name="description" content="${esc(summary || "")}" />
<link rel="icon" href="${root}icon.svg" />
<link rel="stylesheet" href="${root}site.css" />
</head>
<body data-root="${root}">
<a class="skip" href="#main">Skip to the content</a>
<header class="top"><div class="wrap">
  <a class="brand" href="${root}index.html">avatars</a>
  <nav aria-label="Main">${top}</nav>
  <button type="button" class="find" data-search-open aria-label="Search the documentation"><span>Search</span><kbd>/</kbd></button>
  <a class="repo" href="${REPO}">GitHub</a>
</div></header>
<main id="main"${wide ? "" : ' class="wrap docs"'}>
${body}
</main>
<footer class="foot"><div class="wrap">
  <p>avatars is open source under the Apache License 2.0.</p>
  <p><a href="${root}llms.txt">llms.txt</a><a href="${REPO}">Source code</a><a href="${REPO}/issues">Report a problem</a></p>
</div></footer>
<dialog class="search" aria-label="Search"><input type="search" id="site-search" placeholder="Search guides, scenes, tokens, commands" autocomplete="off" /><ol></ol></dialog>
<script src="${root}site.js"></script>
${scripts}
</body>
</html>
`;
}

// The side navigation of one part of the site; pages: its pages in order.
function side(pages, path) {
  const root = rootOf(path);
  const groups = Object.entries(Object.groupBy(pages, (p) => p.group || ""));
  return `<nav class="side" aria-label="Pages"><details open><summary>All pages</summary>${groups
    .map(([g, list]) => `${g ? `<h2>${esc(g)}</h2>` : ""}<ul>${list.map((p) => `<li><a href="${root}${file(p.path)}"${p.path === path ? ' aria-current="page"' : ""}>${esc(p.nav || p.title)}</a></li>`).join("")}</ul>`)
    .join("")}</details></nav>`;
}

export function docPage(page, siblings) {
  const root = rootOf(page.path);
  const toc = page.headings.filter((h) => h.level === 2 || (h.level === 3 && page.headings.length < 30));
  const i = siblings.findIndex((p) => p.path === page.path);
  const near = [[siblings[i - 1], "Previous"], [siblings[i + 1], "Next"]].filter(([p]) => p);
  const links = [`<a href="${root}${file(page.path).replace(/\.html$/, ".md")}">Markdown for agents</a>`];
  if (page.source) links.push(`<a href="${REPO}/blob/main/${page.source}">Source</a>`);
  return shell({
    path: page.path,
    title: page.title,
    summary: page.summary,
    scripts: page.live ? `<script src="${root}gallery/live/avatars.js"></script><script>drawPoses();</script>` : "",
    body: `${side(siblings, page.path)}
<article class="prose">
${page.html}
<p class="more source">${links.join("")}</p>
${near.length ? `<nav class="near" aria-label="Nearby pages">${near.map(([p, l]) => `<a href="${root}${file(p.path)}"><small>${l}</small>${esc(p.nav || p.title)}</a>`).join("")}</nav>` : ""}
</article>
${toc.length > 2 ? `<nav class="toc" aria-label="On this page"><h2>On this page</h2><ul>${toc.map((h) => `<li class="l${h.level}"><a href="#${h.id}">${esc(h.text)}</a></li>`).join("")}</ul></nav>` : ""}`,
  });
}
