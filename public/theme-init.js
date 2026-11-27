// Runs before first paint so a saved theme never flashes the other one.
// Kept as a separate file because the CSP forbids inline scripts.
(function () {
  try {
    var choice = window.localStorage.getItem('scrim-theme');
    if (choice === 'light' || choice === 'dark') {
      document.documentElement.setAttribute('data-theme', choice);
    }
  } catch {
    // Storage blocked (private mode, sandbox): fall back to the system theme.
  }
})();
