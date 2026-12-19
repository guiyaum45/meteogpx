/* Écouteurs d'événements : câblage de l'interface */

const gpxFileEl = document.getElementById("gpxFile");
const updateBtn = document.getElementById("updateBtn");
const exportImgBtn = document.getElementById("exportImgBtn");

if (window.matchMedia) {
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (appConfig.uiTheme === "auto") {
      applyTheme("auto");
    }
  });
}

document.getElementById("startDateBtn").addEventListener("click", () => startDatePicker.open());

// Le curseur « accroche » les valeurs autorisées (souris, toucher et clavier)
stepKmSliderEl.addEventListener("input", () => {
  const raw = Number(stepKmSliderEl.value);
  selectStepKm(stepKmValues.reduce((best, v) => (Math.abs(v - raw) < Math.abs(best - raw) ? v : best)));
});

stepKmSliderEl.addEventListener("keydown", (e) => {
  const i = stepKmValues.indexOf(stepKmCurrent);
  const delta = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
  if (delta) selectStepKm(stepKmValues[Math.max(0, Math.min(stepKmValues.length - 1, i + delta))]);
  else if (e.key === "Home") selectStepKm(stepKmValues[0]);
  else if (e.key === "End") selectStepKm(stepKmValues[stepKmValues.length - 1]);
  else return;
  e.preventDefault();
});

new ResizeObserver(layoutStepKmTicks).observe(stepKmTicksEl);

document.getElementById("settingsBtn").addEventListener("click", openSettings);

document.getElementById("settingsCloseBtn").addEventListener("click", closeSettings);

document.getElementById("settingsSaveBtn").addEventListener("click", saveSettings);

themeToggleBtns.forEach((btn) =>
  btn.addEventListener("click", () => setThemeField(btn.dataset.themeMode))
);

[
  ["settingsSpeedMinus", settingsSpeedEl, stepSpeedText, -1],
  ["settingsSpeedPlus", settingsSpeedEl, stepSpeedText, 1],
  ["settingsPaceMinus", settingsPaceEl, stepPaceText, -1],
  ["settingsPacePlus", settingsPaceEl, stepPaceText, 1]
].forEach(([id, input, step, direction]) => {
  document.getElementById(id).addEventListener("click", () => {
    input.value = step(input.value, direction);
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !settingsScreenEl.hidden) closeSettings();
});

document.getElementById("metricMinus").addEventListener("click", () => stepMetricValue(-1));

document.getElementById("metricPlus").addEventListener("click", () => stepMetricValue(1));

modeToggleBtns.forEach((btn) =>
  btn.addEventListener("click", () => {
    if (metricModeEl.value === btn.dataset.mode) return;
    metricModeEl.value = btn.dataset.mode;
    metricModeEl.dispatchEvent(new Event("change"));
  })
);

metricModeEl.addEventListener("change", () => {
  modeToggleBtns.forEach((btn) => btn.setAttribute("aria-pressed", String(btn.dataset.mode === metricModeEl.value)));
  applyMetricDefaults();
  applyStepKmField();
});

dewInfoBtn.addEventListener("click", () => setDewInfoOpen(dewInfoEl.hidden));

document.addEventListener("pointerdown", (e) => {
  if (!dewInfoEl.hidden && !dewInfoEl.contains(e.target) && !dewInfoBtn.contains(e.target)) setDewInfoOpen(false);
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") setDewInfoOpen(false);
});

// « Fichiers » ouvre le sélecteur de fichiers du système (l'<input type="file"> est masqué)
document.getElementById("gpxPickBtn").addEventListener("click", () => gpxFileEl.click());

gpxFileEl.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  gpxFileName = file.name || "";
  document.getElementById("gpxFileName").value = gpxFileName;
  try {
    const text = await file.text();
	gpxText = text;
    const { pts, dPlus } = parseGpxText(text);
    pts._dPlus = dPlus;
    routePoints = pts;
    renderRouteOnly();
    setStatus(`Fichier « ${gpxFileName} » chargé. Cliquez sur « Actualiser les prévisions ».`);
  } catch (err) {
    setStatus(err.message || "Impossible de lire le fichier GPX.", true);
  }
});

updateBtn.addEventListener("click", recomputeAll);

exportImgBtn.addEventListener("click", exportResultsAsImage);

// Une <div> par ligne (des <div> déjà présentes dans le fichier sont acceptées)
