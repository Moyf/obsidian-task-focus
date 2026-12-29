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

Settings are organized into an untitled task appearance group, reveal-all task
properties, and task settings properties, using Obsidian's built-in setting
groups where available (1.11+), and standard settings headings on earlier
supported versions.

- Set **Tasks to focus on** to a positive whole number. Press Enter or leave the field to apply; invalid input leaves the previous number in use.
- Tasks beyond the focus limit are blurred, not hidden or removed. Turn **Blur tasks beyond the limit** off to reveal them.
- When you complete a parent task, all its child items get special styling
- Only child items (deeper indentation) are affected by parent completion status
- **Emphasize first task** exposes optional text and background colors, bold, and underline. The default background keeps your stylesheet's existing emphasis; enabled text color defaults to the theme accent. Reset a color to use its default again.
- **Customize note properties** is off by default and reveals both property settings groups when enabled. The configured note overrides still take effect when the groups are hidden.

### Per-heading or whole-note focus

**Task focus scope** defaults to **Per heading**: the first N tasks are
in focus again at each heading. Choose **Whole note** to focus on only
the first N tasks across the entire note, including tasks before headings.
Nested and blank tasks count just as they do in per-heading mode. Completed
parent-child styling is unchanged; a heading still resets the list hierarchy.

Override either global setting with the note's YAML properties:

```yaml
---
task_scope: note
task_limit: 5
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
  exact saved name; the previous key is ignored after renaming it. Existing explicitly
  saved property names, including names used by preview versions, remain valid
  and are not automatically changed. Blank resets to the new defaults
  `task_scope` and `task_limit`. If a previously valid partial preference already
  uses one of those defaults as its explicit key for the other field, the
  missing counterpart keeps its former preview default (`task-focus-scope` or
  `task-focus-limit`) to avoid a collision. Explicit duplicate names are still
  rejected when applying settings.
- The global blur toggle can be overridden by a reveal-all note property (see below).
  Overrides affect visual styling only, not note content; settings never write or migrate YAML properties.
- Properties are read from the editor's own note via Obsidian's metadata
  cache. Changes apply after Obsidian refreshes that cache.

### Compatibility with older Task Decorator settings

Existing task counts, fade preference, first-task highlight and last-task fade switches,
and reveal-all property names and values are retained. New installations default to
first-task highlighting and last-task fading when task fading is active. The old
highlight-first and fade-last commands are available alongside their settings.
Unrecognized saved settings are preserved across changes as well.

A note containing `reveal_tasks: true` shows all tasks without blurring them. For
compatibility with older builds, an explicit `reveal_tasks` checkbox (true or false)
takes precedence over the configurable reveal-all property. Otherwise, configure
**Reveal all property name** and **Reveal all property value** and select **Apply**.
A checkbox uses its checked state, while text, numbers and list items match the
configured value as text. Missing or nonmatching values leave the global blur setting
in effect. Scope and limit overrides remain independent, and first-task highlighting
and completed-parent styling are not disabled by revealing all tasks.

Both generations of the last-task fading CSS class are supported when fading is active.
No YAML migration is necessary; note metadata is read independently in each editor.
Unsaved property edits take effect when Obsidian refreshes the file metadata cache;
the plugin does not synchronously scan editor text or override cached metadata.

## Languages (i18n)

Task Focus follows Obsidian's interface language: English, Simplified Chinese,
Traditional Chinese, and Japanese. Other languages (and Obsidian versions
before 1.8.7, which do not expose the public language API) use English.
Property names, YAML values, command IDs, and saved preferences are not
translated. Change the interface language in Obsidian itself.

To contribute a translation, edit the locale catalog in `src/i18n/`, keeping
the semantic keys and interpolation tokens defined by the English source.
Run `node --test tests/i18n.test.mjs tests/settings-ui.test.mjs` after changes.

## Privacy and compatibility

Task Focus runs locally in the Markdown editor. It does not send note contents or settings to any server, collect telemetry, require an account, or access files outside your vault. Blurred tasks remain editable; the plugin does not rewrite your note text. The status bar toggle is desktop-only; the command and settings are available without it. Mobile has not yet been tested.

Licensed under [0-BSD](LICENSE), retaining the original Obsidian sample plugin copyright.
