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
| `steps`, `window`, `prompt`, `cps` | the terminal: the steps of the [terminal scene](../terminal/README.md), the window's title (a recording's own by default), the prompt and the typing speed |
| `recording` | the terminal plays a [recording](../terminal/README.md#recordings) instead: `{ run: n }` steps in place of `cmd` and `out`; `show: "end"` on one shows only the last screen, and `recording` on one plays another recording |
| `messages`, `window`, `wps` | a chat with an AI assistant in place of the terminal: the messages of the [chat scene](../chat/README.md), the window's title (`"Assistant"`) and the speed of the answers; see [below](#what-a-tool-call-changes) |
| `nodes` | as on a [canvas](../canvas/README.md), but `pos` is `[col, row]` on a grid beside the terminal, as in a diagram, and the size follows the grid, unless the node has a `size: [width, height]` in px |
| `grid` | `[cols, rows]`; default: enough for the positions |
| `changes` | as on a canvas; `cause: true` draws the arrow from the terminal or the chat |
| `edges`, `items`, `moves`, `camera` | as on a canvas; `"terminal"` is the id of the terminal, `"chat"` that of the chat, and the camera's `"all"` is the whole page |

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

## What a tool call changes

With `messages`, the window is a chat and the picture shows what the
assistant's tools do. A tool call and the node that it makes or removes name
the same word:

```js
.effect({
  title: "A copy to try things in",
  say: ["copy", { id: "gone", read: 2 }],
  messages: [
    { ask: "Does it work in the light theme? Try it in a copy.", at: "copy:light" },
    { tool: "bash", args: "cp -r explain trial", at: "copy:makes", done: "copy:copy" },
    { tool: "bash", args: "rm -r trial", at: "gone:removes", done: "gone:copy" },
    { answer: "Yes, it works.", at: "gone:works" },
  ],
  grid: [1, 2],
  nodes: [
    { id: "explain", icon: "job", pos: [0, 0] },
    { id: "trial", icon: "job", pos: [0, 1], at: "copy:copy", until: "gone:copy" },
  ],
})
```

Every message has a name to point at, as in the chat scene; `point: true` on
one points at it. A name must differ from those of the nodes, edges and items.
A line of `args` has room for about 37 characters after a tool's name of four,
and one of `out` for 48, on the landscape format; a longer one wraps
at a space and goes on below the tool's name, with room for 42. The scene has a terminal or a chat, not both.

## Geometry

From the format (`format.json` `scenes.effect`): the `terminal` rect with font
limits `max` and `min`, the `area` of the grid and the `card`: its largest
`width`, `height`, the `tall` height of cards narrower than `stack`, and the
smallest `gap` between two.

## Tokens

`effect.terminal-shadow`; the picture uses `canvas.*`, `window.*` and
`terminal.*`, with a chat `chat.*`; shared: `slide-title.*`, `chapter.*`, `icon.*`.
