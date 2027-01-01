# Changelog

## 0.2.14

- Show several timers together in the Windows app. Click a compact card to focus it or **×** to hide it. Hidden timers still trigger notifications.
- Add, edit and delete timers from the **Timers** list. Countdown remembers the open cards on each PC and keeps existing timers local on upgrade.
- Choose **Local** or **Shared** for each timer. A compatible companion on each PC syncs shared names, targets and removals. The desktop file API now supports `scope`, `merge` and edits to timers outside the main view.

## 0.2.13

- Let local desktop widgets display and control timers through a per-user file API. Countdown keeps handling alerts and daily Pomodoros, including while hidden in the tray.
- Shrink the Windows widget to 240 × 160 while keeping all four timer tiles and compact controls visible.

## 0.2.12

- Bring back the rising dots on Windows. They move at up to 20 frames per second and pause when the widget is hidden, minimized or Windows animation effects are off. Timers and notifications keep running.
- Keep the timer face, sidebar and Pomodoro count in sync at the deadline. Notify even when a timer is set just before it ends.
- Preserve local clock times when adjusting dates across daylight saving changes.

## 0.2.11

- The background dots stand still. Moving ones kept the graphics card busy all the time, also while the window was hidden in the tray.
- Every second is shown for exactly one second. Before, some appeared twice and others not at all.
- Day counts of 1000 and more are no longer cut off.
- Remember the window at its smallest size, too.
- Add a button that closes the update banner.
- The link at the bottom opens in the browser.
- **+1 day** keeps the clock time when daylight saving changes.
- The date of a timer without a target moves on at midnight.
- A Pomodoro that ended on an earlier day while the app was closed no longer counts for today.

## 0.2.10

- Bring the window back to the main screen when its monitor is disconnected.
- Add **Reset Window Position** to the tray menu.

## 0.2.9

- Keep the timer boxes whole in widgets about 150px tall: up to 220px of height, the Pomodoro footer collapses while today's pile is empty and shrinks to 18px once it has one.
- First release signed with the rotated updater key; copies of 0.2.8 or older need a one-time manual reinstall.

## 0.2.8

- Hide the widget from Alt+Tab and the taskbar while retaining FancyZones support.
- Restore closed or minimized windows from the tray or by launching the app again.

## 0.2.7

- Work with FancyZones again: hide the widget from Alt+Tab with a hidden owner window instead of the tool-window style.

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
