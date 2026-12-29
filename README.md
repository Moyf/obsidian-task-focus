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

- Set **Tasks to emphasize** to a positive whole number. Press Enter or leave the field to apply; invalid input leaves the previous number in use.
- Tasks beyond the limit are visually faded, not hidden or removed. Turn **Fade tasks beyond the limit** off to reveal them.
- When you complete a parent task, all its child items get special styling
- Only child items (deeper indentation) are affected by parent completion status

### Per-heading or whole-note focus

**Task emphasis scope** defaults to **Per heading**: the first N tasks are
emphasized again at each heading. Choose **Whole note** to emphasize only
the first N tasks across the entire note, including tasks before headings.
Nested and blank tasks count just as they do in per-heading mode. Completed
parent-child styling is unchanged; a heading still resets the list hierarchy.

Override either global setting with the note's YAML properties:

```yaml
---
task-focus-scope: note
task-focus-limit: 5
---
```

- Scope accepts exactly `heading` or `note`. The limit must be a positive
  whole number (a YAML number, not quoted text).
- Missing or invalid values fall back individually to the global settings.
  Deleting a property removes its override.
- **Scope property name** and **Limit property name** let you choose different
  property names; select **Apply** to save both together. Blank fields restore
  the corresponding default names. Names must be distinct (ignoring case)
  and may contain letters, digits, spaces, hyphens, underscores or periods,
  starting with a letter, digit or underscore. Property lookup uses the
  exact saved name; the previous key is ignored after renaming it.
- The fade toggle remains global. Overrides affect visual styling only, not
  note content; settings never write or migrate YAML properties.
- Properties are read from the editor's own note via Obsidian's metadata
  cache. Changes apply after Obsidian refreshes that cache.

## Privacy and compatibility

Task Focus runs locally in the Markdown editor. It does not send note contents or settings to any server, collect telemetry, require an account, or access files outside your vault. Faded tasks remain editable; the plugin does not rewrite your note text. The status bar toggle is desktop-only; the command and settings are available without it. Mobile has not yet been tested.

Licensed under [0-BSD](LICENSE), retaining the original Obsidian sample plugin copyright.
