# dsh-enter-newline · 回车换行

[**简体中文**](README.md) · [English](README.en.md)

![version](https://img.shields.io/badge/version-1.2.6-blue)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![dsh](https://img.shields.io/badge/DSH-%E2%89%A50.2.0--rc.2-6f42c1)
[![downloads](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/KunKun24/dsh-plugin-stats/main/badges/dsh-enter-newline.json)](https://github.com/KunKun24/dsh-plugin-stats)

Enter 换行、Enter 发送、或者干脆不拦 —— 三种发送方式随时切换，还能按工作区分开设。

![三档发送方式演示](assets/demo-1.2.1.gif)

> DeepSeek Harness（DSH）插件，需要 DSH 0.2.0-rc.2 及以上（0.2.0-rc.2 → 0.2.3 全系列实测可用）。

## 它做什么

DSH 默认按 Enter 就直接发送。写多段提示词时，一次误按就提前把半截话发出去。这个插件给你三档：**Enter 换行**（默认，写多段不误发）、**Enter 发送**（dsh 原生行为，`Shift+Enter` 改为直接发送）、**关闭**（完全不拦截键盘）。

## 功能

- 三档发送方式，点一下就换，无需刷新页面：Enter 换行 / Enter 发送 / 关闭
- Enter 换行模式下，`Shift+Enter` 仍然换行，不会发送
- Enter 发送模式下，`Shift+Enter` 改为直接发送（省一次移动鼠标）
- 可按工作区分别设置：同一台机器上不同项目用不同习惯
- 中文输入法拼写过程中按 Enter 不拦截，回车仍然用于选词
- 只作用于聊天输入框，会话改名、设置页等输入框不受影响

## 安装

**方式一：插件市场（推荐）**

在 DSH 的「插件市场」里搜索 `dsh-enter-newline` 直接安装。

**方式二：Release 包**

```bash
dsh plugin --profile web add https://github.com/KunKun24/dsh-enter-newline/releases/download/v1.1.1/dsh-enter-newline-1.1.1.tgz
```

**方式三：本地源码**

```bash
dsh plugin --profile web add link:/path/to/dsh-enter-newline
```

装完刷新页面即可。

## 使用

1. 输入框里正常打字，按 Enter 换行
2. 写完点右侧发送按钮（或原来的发送快捷键）
3. 想恢复原生发送：侧边栏 →「换行设置」→ 发送方式选「Enter 发送」
4. 不同工作区想用不同习惯：打开「按工作区分别设置」，再分别选择

## 配置

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| 发送方式 | Enter 换行 | 三选一：Enter 换行 / Enter 发送 / 关闭 |
| 按工作区分别设置 | 关 | 开启后每个工作区记住自己的发送方式 |

设置保存在本机浏览器 `localStorage: dsh-enter-newline`。

## 限制与实现

- **换行只在已有会话里生效**：首页（新建会话）的输入框由宿主在 keydown 阶段重建草稿，插件无法安全接管，那里 Enter 仍是发送。见 [1.2.2 修复说明](CHANGELOG.md)。
- **手机输入法**：组合中（229 / isComposing）的 Enter 交给输入法；1.2.6 起组合结束后有 12ms 宽限，选词不会误触发送。
- **换行实现**：1.2.6 起改为「拦截 Enter → 重放 Shift+Enter」，由 DSH 自己的 keymap 插换行，DOM 与草稿快照始终一致。
- 会话内的换行走 `execCommand('insertLineBreak')`，并立刻派发 `InputEvent('input')` 让宿主的受控状态跟上，避免下一次渲染用旧快照覆盖编辑器。
- 输入法组合态（`isComposing` / keyCode 229）完全不拦截，中文上屏的 Enter 不会被吃。
- 只处理 `[data-composer-input]` 里的 Enter；脚本合成的不可信事件直接放行。

## 数据与隐私

纯本地前端插件，不发网络请求，不收集任何数据，不写入会话文件。

## 版本与作者

- 当前版本 **1.2.6**（[更新日志](CHANGELOG.md)）
- 作者：困困 · GitHub [@KunKun24](https://github.com/KunKun24) · Telegram [@sad1881](https://t.me/sad1881)
- 许可证：[MIT](LICENSE)

包含 AIGC 辅助编写的内容，已逐行人工审阅并在真机验证。
