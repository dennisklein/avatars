# diff

A change to a file. The file stands as it was; at each cue the removed lines
are struck through and the new lines open between the others, until the file
reads as it does after the change.

```js
.diff({
  chapter: "Scale up",
  title: "One line adds two workers",
  say: "scale",
  file: "shop.yaml",
  lang: "yaml",
  before: "replicas: 2\nimage: shop:1",
  after: "replicas: 4\nimage: shop:1",
  at: "scale:four",
  notes: [{ hunk: 1, text: "two more copies", at: "scale:more" }],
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
| `file` | the window's title |
| `lang` | the highlighter, as in the [code scene](../code/README.md) |
| `before`, `after` | the whole text before and after; the changed lines are found by comparing them |
| `at` | one time reference for all hunks, or a list with one per hunk, top to bottom |
| `notes` | `[{ hunk, text, icon, id, at }]`: a chip beside a hunk, counted from 1; without `at` it follows its hunk |

A hunk is a run of changed lines. Hunks are named `hunk-1`, `hunk-2`, …, and
notes by their `id`, else `note-<hunk>`. `before` and `after` are both
compared with the episode's pages by `avatars check` (grounding), so copy
both from the page. The file does not scroll: show the part that matters.

## Geometry

From the format (`format.json` `scenes.diff`): `areas` per shot, the `line`
height factor, the font limits `max` and `min`, and the `note` chips
(`width`, `height`, `gap` to the window; `below: true` puts them under it).

## Tokens

`diff.*`; the window and notes use `code.*` and `window.*`; shared:
`slide-title.*`, `chapter.*`.
