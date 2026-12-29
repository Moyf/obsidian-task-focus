# Task Focus

A focused task management plugin for Obsidian that adds visual decorations to help you concentrate on what matters.

Formerly Task Decorator in [Moyf/add-decorations](https://github.com/Moyf/add-decorations). This standalone repository preserves the original plugin ID `task-decorator`, settings and CSS selectors for compatibility with existing installs.

## Features

- **Task Highlighting**: Highlights a configurable number of tasks to help you focus
- **Completed Task Styling**: Automatically styles child items under completed tasks
- **Smart Level Detection**: Correctly handles nested task hierarchies
- **Real-time Updates**: Settings changes apply instantly without restart
- **Lightweight**: Minimal performance impact with efficient decorations

## How it works

- Set **Tasks to emphasize per heading** to a positive whole number. Press Enter or leave the field to apply; invalid input leaves the previous number in use.
- Tasks beyond the limit are visually faded, not hidden or removed. Turn **Fade tasks beyond the limit** off to reveal them.
- When you complete a parent task, all its child items get special styling
- Only child items (deeper indentation) are affected by parent completion status

## Privacy and compatibility

Task Focus runs locally in the Markdown editor. It does not send note contents or settings to any server, collect telemetry, require an account, or access files outside your vault. Faded tasks remain editable; the plugin does not rewrite your note text. The status bar toggle is desktop-only; the command and settings are available without it. Mobile has not yet been tested.

Licensed under [0-BSD](LICENSE), retaining the original Obsidian sample plugin copyright.
