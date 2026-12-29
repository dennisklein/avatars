# How it works

You write text. The library makes a web page that can draw the video at any
time. HyperFrames takes a picture of that page for every frame.

<!-- video: how-a-frame-is-made -->

![script.json goes through the voice tool; with the scenes and the project files it forms a timeline that is checked, rendered and published](images/pipeline.svg)

## The voice comes first

The voice tool reads `script.json` and makes one sound file for each line. The
speech model also tells it when each word starts and which mouth shape each
sound needs. It writes these times to `lines.js`.

Thus all timing comes from speech. In a scene, `at: "why:matters"` means the
time at which that word is spoken. If you change the sentence, the bullet moves
with the word. You do not set times by hand.

The tool keeps every line that did not change, so a correction voices one line
again and not all of them. [Voice](voice.md) has the details.

## A frame depends only on its time

Most animations add small steps: the next frame starts from the last one. This
library does not. Each frame is calculated from its time alone. The runtime does
not read a clock and does not use random numbers without a fixed seed.

![Mouth shape, mood, gaze and gesture at one time go to the performer, which makes a pose; the rig draws it](images/frame.svg)

1. The episode knows the mouth shape, mood, gaze and gesture at each time.
2. The performer changes these into a pose: a short list of numbers. It also adds
   breath, blinks and small head movements, all calculated from the time.
3. The rig moves the parts of the drawing to fit the pose.

The blinks look random, but the same seed gives the same blinks in every render.

## So many workers can render at once

A worker can start in the middle, because it does not need the frames before it.
HyperFrames divides the timeline and gives each worker one part.

![Four workers each draw one part of a 12 second timeline and give the same video as one worker](images/workers.svg)

This rule also gives you:

- **Checks without a video.** `avatars check` can take a picture at any time.
- **The same drawing on each computer.** You can compare two renders.
- **Renders only when something changed.** See below.

## The picture is made of layers

You can replace each layer without a change to the others. A scene works with
every avatar, and an avatar works with every theme.

| Layer | Decides | Change it in |
| --- | --- | --- |
| Avatar | who presents: face, colours, voice, temperament | `avatars.json`, `cast` |
| Look | what the presenter wears | `avatars.json`, `cast` |
| Scene | how one part of the video is laid out | `index.html` |
| Theme | colours, fonts and shadows | `avatars.json`, `theme` |
| Brand | your name, logo, links and colours | `brand/brand.json` |
| Format | the size of the picture | `avatars.json`, `format` |

Scenes do not contain colours or sizes. They ask for a named value, a token.
Four levels can set a token, and the last one wins:

![Primitive values, theme, brand and episode set a token; scenes, avatar and captions read it](images/layers.svg)

[The design system](design-system.md) and [Avatars](avatars.md) explain how to
change these layers or add your own.

## Only changed videos render again

`avatars hash` makes a short code from everything that can change a video: its
text, its scenes, the library files that it uses and the voice settings. If the
code is the same, the old video is still correct.

| You change | What renders again |
| --- | --- |
| a page of your docs | nothing, but `avatars check` warns if a video shows a command that the page lost |
| one sentence in `script.json` | that episode; the voice tool makes one line |
| the brand colour | every episode |
| the look of one avatar | the episodes with that look |
| the library version | the episodes whose files are different |

In CI, `avatars ci` uses this code to find finished videos in a store.
[From episode to docs site](pipeline.md) shows the workflow.

## Where this is in the source

| Step | Files |
| --- | --- |
| Voice, word times and mouth shapes | `voice/avatar_voice.py`, `voice/engines/` |
| Timeline and scenes | `core/episode.js`, `core/planner.js`, `scenes/` |
| Pose | `core/performer.js` |
| Drawing | `rigs/svg/`, `parts/`, `avatars/` |
| Tokens | `tokens/`, `core/tokens.json`, `themes/` |
| Command, checks and hash | `cli/` |

[The design contract](../DESIGN.md) has the exact rules of each part.
