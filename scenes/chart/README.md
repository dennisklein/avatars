# chart

A line or bar chart that draws while the presenter speaks. One value can be
singled out: it is ringed and its number counts up.

```js
.chart({
  chapter: "Numbers",
  title: "Build time by number of services",
  say: ["grow", "peak"],
  labels: ["1", "2", "4", "8"],
  values: [12, 19, 31, 58],
  unit: "s",
  note: "measured on a laptop",
  at: "grow:time",
  until: "grow:services",
  highlight: { label: "8", at: "peak:minute" },
})
```

| | |
| --- | --- |
| Presenter | `cornerR` (or `mini` or `hidden` for the wide area) |
| Default transition in | `push` |

## Options

Everything the slide frame takes, and:

| Option | Default | Meaning |
| --- | --- | --- |
| `type` | `line` | `line` or `bar` |
| `labels` | | the names along the bottom |
| `values` or `series` | | one value per label, or up to two `[{ name, values }]` with a legend |
| `unit`, `decimals`, `max` | | unit after every number, its decimals, the top of the axis (default: a round number) |
| `at`, `until` | from 1 s in, for 2.5 s | when the chart draws |
| `highlight` | none | `{ index \| label, series, at, point }`: the value to single out; the presenter points at it unless `point: false` |
| `note` | none | a source or remark above the chart; say so when the numbers are invented |

Values start at zero. Points are named `point-1`, `point-2`, …

## Geometry

From the format (`format.json` `scenes.chart`): `areas` per shot, the plot
without its labels.

## Tokens

`chart.*`; shared: `slide-title.*`, `chapter.*`.
