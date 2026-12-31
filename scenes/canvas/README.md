# canvas

One continuous picture. Nodes stand in a world larger than the page, items
travel between them, and the camera moves over it all. There is no cut, so the
viewer sees that the thing that leaves one place is the thing that arrives at
the next. One canvas can carry several chapters.

```js
.canvas({
  chapter: "Two orders",
  say: ["order", "cook", "serve"],
  nodes: [
    { id: "shell", pos: [0, 0], terminal: { title: "~/shop — bash", steps: [{ cmd: "make order", at: "order:order" }] } },
    { id: "queue", title: "Queue", text: "first in, first out", place: true, pos: [840, 0] },
    { id: "kitchen", title: "Kitchen", icon: "gear", pos: [1400, 0] },
  ],
  edges: [{ from: "shell", to: "queue" }, { from: "queue", to: "kitchen", flow: { at: "cook:cook" } }],
  items: [
    { id: "a", title: "order 1", in: "shell", at: "order:two" },
    { id: "b", title: "order 2", in: "shell", at: "order:two+0.2" },
  ],
  moves: [
    { item: ["a", "b"], to: "queue", at: "order:queue" },
    { item: "a", to: "kitchen", at: "cook:first" },
  ],
  changes: [{ on: "kitchen", state: "accent", text: "busy", at: "cook:first+1", until: "serve:ready" }],
  camera: [
    { to: "shell" },
    { to: ["shell", "queue"], at: "order:queue" },
    { to: "all", at: "cook:first", chapter: "The kitchen" },
  ],
})
```

| | |
| --- | --- |
| Presenter | `mini`; the camera keeps its targets clear of `cornerR` and `cornerL` too |
| Default transition in | `push` |

## Options

`chapter`, `label`, `say`, `mood` (`neutral`), `lead`, `transition`,
`transitionDur`, `shot`, an optional `title` over the picture, and:

| Option | Meaning |
| --- | --- |
| `nodes` | what stands in the world, see below |
| `edges` | `[{ from, to, id, label, dashed, accent, arrow: "end" \| "none", at, until, flow }]`: curves between nodes; without `at` an edge comes with its later node, and it goes with the first one that goes; `flow: true` or `{ at, until, back, every }` runs dots along it |
| `items` | `[{ id, title, text, icon, in, slot, size, plain, progress: { at, until }, at, until }]`: what travels; `in` names its first node, `plain: true` draws only text, `progress` fills a bar in the second line's place |
| `moves` | `[{ item, to, at, dur, slot, stagger, arc }]`: `item` is an id or a list of ids, which leave `stagger` seconds (0.25) apart; `arc` is the height of the path in px |
| `changes` | `[{ on, at, until, state, title, text, icon, cause }]`: a node, item or edge swells once and changes; see below |
| `camera` | `[{ to, at, dur, zoom, margin, chapter }]`: `to` is a node id, a list of ids or `"all"`; the first entry, without `at`, is where the scene starts (default `"all"`); `chapter` starts a chapter as the camera leaves |

All ids of a canvas are different, and each names its thing for `point`,
`present` and `gestures`, which follow it under the camera. `point: true` on a
node, a move or a change points at it in place of the glance. The presenter's
hand is small in the `mini` bubble, so an arrow flies from the bubble to what
the presenter points at or presents, and stays there as long as the gesture. It
stands where it covers no other thing, nor a label or a message of a chat.

### Nodes

`{ id, title, text, icon, pos: [x, y], size: [w, h], accent, at, until }`. `pos` is
the centre in world pixels, one page pixel at zoom 1. A node without `at` is
there from the start, and one with `until` goes at that time, with its edges
and the items in it. Another node may then stand in its place.

- A **card** is a box with an icon and a title. It takes in an item that moves
  to it, and an item that starts `in` it comes out when it moves. A card whose
  height is more than 60 % of its width stacks its content.
- A **place** (`place: true`) has its title above it and shows the items in it,
  in rows from the top. An item takes the first free slot, or `slot`.
- A **terminal** (`terminal: { title, steps, prompt, cps }`, with the steps of
  the [terminal scene](../terminal/README.md)) shows items at its bottom. It
  plays a [recording](../terminal/README.md#recordings), whose title is the
  window's by default, with
  `{ title, recording, steps }`; the font fits the part of the recorded screen
  that it plays. `show: "end"` and `recording` on a `run` step work there too.
- A **chat** (`chat: { title, messages, wps }`, with the messages of the
  [chat scene](../chat/README.md)) is a window in the size of a terminal.
  Its messages have names to point at, which differ from all ids of the canvas.

Texts stay on one line, and `avatars check` warns about one that is cut off.
About so many characters fit, with the default tokens:

| Thing | Title | Text | At the default width |
| --- | --- | --- | --- |
| card, `w` px wide | (`w` − 124) / 14 | (`w` − 124) / 12 | 320 px: 14 and 16 |
| card without an icon | (`w` − 50) / 14 | (`w` − 50) / 12 | 320 px: 19 and 22 |
| stacked card | (`w` − 26) / 14 | (`w` − 26) / 12 | |
| item | (`w` − 46) / 17 | (`w` − 46) / 12 | 280 px: 13 and 19 |
| item with an icon | (`w` − 106) / 17 | (`w` − 106) / 12 | 280 px: 10 and 14 |

The title and the text above a place or a terminal share one line: 21 px for
each character of the title and 12 px for each of the text, plus 30 px. So
"submitter" with "you log in" needs a place of about 340 px.

### Edges

An edge is a curve that leaves and arrives square to the borders. Where the gap
is too short for its turn, it is a straight line between the parts of the two
borders that face each other. The label stands on the line where enough of the
line stays visible, else beside, above or below it, off the nodes. Where every
place covers something, `avatars check` warns; shorten the label or move the
nodes apart.

### Changes

`state` is `accent`, `info`, `ok`, `warn`, `danger` or `off` (dimmed) and lasts
until `until` or the next state. `title`, `text` and `icon` replace the
thing's own until `until`; `title` and `text` need no state. `cause` is the id
of a node: an arrow runs from it to the changed node, which changes when the
arrow arrives. The arrow goes around nodes that stand in between. An edge is called `<from>-<to>` unless it has an `id`.

A camera move or a move of an item never starts before the previous one of the
same thing ends. The scene logs a warning for nodes that overlap, items that do
not fit in their place and a view that is too small to read; a name that is not
on the canvas is an error, and so is a move or a change of a thing that has
gone. An option that the scene does not know, such as a typing error, is a
warning.

## Geometry

From the format (`format.json` `scenes.canvas`): `areas` per shot, the part of
the page the camera fits its targets into, with `titledTop` as its top when
there is a `title`; the default sizes of a `card`, `place`, `terminal` (with
font limits) and `item`; `head`, the height of a title above a node; `pad` and
`gap` of the slots; `edgeGap`; `margin` around the camera's targets; `zoom`,
the smallest readable and the largest; and `dots`, the step of the ground.

## Tokens

`canvas.node-*`, `canvas.place-*`, `canvas.title-*`, `canvas.text-*`,
`canvas.icon-radius`, `canvas.item-*`, `canvas.plain-color`, `canvas.bar`,
`canvas.bar-bg`, `canvas.edge`, `canvas.edge-accent`, `canvas.flow`,
`canvas.flow-every`, `canvas.flow-speed`, `canvas.cause`, `canvas.cause-dur`,
`canvas.label-*`, `canvas.state-*`, `canvas.dot`, `canvas.camera-dur`,
`canvas.move-dur`, `canvas.pointer`, `canvas.pointer-line`; shared: `icon.*`, `window.*`, `terminal.*`, `chat.*`, `chapter.*`,
`slide-title.*`.
