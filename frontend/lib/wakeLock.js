// Keeps the screen on while cooking mode is on (Screen Wake Lock API). The browser drops the
// lock whenever the page is hidden, so it is asked for again each time the page comes back.
// Where the API is missing or refuses (no HTTPS, battery saver), the screen just sleeps as
// usual: cooking mode works without it.
export function keepScreenOn(nav = navigator, doc = document) {
  if (!nav.wakeLock) return () => {};
  let lock = null;
  let stopped = false;

  async function request() {
    try {
      const sentinel = await nav.wakeLock.request('screen');
      // Turned off while the request was on its way: let go at once.
      if (stopped) sentinel.release().catch(() => {});
      else lock = sentinel;
    } catch {
      // Refused: nothing to do, the screen sleeps as usual.
    }
  }

  function onVisibilityChange() {
    if (doc.visibilityState === 'visible') request();
  }

  doc.addEventListener('visibilitychange', onVisibilityChange);
  request();

  return () => {
    stopped = true;
    doc.removeEventListener('visibilitychange', onVisibilityChange);
    lock?.release().catch(() => {});
    lock = null;
  };
}
