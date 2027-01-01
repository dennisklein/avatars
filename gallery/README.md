# Gallery

The gallery is the catalogue of the library: what every avatar looks like in
every look, and what the scenes look like in every theme. It is generated, not
committed; `gallery/out/` is git-ignored.

```bash
npm run gallery                                   # gallery/out/index.html
node cli/avatars.mjs gallery --out DIR            # anywhere
node cli/avatars.mjs gallery --out DIR --project P   # with a project's library
node cli/avatars.mjs gallery --out DIR --videos --store S   # with the demo videos
```

The command writes:

| File | Contents |
| --- | --- |
| `index.html` | the page: a live presenter, scene stills, demo videos and icons |
| `gallery.json` | what the page shows, as data |
| `avatars/<avatar>-<look>-expr.png` | the avatar in every mood |
| `avatars/<avatar>-<look>-visemes.png` | the avatar with every mouth shape |
| `avatars/<avatar>-<look>-gestures.png` | the avatar with every gesture, in a wide shot and in the bubble |
| `live/avatars.js` | the presenter runtime with every avatar and look in every theme |
| `live/<avatar>.webm` | with `--videos`: the avatar's voice sample |
| `episodes/<theme>/<episode>/scene-<n>-<scene>.jpg` | a still of each scene of each demo episode |
| `episodes/<theme>/<episode>/contact-sheet-*.jpg` | two stills per chapter |
| `episodes/<theme>/<episode>/<episode>.webm`, `.jpg`, `.vtt` | with `--videos`: the published video of each voiced demo episode, its poster and captions |

`base.css` (type, controls), `gallery.css` and `gallery.js` go into the page;
`cli/lib/gallery-page.mjs` writes its content and takes its colours from the
daylight and midnight themes. The documentation site ([site/](https://github.com/dennisklein/avatars/blob/main/site/README.md))
shows the same content in its own frame. The live presenter runs the code that
episodes run; only the page decides when a mood or a gaze changes.

Avatar sheets cover every avatar and look of this package and, with a
project, of its `library/`; a project avatar shadows a package avatar of the
same id. The sheets use the project's theme and brand marks when there is a
project, else the `midnight` theme and no marks (`--theme` picks another).
A sheet that fails to draw fails the command.

Episode stills come from the demo project in `examples/demo/`: each episode is
rendered in every theme of the package, with fixture narration when it has
not been voiced. They take a few seconds per episode and theme, need the
HyperFrames browser, and are best effort: failures are listed at the bottom of
the page and on the console without failing the command.

## Videos

`--videos` publishes each demo episode in every theme as `avatars publish`
does (AV1 and Opus in WebM without burned-in captions, a poster and WebVTT
captions) and
shows it in a player before the episode's contact sheets. Videos need voiced
narration, so voice the demo first; an episode that is not voiced gets a note
instead of a video:

```bash
node cli/avatars.mjs voice-setup --project examples/demo
node cli/avatars.mjs voice --all --project examples/demo
node cli/avatars.mjs gallery --out gallery/out --videos --store .gallery-store
```

`--video-themes midnight,daylight` makes the videos in these themes only. The
other themes keep their stills and contact sheets. The workflow below uses it,
because every further theme adds the render time of all demo episodes.

Each video takes minutes to render. `--store DIR` keeps them in a directory
with one entry per theme, episode and render (`gallery-<theme>-<episode>-<hash>/`),
whose hash covers the render hash of the themed episode and its narration:
the next run publishes only the videos whose episode, narration, theme or
library code changed. A run that made every video removes the `gallery-*`
entries it did not use, so the store holds only the current videos.

`.github/workflows/gallery.yml` builds the documentation site of `main`, and the
gallery in it, this way: it voices the demo with the voice model from the
Actions cache, keeps the store in the Actions cache, and deploys the site to
GitHub Pages.

## Avatar sheets

`sheet.html` draws one avatar. `avatars sheet` copies it into a temporary
directory next to a `vendor/` bundle built for a cast of only that avatar and
look, opens it and takes a screenshot:

```bash
node cli/avatars.mjs sheet sindy -o sindy.png                    # moods
node cli/avatars.mjs sheet sindy --look hoodie --mode visemes -o mouths.png
node cli/avatars.mjs sheet sindy --mode big --theme midnight -o big.png
```

| Mode | Cells |
| --- | --- |
| `expr` (default) | every mood of the vocabulary (`Avatars.performer.MOODS`), then the avatar's own moods |
| `visemes` | every viseme, held |
| `gaze` | looking left, right, up, and down to the right |
| `gestures` | every gesture of the base, in a wide shot and in the bubble |
| `big` | neutral, and talking happily with a wave where the base supports it, at full size |

Every cell renders the presenter with seed 3 at a fixed time, so sheets are
the same on every run and differences between two sheets come from the
avatar, the look or the theme.

`index.html` and `sheet.html` take placeholders the command fills:
`{{title}}`, `{{css}}`, `{{body}}` and `{{js}}` in the index; `{{title}}` and
`{{font-faces}}` (the theme's `@font-face` rules) in the sheet.
