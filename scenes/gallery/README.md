# gallery

Pictures in a grid that land on their cue words: videos to pick from, screens
of a product, photos.

```js
.gallery({
  chapter: "Pick a video",
  title: "Three places to start",
  say: "pick",
  items: [
    { src: "images/tour.jpg", title: "Tour", text: "2 minutes", at: "pick:tour" },
    { src: "images/setup.jpg", title: "Set it up", text: "4 minutes", at: "pick:set" },
    { src: "images/first-job.jpg", title: "Your first job", text: "3 minutes", at: "pick:job" },
  ],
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
| `items` | | `{ src, title, text, at, point, id }`: a picture, the title and a line below it, its cue. `point: true` makes the presenter point at it |
| `cols` | the number that makes the pictures largest | columns of the grid, which fills row by row |
| `ratio` | `[16, 9]` | the shape of every picture, width to height |
| `fit` | `"cover"` | `"cover"` fills the shape and cuts the edges of other pictures; `"contain"` shows them whole |

`src` is a path in the episode's directory, such as `images/tour.jpg`. The
picture is then a part of the episode, so a changed picture renders the video
again. The file must be in that directory: a render does not follow a symbolic
link to a file outside it. `avatars check`, `render`, `publish` and `ci` fail
for a picture that is missing, outside the directory or not an image, and
`check` also for one from the network.

A picture is named by its `id`, else `item-1`, `item-2`, …, so a gesture can
point at it later: `gestures: { second: { name: "point", at: "item-2" } }`.

## Sizes

Beside the presenter's corner bubble, on the landscape format:

| Pictures | Grid | Width of one | Characters of a title |
| --- | --- | --- | --- |
| 2 | 2 × 1 | 656 px | 45 |
| 3 or 4 | 2 × 2 | 453 px | 31 |
| 5 or 6 | 3 × 2 | 428 px | 29 |
| 7 or 8 | 4 × 2 | 314 px | 21 |

A longer title is cut off, and `avatars check` reports it. Pictures under
200 px are a warning. The reading time that `check` measures counts the titles
and texts, not words inside a picture: leave a pause (`read: 2`) when those
matter.

## Geometry

From the format (`format.json` `scenes.gallery`): `areas` per shot, the `gap`
between pictures, the space above the `words` below them, and `min`, the width
below which a picture is a warning.

## Tokens

`gallery.*`; shared: `slide-title.*`, `chapter.*`.
