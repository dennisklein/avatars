# sequence

Who talks to whom, in order: actors as columns with lifelines, and messages
that draw themselves from one lifeline to another on their cue words.

```js
.sequence({
  chapter: "Reach a node",
  title: "How a request travels",
  say: ["ask", "answer"],
  actors: [
    { id: "you", title: "You", text: "browser" },
    { id: "proxy", title: "Proxy", accent: true },
    { id: "app", title: "App" },
  ],
  messages: [
    { from: "you", to: "proxy", text: "GET /", at: "ask:asks" },
    { from: "proxy", to: "app", text: "forward", at: "ask:passes" },
    { from: "app", to: "proxy", text: "200 OK", reply: true, at: "answer:answers" },
    { from: "proxy", to: "you", text: "the page", reply: true, at: "answer:back" },
  ],
})
```

| | |
| --- | --- |
| Presenter | `cornerR` (or `mini` or `hidden` for the wide area) |
| Default transition in | `push` |

## Options

Everything the slide frame takes, and:

| Option | Meaning |
| --- | --- |
| `actors` | `[{ id, title, text, accent, at }]`, at least two; `text` is a second line. About four fit beside the presenter |
| `messages` | `[{ id, from, to, text, reply, accent, active, point, at }]`, top to bottom. `reply: true` draws a dashed line in the reply colour; `from` equal to `to` draws a loop; `point: true` makes the presenter point at it |

The actor a request reaches stays active (a bar on its lifeline) until it
replies to the sender's side, else until its last message; `active: false`
leaves the bar out. Actors are named by their `id` for pointing, messages by
theirs (default `m1`, `m2`, …). A scene holds about six messages beside the
presenter.

## Geometry

From the format (`format.json` `scenes.sequence`): `areas` per shot, the
actor `head` (`width`, `height`, `gap`), the `row` height range
`[smallest, largest]`, the activation `bar` width and the size of a self
`loop`.

## Tokens

`sequence.*`; shared: `slide-title.*`, `chapter.*`.
