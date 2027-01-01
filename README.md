# avatars

Instructor avatars, scenes and a design system for tutorial videos that are
plain text files: a narration script and a chain of scene calls, voiced by a
local speech model and rendered on a CPU with
[HyperFrames](https://github.com/heygen-com/hyperframes). Every frame is a
pure function of time, so a video renders the same anywhere and renders again
whenever its source changes. The library is for projects whose documentation
wants short screencast-and-slides videos that coding agents can write, check
and keep up to date: a project references it by git tag and keeps only its
brand, pronunciations, episodes and checks.

The [documentation site](https://dennisklein.github.io/avatars/) has the gallery,
the guides, a reference of every scene, token, file and command, and a prompt
for your coding agent.

| Sindy in the `hoodie` look | Sindy in the `blazer-glasses` look |
| --- | --- |
| ![Sindy's moods in a slate hoodie with an emblem patch and a hair clip](docs/images/sindy-hoodie.png) | ![Sindy's moods in a navy blazer and gold round glasses](docs/images/sindy-blazer-glasses.png) |

| Benny in the `flannel` look | Benny's gestures, in a wide shot and in the bubble |
| --- | --- |
| ![Benny's moods in a checked shirt and glasses](docs/images/benny-flannel.png) | ![Benny waves, points, presents, gives a thumbs-up, counts, thinks and shrugs](docs/images/benny-gestures.png) |

## Quick start

You need Node.js 22.19 or later, Python 3.10 to 3.13 for the voice, FFmpeg with
libx264 (renders), libsvtav1 and libopus (published videos) and a Chrome that
HyperFrames can drive. Create a project from the
template; its `package.json` depends on the library by tag,
`"@dennisklein/avatars": "github:dennisklein/avatars#semver:^0.2"`:

```bash
npx --yes --package github:dennisklein/avatars#semver:^0.2 avatars new project my-videos
cd my-videos
npm install
```

To use a commit that has no release tag, make the project from its archive:

```bash
npx --yes --package https://codeload.github.com/dennisklein/avatars/tar.gz/<commit> avatars new project my-videos
```

`<commit>` is the full hash. Before `npm install`, replace `semver:^0.2` in the
new project's `package.json` with that hash
(`github:dennisklein/avatars#<commit>`).

Once per machine, set up the voice and the browser:

```bash
python3 -m venv .venv
. .venv/bin/activate                    # in every new shell
pip install -r node_modules/@dennisklein/avatars/voice/requirements.txt
npx avatars voice-setup                 # the speech model, about 350 MB
npx hyperframes browser ensure          # the browser HyperFrames renders with
```

The project has an example episode, `episodes/hello/`, and a placeholder
brand in `brand/`: replace its marks and its short `wordmark` with your own.
Make your first episode, then voice, check, render and publish it:

```bash
npx avatars new episode first-steps     # episodes/first-steps/: script.json, index.html
npx avatars phonemes first-steps --flagged   # words the voice may get wrong
npx avatars voice first-steps           # narration, cached line by line
npx avatars check first-steps           # timeline, warnings, contact sheets in snapshots/
npx avatars render first-steps --draft  # renders/first-steps.mp4
npx avatars publish first-steps         # web video (AV1, Opus), poster, WebVTT captions and a manifest
```

`npx avatars fixture-voice first-steps` gives an episode made-up timings
without the speech model, which is enough for `check` while you lay out
scenes; `render` and `publish` need the real voice.
[docs/how-it-works.md](docs/how-it-works.md) explains the stack,
[docs/authoring.md](docs/authoring.md) how to write an episode and
[docs/pipeline.md](docs/pipeline.md) how to publish it on a docs site and
render it in CI.

## Concepts

| Concept | What it is | Guide |
| --- | --- | --- |
| Episode | `script.json` (the narration, one line per beat) and `index.html` (a chain of scene calls) | [authoring](docs/authoring.md) |
| Scene | a builder method that lays out one part of an episode: `intro`, `talk`, `slide`, `diagram`, `code`, `terminal`, `canvas`, `effect`, `browser`, `sequence`, `diff`, `quiz`, `board`, `chart`, `compare`, `gallery`, `chat`, `dialog`, `outro` | [authoring](docs/authoring.md) |
| Token, theme, format | named design values in tiers; a theme (`midnight`, `daylight`, `blueprint`, `comic`, `dusk`) sets the semantic ones, a format the canvas and layout | [design system](docs/design-system.md) |
| Brand | a project's name, wordmark, marks, links and token overrides | [design system](docs/design-system.md) |
| Avatar, look, part | an instructor drawn from parts on a base, dressed in looks | [avatars](docs/avatars.md) |
| Performer, pose | narration timings, moods, gaze and gestures turned into numbers per frame | [avatars](docs/avatars.md) |
| Voice preset, lexicon | how an avatar sounds and how words are pronounced | [voice](docs/voice.md) |
| Project | `avatars.json`, brand, lexicon, checks and episodes, outside this repository | [pipeline](docs/pipeline.md) |

[DESIGN.md](DESIGN.md) is the contract: file formats, runtime namespaces,
the pose, slots, tokens, project configuration and the CLI.
[docs/pitfalls.md](docs/pitfalls.md) lists known problems and their fixes,
and [docs/background.md](docs/background.md) why the avatar is a code-drawn
SVG rig.

## The `avatars` command

| Command | Does |
| --- | --- |
| `new project DIR`, `new episode ID` | a project or an episode from the templates |
| `voice ID`, `phonemes ID`, `fixture-voice ID`, `voice-setup` | narration and pronunciation |
| `check ID [--quick]` | timeline, warnings, stale narration, grounding, lint and contact sheets |
| `render ID [--draft]` | an MP4 with burned-in captions |
| `publish ID` | web video (AV1 and Opus in WebM), poster, WebVTT captions and a manifest for a docs site |
| `hash ID`, `ci ID --store DIR` | the render hash; render only what changed |
| `vendor ID`, `lint ID`, `validate` | the vendored bundle, HyperFrames lint, schema validation |
| `sheet AVATAR -o PNG`, `gallery --out DIR` | avatar sheets and the catalogue of the library |

`--all` instead of an episode id runs a command for every episode, and
`npx avatars help` lists every option. [docs/pipeline.md](docs/pipeline.md)
describes each command.

## Repository layout

```text
core/            runtime of every episode, component tokens, JSON Schemas
tokens/          primitive tokens
themes/          midnight, daylight, blueprint, comic, dusk
formats/         landscape-1080p, portrait-1080x1920
icons/           icon packs core and tech
scenes/          intro, talk, slide, diagram, code, terminal, canvas, effect,
                 browser, sequence, diff, quiz, board, chart, compare, gallery,
                 chat, dialog, outro
rigs/svg/        the SVG rig and the anime-600x800 base
parts/           identity and wardrobe parts
avatars/sindy/   the avatar Sindy: avatar.json, CHARACTER.md, voice, lexicon, looks
voice/           the text-to-speech tool (Python, Kokoro-82M)
lexicons/        pronunciation packs en-us/core and en-us/hpc
cli/             the avatars command and tools
templates/       project and episode templates
examples/demo/   a complete project with the episodes tour, change, acting and wardrobe
gallery/         the pages of avatar sheets and the gallery
site/            the documentation site and its explainer videos
integrations/    Hugo shortcode, GitHub Actions composite action, Claude Code plugin
skills/          Claude Code skills
docs/            guides
test/            Node test suites
```

## Claude Code plugin

This repository is a Claude Code plugin marketplace whose plugin `avatars`
ships three skills: `avatars-episode` (make or update an episode),
`avatars-voice` (narration and pronunciation) and `avatars-design` (work on
the library). A project enables them for everyone with this
`.claude/settings.json`, pinned to the tag its `package.json` uses:

```json
{
  "extraKnownMarketplaces": {
    "avatars": {
      "source": { "source": "github", "repo": "dennisklein/avatars", "ref": "v0.2.1" }
    }
  },
  "enabledPlugins": {
    "avatars@avatars": true
  }
}
```

The skills then appear as `/avatars:avatars-episode` and so on;
[integrations/claude-code/README.md](integrations/claude-code/README.md) has
the details.

## Working on the library

```bash
npm ci
npm test                                               # Node test suites
npm run test:voice                                     # the voice tool's Python tests
node cli/avatars.mjs validate                          # every manifest against its schema
node cli/avatars.mjs fixture-voice --all --project examples/demo
node cli/avatars.mjs check --all --quick --project examples/demo
npm run gallery                                        # gallery/out/index.html
npm run site                                           # site/out/index.html
```

`CLAUDE.md` has the rules and commit conventions, and the `avatars-design`
skill the procedures for changing avatars, parts, themes and scenes.

## Licence

Code, artwork and characters are licensed under the
[Apache License 2.0](LICENSE), copyright Dennis Klein. [NOTICE](NOTICE) lists
the third-party software the library installs.
