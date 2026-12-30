# compare

Two or three things side by side, each a column with a head and short rows.

```js
.compare({
  chapter: "Two ways",
  title: "Copy or mount",
  say: ["copy", "mount"],
  columns: [
    { title: "copy", icon: "disk", at: "copy:copy", rows: [{ text: "fixed at build time", at: "copy:fixed" }] },
    { title: "mount", icon: "db", accent: true, at: "mount:mount", rows: [{ text: "changes show at once", at: "mount:once" }] },
  ],
})
```

| | |
| --- | --- |
| Presenter | `cornerR` |
| Default transition in | `push` |

## Options

Everything the slide frame takes, and:

| Option | Meaning |
| --- | --- |
| `columns` | two or three `[{ id, title, code, icon, accent, at, rows }]`; the title is in the monospace font, or with `code: false` in the text font; `icon: false` leaves the icon out |
| `rows` | `[{ text, id, at }]`, about three per column |

Columns are named `column-1`, `column-2`, …, else by their `id`; rows by
theirs. A column or row with a cue draws a glance.

## Geometry

From the format (`format.json` `scenes.compare`): the `area` of the columns
and the `gap` between them; `stack: true` puts the columns above each other.

## Tokens

`compare.*`; shared: `slide-title.*`, `chapter.*`, `icon.*`.
