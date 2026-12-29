# dialog

Two presenters who talk with each other: the host on the left, a second role
of the cast on the right, and a speech bubble for each line.

```js
.dialog({
  chapter: "Ask Benny",
  say: [
    { id: "ask", mood: "confused", bubble: "Why does my job wait?" },
    { id: "answer", mood: "happy", bubble: "Look at the reason column." },
  ],
})
```

Cast the second presenter in `avatars.json` or in the episode's
`episode.json`, and give its lines a `role` in `script.json`:

```json
{ "cast": { "guest": { "avatar": "benny" } } }
```

```json
{ "lines": [{ "id": "ask", "text": "Why does my job wait?", "role": "guest" }] }
```

| | |
| --- | --- |
| Presenter | host `duoL`, guest `duoR` |
| Default transition in | `push` |

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `say` | | the lines in order; each is spoken by its `role` in `script.json`. `bubble` is the bubble's text (default: the line's text; `false` for none). Moods, cues and gestures act on the speaker |
| `guest` | `"guest"` | the cast role on the right |
| `chapter`, `label`, `mood`, `lead`, `transition`, `transitionDur` | | as for other scenes |

The two look at each other while they talk. Keep a bubble to about 60
characters. The guest's voice is its avatar's (the cast entry's `voice`
preset, else the default one), with its own lexicon.

## Geometry

From the format (`format.json` `scenes.dialog`): the bubbles of `host` and
`guest` (`x`, `y`, `width`), and the shots `duoL` and `duoR`.

## Tokens

`dialog.*`; shared: `chapter.*`.
