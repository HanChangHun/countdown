# Countdown

<div align="center">

<img src="assets/favicon.svg" width="110" alt="Countdown icon">

**Count down to an event, then see how long ago it started.**

[Open in a browser](https://hanchanghun.github.io/countdown/) · [Download for Windows](https://github.com/HanChangHun/countdown/releases/latest)

</div>

![Windows demo. Drag the bottom edge up to enter glance mode, click −5 min to move a sunset walk from 18:35 to 18:30, then watch the timer count up.](assets/countdown-desktop.gif)

## Two ways to use it

| Version | Best for | How it works |
|---|---|---|
| **Web** | Sharing a countdown | The address updates as you edit the title and time. Copy the link to share them. |
| **Windows** | Keeping a timer in view | Pin the window on top or shrink it into **glance mode**. |

The two versions are separate pages with [one shared timer script](#repo-layout).

## Web version

Open [the live page](https://hanchanghun.github.io/countdown/), or clone and open `index.html` locally. No build step, no dependencies.

### Sharing a countdown

Set your target and title, then copy the URL from the address bar.

```
https://hanchanghun.github.io/countdown/?at=2027-01-01T00:00&title=New+Year
```

- `at` sets the target in the viewer's local time zone (`YYYY-MM-DDTHH:MM`, or with `:SS` for a target with seconds).
- `title` sets the display label (URL-encoded).
- Legacy `t=<ms since epoch>` links still work.

The plain address opens the last countdown you set in this browser (`localStorage`).

## Desktop app (Windows)

[Download the Windows installer](https://github.com/HanChangHun/countdown/releases/latest) and open **Countdown**. Click the title to name your event, choose a date and time, then click **Set**.

It needs Windows 10 or later. The installer is not code-signed, so Windows SmartScreen warns about an unknown publisher: choose **More info**, then **Run anyway**.

Drag the bottom edge up to enter **glance mode**. Click **−5 min** to move the target earlier or **+5 min** to move it later. Drag the edge back down to edit the date and time.

- **Timers.** Open the list with ☰ to add, select or remove timers.
- **Window.** Click the pin to keep the timer on top. The window shrinks to 280 × 160 and remembers its size and position. If its monitor is disconnected and the window is out of reach, it moves to the center of the main screen at its default size. **Reset Window Position** in the tray menu does the same.
- **Pomodoro.** Click 🍅 to start a 25-minute session. This names the timer Pomodoro and replaces its target. Completed sessions of the day appear at the bottom right.
- **Notification.** Windows shows "Time's up!" when a timer reaches its target.
- **Updates.** The app looks for a new version at start and once a day, and installs it when you click **Install & restart**.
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

Requires **Rust 1.89+** (MSVC toolchain), **Node 20+**, and **Visual Studio Build Tools** with the *Desktop development with C++* workload. WebView2 ships with Windows 10/11.

Outputs:

- Portable exe → `app/src-tauri/target/release/countdown-app.exe`
- Installer → `app/src-tauri/target/release/bundle/nsis/Countdown_<version>_x64-setup.exe` (installs it as **Countdown**)

## Repo layout

- `index.html` + `assets/` — the **web** version (deployed to GitHub Pages).
- `app/` — the **desktop** Tauri app: `app/src/` is its front end, `app/src-tauri/` the Rust shell. See [CLAUDE.md](CLAUDE.md) and [DESIGN.md](DESIGN.md).
- `app/src/timer.js` — the timer script of both versions.
- `scripts/timer.test.mjs` — tests for the timer and Pomodoro scripts: `node --test scripts/timer.test.mjs`.
- `scripts/verify-widget-shell.rs` — checks on a Windows desktop that the widget stays out of Alt+Tab and the taskbar.
- `scripts/gen-icons.py` — regenerates the desktop app icons from the stopwatch design.

[CHANGELOG.md](CHANGELOG.md) lists the versions of the desktop app.

## License

[MIT](LICENSE) © 2026 [HanChangHun](https://github.com/HanChangHun)
