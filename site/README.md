# Documentation site

The site at <https://dennisklein.github.io/avatars/>: the gallery, the guides,
the reference and the pages for coding agents. It is generated, not committed;
`site/out/` is git-ignored.

```bash
npm run site                                            # site/out/index.html, no videos
node site/build.mjs --out site/out --reuse              # keep the gallery media of the last run
node site/build.mjs --out site/out --videos --store .gallery-store   # with the voiced videos
node site/build.mjs --out site/out --videos --store .gallery-store --video-themes midnight,daylight   # the demo videos in two themes, as gallery.yml does
```

Open `site/out/index.html` in a browser; the site needs no server.

## Where the pages come from

| Pages | Source |
| --- | --- |
| Start page | `home.html`, with a scene of the demo tour as code and picture |
| Gallery | `cli/lib/gallery.mjs`, `cli/lib/gallery-page.mjs`, `gallery/` |
| Guides | `docs/*.md`; `GUIDES` in `build.mjs` gives their order |
| Reference | written by `lib/reference.mjs` from scene READMEs, tokens, manifests, the performer, the schemas and `avatars help` |
| Agents | `agents.md`, `skills/*/SKILL.md`, `integrations/` |
| `llms.txt` | `llms.txt` with one line per page |

A new scene, avatar, part, theme, format, icon or schema gets its place in the
reference without a change here. A new guide appears under "More" until
`GUIDES` lists it.

Links in the Markdown files are the ones that work on GitHub. The build turns
a link to a file that has a page into a link to that page, and any other into a
link to the repository. It fails for a file or heading that does not exist.

## Diagrams

`docs/images/*.svg` hold their own colours for GitHub. The site puts a diagram
into the page without its `<style>`, and `site.css` colours the classes `box`,
`hot`, `line`, `curve`, `s` (small) and `m` (monospace).

## Explainer videos

`videos/` is a project of this library. `--videos` voices and renders its
episodes on a miss in the store, as `avatars ci` does. A guide shows one with a
comment on a line of its own, which GitHub hides:

```markdown
<!-- video: how-a-frame-is-made -->
```

Work on an episode as in any project, for example
`node cli/avatars.mjs check --all --project site/videos`.
