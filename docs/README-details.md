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
- **Window.** Click the pin to keep the timer on top. The window shrinks to 240 × 160 and remembers its size and position. If its monitor is disconnected and the window is out of reach, it moves to the center of the main screen at its default size. **Reset Window Position** in the tray menu does the same.
- **Pomodoro.** Click 🍅 to start a 25-minute session. This names the timer Pomodoro and replaces its target. Completed sessions of the day appear at the bottom right.
- **Notification.** Windows shows "Time's up!" when a timer reaches its target.
- **Updates.** The app looks for a new version at start and once a day, and installs it when you click **Install & restart**.
- **System tray.** Closing or minimizing hides the window and pauses the moving dots. Timers and notifications stay active. The dots also stay still when Windows animation effects are off. Click the tray icon or launch Countdown again to bring it back. The widget stays out of Alt+Tab and the taskbar. Choose **Quit** in the tray menu to exit.
- **Start with Windows** is off by default. Enable it in the tray menu or at the bottom of the **Timers** sidebar (☰).

### Local desktop API

Countdown 0.2.13 and later exchange JSON files with desktop widgets under the same Windows account. This runs automatically while Countdown is open, including in the tray. It opens no network port. Programs with access to this folder can see timer titles and targets and submit changes.

The folder is `%LOCALAPPDATA%\io.github.hanchanghun.countdown\bridge-v1\`. Countdown replaces `state.json` after changes and about every four seconds. The last file remains after **Quit**. Check `updatedAt` before relying on it. Times are Unix milliseconds and timer targets round down to whole seconds.

```json
{
  "version": 1,
  "updatedAt": 1798761600000,
  "revision": "0123456789abcdef0123456789abcdef",
  "selectedId": "t1",
  "timers": [{ "id": "t1", "title": "Meeting", "targetMs": null }],
  "pomodoroCount": 0
}
```

Each request uses a fresh 32-character lowercase hexadecimal `id`, the current `revision`, an `expiresAt` timestamp up to 30 seconds ahead, and one `op` from the table. Write at most 4096 bytes of UTF-8 JSON to a temporary file in the folder and rename it to `req-<id>.json` when complete.

| `op` | Additional fields | Effect |
| --- | --- | --- |
| `select`, `delete` | `timerId` | Select or remove an existing timer. |
| `add` | `title`, `targetMs` | Add and select a timer. |
| `set` | `timerId`, `title`, `targetMs` | Replace the selected timer’s title and target. |
| `shift` | `timerId`, `minutes` | Adjust by 5 or −5 minutes, starting from now if unset. |
| `reset` | `timerId` | Clear the selected timer's target. |
| `pomodoro` | `timerId` | Start a 25-minute session on the selected timer. |
| `removePomodoro` | None | Remove one completed session from today's pile. |

Use a string of up to 120 characters without control characters for `title`. An empty string is allowed. For `targetMs`, pass an integer timestamp or explicit `null`. The selected timer must match `timerId` for `set`, `shift`, `reset` and `pomodoro`.

Wait for `ack-<id>.json` before sending the next request. Countdown publishes the current state first, then writes `{"ok":true}` or `{"ok":false,"error":"conflict"}`. Other errors are `invalid` and `expired`. A revision changes on edits, Pomodoro count changes and restart. Read the latest state after a conflict or timeout before deciding whether to repeat an action. Clients can remove acknowledgements after reading them. Countdown cleans up old responses after a minute.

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
- Run `node --test scripts/timer.test.mjs scripts/particles.test.mjs scripts/bridge.test.mjs` to check timers, Pomodoros, notifications, background motion and the local API. Run `cargo test --lib` in `app/src-tauri` for the native exchange and window tests.
- `scripts/verify-widget-shell.rs` — checks on a Windows desktop that the widget stays out of Alt+Tab and the taskbar.
- `scripts/gen-icons.py` — regenerates the desktop app icons from the stopwatch design.

[CHANGELOG.md](../CHANGELOG.md) lists the versions of the desktop app.
