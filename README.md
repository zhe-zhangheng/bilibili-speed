<div align="center">

![Preview](/icons/icon.svg)

### Bilibili Playback Speed Control

A Bilibili extension with a customizable playback speed menu, mouse wheel controls, and keyboard shortcuts

English / [中文](README_zh.md)

![Preview](/screenshots/preview.png)

</div>

## ✨ Features

- **Highly customizable** — Freely add, reorder, or remove any playback speed, including Bilibili's built-in options
- **Native look and feel** — Integrates directly into the player's playback speed menu for a consistent interface and user experience
- **Mouse wheel control** — Hover over the player's “Speed” button and scroll the mouse wheel to change the playback speed
- **Keyboard shortcuts** — Customize shortcuts for speeding up, slowing down, and restoring the default playback speed
- **Easy configuration** — Click the extension icon to make changes; settings are saved and synced automatically
- **Privacy-friendly** — Does not collect, store, or transmit any personal information or browsing data

## 🚀 Installation

1. Download or clone this repository
2. Open `chrome://extensions` (or `edge://extensions` in Edge)
3. Enable **Developer mode**
4. Click **Load unpacked** and select the project root directory

## 📖 Usage

After installation, open any Bilibili video. The player’s playback speed menu will automatically apply your configuration.

Click the extension icon in your browser toolbar to configure:

- **Displayed speeds**: Enter values from `0.25` to `16.0`, separated by commas or spaces; remove a value from the list to remove that speed option
- **Default speed**: Set the playback speed used by default for videos
- **Keyboard shortcuts**: Click a shortcut input, then press the key you want to assign

Default controls:

| Action | Shortcut |
| ------ | -------- |
| Speed up | Numpad `+` |
| Slow down | Numpad `-` |
| Restore default speed | Numpad `*` |
| Mouse wheel control | Scroll while hovering over the Speed button |

All changes are saved automatically with no confirmation required.

## 📦 Packaging the Extension

1. Open `chrome://extensions` (or `edge://extensions` in Edge) and enable **Developer mode**
2. Click **Pack extension** and select the project root directory
3. In Chrome, select an existing private key if available or leave it blank; confirm to generate the `.crx` and `.pem` files

## 🔒 Privacy Policy

This extension does not collect any personal information or browsing data. See the [Privacy Policy](PRIVACY_POLICY.md) for details.
