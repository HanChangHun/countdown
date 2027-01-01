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

- **Timers.** Open **☰ Timers** and click **+** to create a timer. Choose **Add & show** to keep the other cards open. Use **Edit** or **Delete** in the list to change or remove a timer.
- **Multiple timers.** Click **Show** beside each timer you want in the same window. Click a compact card to bring its controls into the main view. Click **×** on a card or **Hide** in the list to hide it on this PC. If you hide every card, click **Choose timers to show** to reopen the list.
- **Window.** Click the pin to keep the timer on top. The window shrinks to 240 × 160 and remembers its size and position. If its monitor is disconnected and the window is out of reach, it moves to the center of the main screen at its default size. **Reset Window Position** in the tray menu does the same.
- **Pomodoro.** Click 🍅 to start a 25-minute session. This names the timer Pomodoro and replaces its target. Completed sessions of the day appear at the bottom right.
- **Notifications.** Countdown monitors every timer, including hidden cards. Allow Windows notifications to see “Time's up!” when a target is reached. A timer already past its target when loaded stays silent.
- **Updates.** The app looks for a new version at start and once a day, and installs it when you click **Install & restart**.
- **System tray.** Closing or minimizing hides the window and pauses the moving dots. Timers and notifications stay active. The dots also stay still when Windows animation effects are off. Click the tray icon or launch Countdown again to bring it back. The widget stays out of Alt+Tab and the taskbar. Choose **Quit** in the tray menu to exit.
- **Start with Windows** is off by default. Enable it in the tray menu or at the bottom of the **Timers** sidebar (☰).

### Sharing between PCs

Countdown 0.2.14 keeps existing timers **Local** on upgrade and initially shows the previously selected timer. Each PC remembers which cards you open. Newly synced timers appear in **☰ Timers**. Click **Show** to display them.

Run Countdown and a compatible sync companion on each PC. Countdown can stay in the tray. The companion handles transport and storage between PCs. **Shared** marks a timer for sync even when the companion is offline. Countdown has no built-in sync service.

- To share an existing timer, click **Local** on the main card or in the list and confirm **Share**. For a new timer, check **Share with other PCs** before **Add & show**.
- To keep a copy only on this PC, click **Shared** and confirm **Make local**. Other PCs remove their copies the next time they sync.
- To remove a shared timer everywhere, confirm **Delete** in the list. To keep it and its alerts, use **Hide** instead.

Only the shared timer’s name, target and sync metadata need to travel between PCs. Card visibility, selection, window settings and daily Pomodoro counts stay on each PC. Starting a Pomodoro on a shared timer changes its name and target for everyone sharing it.

Use a companion you trust. **Local** controls which timers a companion should sync. Programs with access to the local API can read and change **all** timers. Keep the API folder private and out of shared drives and public repositories.

### Local desktop API

Countdown 0.2.13 and later exchange JSON files with desktop widgets under the same Windows account. This runs automatically while Countdown is open, including in the tray. It opens no network port. Programs with access to this folder can see timer titles and targets and submit changes.

The folder is `%LOCALAPPDATA%\io.github.hanchanghun.countdown\bridge-v1\`. Countdown replaces `state.json` after changes and about every four seconds. The last file remains after **Quit**. Check `updatedAt` before relying on it. Times are Unix milliseconds. Desktop controls and the `add` and `set` operations round targets down to whole seconds.

```json
{
  "version": 1,
  "updatedAt": 1798761600000,
  "revision": "0123456789abcdef0123456789abcdef",
  "selectedId": "t1",
  "syncVersion": 1,
  "removed": [],
  "timers": [
    { "id": "t1", "title": "Break", "targetMs": null },
    { "id": "t2", "title": "Meeting", "targetMs": 1798765200000,
      "syncId": "fedcba9876543210fedcba9876543210", "stamp": 1798761500000 }
  ],
  "pomodoroCount": 0
}
```

Each request uses a fresh 32-character lowercase hexadecimal `id`, the current `revision`, an `expiresAt` timestamp up to 30 seconds ahead, and one `op` from the table. Write at most 4096 bytes of UTF-8 JSON to a temporary file in the folder and rename it to `req-<id>.json` when complete.

| `op` | Additional fields | Effect |
| --- | --- | --- |
| `select`, `delete` | `timerId` | Select or remove an existing timer. |
| `add` | `title`, `targetMs`, optional `shared` | Add and select a timer. Sharing defaults to `false`. |
| `scope` | `timerId`, `shared` | Share a timer (`true`) or keep it only on this PC (`false`). |
| `merge` | `record` | Apply one shared update or removal by `syncId`. |
| `set` | `timerId`, `title`, `targetMs` | Replace the timer’s title and target. |
| `shift` | `timerId`, `minutes` | Adjust by 5 or −5 minutes, starting from now if unset. |
| `reset` | `timerId` | Clear the timer's target. |
| `pomodoro` | `timerId` | Start a 25-minute session on the specified timer. |
| `removePomodoro` | None | Remove one completed session from today's pile. |

Use up to 120 Unicode code points without control characters for `title`. An empty string is allowed. For `targetMs`, pass an integer timestamp in the JavaScript Date range or explicit `null` to clear the target.

**Compatibility.** The file API stays at `version: 1`. Look for `syncVersion: 1` before using `scope`, `merge` or `shared` on `add`. Starting in 0.2.14, `set`, `shift`, `reset` and `pomodoro` can address any local `timerId` without changing focus. In 0.2.13, select that timer first and read the new revision.

Wait for `ack-<id>.json` before sending the next request. Countdown publishes the current state first, then writes `{"ok":true}` or `{"ok":false,"error":"conflict"}`. Other errors are `invalid` and `expired`. A revision changes on edits, Pomodoro count changes and restart. Read the latest state after a conflict or timeout before deciding whether to repeat an action. Clients can remove acknowledgements after reading them. Countdown cleans up old responses after a minute.

#### Sync records

Keep the snapshot on the local PC. Export only timers with both `syncId` and `stamp`, plus entries from `removed`. Each PC assigns its own timer `id`. Omit that field when exporting. A `syncId` is a 32-character lowercase hexadecimal identifier shared across PCs. The per-record `stamp` is a positive safe integer based on Unix milliseconds, separate from the snapshot’s `revision`.

Send one `merge` request per record using the usual request fields. The `record` value must match one of these two shapes exactly.

```json
{ "syncId": "fedcba9876543210fedcba9876543210", "stamp": 1798761500000, "title": "Meeting", "targetMs": 1798765200000 }
```

Each entry in `removed` contains only `syncId` and `stamp`. Add `deleted: true` when sending it to another PC.

```json
{ "syncId": "fedcba9876543210fedcba9876543210", "stamp": 1798761700000, "deleted": true }
```

For the same `syncId`, the higher `stamp` wins. Break ties by the lexicographically greater title in Unicode code point order, then the greater target (`null` sorts first). A removal always wins over edits, even later offline edits. Sharing a local copy again creates a fresh `syncId`.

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
