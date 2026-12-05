# dsh-enter-newline · Enter inserts a newline

[**简体中文**](README.md) · [English](README.en.md)

![version](https://img.shields.io/badge/version-1.2.1-blue)
![license](https://img.shields.io/badge/license-MIT-2ea44f)
![dsh](https://img.shields.io/badge/DSH-%E2%89%A50.2.0--rc.2-6f42c1)
[![downloads](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/KunKun24/dsh-plugin-stats/main/badges/dsh-enter-newline.json)](https://github.com/KunKun24/dsh-plugin-stats)

Enter for newline, Enter to send, or no interception at all — three modes, switchable per workspace.

![三档发送方式演示](assets/demo-1.2.1.gif)

> A DeepSeek Harness (DSH) plugin for DSH 0.2.0-rc.2 or newer (tested across 0.2.0-rc.2 → 0.2.3).

## What it does

DSH sends on Enter by default, so one stray keypress can fire a half-written prompt. This plugin gives you three modes: **Enter = newline** (default, safe for multi-paragraph prompts), **Enter = send** (native dsh behaviour, with `Shift+Enter` sending instead), and **off** (no keyboard interception at all).

## Features

- Three send modes, switched instantly without a reload: Enter = newline / Enter = send / off
- In newline mode `Shift+Enter` still wraps instead of sending
- In send mode `Shift+Enter` now sends directly, saving a trip to the mouse
- Optional per-workspace override, so different projects can keep different habits
- Enter during IME composition is left alone, so it still picks candidates
- Only the chat composer is affected; session renaming and settings inputs are untouched

## Installation

**Option 1 — plugin marketplace (recommended)**

Search `dsh-enter-newline` in DSH's plugin marketplace.

**Option 2 — release tarball**

```bash
dsh plugin --profile web add https://github.com/KunKun24/dsh-enter-newline/releases/latest/download/dsh-enter-newline.tgz
```

**Option 3 — local source**

```bash
dsh plugin --profile web add link:/path/to/dsh-enter-newline
```

Reload the page afterwards.

## Usage

1. Type as usual; Enter now wraps the line
2. Send with the button on the right (or your usual send shortcut)
3. Want native behaviour back? Sidebar → "Enter settings" → pick "Enter = send"
4. Different habits per workspace? Turn on "Per-workspace" and set each one

## Configuration

| Option | Default | Meaning |
| --- | --- | --- |
| Send mode | Enter = newline | One of: Enter = newline / Enter = send / off |
| Per-workspace | off | Each workspace remembers its own send mode |

Stored locally in `localStorage: dsh-enter-newline`.

## Limits & implementation

- Only the real keyboard event's `shiftKey` is rewritten and handed to Lexical — touching the DOM directly makes the editor reconcile away content (including pasted text)
- Newlines inserted by an IME's own commit are unaffected
- Paste/drag semantics are left untouched

## Data & privacy

A pure front-end plugin: no network requests, no telemetry, no writes to session files.

## Version & author

- Version **1.1.1** ([changelog](CHANGELOG.md))
- Author: 困困 (KunKun) · GitHub [@KunKun24](https://github.com/KunKun24) · Telegram [@sad1881](https://t.me/sad1881)
- License: [MIT](LICENSE)

Contains AIGC-assisted code, reviewed line by line and verified on a real instance.
