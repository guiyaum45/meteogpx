/* Thème clair / sombre / automatique */

const themeSelectEl = document.getElementById("themeSelect");
const themeToggleBtns = document.querySelectorAll("#themeToggle .toggle-btn");

// Valeur du champ caché + état des trois boutons de la bascule
function setThemeField(mode) {
  themeSelectEl.value = mode;
  themeToggleBtns.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.themeMode === mode)));
}

function getResolvedTheme(mode) {
  if (mode === "dark" || mode === "light") return mode;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function getThemePalette() {
  const isDark = getResolvedTheme(appConfig.uiTheme) === "dark";
  return {
    isDark,
    bg: isDark ? "#0b1120" : "#f8fafc",
    surface: isDark ? "#111827" : "#ffffff",
    surfaceAlt: isDark ? "#1e293b" : "#f8fafc",
    border: isDark ? "#334155" : "#e2e8f0",
    text: isDark ? "#f1f5f9" : "#0f172a",
    muted: isDark ? "#94a3b8" : "#475569",
    gridColor: isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(15, 23, 42, 0.08)",
    mapPlaceholder: isDark ? "#1e293b" : "#e2e8f0"
  };
}

function applyTheme(mode) {
  appConfig.uiTheme = THEME_MODES.includes(mode) ? mode : "auto";
  setThemeField(appConfig.uiTheme);
  const resolved = getResolvedTheme(appConfig.uiTheme);
  document.body.dataset.theme = resolved;
  updateBaseLayer();

  if (routePoints.length >= 2) {
    renderCharts(routePoints);
  }
}
