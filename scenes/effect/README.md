# effect

A command and what it does. The terminal is on the left, a picture of the
system on the right. When the command runs, the parts it touches change, and
an arrow leads from the terminal to them.

```js
.effect({
  chapter: "Stop one server",
  title: "The site stays up",
  say: ["stop", "still"],
  window: "~/shop — bash",
  steps: [{ cmd: "make stop-web-2", at: "stop:Stop" }],
  grid: [3, 2],
  nodes: [
    { id: "proxy", title: "proxy", icon: "network", pos: [1, 0] },
    { id: "web-1", icon: "server", text: "up", pos: [0, 1] },
    { id: "web-2", icon: "server", text: "up", pos: [1, 1] },
    { id: "web-3", icon: "server", text: "up", pos: [2, 1] },
  ],
  edges: [{ from: "proxy", to: "web-1", flow: true }, { from: "proxy", to: "web-2" }, { from: "proxy", to: "web-3", flow: true }],
  changes: [
    { on: "web-2", state: "danger", text: "down", icon: "warn", at: "stop:server", cause: true },
    { on: "proxy", state: "ok", at: "still:up" },
  ],
})
```

| | |
| --- | --- |
| Presenter | `mini` (or `shot: "hidden"`; other shots cover the picture and log a warning) |
| Default transition in | `push` |

## Options

Everything the slide frame takes (`chapter`, `label`, `title`, `say`, `mood`,
`lead`, `transition`, `transitionDur`, `shot`), and:

| Option | Meaning |
| --- | --- |
| `steps`, `window`, `prompt`, `cps` | the terminal: the steps of the [terminal scene](../terminal/README.md), the window's title, the prompt and the typing speed |
| `recording` | the terminal plays a [recording](../terminal/README.md#recordings) instead: `{ run: n }` steps in place of `cmd` and `out`; `show: "end"` on one shows only the last screen, and `recording` on one plays another recording |
| `nodes` | as on a [canvas](../canvas/README.md), but `pos` is `[col, row]` on a grid beside the terminal, as in a diagram, and the size follows the grid |
| `grid` | `[cols, rows]`; default: enough for the positions |
| `changes` | as on a canvas; `cause: true` draws the arrow from the terminal |
| `edges`, `items`, `moves`, `camera` | as on a canvas; `"terminal"` is the id of the terminal, and the camera's `"all"` is the whole page |

Show one or two causes per scene. A result that follows from the first change
is a change without a `cause`, a word later.

Commands and output are grounded like those of a terminal.
An option that the scene does not know logs a warning.

## What goes away

`until` on a node takes it away, and its edges with it, which is what a
command that deletes something does. Here a recorded session removes a file:

```js
.effect({
  title: "One note less",
  say: ["files", "tidy"],
  recording: "tidy",
  steps: [{ run: 0, at: "files:Here" }, { run: 1, at: "tidy:Remove" }],
  grid: [2, 1],
  nodes: [{ id: "notes", icon: "disk", pos: [0, 0] }, { id: "draft.md", icon: "job", pos: [1, 0], until: "tidy:gone" }],
  edges: [{ from: "notes", to: "draft.md" }],
  changes: [{ on: "draft.md", state: "danger", at: "tidy:says", cause: true }],
})
```

The font fits the part of the recorded screen that the scene plays, so short
lines stay large whatever the recording's `cols`. About 70 columns fit at the
smallest size. For a command that draws its progress, `show: "end"` on its
`run` step leaves the progress out, and the font fits the result.

## Geometry

From the format (`format.json` `scenes.effect`): the `terminal` rect with font
limits `max` and `min`, the `area` of the grid and the `card`: its largest
`width`, `height`, the `tall` height of cards narrower than `stack`, and the
smallest `gap` between two.

## Tokens

`effect.terminal-shadow`; the picture uses `canvas.*`, `window.*` and
`terminal.*`; shared: `slide-title.*`, `chapter.*`, `icon.*`.
