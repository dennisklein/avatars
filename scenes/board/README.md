# board

A whiteboard that fills while the presenter talks: boxes, arrows, underlines,
circles and words, drawn stroke by stroke on their cue words.

```js
.board({
  chapter: "The idea",
  title: "One queue between two services",
  say: ["idea", "queue"],
  grid: [3, 1],
  items: [
    { type: "box", id: "shop", title: "shop", text: "takes orders", pos: [0, 0], at: "idea:shop" },
    { type: "box", id: "queue", title: "queue", pos: [1, 0], accent: true, at: "queue:queue" },
    { type: "arrow", from: "shop", to: "queue", text: "puts in", at: "queue:puts" },
    { type: "underline", under: "queue", text: "nothing is lost", at: "queue:lost" },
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
| `items` | drawn in the order of their cues (below) |
| `grid` | `[cols, rows]` for the `pos` of boxes and words; default: enough for them |

| Item | Meaning |
| --- | --- |
| `{ type: "box", id, title, text, pos, size, accent }` | a box with a title and a second line; without a `size` it leaves room for an arrow in a narrow grid |
| `{ type: "text", id, text, pos, size, accent, mark }` | words on their own |
| `{ type: "arrow", from, to, text, bend }` | an arrow between two boxes or words; `bend` in pixels, negative to bow the other way |
| `{ type: "underline", under, text }` | a marker line under a box |
| `{ type: "circle", around, text }` | a marker circle around a box |

Every item takes `at` and `point: true`, and is named by its `id`, else
`item-1`, `item-2`, …. The wobble of the strokes is the same in every render.

## Geometry

From the format (`format.json` `scenes.board`): `areas` per shot and the
default `box` size.

## Tokens

`board.*`: the board is light in every theme; shared: `slide-title.*`,
`chapter.*`.
