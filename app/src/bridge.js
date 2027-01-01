// Desktop only. There is one exchange in flight. Recheck the revision in the
// WebView immediately before the edit, including changes during the native wait.
function startCountdownBridge(invoke, read, apply) {
  let previous, revision, sent, ack = null, published = 0;
  function changed() {
    const current = JSON.stringify(read());
    if (current === previous) return;
    previous = current;
    revision = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
  }
  changed();
  async function run() {
    for (;;) {
      const publish = ack || sent !== revision || Math.abs(Date.now() - published) >= 4000;
      const snapshot = publish ? { revision, ...JSON.parse(previous) } : null;
      let next;
      try {
        next = await invoke('countdown_exchange', { snapshot, ack });
      } catch {
        // Retry the publication and acknowledgement, never the timer action.
        sent = null;
        await new Promise(resolve => setTimeout(resolve, 1000));
        continue;
      }
      if (snapshot) {
        sent = snapshot.revision;
        published = Date.now();
      }
      ack = null;
      if (next) {
        const req = next.request;
        const now = Date.now();
        let error = 'invalid';
        if (req && req.id === next.id && req.expiresAt <= now + 30000) {
          if (req.expiresAt <= now) error = 'expired';
          else if (req.revision !== revision) error = 'conflict';
          else error = apply(req);
        }
        changed();
        ack = { id: next.id, error };
      }
    }
  }
  void run();
  return changed;
}
