# chat

A conversation with an AI assistant: a question, the tools it calls with their
arguments and state, and an answer that appears word by word.

```js
.chat({
  chapter: "Ask an assistant",
  say: ["ask", { id: "looks", read: 2 }, "answer"],
  messages: [
    { ask: "Why does my job wait?", at: "ask:why" },
    { tool: "bash", args: "squeue --me", at: "looks:queue", done: "looks:shows", out: "JOBID  STATE    REASON\n4711   PENDING  Priority" },
    { answer: "Other jobs have a higher priority. Yours starts after them.", at: "answer:others" },
  ],
})
```

| | |
| --- | --- |
| Presenter | `cornerR` (or `mini` or `hidden` for the wide window) |
| Default transition in | `push` |

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `messages` | | the conversation, in the order of its times (below) |
| `title` | `"Assistant"` | the title in the window's bar |
| `wps` | `chat.wps`, 12 | words of an answer that appear in a second |
| `chapter`, `label`, `say`, `mood`, `lead`, `shot`, `transition`, `transitionDur` | | as for other scenes |

| Message | Meaning |
| --- | --- |
| `{ ask }` | what the user writes, in a bubble on the right |
| `{ tool, args, out, done, state }` | a tool call: its name, its arguments as text, and what it returns |
| `{ answer }` | what the assistant writes |

A tool call shows a turning ring from `at` until `done` (a time reference,
default 1 s later). Then it shows its `state`: `"ok"` (the default) with a
check mark or `"error"` with a cross, and `out` appears below it. A call with
`state: "running"` never ends, and takes no `done` and no `out`.

Every message takes `at`, or `after` (seconds after the end of the previous
message, default 0.6), `point: true` and `id`, and is named by its `id`, else
`message-1`, `message-2`, …. `\n` starts a line in every text. The
conversation scrolls up when it is longer than the window; a message taller
than the window is a warning of `avatars check`.

`args` and `out` are grounded like a terminal's command and output: they must
be on the page that embeds the episode. Questions and answers are not
compared, so copy them from a real conversation or say that they are an
example. The [terminal](../terminal/README.md) scene suits a session without
an assistant. To show what the tool calls change, give the `messages` to an
[effect](../effect/README.md#what-a-tool-call-changes) scene, which has the
chat on the left and a picture on the right. A message option that the scene
does not know logs a warning.

A line of `out` has room for about 82 characters beside the presenter on the
landscape format, 98 in the wide window and 59 on the portrait format; a
longer one wraps. `args` start beside the tool's name and go on below it. They
wrap at spaces, and inside a word only when the word is longer than a line.

## Geometry

From the format (`format.json` `scenes.chat`): the window's `areas` per shot.

## Tokens

`chat.*`; shared: `window.radius`, `window.shadow`, `window.bar-height`,
`window.dot-*`, `chapter.*`.
