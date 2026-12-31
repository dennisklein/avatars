# Ask an assistant

{{< video "assistant" >}}

A coding assistant can keep a video in step with its script. This is what it
runs after the last line of the `explain` episode's `script.json` changes.

The check finds a line whose voice is older than its text:

```bash
avatars check explain --quick
```

```text
error: line "outro" changed since it was voiced, run: avatars voice explain
explain: 1 error, 0 warnings
```

The assistant voices the line again:

```bash
avatars voice explain
```

Then the check passes:

```text
explain: 0 errors, 0 warnings
```

To try the light theme, the assistant works in a copy, which it removes at the
end:

```bash
cp -r explain trial
```

```text
trial/episode.json
"theme": "daylight"
```

```bash
avatars check trial --quick
```

```text
trial: 0 errors, 0 warnings
```

```bash
rm -r trial
```
