# Task Focus

[![Obsidian](https://img.shields.io/badge/dynamic/json?logo=obsidian&logoColor=white&color=%23483699&label=Downloads&query=%24%5B%22task-decorator%22%5D.downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json)](https://obsidian.md/plugins?id=task-decorator) [![Release](https://img.shields.io/github/v/release/Moyf/task-focus?label=Release)](https://github.com/Moyf/task-focus/releases) [![Stars](https://img.shields.io/github/stars/Moyf/task-focus?logo=github&label=Stars)](https://github.com/Moyf/task-focus/stargazers)

[简体中文](README-zh.md) | [Detailed reference](docs/reference.md)

Focus on the next few tasks in Obsidian. Task Focus keeps your most immediate tasks readable and gently blurs the rest — without hiding, moving, or deleting anything.

![Same task list without Task Focus, with three tasks in focus per heading, and with three tasks in focus across the whole note](assets/preview.png)

*CodeMirror preview generated with Task Focus 0.3.2's actual decorations and CSS; not a native Obsidian screenshot.*

## Features

- Focus on the first N tasks **per heading** or across the **whole note**.
- Blur tasks beyond the limit; hover or edit to reveal them.
- Customize first-task emphasis, colors, and dimming opacity.
- Automatically style child items beneath completed tasks.

## Usage

1. Install [Task Focus from Community plugins](https://obsidian.md/plugins?id=task-decorator) and enable it.
2. In Task Focus settings, set **Tasks to focus on** (default: 3) and choose your **Task focus scope**.
3. Use the desktop status bar or **Toggle task blur effect** command to reveal tasks whenever needed.

### Per-note overrides

Add the following properties to a note when it needs different settings:

```yaml
---
task_scope: note
task_limit: 5
---
```

| Property | Purpose |
| --- | --- |
| `task_scope` | `heading` or `note` |
| `task_limit` | Positive whole number |
| `reveal_tasks` | `true` disables blur and last-task dimming |

Property names can be customized. See the [detailed reference](docs/reference.md) for styling, properties, and existing Task Decorator settings.

## Compatibility

Obsidian 0.15.0+ · Markdown editor · English / 简体中文 / 繁體中文 / 日本語. Mobile is not yet tested. All processing is local; version 0.3.2 does not edit your notes.

List sorting and current-note commands are [in development](docs/reference.md#commands-for-the-current-list-in-development-not-included-in-032), not included in 0.3.2.

## More from Moy

[My Obsidian plugins](https://community.obsidian.md/users/moyf) · [Report an issue](https://github.com/Moyf/task-focus/issues) · [Buy me a coffee](https://ko-fi.com/moy)

[0-BSD License](LICENSE)
