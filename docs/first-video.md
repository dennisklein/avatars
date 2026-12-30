# Your first video

This guide takes you from an empty directory to a video file. Your coding
agent can do every step. Do them once yourself to see how the parts fit.

## Install the tools

| Tool | Version | Used for |
| --- | --- | --- |
| Node.js | 22.19 or later | the `avatars` command |
| Python | 3.10 to 3.13 | the voice |
| FFmpeg | with libx264, libsvtav1 and libopus | the video files |

## Make a project

```bash
npx --yes --package github:dennisklein/avatars#semver:^0.2 avatars new project my-videos
cd my-videos
npm install
npx hyperframes browser ensure          # the browser that draws the frames
```

The project has an example episode, `episodes/hello/`, and a placeholder brand
in `brand/`. Replace the brand with your own name and logo when you are ready.

## Make an episode

```bash
npx avatars new episode first-steps
```

This makes two files that you edit. In `episodes/first-steps/script.json`, each
line is something the presenter says:

```json
{ "id": "why", "text": "Every episode starts with why it matters." }
```

In `episodes/first-steps/index.html`, each scene says one or more of these
lines. A cue such as `why:matters` means "when the presenter says *matters* in
the line *why*":

```js
.slide({
  chapter: "Why",
  title: "Why it matters",
  say: "why",
  bullets: [{ icon: "check", title: "It saves time", at: "why:matters" }],
})
```

## Check it without a voice

```bash
npx avatars fixture-voice first-steps   # made-up word times, no sound
npx avatars check first-steps
```

`check` prints the timeline and warnings. It also writes contact sheets, which
show two pictures for each chapter, to `episodes/first-steps/snapshots/`. Correct
the text and the scenes until there are no warnings.

## Add the voice

Do this once on each computer. The model is about 350 MB.

```bash
python3 -m venv .venv
. .venv/bin/activate                    # in every new shell
pip install -r node_modules/@dennisklein/avatars/voice/requirements.txt
npx avatars voice-setup
```

Then make the narration:

```bash
npx avatars phonemes first-steps --flagged   # words that the voice may say incorrectly
npx avatars voice first-steps
npx avatars check first-steps
```

If a word sounds wrong, add it to `lexicon.json`. [Voice](voice.md) explains how.

## Render and publish

```bash
npx avatars render first-steps --draft  # renders/first-steps.mp4
npx avatars publish first-steps         # WebM, poster, captions and chapters
```

## Next

- [Writing an episode](authoring.md): all scenes, timing and acting.
- [The design system](design-system.md): your brand and themes.
- [From episode to docs site](pipeline.md): show videos in your docs and render
  them in CI.
- [How it works](how-it-works.md): what happens between the text and the frame.
