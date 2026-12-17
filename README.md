# Countdown

<div align="center">

<img src="assets/favicon.svg" width="110" alt="Countdown icon">

[![Live](https://img.shields.io/badge/Web-Live-22c55e?style=for-the-badge)](https://hanchanghun.github.io/countdown/)
[![Windows](https://img.shields.io/badge/Desktop-Windows%2010%2B-blue?style=for-the-badge)](https://www.microsoft.com/windows)
[![Tauri](https://img.shields.io/badge/Tauri-2-FFC131?style=for-the-badge)](https://tauri.app)
[![License](https://img.shields.io/badge/License-MIT-purple?style=for-the-badge)](LICENSE)

**Count down to an event, then see how long ago it started.**

[Open in a browser](https://hanchanghun.github.io/countdown/) · [Download for Windows](https://github.com/HanChangHun/countdown/releases/latest)

</div>

![Windows demo. Drag the bottom edge up to enter glance mode, click −5 min to move a sunset walk from 18:35 to 18:30, then watch the timer count up.](assets/countdown-desktop.gif)

---

## Two ways to use it

| Version | Best for | How it works |
|---|---|---|
| 🌐 **Web** | Sharing a countdown | The address updates as you edit the title and time. Copy the link to share them. |
| 🖥️ **Windows** | Keeping a timer in view | Pin the window on top or shrink it into **glance mode**. |

The two versions share a design and have [separate front ends](#repo-layout).

---

## 🌐 Web version

Open [the live page](https://hanchanghun.github.io/countdown/), or clone and open `index.html` locally. No build step, no dependencies.

### Sharing a countdown

Set your target and title, then copy the URL from the address bar.

```
https://hanchanghun.github.io/countdown/?at=2027-01-01T00:00&title=New+Year
```

- `at` sets the target in the viewer's local time zone (`YYYY-MM-DDTHH:MM`).
- `title` sets the display label (URL-encoded).
- Legacy `t=<ms since epoch>` links still work.

State also persists in `localStorage` across reloads.

---

## 🖥️ Desktop app (Windows)

[Download the Windows installer](https://github.com/HanChangHun/countdown/releases/latest) and open **Countdown**. Click the title to name your event, choose a date and time, then click **Set**.

Drag the bottom edge up to enter **glance mode**. Click **−5 min** to move the target earlier or **+5 min** to move it later. Drag the edge back down to edit the date and time.

- **Window.** Click the pin to keep the timer on top. The window shrinks to 280 × 160 and remembers its size and position. If you disconnect its monitor, the window reopens in the center.
- **Pomodoro.** Click 🍅 to start a 25-minute session. Completed sessions appear at the bottom right. Long titles scroll above the controls, keeping **Reset** and 🍅 in reach.
- **System tray.** Closing or minimizing hides the window. Timers and notifications stay active. Click the tray icon or launch Countdown again to bring it back. The widget stays out of Alt+Tab and the taskbar. Choose **Quit** in the tray menu to exit.
- **Start with Windows** is off by default. Enable it in the tray menu or at the bottom of the **Timers** sidebar (☰).

### Build

The desktop app uses [Tauri 2](https://tauri.app) with Rust and WebView2.

```bash
cd app
npm install
npm run tauri dev      # run locally
npm run tauri build    # release build
```

Requires **Rust 1.77+** (MSVC toolchain), **Node 20+**, and **Visual Studio Build Tools** with the *Desktop development with C++* workload. WebView2 ships with Windows 10/11.

Outputs:

- Portable exe → `app/src-tauri/target/release/countdown-app.exe`
- Installer → `app/src-tauri/target/release/bundle/nsis/Countdown_<version>_x64-setup.exe` (installs it as **Countdown**)

---

## Repo layout

- `index.html` + `assets/` — the **web** version (deployed to GitHub Pages).
- `app/` — the **desktop** Tauri app (`app/src/` is its front-end; `app/src-tauri/` is the Rust shell). See [app/](app/) and [CLAUDE.md](CLAUDE.md).
- `scripts/gen-icons.py` — regenerates the desktop app icons from the stopwatch design.

---

## 📝 License

[MIT](LICENSE) © 2026 [HanChangHun](https://github.com/HanChangHun)

## 0.2.9

- Keep the timer boxes whole in widgets about 150px tall: up to 220px of height, the Pomodoro footer collapses while today's pile is empty and shrinks to 18px once it has one.
- First release signed with the rotated updater key; copies of 0.2.8 or older need a one-time manual reinstall.

## 0.2.8

- Hide the widget from Alt+Tab and the taskbar while retaining FancyZones support.
- Restore closed or minimized windows from the tray or by launching the app again.

## 0.2.6

- Resize the desktop widget down to 280 × 160 with timer values and controls visible.
- Keep timer management reachable in compact windows and retain the 28px Pomodoro footer.

## 0.2.5

- Keep the desktop widget out of Alt+Tab while retaining its taskbar button.
- Preserve tray restoration, window state and always-on-top behavior.

## 0.2.4

- Keep the timer and its controls together as compact windows grow taller.
- Anchor completed Pomodoros to the window's bottom-right edge at every height.
- Remove the Today label, visible total, panel border and empty-state text.
- Restore faint tomatoes that brighten on hover or keyboard focus, with reserved space to prevent overlap.

## 0.2.3

- Completed Pomodoros now have a dedicated Today row below the controls.
- Show up to five tomatoes plus a +N remainder, keeping the timer unobstructed at any session count.
- Preserve completed-session counts and support removing a tomato with the keyboard.

## 0.2.2

- Short windows keep ±5 min, Reset and Pomodoro in an always-visible bottom row.
- Timer text and spacing adapt to the window height; long titles scroll above the buttons.
- Removed the ±15 min presets.

## 0.2.1

- Desktop windows now shrink to 280px wide (previously 360px).
- Text and spacing scale smoothly below 360px, with readable control labels and compact preset rows.
- Long titles wrap within the window; Korean words stay together where space permits.
