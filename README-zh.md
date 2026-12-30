# Task Focus

[![Obsidian 下载量](https://img.shields.io/badge/dynamic/json?logo=obsidian&logoColor=white&color=%23483699&label=Downloads&query=%24%5B%22task-decorator%22%5D.downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json)](https://obsidian.md/plugins?id=task-decorator) [![Release](https://img.shields.io/github/v/release/Moyf/task-focus?label=Release)](https://github.com/Moyf/task-focus/releases) [![Stars](https://img.shields.io/github/stars/Moyf/task-focus?logo=github&label=Stars)](https://github.com/Moyf/task-focus/stargazers)

[English](README.md) | [详细说明（英文）](docs/reference.md)

专注于眼前的几项任务。在 Obsidian 中保留需要关注的任务，将其余任务模糊显示，不隐藏、不移动、不删除任何内容。

![同一份笔记：原始列表、每个标题下专注前三项、整篇笔记专注前三项](assets/preview.png)

*使用 Task Focus 0.3.2 的实际装饰逻辑和 CSS 在 CodeMirror 中生成的预览，并非 Obsidian 原生界面截图。*

## 功能

- 按标题或整篇笔记，专注显示前 N 项任务。
- 模糊超出上限的任务，悬停或编辑时恢复可读。
- 自定义第一个任务的突出显示样式，以及任务的不透明度。
- 为已完成任务下的子项自动添加样式。

## 使用方法

1. 在[第三方插件市场](https://obsidian.md/plugins?id=task-decorator)安装并启用 Task Focus。
2. 打开插件设置，设置「专注显示的任务数」（默认 3）并选择任务专注范围。
3. 需要查看所有任务时，点击桌面端状态栏图标或执行切换任务模糊效果的命令。

### 为单篇笔记设置专注范围

需要不同的设置时，可以直接给笔记添加属性：

```yaml
---
task_scope: note
task_limit: 5
---
```

| 属性 | 用途 |
| --- | --- |
| `task_scope` | `heading` 按标题；`note` 整篇笔记 |
| `task_limit` | 专注显示的任务数（正整数） |
| `reveal_tasks` | `true` 关闭模糊和末项淡化 |

属性名可自定义。样式设置、属性规则及旧 Task Decorator 兼容说明见[详细文档](docs/reference.md)。

## 兼容性

Obsidian 0.15.0+ · Markdown 编辑器 · 简体中文 / 繁體中文 / English / 日本語。移动端尚未测试。所有处理均在本地完成，0.3.2 不修改笔记内容。

列表排序和当前笔记操作命令仍在开发中，尚未包含在 0.3.2。

## 更多

[我的 Obsidian 插件](https://community.obsidian.md/users/moyf) · [反馈问题](https://github.com/Moyf/task-focus/issues) · [请我喝杯咖啡](https://ko-fi.com/moy)

[0-BSD 许可证](LICENSE)
