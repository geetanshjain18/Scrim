// Runs before first paint so a saved theme never flashes the other one, and so
// a visitor arriving from the landing page sees the redaction wipe continue.
// Kept as a separate file because the CSP forbids inline scripts.
(function () {
  var root = document.documentElement;
  try {
    var choice = window.localStorage.getItem('scrim-theme');
    if (choice === 'light' || choice === 'dark') {
      root.setAttribute('data-theme', choice);
    }
  } catch {
    // Storage blocked (private mode, sandbox): fall back to the system theme.
  }
  try {
    if (window.sessionStorage.getItem('scrim-arrive') === '1') {
      window.sessionStorage.removeItem('scrim-arrive');
      root.classList.add('is-arriving');
    }
  } catch {
    // No session storage: the page simply appears without the wipe.
  }
})();
