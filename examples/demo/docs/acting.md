# Moods and gestures

{{< video "acting" >}}

A presenter acts on cue words. In a line of `say`, `cues` changes the mood at
a word and `gestures` starts a gesture there:

```js
say: {
  id: "flow",
  mood: "neutral",
  gestures: { here: { name: "point", at: "script" } },
}
```

`at` names what the gesture aims at: a diagram node, a bullet, a CSS selector
or a position on the page. The arm on that side rises, the finger points at
the target and the presenter looks there. In the corner the arm comes out of
the round bubble. Bullets and diagram nodes take `point: true` to be pointed
at when they appear.

The gestures are `wave`, `point`, `present`, `thumbs-up`, `count`, `think` and
`shrug`. Six of the moods bring a symbol: `excited`, `confused`, `determined`,
`sad`, `embarrassed` and `sleepy`.

This episode casts Benny in its `episode.json`; the others keep Sindy, the
host of `avatars.json`:

```json
{
  "cast": { "host": { "avatar": "benny", "look": "flannel" } }
}
```
