// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The documentation site (site/build.mjs) without gallery media, so without a
// browser: every scene, avatar and guide has its page, local links reach
// files, and agents get Markdown and llms.txt. The build itself fails on
// links to missing files and headings.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { buildSite } from "../site/build.mjs";
import { highlight, plain, render } from "../site/lib/markdown.mjs";
import { REPO, suiteDir } from "./helpers.mjs";

const dirs = (d) => readdirSync(path.join(REPO, d), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
const GALLERY = { theme: "midnight", themes: [{ id: "midnight", title: "Midnight" }], moods: [], visemes: [], avatars: [], episodes: [], icons: {}, live: null, notes: [] };

describe("the site", () => {
  const tmp = suiteDir(before, after, "avatars-site-");
  let pages;
  const file = (p) => path.join(tmp.path, p);
  const text = (p) => readFileSync(file(p), "utf8");
  before(async () => {
    mkdirSync(file("gallery"));
    writeFileSync(file("gallery/gallery.json"), JSON.stringify(GALLERY));
    pages = (await buildSite({ out: tmp.path, reuse: true, url: "https://example.org/avatars" })).pages;
  });

  test("every scene, avatar, guide and skill has a page", () => {
    const want = [
      ...dirs("scenes").map((id) => `reference/scenes/${id}`),
      ...dirs("avatars").map((id) => `reference/avatars/${id}`),
      ...readdirSync(path.join(REPO, "docs")).filter((f) => f.endsWith(".md")).map((f) => `guides/${f.slice(0, -3)}`),
      ...dirs("skills").map((id) => `agents/${id}`),
    ];
    for (const p of want) for (const ext of ["html", "md"]) assert.ok(existsSync(file(`${p}.${ext}`)), `${p}.${ext}`);
  });

  test("every local link of every page reaches a file", () => {
    const missing = [];
    for (const p of ["index.html", "gallery/index.html", ...pages.map((x) => (x.path.endsWith("/") ? `${x.path}index.html` : `${x.path}.html`))]) {
      const html = text(p).replace(/<pre[\s\S]*?<\/pre>/g, "");
      assert.doesNotMatch(html, /\{\{(embed|script|call|light|dark|prompt)/, p);
      for (const [, href] of html.matchAll(/ (?:href|src)="([^"#]+)[^"]*"/g)) {
        if (/^[a-z]+:/i.test(href)) continue;
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(p), href));
        // Media that only a run with a browser makes.
        if (/^gallery\/(live|undefined)/.test(target)) continue;
        if (!existsSync(file(target))) missing.push(`${p}: ${href}`);
      }
    }
    assert.deepEqual(missing, []);
  });

  test("the token page has a column per theme for a primitive that a theme changes", () => {
    const row = (name) => text("reference/tokens.md").split("\n").find((l) => l.startsWith(`| \`${name}\` |`)).split(" | ").length;
    assert.equal(row("radius.xl"), 1 + dirs("themes").length);
    assert.equal(row("color.teal.500"), 2);
  });

  test("llms.txt lists the Markdown of every page with absolute links", () => {
    const llms = text("llms.txt");
    const listed = [...llms.matchAll(/\]\(https:\/\/example\.org\/avatars\/([^)]+\.md)\)/g)].map((m) => m[1]);
    assert.equal(listed.length, pages.filter((p) => p.nav !== "Overview").length);
    for (const l of listed) assert.ok(existsSync(file(l)), l);
    assert.doesNotMatch(text("llms-full.txt"), /<span class="swatch"|\{\{embed:/);
  });

  test("the search index points at pages and headings that exist", () => {
    const index = JSON.parse(/^window\.SEARCH = ([\s\S]*);\n$/.exec(text("search.js"))[1]);
    assert.ok(index.length > 100, `${index.length} entries`);
    for (const [href] of index) {
      const [p, id] = href.split("#");
      assert.ok(existsSync(file(p)), href);
      if (id) assert.ok(text(p).includes(`id="${id}"`), href);
    }
  });
});

describe("Markdown", () => {
  test("headings get GitHub's ids, numbered when they repeat", () => {
    const { headings } = render("# A\n\n## The `avatars` command\n\n## Options\n\n## Options\n");
    assert.deepEqual(headings.map((h) => h.id), ["a", "the-avatars-command", "options", "options-1"]);
  });
  test("highlighting keeps the code's text and escapes it", () => {
    const code = 'npm ci # <all> "x" & more';
    const html = highlight(code, "bash");
    assert.match(html, /<span class="c"># &lt;all&gt;/);
    assert.equal(plain(html), code);
  });
});
