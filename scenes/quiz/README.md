# quiz

A question as the title and up to four answers. The presenter reads it, a ring
counts down the time to think, the right answer lights up, and the presenter
explains.

```js
.quiz({
  chapter: "Check yourself",
  title: "What happens to the data?",
  say: "question",
  options: ["it is deleted", "it stays in the volume", "it moves to the logs"],
  answer: 2,
  note: "volumes outlive containers",
  then: "explain",
})
```

| | |
| --- | --- |
| Presenter | `cornerR`; thinks during the countdown |
| Default transition in | `push` |

## Options

Everything the slide frame takes (`title` is the question, `say` reads it),
and:

| Option | Default | Meaning |
| --- | --- | --- |
| `options` | | two to four answers, each a string or `{ text, code, id }` (`code` uses the monospace font) |
| `answer` | | the number of the right answer, from 1 |
| `think` | `3` | seconds between the question and the answer; `check` does not count them as dead air |
| `note` | none | a few words beside the right answer |
| `then` | none | narration after the answer shows |

Answers are named `option-1`, `option-2`, …, else by their `id`.

## Geometry

From the format (`format.json` `scenes.quiz`): the `area` of the answers,
their `option` (`height`, `gap`) and the countdown `ring` (`x`, `y`, `size`).

## Tokens

`quiz.*`; shared: `slide-title.*`, `chapter.*`.
