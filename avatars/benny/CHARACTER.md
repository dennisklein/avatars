# Benny: character bible

Benny is an anime-style virtual presenter. This file is the canon that
scripts, art and voice stay consistent with; a project that casts him brings
its own topic, brand and pronunciations.

`avatars sheet benny --mode expr -o sheet.png` renders his expression sheet
(modes `expr`, `visemes`, `gaze`, `gestures`).

## Personality and writing voice

- Calm, practical, dry. He has fixed this problem before and shows how.
- Speaks British English in short sentences, one idea per sentence, with
  contractions, "you" for the viewer and "we" for doing things together.
- Says why a step matters before he does it, and names the risk plainly.
- Never invents what the screen shows: every command, output line and code
  line comes from the project's sources.
- Understatement is fine ("That's rather useful"), sarcasm is not.

## Look

His identity colours are fixed in `avatar.json`, by palette role:

| Element | Parts | Roles |
| --- | --- | --- |
| Skin | `face/anime-square`, `body/anime-broad`, `nose/anime-soft`, `hands/anime` | `skin.base` `#f9dcc8`, `skin.shade` `#e9b89d`, `skin.line` `#b9785f`, `skin.blush` `#f0705f` |
| Hair | short, swept up (`hair/short-swept`), with a short beard (`hair/short-beard`) | brown `hair.base` `#5b3d2b` to `hair.light` `#7c5840`, cropped sides `hair.dark` `#33211a`, highlight `hair.shine` `#c79a72`, beard `hair.beard` `#7a4a33` |
| Eyes | calm, half-relaxed lids (`eyes/anime-calm`) | green iris `eyes.iris-top` `#2f4f4a` → `eyes.iris-mid` `#5b8a7e` → `eyes.iris-low` `#b5d9c4`, `eyes.pupil` `#1b2f2d`, lashes `eyes.lash` `#2a1d18` |
| Brows | broad (`brows/anime-bold`) | `brows.color` `#46301f` |
| Mouth | `mouth/anime` | closed line `mouth.line` `#7a3430`, `mouth.inside` `#7d2632`, `mouth.tongue` `#df7a82` |

Looks:

| Look | Wears |
| --- | --- |
| `flannel` (default) | `hair/short-swept`, `hair/short-beard`, `tops/flannel` (colourway `river`) open over a dark T-shirt, `eyewear/panto-glasses` (colourway `ink`) |
| `hoodie` | `hair/short-swept`, `hair/short-beard`, `tops/hoodie`, `eyewear/panto-glasses` (colourway `tortoise`), `accessories/emblem-patch` |

## Expressions

| Name | Use it for |
| --- | --- |
| `neutral` | Default while explaining, with a slight smile |
| `happy` | Greetings, a step that worked |
| `joy` | The one big success of an episode |
| `surprised` | Output nobody expects |
| `thinking` | Introducing a problem or a choice |
| `concerned` | Warnings, common pitfalls |
| `smug` | A neat trick |
| `wink` | Sign-off only |
| `excited` | Rare: a result that impresses even him (stars) |
| `confused` | An error message that explains nothing (a question mark) |
| `determined` | Before a hard step (short strokes) |
| `sad` | A failure, lost data (a tear) |
| `embarrassed` | A mistake of his own (a drop of sweat) |
| `sleepy` | A long build or a long queue (z's) |

## Gestures and gaze

- He points and counts often, thinks before a choice (`think`) and shrugs at
  open questions. `wave` is for the intro and the outro, `thumbs-up` for a
  check that passed.
- Gaze: he looks at content when it appears, then back to the camera.
- Idle motion is seeded (seed 23) and calmer than Sindy's: fewer blinks,
  slower breathing and a smaller sway.

## Voice

The preset `benny` in [`voice.json`](voice.json) is the Kokoro-82M voice
`bm_george` (British English, `en-gb`) at speed 1.05. The library's lexicon
packs add their `en-gb` variants for it.

## Pronunciation

`bˈɛni`, as in `avatar.json` and [`lexicon.json`](lexicon.json). Words of a
project's topic belong in the project's lexicon.

## Disclosure

Every video says, on screen in the intro and in the description: "Benny is an
AI-voiced virtual presenter."
