# browser

Stills of a web page in a browser window, with a drawn pointer, clicks, a
camera that zooms to named elements and a lens that enlarges one while the
page dims. The stills come from `avatars capture`, so a render never opens
the page.

```js
.browser({
  chapter: "Start the worker",
  capture: "status",
  say: [{ id: "page", mood: "neutral" }, { id: "start" }],
  steps: [
    { point: "worker", at: "page:worker" },
    { click: "start", at: "start:click", then: "starting" },
    { shot: "running", at: "start:up" },
    { zoom: "worker", after: 1 },
    { lens: "worker", after: 0.5, until: "start:up+4" },
  ],
})
```

## The capture

`episodes/<id>/captures/<name>.json` describes what to do in the page, and
`avatars capture <id> [name]` does it:

```json
{
  "url": "http://localhost:8000/",
  "viewport": [1280, 720],
  "colorScheme": "light",
  "steps": [
    { "shot": "stopped", "marks": { "worker": "#worker", "start": "#start" } },
    { "click": "#start" },
    { "shot": "starting", "marks": { "worker": "#worker" } },
    { "watch": "coming-up", "seconds": 8, "every": 1 }
  ]
}
```

| Step | Does |
| --- | --- |
| `goto`, `click`, `hover`, `press`, `scroll` | navigate and act; selectors are CSS |
| `type` (with `into`) | type text; `into` clicks a field first, and the text replaces what is in it. Without `into`, it goes to the cursor of the focused element |
| `select` (with `value`) | choose an option of a `<select>` |
| `wait` | milliseconds, or a selector to wait for |
| `shot` | keep a still under this name, with the positions of its `marks` |
| `watch` (with `seconds`, `every`) | keep a series of stills of a page that changes |

`url` may name environment variables (`${TOKEN}`). `file` takes a local page
relative to the project root instead of `url`. The scene's address bar shows
`address`, else the URL without its query, so a token in the query stays out
of the video. Still, look at the stills before you commit them: they show
whatever the page showed.

## Options

| Option | Default | Meaning |
| --- | --- | --- |
| `capture` | | the capture's name (required) |
| `first` | the capture's first still | the still on screen at the start |
| `title` | the still's address | the address bar |
| `wide` | `false` | the larger window, with the small `mini` presenter |
| `avatar` | | `"none"` hides the presenter |
| `steps` | `[]` | see below |
| `say`, `mood`, `lead` | | narration, as on every scene |

Steps take `at` (a time reference, plus `delay`) or `after` (seconds after
the previous step, default 0.6). Marks are those of the still on screen. A
mark outside the page is an error, and of one that is partly outside only the
part inside shows, with a warning: `scroll` to it in the capture first.

| Step | Does |
| --- | --- |
| `{ shot, over }` | cross-fade to a still; a series plays over `over` seconds (default: as captured) |
| `{ point: mark }` | move the pointer to an element |
| `{ click: mark, then }` | move, click, and optionally change to the still `then` |
| `{ zoom: mark, scale }` | move the camera to an element, at most until it fills the window; a larger `scale` cuts it off, with a warning; `{ zoom: false }` shows the whole page |
| `{ lens: mark, until, scale }` | dim the page and enlarge an element; the scale is at most what shows the whole element in the window |

A step may also take `sound: "done"` or `"fail"`, an accent of the music bed.

With `wide: true` the captions cover the bottom of the page in landscape: one
line of captions about a tenth of a 16:9 page, two lines a sixth, between a
quarter and three quarters of its width. Scroll the page in the capture so
that what matters is above that, or use the normal window, which ends above a
line of captions.

## Geometry and tokens

`format.json` `scenes.browser`: the `normal` and `wide` rectangles; the
window keeps the page's aspect ratio inside them. Tokens: `browser.*`, shared
`window.*`.
