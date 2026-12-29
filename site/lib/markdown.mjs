// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// Markdown to HTML for the documentation site: GitHub's heading ids, links
// between source files turned into links between pages, wide tables in a
// scroller, and code blocks with a copy button.
import { Marked } from "marked";
import { esc } from "../../cli/lib/gallery-page.mjs";

// The text outside the tags of rendered Markdown.
export const plain = (html) => [...html.matchAll(/(?:^|>)([^<]+)/g)].map((m) => m[1]).join("").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

// GitHub's id of a heading text.
export const slug = (text) => text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

const WORDS = {
  js: "const|let|var|function|return|new|import|from|export|default|async|await|if|else|for|of|in|class|true|false|null",
  json: "true|false|null",
  bash: "if|then|fi|for|do|done|export|cd",
  yaml: "true|false|null",
};
const ALIAS = { javascript: "js", mjs: "js", sh: "bash", shell: "bash", yml: "yaml" };

// Colours for comments, strings and keywords; other languages stay plain.
export function highlight(code, name) {
  const lang = ALIAS[name] || name;
  if (lang === "html") return esc(code).replace(/(&lt;!--[\s\S]*?--&gt;)|(&lt;\/?[\w-]+)|(&quot;[^&\n]*&quot;)/g, (m, c, k, s) => `<span class="${c ? "c" : k ? "k" : "s"}">${m}</span>`);
  if (!WORDS[lang]) return esc(code);
  const comment = lang === "js" ? "\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/" : lang === "json" ? "(?!)" : "(?<=^|\\s)#[^\\n]*";
  const re = new RegExp(`(${comment})|("(?:\\\\.|[^"\\\\\\n])*"(?=\\s*:)|(?<![\\w.])[\\w-]+(?=:\\s))|("(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`[^\`]*\`)|(?<![\\w.-])(${WORDS[lang]})(?![\\w-])`, "g");
  let out = "";
  let at = 0;
  for (const m of code.matchAll(re)) {
    const cls = m[1] ? "c" : m[2] ? "k" : m[3] ? "s" : "w";
    out += `${esc(code.slice(at, m.index))}<span class="${cls}">${esc(m[0])}</span>`;
    at = m.index + m[0].length;
  }
  return out + esc(code.slice(at));
}

export const codeBlock = (code, lang) => `<div class="codeblock"><pre tabindex="0"><code>${highlight(code, lang)}</code></pre><button type="button" class="copy" data-copy-code>Copy</button></div>\n`;

// { html, headings: [{ level, id, text }], sections: [{ id, title, text }] }.
// link(href) gives the page's href; image(src, alt) the markup of a picture.
export function render(md, { link = (h) => h, image } = {}) {
  const headings = [];
  const seen = new Map();
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        const text = plain(html);
        let id = slug(text);
        const n = seen.get(id) || 0;
        seen.set(id, n + 1);
        if (n) id += `-${n}`;
        headings.push({ level: depth, id, text });
        return depth === 1 ? `<h1>${html}</h1>\n` : `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-label="Link to this section">#</a>${html}</h${depth}>\n`;
      },
      code({ text, lang }) {
        return codeBlock(text, (lang || "").split(/\s/)[0]);
      },
      link({ href, title, tokens }) {
        return `<a href="${esc(link(href))}"${title ? ` title="${esc(title)}"` : ""}>${this.parser.parseInline(tokens)}</a>`;
      },
      image({ href, text }) {
        return image ? image(href, text) : `<img src="${esc(href)}" alt="${esc(text)}" loading="lazy" />`;
      },
    },
  });
  const html = marked.parse(md).replace(/<table>/g, '<div class="scroll" tabindex="0"><table>').replace(/<\/table>/g, "</table></div>");
  // A heading's text for the search: what follows it, up to the next heading.
  const parts = html.split(/(?=<h[1-4][ >])/);
  const sections = [];
  let i = 0;
  for (const part of parts) {
    if (!/^<h[1-4][ >]/.test(part)) continue;
    const h = headings[i++];
    const body = plain(part.replace(/^<h\d[\s\S]*?<\/h\d>/, "").replace(/<button[\s\S]*?<\/button>|<svg[\s\S]*?<\/svg>/g, "")).replace(/\s+/g, " ").trim();
    sections.push({ id: h.level === 1 ? "" : h.id, title: h.text, text: body });
  }
  return { html, headings, sections };
}
