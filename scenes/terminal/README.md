# terminal

Commands typed on cue and their output in a terminal window. The window's
content is a pure function of time (`Scenes.terminal`), so it renders
correctly at any frame.

```js
.terminal({
  chapter: "Create and check",
  say: [{ id: "create", mood: "happy" }, { id: "check", mood: "smug", cues: { running: "joy" } }],
  steps: [
    { cmd: "make up", at: "create:Run" },
    { ff: "⏩ fast-forward", after: 0.5, hold: 1.8 },
    { prompt: true, after: 0.9 },
    { cmd: "make status", at: "check:Now" },
    { out: "NAME   STATUS\nweb    running", at: "check:shows" },
    { mark: "running", at: "check:running", delay: -0.1 },
  ],
})
.terminal({ wide: true, chapter: "Inspect", say: "inspect", steps: [/* … */] })
```

| | |
| --- | --- |
| Presenter | `cornerR`; with `wide: true` the small `mini` bubble; `avatar: "none"` hides the presenter (`hidden`) |
| Default transition in | `push` |

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `chapter`, `label` | | chapter title and on-screen label |
| `title` | the recording's, else `"~/work — bash"` | the window title |
| `wide` | `false` | the fullscreen window, for long lines |
| `avatar` | | `"none"` hides the presenter during the scene |
| `steps` | `[]` | see below |
| `say` | none | narration; default mood from `mood` (`happy`) |
| `lead` | `0.6` | seconds before the narration starts |
| `prompt` | `"$ "` | the prompt |
| `cps` | `terminal.cps` (32) | typing speed, characters per second |
| `glance` | `true` | `false` stops the presenter glancing at typed commands |
| `transition`, `transitionDur`, `shot` | | override the defaults; `shot` moves only the presenter, and the window lays out for `cornerR` (`cornerL` covers it and logs a warning) |

Steps take `at` (a time reference, plus `delay` seconds) or `after`
(seconds after the previous step; a typed command ends when its last
character is typed; default 0.3, and the first step without `at` follows
1 s into the scene):

- `{ cmd }`: a command, typed;
- `{ out }`: output lines, shown at once;
- `{ prompt: true }`: a fresh prompt after a silent command;
- `{ ff: "⏩ ~40 s later", hold }`: a fast-forward badge in the window's title
  bar for `hold` seconds (default `terminal.ff-hold`);
- `{ mark: "text", until }`: highlight every occurrence of `text`;
- `{ clear: true }`: clear the screen;
- `sound: "done"` or `"fail"` on any step: an accent of the music bed;
- `running: true` on a step leaves out the fresh prompt after it, for a
  command that keeps running, such as a server.

The font is fitted to the longest line: the regular window keeps its
largest size up to about 62 columns and shrinks to fit 96; the wide window
keeps it up to 96 columns and shrinks to fit 160. A line that does not fit
even at the smallest size logs a console warning. Terminal commands and
output are listed in `window.__episode.terminal` for `avatars check`.

## Recordings

Instead of typed `cmd` and `out` steps, a terminal can play a real session.
`episodes/<id>/recordings/<name>.json` lists its commands:

```json
{
  "title": "~/notes — bash",
  "cols": 72,
  "rows": 14,
  "prompt": "~/notes $ ",
  "setup": ["git init -q . && echo seeds > garden.md"],
  "steps": [{ "run": "git status --short" }, { "run": "git add . && git status --short" }]
}
```

`avatars record <id> [name]` runs them in a new temporary directory (or
`cwd`) and writes `<name>.cast`, an
[asciicast v3](https://docs.asciinema.org/manual/asciicast/v3/) file that is
part of the episode. The commands run for real, with your rights, so read a
spec before you record it. The shell sees only a few variables of your
environment; a spec adds more with `env` and `inherit`. Other steps:
`{ "hidden": "…" }` runs a line that is not shown, such as a wait;
`{ "sleep": 2 }` pauses; `"stopAfter": 5` presses Ctrl-C (or `stop`) after
five seconds; `"wait"` is a regular expression for the end of the output when
a command changes the prompt, as a remote shell does. The recorder needs
Linux, macOS or WSL.

```js
.terminal({
  recording: "session",
  say: "run",
  steps: [
    { run: 0, at: "run:check" },
    { run: 1, after: 1 },
    { mark: "garden.md", after: 0.5 },
  ],
})
```

The `title` is the window's, unless the scene gives another one.

`{ run: n }` types the nth command (from 0) and plays what it printed, with
the recorded timing and colours. Output that takes longer than
`terminal.max-real` seconds (6) is compressed, and a badge says how much: it
takes 6 s and 2.2 s more for each time that it is twice as long, so 12 s play in
8.2 s and 48 s in 12.6 s. `maxReal` on a step is a real maximum: with `maxReal:
2` the output is there after 2 s at most. `speed: 4` plays it four times as
fast. A command waits until the one before it has ended, so `avatars check`
warns about a command that starts, or is still playing, after the scene ends. Without a `run` step every command plays. `mark`, `ff`,
`clear` and `sound` work as above; `cmd`, `out` and `prompt` do not mix with a
recording. The font fits the recorded `cols` and `rows`.

`{ run: n, show: "end" }` types the command, waits, and then shows its last
screen at once. Use it for a command that draws its progress and leaves a
short result. The wait is as long as the command took, but at most
`terminal.end-wait` seconds (1.5, or the step's `maxReal`), and the badge says
how much faster that is. A step after it follows the last screen. With such a
step the font fits only the lines that the scene shows, so what the command
drew on the way does not make the text small.

`clear: true` on a `run` step empties the window as its command starts, and the
prompt stays, also one of several lines. The font is the same
before and after, and fits the larger of the two screens, so clear between two commands whose lines together are too many.

`{ run: n, recording: "name" }` plays a command of another recording in the
same window, and `run` counts the commands of that one. A step without
`recording` takes the scene's, which may be missing when every `run` step
names its own:

```js
steps: [
  { run: 0, at: "add:Add", show: "end" },
  { run: 0, recording: "remove", at: "remove:remove" },
],
```

The commands share one screen, as tall as the tallest recording. The prompt
that a command is typed at is the one that the command before it left, so give
the specs the same `prompt`.

A recording made with `asciinema rec` plays too: its `m` markers separate the
commands. The terminals of an [effect](../effect/README.md) and on a
[canvas](../canvas/README.md) play recordings too.

Commands are listed for `avatars check` and grounded; recorded output is not.

## Geometry

From the format (`format.json` `scenes.terminal`): `normal` and `wide`
window rects (`left`, `top`, `width`, `height`) with font limits `max` and
`min`. The paddings, line height and bar height are tokens:
`terminal.pad-x`, `terminal.pad-y`, `terminal.line-height`,
`window.bar-height`.

## Tokens

`terminal.text`, `terminal.prompt`, `terminal.prompt-weight`,
`terminal.out`, `terminal.cursor`, `terminal.mark-*`, `terminal.ff-*`,
`terminal.cps`, `terminal.blink`, `terminal.ff-hold`, `terminal.max-real`,
`terminal.end-wait`; shared: `window.*`,
`font.mono-advance`.
