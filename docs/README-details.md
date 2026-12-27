# Countdown controls and builds

[Back to Countdown](../README.md)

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

The app requires Windows 10 or later. The installer is unsigned, so Windows SmartScreen may warn about an unknown publisher.

Drag the bottom edge up to enter **glance mode**. Click **−5 min** to move the target earlier or **+5 min** to move it later. Drag the edge back down to edit the date and time.

- **Timers.** Open the list with ☰ to add, select or remove timers.
- **Window.** Click the pin to keep the timer on top. The window shrinks to 280 × 160 and remembers its size and position. If its monitor is disconnected and the window is out of reach, it moves to the center of the main screen at its default size. **Reset Window Position** in the tray menu does the same.
- **Pomodoro.** Click 🍅 to start a 25-minute session. This names the timer Pomodoro and replaces its target. Completed sessions of the day appear at the bottom right.
- **Notification.** Windows shows "Time's up!" when a timer reaches its target.
- **Updates.** The app looks for a new version at start and once a day, and installs it when you click **Install & restart**.
- **System tray.** Closing or minimizing hides the window and pauses the moving dots. Timers and notifications stay active. The dots also stay still when Windows animation effects are off. Click the tray icon or launch Countdown again to bring it back. The widget stays out of Alt+Tab and the taskbar. Choose **Quit** in the tray menu to exit.
- **Start with Windows** is off by default. Enable it in the tray menu or at the bottom of the **Timers** sidebar (☰).

### Build

The desktop app uses [Tauri 2](https://tauri.app) with Rust and WebView2.

```bash
cd app
npm install
npm run tauri dev      # run locally
npm run tauri build    # release build
```

Requires **Rust 1.89+** (MSVC toolchain), **Node 20+**, and **Visual Studio Build Tools** with the *Desktop development with C++* workload. Make sure the WebView2 Runtime is installed.

Outputs:

- Portable exe → `app/src-tauri/target/release/countdown-app.exe`
- Installer → `app/src-tauri/target/release/bundle/nsis/Countdown_<version>_x64-setup.exe` (installs it as **Countdown**)

## Repo layout

- `index.html` + `assets/` — the **web** version (deployed to GitHub Pages).
- `app/` — the **desktop** Tauri app: `app/src/` is its front end, `app/src-tauri/` the Rust shell. See [CLAUDE.md](../CLAUDE.md) and [DESIGN.md](../DESIGN.md).
- `app/src/timer.js` — the timer script of both versions.
- `scripts/timer.test.mjs` and `scripts/particles.test.mjs` — run `node --test scripts/timer.test.mjs scripts/particles.test.mjs` to check timers, Pomodoros, notifications and background motion.
- `scripts/verify-widget-shell.rs` — checks on a Windows desktop that the widget stays out of Alt+Tab and the taskbar.
- `scripts/gen-icons.py` — regenerates the desktop app icons from the stopwatch design.

[CHANGELOG.md](../CHANGELOG.md) lists the versions of the desktop app.
