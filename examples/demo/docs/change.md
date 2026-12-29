# What one changed line does

{{< video "change" >}}

A project has three episodes: `deploy`, `first-steps` and `hello`. All three
are published. Then one line in the script of `first-steps` changes.

## Only one episode renders

`avatars ci` makes a key for each episode from everything that its video
depends on: its files, the library code and pictures it uses, and its voice.
The store holds one video for each key.

```console
$ npx avatars ci --all --store .avatars-store
deploy-0bef91b274b8bfa4: cached
first-steps-7b1ccb3dac0bc544: rendering
published first-steps: 0:28, 1.6 MB, 13 cues, 4 chapters
hello-81b135aefc4a33e7: cached
```

`cached` means that the store has a video for that key. Only `first-steps`
has a key that is not in the store, so only this episode is voiced and
rendered. Then the videos of all three are copied to the docs. The command also
prints the progress of the renderer, which is left out here.

## How the change is found

`avatars check` compares each line of the script with the text that its
recording was made from:

```console
$ npx avatars check first-steps --quick
first-steps: 1 error, 0 warnings
```

The error says which line has an old recording:

```text
  error: line "steps" changed since it was voiced, run: avatars voice first-steps
```

`avatars voice first-steps` makes a new recording of that line and keeps the
others.
