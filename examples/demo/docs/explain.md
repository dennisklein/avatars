# More ways to explain

{{< video "explain" >}}

A project's `avatars.json` casts the presenters and picks a theme. This is the
file before the change:

```json
{
  "cast": {
    "host": { "avatar": "sindy" }
  },
  "theme": "midnight"
}
```

And this is the file after it, with a second presenter and the light theme:

```json
{
  "cast": {
    "host": { "avatar": "sindy" },
    "guest": { "avatar": "benny" }
  },
  "theme": "daylight"
}
```
