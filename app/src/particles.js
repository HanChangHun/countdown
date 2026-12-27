// The desktop dots have their own clock. Closing to the tray must never
// pause the countdown, Pomodoro sessions or notifications.
(async function animateDots() {
  const layer = document.getElementById('particles');
  const dots = Array.from({ length: 40 }, () => {
    const el = document.createElement('div');
    el.className = 'particle';
    el.style.left = Math.random() * 100 + '%';
    el.style.width = el.style.height = (2 + Math.random() * 3) + 'px';
    layer.append(el);
    return { el, phase: Math.random(), duration: 6000 + Math.random() * 10000 };
  });

  // Original upward drift, growth and fades, sampled together at 20 fps.
  // Use elapsed visible time so a delayed tick never changes the speed.
  let elapsed = 0;
  function draw() {
    for (const { el, phase, duration } of dots) {
      const t = (phase + elapsed / duration) % 1;
      el.style.transform = `translateY(${100 - 110 * t}vh) scale(${t})`;
      el.style.opacity = Math.min(1, t * 10, (1 - t) * 10);
    }
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let visible, interval;
  function sync() {
    const run = visible && !document.hidden && !reduced.matches;
    if (!run) {
      clearInterval(interval);
      interval = undefined;
    } else if (interval === undefined) {
      let last = performance.now();
      interval = setInterval(() => {
        const now = performance.now();
        elapsed += now - last;
        last = now;
        draw();
      }, 50);
    }
  }

  draw();
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', sync);

  const api = window.__TAURI__;
  if (api?.window) {
    const widget = api.window.getCurrentWindow();
    await api.event.listen('widget-visibility', ({ payload }) => {
      visible = payload;
      sync();
    });
    // The initial show can precede the listener. A newer event wins if
    // the window changes state while these two calls are in flight.
    const [shown, minimized] = await Promise.all([widget.isVisible(), widget.isMinimized()]);
    visible ??= shown && !minimized;
  } else {
    visible = true;
  }
  sync();
})();
