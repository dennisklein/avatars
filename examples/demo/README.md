# Demo project

A neutral project that uses the library the way a consuming project does.
The tests, CI and the gallery render its episodes, so it exercises every
library scene, a scene of its own, a second look and a second theme. Its
brand is "Demo", with an original placeholder emblem and links on
example.org.

| Episode | Length | Shows |
| --- | --- | --- |
| `tour` | about 2 minutes | how a project makes a video: most library scenes, terminal sessions of the `avatars` command and grounding against `docs/tour.md` |
| `explain` | under two minutes | `sequence`, `diff`, `quiz`, `board`, `chart` and a `dialog` with Benny as its guest, grounded in `docs/explain.md` |
| `assistant` | over a minute | a `gallery` of the demo's videos, a `chat` with an AI assistant and the `effect` of its tool calls, grounded in `docs/assistant.md` |
| `change` | about a minute | what one changed line does: one continuous `canvas` picture of `avatars ci`, then a command and its `effect`, grounded in `docs/change.md` |
| `acting` | under a minute | Benny with every gesture, pointing at named things, and the moods with symbols; cast in its `episode.json` |
| `record` | about a minute | a recorded terminal session, one beside its `effect`, a captured web page (`web/status.html`) and the music bed |
| `short` | half a minute | a portrait clip for phones (`portrait-1080x1920`, set in its `episode.json`), grounded in `docs/short.md` |
| `wardrobe` | under a minute | the `blazer-glasses` look on the `daylight` theme, set in its `episode.json` |

```text
avatars.json            cast, theme, format, brand, lexicons, icons and grounding
brand/                  brand.json, emblem.svg, emblem-badge.svg
lexicon.json            how the narration says file names such as avatars.json
docs/                   the pages that embed the episodes; check compares them
episodes/tour/          script.json, index.html, hyperframes.json
episodes/wardrobe/      the same, plus episode.json
episodes/change/        script.json, index.html, hyperframes.json
episodes/acting/        the same, plus episode.json
episodes/explain/       the same, plus episode.json
episodes/assistant/     script.json, index.html, hyperframes.json, images/
episodes/short/         script.json, index.html, hyperframes.json, episode.json
episodes/record/        the same, plus recordings/ and captures/: specs and what they made
web/                    the page that the record episode captures
```

From the repository root:

```bash
node cli/avatars.mjs fixture-voice --all --project examples/demo
node cli/avatars.mjs check --all --project examples/demo
node cli/avatars.mjs voice tour --project examples/demo
node cli/avatars.mjs render tour --draft --project examples/demo
```

`fixture-voice` gives the episodes made-up timings without the speech model,
which is enough for `check` and the gallery; `voice` and `render` need the
setup in the repository's `CLAUDE.md`. Generated files (`vendor/`,
`assets/voice/`, `snapshots/`, `renders/`) are git-ignored.

The pictures in `episodes/assistant/images/` are stills of the other episodes,
640 × 360. The commands and output in its chat are from a real run of
`avatars check` and `avatars voice` after an edit of the last line of `explain`.

The terminal lines in `change` are from a real run of `avatars ci` and
`avatars check` in a project of that kind with three episodes, after an edit of
one line. They leave out the progress of the renderer. The terminal session in
`tour` is a real run in a project made by
`avatars new project`, with the episode template's narration. When the
`avatars` output, the episode template or the voice changes, run the session
again (`new episode`, `ls`, `fixture-voice`, `voice`, `check --quick`) and
copy its output into both `episodes/tour/index.html` and `docs/tour.md`.
