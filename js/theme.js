// Light / dark theme switch.
// Loaded as a classic script in <head> so the saved theme is applied before
// the page paints (no flash of the wrong theme).
(function () {
  const STORAGE_KEY = "trace.theme";
  const root = document.documentElement;

  function savedTheme() {
    try {
      const value = localStorage.getItem(STORAGE_KEY);
      if (value === "light" || value === "dark") return value;
    } catch { /* storage unavailable */ }
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function apply(theme) {
    root.dataset.theme = theme;
    const button = document.getElementById("theme-toggle");
    if (button) {
      const dark = theme === "dark";
      button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
      button.querySelector(".theme-toggle-label").textContent = dark ? "Light" : "Dark";
    }
    window.dispatchEvent(new CustomEvent("themechange", { detail: { theme } }));
  }

  root.dataset.theme = savedTheme();

  document.addEventListener("DOMContentLoaded", () => {
    apply(root.dataset.theme);
    document.getElementById("theme-toggle")?.addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      try { localStorage.setItem(STORAGE_KEY, next); } catch { /* storage unavailable */ }
      apply(next);
    });
  });
})();
