# Countdown desktop design

## 1. Atmosphere & Identity
Preserve the existing quiet violet glass timer and warm coral-to-gold title.

## 2. Color
Existing palette: background #1a1545; gradient #0f0c29 / #302b63 / #24243e;
white text; coral #f7797d to gold #FBD786 heading; lavender #c084fc accent.
Translucent white surfaces and borders retain their existing opacity levels.

## 3. Typography
Segoe UI with system fallbacks; tabular timer numbers. Existing rem scale is
preserved at 360px and above. Below that, the root size scales continuously
from 16px down to 12.8px. Keep the titlebar name in title case at 12px and sidebar text at 11–13px.
Through 300px width, use 11px secondary text and compact controls. Narrow
glance titles scroll on one line. Full-size titles wrap long words.

## 4. Spacing & Layout
Native minimum width: 240px; minimum height: 160px. Default size stays 760×640
and saved window geometry is preserved. Rem-based spacing follows the root
scale. Through 300px width the titlebar and body use 11px side insets. The
four timer tiles and the compact action row share the same width. The full
layout keeps the three time selectors together and allows preset pills to wrap.
The 440px height breakpoint switches to the glance layout. Center the timer
and its action row as one group, with a small gap between them; do not stretch
that gap when the window grows. Only the display shrinks/scrolls for long titles
so ±5 min, Reset and Pomodoro stay visible. Compact text also responds to height.
Completed Pomodoros live in a separate 28px footer at the window's bottom edge.
Keep it borderless, without a Today label or visible total.
Tomatoes sit at the far right with 0.3 opacity, brightening only on hover/focus.
Show up to five and a +N remainder; above 220px of height, reserve the same
space at zero in Pomodoro mode so sessions never overlap the content or cause
the timer to jump. Up to 220px the footer shrinks to 18px and collapses at zero,
because the timer boxes need that height more than a stable footer.

## 5. Components
Existing shared primitives: `.unit` number/label glass tiles; primary, ghost
and preset buttons; native date/select controls; `.timer-item` list rows;
fixed titlebar; sliding sidebar. Keep hover/focus and selected states.
Exercise unset, running, elapsed, long-title, sidebar-open and glance states
at 224px (240px minus resize borders), 258px, 280px, 300px, 360px and the default width. No new component layer is needed.

## 6. Motion & Interaction
Keep existing timer, sidebar and Pomodoro behavior. Resizing is immediate,
without a scale animation. The 40 background dots rise, grow and fade over
6–16 seconds. Update them together at up to 20 fps while the widget is visible,
even if another window has focus. Pause the dots in the tray, when minimized
or when reduced motion is requested. Resume from the same positions with one
animation clock. Keyboard focus must remain visible on controls.

## 7. Depth & Surface
Retain the gradient backdrop, translucent surfaces, thin white borders and
existing blur. Scaling must preserve crisp live text and native hit testing.

## 8. Accessibility Constraints
Do not scale the whole window using a transform: it disconnects layout bounds
from painted size. Retain native controls, keyboard operation and scrolling.
