// SPDX-FileCopyrightText: 2026 Dennis Klein <d.klein@gsi.de>
// SPDX-License-Identifier: Apache-2.0
// The reference pages, written from the library itself: scene READMEs and
// tokens, avatar, look and part manifests, the performer's vocabulary, themes,
// formats, the JSON Schemas and the command's usage. Every page is Markdown,
// so agents read the same text as people; `{{embed:name}}` lines mark where
// the HTML page shows pictures (page.embeds).
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { esc, icon } from "../../cli/lib/gallery-page.mjs";
import { vocabulary } from "../../cli/lib/live.mjs";
import { BUILTIN_SCENES, CATEGORIES, PKG, readJson, resolveEpisode } from "../../cli/lib/project.mjs";
import { standInProject } from "../../cli/lib/sheet.mjs";
import { flatten, parseColor } from "../../cli/lib/tokens.mjs";

const at = (...p) => path.join(PKG, ...p);
const text = (p) => readFileSync(at(p), "utf8");
const dirs = (p) => (existsSync(at(p)) ? readdirSync(at(p), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : []);
const files = (p, ext) => (existsSync(at(p)) ? readdirSync(at(p)).filter((f) => f.endsWith(ext)).sort() : []);
const line = (s) => String(s).replace(/\n/g, " ");
const cell = (s) => line(s).replace(/[\\|]/g, "\\$&");
// In a code span a backslash stands for itself; only a pipe ends the cell.
const code = (s) => `\`${line(s).split("|").join("\\|")}\``;
const codes = (list) => (list || []).map(code).join(", ") || "none";
const table = (head, rows) => (rows.length ? `| ${head.join(" | ")} |\n| ${head.map(() => "---").join(" | ")} |\n${rows.map((r) => `| ${r.join(" | ")} |`).join("\n")}\n` : "None.\n");
const swatch = (v) => (parseColor(v) ? `<span class="swatch" style="background:${esc(v)}"></span>` : "");
// A picture in a token is too long for a table.
const value = (v) => `${swatch(v)}${code(String(v).length > 200 ? `${String(v).slice(0, 60)}…` : v)}`;

export const themeList = () => dirs("themes").map((id) => readJson(at("themes", id, "theme.json")));
const tokensOf = (theme) => resolveEpisode(standInProject(null, PKG, { avatar: dirs("avatars")[0], theme }), ".").tokens;

// The text of a "## title" section without its heading.
export function section(md, title) {
  const start = md.indexOf(`\n## ${title}\n`);
  if (start < 0) throw new Error(`no section "${title}"`);
  const body = md.slice(start + title.length + 5);
  const end = body.search(/^## /m);
  return (end < 0 ? body : body.slice(0, end)).trim();
}

// Scenes --------------------------------------------------------------------
function scenePages(themes, gallery) {
  // In the order of an episode, as the bundle has them.
  const ids = [...new Set([...BUILTIN_SCENES, ...dirs("scenes")])];
  return ids.filter((id) => existsSync(at("scenes", id, "README.md"))).map((id) => {
    const readme = text(`scenes/${id}/README.md`);
    const [head, ...rest] = readme.split(/\n(?=\n)/);
    const tokens = [...flatten(existsSync(at("scenes", id, "tokens.json")) ? readJson(at("scenes", id, "tokens.json")) : {}, id)];
    const shots = gallery.episodes.flatMap((ep) => {
      const first = (Object.values(ep.themes)[0] || { scenes: [] }).scenes;
      return first.map((s, i) => ({ s, i })).filter(({ s }) => s.scene === id).map(({ s, i }) => ({ title: s.title, files: Object.fromEntries(Object.entries(ep.themes).map(([t, e]) => [t, e.scenes[i].file])) }));
    });
    const values = tokens.length ? `\n## Token values\n\nA theme or a brand can set each of these. [Design system](../../docs/design-system.md) explains how.\n\n${table(["Token", ...themes.map((t) => t.title)], tokens.map(([name]) => [code(name), ...themes.map((t) => value(t.tokens[name]))]))}` : "";
    return {
      path: `reference/scenes/${id}`,
      source: `scenes/${id}/README.md`,
      group: "Scenes",
      title: id,
      summary: rest[0].trim().replace(/\s+/g, " ").split(/(?<=\.)\s/)[0],
      md: `${head}\n${shots.length ? "\n{{embed:shots}}\n" : ""}${rest.join("\n")}\n${values}`,
      embeds: { shots: (page) => `<div class="still-row">${shots.slice(0, 2).map((s) => page.picture(s.files, `The ${id} scene: ${s.title}`)).join("")}</div>` },
    };
  });
}

// Avatars and parts ---------------------------------------------------------
function avatarPages(themes) {
  // The theme that a project has until it selects one.
  const shown = themes.find((t) => t.id === "midnight");
  return dirs("avatars").map((id) => {
    const dir = `avatars/${id}`;
    const a = readJson(at(dir, "avatar.json"));
    const looks = files(`${dir}/looks`, ".json").map((f) => readJson(at(dir, "looks", f))).sort((x, y) => (y.id === a.look) - (x.id === a.look));
    const voices = a.voice ? readJson(at(dir, a.voice)) : null;
    const bible = existsSync(at(dir, "CHARACTER.md")) ? text(`${dir}/CHARACTER.md`).replace(/^# .*\n/, "").replace(/^(#+) /gm, "#$1 ").trim() : "";
    const host = resolveEpisode(standInProject(null, PKG, { avatar: id, theme: shown.id }), ".").cast.host;
    const presets = voices ? Object.entries(voices.presets).map(([name, p]) => [`${code(name)}${name === voices.default ? " (default)" : ""}`, code(p.engine || "kokoro"), p.mix ? Object.entries(p.mix).map(([v, w]) => `${code(v)} ${w}`).join(", ") : "", p.speed ?? 1, p.pitch ?? 0]) : [];
    return {
      path: `reference/avatars/${id}`,
      source: `${dir}/avatar.json`,
      group: "Avatars",
      title: a.name,
      summary: `The avatar ${a.name}: looks, palette, voice and character.`,
      md: `# ${a.name}

{{embed:looks}}

Use the avatar as the host in \`avatars.json\`:

\`\`\`json
{ "cast": { "host": { "avatar": "${id}", "look": "${a.look}" } } }
\`\`\`

${table(["Property", "Value"], [["Base", code(a.base)], ["Default look", code(a.look)], ["Identity parts", codes(a.identity)], ["Disclosure", a.disclosure || ""]])}
## Looks

${table(["Look", "Title", "Wears"], looks.map((l) => [code(l.id), l.title || "", codes(l.wear)]))}
## Voice presets

${table(["Preset", "Engine", "Voice blend", "Speed", "Pitch"], presets)}
## Palette

The colours of the default look in the ${shown.title} theme.

${table(["Role", "Colour"], Object.entries(host.palette).sort().map(([r, v]) => [code(r), value(v)]))}
## Character

${bible || "No character bible."}
`,
      embeds: { looks: () => `<div class="looks">${looks.map((l) => `<figure><div data-pose='${JSON.stringify({ avatar: id, look: l.id, mood: l.id === a.look ? "happy" : "neutral" })}'></div><figcaption>${esc(l.id)}</figcaption></figure>`).join("")}</div>` },
    };
  });
}

function partsPage() {
  const list = [
    ...dirs("parts").flatMap((c) => dirs(`parts/${c}`).map((n) => `parts/${c}/${n}`)),
    ...dirs("avatars").flatMap((a) => dirs(`avatars/${a}/parts`).map((n) => `avatars/${a}/parts/${n}`)),
  ].map((dir) => ({ dir, p: readJson(at(dir, "part.json")) }));
  const groups = CATEGORIES.map((c) => [c, list.filter(({ p }) => p.category === c)]).filter(([, l]) => l.length);
  return {
    path: "reference/parts",
    group: "Avatars",
    title: "Parts",
    summary: "Every part an avatar can be drawn from: slots, colours, colourways and options.",
    md: `# Parts

A part draws one piece of an avatar. A look lists the parts that an avatar
wears. [Avatars](../docs/avatars.md) explains how to make one.

${groups.map(([c, l]) => `## ${c.charAt(0).toUpperCase() + c.slice(1)}\n\n${l.map(({ dir, p }) => {
      const options = Object.entries(p.options || {});
      const rows = [["Fits", codes(p.fits)], ["Slots", codes(p.slots)], ["Palette roles", codes(p.roles)]];
      if (Object.keys(p.colourways || {}).length) rows.push(["Colourways", codes(Object.keys(p.colourways))]);
      if ((p.marks || []).length) rows.push(["Brand marks", codes(p.marks)]);
      if ((p.hides || []).length) rows.push(["Hides", codes(p.hides)]);
      for (const [n, o] of options) rows.push([`Option ${code(n)}`, `${cell(o.description || o.type || "")} (default ${code(JSON.stringify(o.default))})`]);
      return `### ${p.id}\n\n${p.title ? `${p.title}. ` : ""}${p.description || ""}\n\n${table(["Property", "Value"], rows)}\n[Source](../${dir}/part.js)\n`;
    }).join("\n")}`).join("\n")}`,
  };
}

// Acting --------------------------------------------------------------------
function actingPage() {
  const v = vocabulary(PKG);
  const bases = dirs("rigs").flatMap((r) => dirs(`rigs/${r}/bases`).map((b) => readJson(at("rigs", r, "bases", b, "base.json"))));
  const num = (o, k) => (o[k] == null ? "" : String(o[k]));
  const shape = Object.keys(Object.values(v.visemes)[0]);
  const pose = (d, label) => `<figure><div data-pose='${JSON.stringify(d)}'></div><figcaption>${esc(label)}</figcaption></figure>`;
  return {
    path: "reference/acting",
    group: "Avatars",
    title: "Moods, mouth shapes and gestures",
    summary: "The words that scenes and scripts use to move a presenter.",
    md: `# Moods, mouth shapes and gestures

Scenes and scripts move the presenter with these words only. Every avatar
knows all moods and mouth shapes.

## Moods

{{embed:moods}}

Use a mood in a line, \`say: [{ id: "why", mood: "thinking" }]\`, or at a time,
\`.feel("why:stop", "surprised")\`. [Writing an episode](../docs/authoring.md)
has the details. Each mood is a set of numbers:

${table(["Mood", ...v.exprKeys.map(code)], Object.entries(v.moods).map(([n, m]) => [code(n), ...v.exprKeys.map((k) => num(m, k))]))}
## Mouth shapes

{{embed:visemes}}

The voice tool gives the mouth shapes (visemes) of each line. You do not write
them.

${table(["Viseme", ...shape.map(code)], Object.entries(v.visemes).map(([n, m]) => [code(n), ...shape.map((k) => num(m, k))]))}
## Gestures

{{embed:gestures}}

A base lists the gestures that it can draw. Call one with
\`.gesture("intro:Hi", "wave")\`.

${table(["Base", "Gestures"], bases.map((b) => [code(b.id), codes(b.gestures)]))}
## Temperament

These numbers give the default motion. An avatar can change each of them in
\`avatar.json\`. [The design contract](../DESIGN.md#performer-and-pose) gives
their meaning.

${table(["Key", "Default"], Object.entries(v.temperament).map(([k, n]) => [code(k), code(JSON.stringify(n))]))}`,
    embeds: {
      moods: () => `<div class="poses">${Object.keys(v.moods).map((m) => pose({ mood: m }, m)).join("")}</div>`,
      gestures: () => `<div class="poses">${[...new Set(bases.flatMap((b) => b.gestures))].map((g) => pose({ mood: "happy", gesture: g }, g)).join("")}</div>`,
      visemes: () => `<div class="poses mouths">${Object.keys(v.visemes).map((m) => pose({ mood: "neutral", viseme: m }, m)).join("")}</div>`,
    },
  };
}

// Design --------------------------------------------------------------------
function tokensPage(themes) {
  // Primitives that no theme changes need one column.
  const shared = new Set(files("tokens", ".tokens.json").flatMap((f) => [...flatten(readJson(at("tokens", f)), f).keys()]).filter((n) => themes.every((t) => t.tokens[n] === themes[0].tokens[n])));
  const names = Object.keys(themes[0].tokens);
  const groups = (list) => Object.entries(Object.groupBy(list, (n) => n.split(".")[0]));
  const rows = (list) => table(["Token", ...themes.map((t) => t.title)], list.map((n) => [code(n), ...themes.map((t) => value(t.tokens[n]))]));
  return {
    path: "reference/tokens",
    group: "Design",
    title: "Design tokens",
    summary: "Every design token and its value in each theme.",
    md: `# Design tokens

A token is a named design value. In CSS, \`color.accent\` is
\`var(--av-color-accent)\`. In a script, it is \`Avatars.tokens.get("color.accent")\`.
Set a token in \`tokens\` of \`avatars.json\`, \`brand.json\` or \`episode.json\`.
[Design system](../docs/design-system.md) explains the levels.

${groups(names.filter((n) => !shared.has(n))).map(([g, l]) => `## ${g}\n\n${rows(l)}`).join("\n")}
## Primitive values

These tokens are the same in every theme. Themes refer to them.

${table(["Token", "Value"], names.filter((n) => shared.has(n)).map((n) => [code(n), value(themes[0].tokens[n])]))}`,
  };
}

function themesPage(themes, gallery) {
  const formats = dirs("formats").map((id) => readJson(at("formats", id, "format.json")));
  const packs = dirs("icons");
  const shot = (t) => {
    for (const ep of gallery.episodes) for (const s of (ep.themes[t] || { scenes: [] }).scenes) if (s.scene === "diagram") return s.file;
    return null;
  };
  return {
    path: "reference/themes",
    group: "Design",
    title: "Themes, formats and icons",
    summary: "The themes, picture formats and icon packs that a project can select.",
    md: `# Themes, formats and icons

Select these in \`avatars.json\`, or in \`episode.json\` for one episode.

## Themes

{{embed:themes}}

${table(["Theme", "Title", "Fonts"], themes.map((t) => [code(t.id), t.title, [...new Set(t.fonts.map((f) => f.family))].join(", ")]))}
## Formats

${table(["Format", "Size", "Presenter shots"], formats.map((f) => [code(f.id), `${f.width} × ${f.height}`, codes(Object.keys(f.shots))]))}
## Icons

{{embed:icons}}

${table(["Pack", "Icons"], packs.map((p) => [code(p), codes(files(`icons/${p}`, ".svg").map((f) => f.slice(0, -4)))]))}`,
    embeds: {
      themes: (page) => `<div class="still-row">${themes.map((t) => (shot(t.id) ? `<figure>${page.picture({ [t.id]: shot(t.id) }, `A diagram in ${t.title}`)}<figcaption>${esc(t.title)}</figcaption></figure>` : "")).join("")}</div>`,
      icons: () => `<div class="icon-row">${Object.values(gallery.icons).flatMap((set) => Object.entries(set)).map(([n, body]) => `<span title="${esc(n)}">${icon(body)}</span>`).join("")}</div>`,
    },
  };
}

// Files and command ---------------------------------------------------------
const defs = () => readJson(at("core/schemas/defs.schema.json")).$defs;
function typeOf(s, all) {
  if (!s || typeof s !== "object") return "any";
  if (s.$ref) {
    const m = /#\/\$defs\/(.+)$/.exec(s.$ref);
    if (!m) return s.$ref.replace(".schema.json", " tree");
    const t = all[m[1]];
    return t && (t.type || t.enum || t.pattern) ? typeOf(t, all) : m[1];
  }
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(" or ");
  if (s.const !== undefined) return JSON.stringify(s.const);
  const any = s.anyOf || s.oneOf;
  if (any) return [...new Set(any.map((x) => typeOf(x, all)))].join(" or ");
  if (s.allOf) return typeOf(s.allOf[0], all);
  if (Array.isArray(s.type)) return s.type.join(" or ");
  if (s.type === "array" && s.items) return `list of ${typeOf(s.items, all)}`;
  return s.type || "any";
}
const about = (s, all) => {
  if (s.description) return s.description;
  const m = /#\/\$defs\/(.+)$/.exec(s.$ref || "");
  return (m && all[m[1]] && all[m[1]].description) || "";
};
// Properties, with those of nested objects as parent.child.
function properties(s, all, prefix = "") {
  return Object.entries(s.properties || {}).filter(([k]) => k !== "$schema").flatMap(([k, p]) => {
    const own = [code(prefix + k), cell(typeOf(p, all)), (s.required || []).includes(k) ? "yes" : "", cell(about(p, all))];
    const inner = p.properties ? [p, `${prefix}${k}.`] : p.items && p.items.properties ? [p.items, `${prefix}${k}[].`] : null;
    return [own, ...(inner ? properties(inner[0], all, inner[1]) : [])];
  });
}
function filesPage() {
  const all = defs();
  const list = files("core/schemas", ".schema.json").filter((f) => !/^(defs|tokens)\./.test(f)).map((f) => ({ f, s: readJson(at("core/schemas", f)) }));
  const first = ["project", "episode", "script", "brand"];
  const rank = ({ f }) => (first.indexOf(f.split(".")[0]) + 1 || 99);
  list.sort((a, b) => rank(a) - rank(b) || a.f.localeCompare(b.f));
  return {
    path: "reference/files",
    group: "Project",
    title: "File formats",
    summary: "Every property of every JSON file, from the schemas.",
    md: `# File formats

These tables come from the JSON Schemas in \`core/schemas/\`. The command
\`avatars validate\` checks each file against its schema. Keys that start with
\`_\` are comments. Other unknown keys are errors.

${list.map(({ f, s }) => `## ${s.title}\n\n${s.description || ""}\n\n${table(["Key", "Type", "Required", "Meaning"], properties(s, all))}\n[Schema](../core/schemas/${f})\n`).join("\n")}`,
  };
}

function cliPage() {
  const usage = execFileSync(process.execPath, [at("cli/avatars.mjs"), "help"], { encoding: "utf8" }).trim();
  return {
    path: "reference/cli",
    source: "cli/avatars.mjs",
    base: ".",
    group: "Project",
    title: "Command line",
    summary: "Every command and option of avatars.",
    md: `# Command line\n\nRun the commands in a project with \`npx avatars\`.\n\n\`\`\`text\n${usage}\n\`\`\`\n\n${section(text("DESIGN.md"), "CLI").replace(/^\*\*(.+?)\.\*\* /gm, "### $1\n\n")}\n`,
  };
}

export function referencePages(gallery) {
  const themes = themeList().map((t) => Object.assign({ tokens: tokensOf(t.id) }, t));
  return [
    ...scenePages(themes, gallery),
    ...avatarPages(themes),
    actingPage(),
    partsPage(),
    tokensPage(themes),
    themesPage(themes, gallery),
    cliPage(),
    filesPage(),
    { path: "reference/design", source: "DESIGN.md", group: "Project", title: "Design contract", summary: "The exact rules of the runtime, the formats and the command.", md: text("DESIGN.md").replace(/^# .*/, "# Design contract") },
  ];
}
