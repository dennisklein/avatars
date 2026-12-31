# Real sessions and pages

{{< video "record" >}}

A terminal can play a session that `avatars record` took. This one makes a
first commit:

```bash
git status --short
git add . && git commit -q -m 'Add my notes' && git log --oneline --color=always
for f in *.md; do sleep 5; printf 'checked %s \033[32mok\033[0m\n' "$f"; done; sleep 5; echo done
```

A recording also plays beside a picture of what it does. This one removes a
draft:

```console
~/notes $ ls
draft.md  garden.md  todo.md
~/notes $ rm draft.md
~/notes $ ls
garden.md  todo.md
```

A browser scene shows stills that `avatars capture` took of a web page, here
a small list of services with a button that starts one of them.
