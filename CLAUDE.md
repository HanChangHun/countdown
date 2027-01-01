# CLAUDE.md

Guidance for AI assistants (and humans) working in this repo. Keep it short and current — update it when the layout or build flow changes.

## What this is

**Countdown** — a small countdown / stopwatch you can pin to your desktop. Pick a target date & time and it counts down; once the target passes it flips to a "started ago" elapsed timer. Title is editable, target is adjustable with presets, and state persists in `localStorage`.

Ships two ways, as two pages with **one shared timer script** (`app/src/timer.js`):

- A **web page** (repo root `index.html` + `assets/`) — open in any browser; owns the **shareable-URL** feature (`?at=` / `?title=`).
- A **Windows desktop app** (`app/`) built with **Tauri 2** (Rust shell + system WebView2): its own resizable window, several timers, a daily Pomodoro pile, a compact "glance" mode, a system tray icon (close hides to the tray), and a remembered size and position.

## Layout

The `.timer-stage` centers the timer and controls together. In compact mode,
only `.timer-display` shrinks/scrolls, keeping `.timer-actions` visible and close
to the countdown. Never stretch the display to push controls to the bottom.
The desktop window can shrink to 240 × 160. At heights up to 220px, keep the title on one scrollable line, retain the target and timer values, and keep the 28px action buttons and titlebar timer-list toggle reachable.
The `.pomo-shelf` is a separate 28px footer above 220px of window height. Keep it
borderless and unlabeled, with faint tomatoes at the bottom right; render at
most five plus a remainder. Reserve its space without overlaying the content.
At heights up to 220px it shrinks to 18px and collapses while today's pile is
empty, so a widget about 150px tall keeps the timer boxes whole.

- **`app/`** — the Tauri desktop app; all desktop development happens here.
  - `app/src/` — frontend. **Plain vanilla JS, no bundler/build step** — `frontendDist` points at this raw folder, so edits show up on reload.
    - `timer.js` — time functions, links, controls and timer face. The web page loads it too. It must stay a plain script, because modules do not load from `file://`.
    - `particles.js` — desktop dots. Native `widget-visibility` events, document visibility and reduced motion control a single 20 fps interval. The web page keeps its static dots.
    - `pomodoro.js` — today's pile of finished sessions and the one session being watched.
    - `bridge.js` — desktop file exchange with `app/src-tauri/src/bridge.rs`. Keep timer actions in `main.js`, and publish only the timer state described in [the local API](docs/README-details.md#local-desktop-api).
    - `main.js` — the list of timers, the Pomodoro shelf and everything that needs Tauri, through the `window.__TAURI__` globals (`withGlobalTauri: true`): the titlebar window controls, the updater, the time's-up notification, and the sidebar's "start with Windows" checkbox (the `set_autostart_cmd` / `is_autostart_enabled` commands plus the `autostart-changed` event).
    - `index.html`, `style.css`, `favicon.svg`. The short-window "glance" mode is in the `@media (max-height: 440px)` blocks of `style.css`. Links with `target="_blank"` are opened by the `opener` plugin itself; their address has to be allowed in `capabilities/default.json`.
  - `app/src-tauri/src/main.rs` + `lib.rs` — the Rust shell. `main.rs` calls `countdown_app_lib::run()`; `lib.rs` registers, in order, `tauri-plugin-single-instance` (first, so a second launch exits and just focuses the running window), `placement.rs` (window size and position), `tauri-plugin-autostart` (behind the two commands so the tray's check item and the sidebar checkbox stay in sync), plus `opener`, `updater` and `notification`. It also builds the system tray (`tray-icon` feature): Open / Reset Window Position / Start with Windows / Quit. Left-click opens the window. Closing and minimizing hide it instead.
  - `app/src-tauri/src/placement.rs` saves the size and position to `.window-state.json` when the window loses focus, closes or the app exits, and only if it is reachable on a connected monitor. It checks the window again at start, on every show and 1.5 seconds after a display change. An unreachable window gets the saved bounds back, or the default size in the center of the main screen. The window is declared `visible: false` in `tauri.conf.json` and shown in `setup`, after the saved bounds are applied.
  - `app/src-tauri/src/alt_tab.rs` keeps the main Windows window out of Alt+Tab and the taskbar with `ITaskbarList::DeleteTab`. It creates an ordinary hidden owner on the native UI thread before the initial show, keeping the main window eligible for FancyZones without the tool-window flag. It handles tray hide/show, pinning, Explorer taskbar recreation and native window destruction without a separate process, and tells `placement.rs` when the displays change and when they have settled.
  - `claude-usage` and `text-reader` use the same `alt_tab.rs` and `placement.rs`; in `claude-usage`, `placement.rs` also covers the history window. Make a fix in all three.
  - `app/src-tauri/tauri.conf.json` — window size, a strict local-only CSP, `withGlobalTauri`, bundle target (NSIS), icons.
  - `app/src-tauri/capabilities/default.json` — permission allowlist for the main window.
- **`index.html` (repo root) + `assets/`** — the **web** version, deployed to GitHub Pages. Markup, style and storage are its own; everything else comes from `app/src/timer.js`. After a change there, check both pages: the web page gets it with the push, the desktop app with the next release. The page also has to work when it is opened from disk.
- **`scripts/*.test.mjs`** — timer, Pomodoro, notification, local bridge and dot animation tests. Run `node --test scripts/timer.test.mjs scripts/particles.test.mjs scripts/bridge.test.mjs` without extra packages.
- **`scripts/gen-icons.py`** — regenerates `app/src-tauri/icons/*` from the `favicon.svg` stopwatch design (Pillow, no SVG rasterizer needed). Run when the icon changes.

## Dev

```bash
cd app
npm install
npm run tauri dev      # run the desktop app locally
npm run tauri build    # release build -> src-tauri/target/release/
```

Requires Rust 1.89+ (MSVC toolchain), Node 20+, and Visual Studio Build Tools with the **Desktop development with C++** workload. WebView2 ships with Windows 10/11. There is no frontend build — edit `app/src/*` directly.

The app is single-instance and dev/release builds share the same identifier, so quit the installed copy before `npm run tauri dev`, or the dev build will just focus it and exit. Window size/position persist in `%APPDATA%\io.github.hanchanghun.countdown\.window-state.json`; delete that file to reset.

Build outputs:
- Portable exe: `app/src-tauri/target/release/countdown-app.exe` (runs standalone; WebView2 is system-provided).
- Installer: `app/src-tauri/target/release/bundle/nsis/Countdown_<version>_x64-setup.exe`.

## Releasing

No CI — versions are built and published locally. The desktop app **does** ship a **signed auto-updater**: `tauri.conf.json` sets `createUpdaterArtifacts: true` and an `updater` plugin that polls this repo's GitHub Releases (`…/releases/latest/download/latest.json`), verified against the bundled `pubkey`. Installed apps look for a new version at start and once a day, show a banner, and install it after a click on **Install & restart**. The signing key lives at `~/.tauri/countdown-updater.key`.

To cut a version:

1. Bump the version in all three files, kept in sync:
   - `app/package.json` (then `npm install` in `app/` so `package-lock.json` follows)
   - `app/src-tauri/tauri.conf.json`
   - `app/src-tauri/Cargo.toml` (the `countdown-app` entry in `Cargo.lock` follows on the next build)
2. Rename **Unreleased** in `CHANGELOG.md` to the version.
3. Build the signed artifacts:
   ```bash
   cd app
   export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/countdown-updater.key)"
   export TAURI_SIGNING_PRIVATE_KEY_PASSWORD=""
   npm run tauri build
   ```
   → `…/target/release/bundle/nsis/Countdown_<version>_x64-setup.exe` and its `.sig`.
4. Commit `v<version>: <summary>`, then publish a GitHub Release tagged `v<version>` with three assets so the updater can find the build:
   - `Countdown_<version>_x64-setup.exe`
   - `Countdown_<version>_x64-setup.exe.sig`
   - `latest.json` — `{ version, notes, pub_date, platforms."windows-x86_64".{ signature: <.sig contents>, url } }`

## Conventions

- Layout mirrors the `claude-usage` repo (`app/` subproject, raw `frontendDist`, `main.rs` → `lib.rs` split).
- Keep changes surgical and the diff small; this is a small, focused widget.

### Native shell validation

Compile `scripts/verify-widget-shell.rs` with `rustc --edition 2021` and run it in an interactive Windows session. It creates only isolated test windows and queries their actual shell switcher flags after show, restore, style changes, minimize and Explorer recreation messages. Its undocumented read-only COM query is diagnostic code, never shipped in the app. Native unit tests (`cargo test --lib` in `app/src-tauri`) separately check FancyZones window eligibility, caption/resize hit testing and which saved positions are accepted.
