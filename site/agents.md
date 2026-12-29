# Use avatars with a coding agent

You tell your agent what the video must explain. The agent writes the text
files, checks them and shows you pictures and a draft.

## Give your agent this prompt

```text
Make a tutorial video for this project with the avatars library.
Read https://dennisklein.github.io/avatars/llms.txt first, then the pages it lists that you need.

1. Ask me what the video must explain and who watches it.
2. Set up a video project if there is none (page "Your first video").
3. Show me an outline: the chapters, and one sentence for each. Wait for my OK.
4. Write script.json and index.html. Copy all commands, output and code from this project's pages.
5. Run "npx avatars check" and correct all errors and warnings. Look at the contact sheets.
6. Voice the narration, render a draft and give me the file.
```

## Install the skills in Claude Code

The plugin adds three skills. A skill loads when the task needs it.

```bash
claude plugin marketplace add dennisklein/avatars --scope project
claude plugin install avatars@avatars --scope project
```

| Skill | Use it to |
| --- | --- |
| [avatars-episode](../skills/avatars-episode/SKILL.md) | make or change an episode |
| [avatars-voice](../skills/avatars-voice/SKILL.md) | write narration and correct the pronunciation |
| [avatars-design](../skills/avatars-design/SKILL.md) | change avatars, themes and scenes |

These commands write `.claude/settings.json`, so the skills also load for
other people in the project. [Claude Code plugin](../integrations/claude-code/README.md)
tells you how to keep the skills at the same version as the library.

## Use a different agent

Every page of this site is also a Markdown file. Change `.html` in the address
to `.md`. Two files help an agent to find its way:

| File | Contents |
| --- | --- |
| `llms.txt` | what the library is, and one line for each page |
| `llms-full.txt` | the text of all pages in one file |

You can also add this to the `AGENTS.md` of your project:

```text
Tutorial videos are in episodes/ and use the avatars library.
Before you change one, read https://dennisklein.github.io/avatars/llms.txt.
If you change a page that shows a video, change the video too, and run "npx avatars check --all".
```

## How the agent checks its work

An agent cannot watch a video. `avatars check` gives it text and pictures
instead:

| Question | Answer from `avatars check` |
| --- | --- |
| Does each part have enough time? | the timeline, with the start of each line |
| Does the text fit? | layout warnings |
| Is the terminal output true? | each line compared with your documentation |
| Does it look correct? | contact sheets with two pictures for each chapter |

[From episode to docs site](../docs/pipeline.md#checks) lists every check.
