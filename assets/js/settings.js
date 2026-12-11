/* Écran des réglages utilisateur (enregistrés dans le navigateur) */

// Réglages utilisateur (engrenage), conservés dans le navigateur
const SETTINGS_STORAGE_KEY = "meteo_gpx_settings_v1";

const SETTINGS_NOTE = "Ces réglages sont enregistrés uniquement sur cet appareil.";

const SETTINGS_NOTE_NO_STORAGE =
  "Stockage indisponible : les réglages seront appliqués mais ne seront pas conservés.";

const settingsScreenEl = document.getElementById("settingsScreen");
const settingsSpeedEl = document.getElementById("settingsSpeed");
const settingsPaceEl = document.getElementById("settingsPace");
const settingsErrorEl = document.getElementById("settingsError");
const settingsNoteEl = document.getElementById("settingsNote");

// Valeurs du code et de config.properties, avant les réglages de l'utilisateur
let configDefaults = null;

let settingsReturnFocusEl = null;

function isStorageAvailable() {
  try {
    localStorage.setItem(`${SETTINGS_STORAGE_KEY}_test`, "1");
    localStorage.removeItem(`${SETTINGS_STORAGE_KEY}_test`);
    return true;
  } catch {
    return false;
  }
}

// Chaque valeur est contrôlée séparément : une valeur invalide est simplement ignorée
function readStoredSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || "{}");
    const stored = {};
    if (Number(raw.speedKmh) > 0) stored.speedKmh = Number(raw.speedKmh);
    if (paceToSeconds(raw.pace)) stored.pace = String(raw.pace).trim();
    if (THEME_MODES.includes(raw.theme)) stored.theme = raw.theme;
    return stored;
  } catch {
    return {};
  }
}

function writeStoredSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ v: 1, ...settings }));
    return true;
  } catch {
    return false;
  }
}

function applyStoredSettings() {
  const stored = readStoredSettings();
  if (stored.speedKmh) appConfig.defaultSpeedKmh = stored.speedKmh;
  if (stored.pace) appConfig.defaultPaceMinKm = stored.pace;
  if (stored.theme) appConfig.uiTheme = stored.theme;
}

function fillSettingsFields() {
  settingsSpeedEl.value = String(appConfig.defaultSpeedKmh);
  settingsPaceEl.value = appConfig.defaultPaceMinKm;
  themeSelectEl.value = appConfig.uiTheme;
  settingsErrorEl.hidden = true;
}

function openSettings() {
  settingsReturnFocusEl = document.activeElement;
  fillSettingsFields();
  settingsNoteEl.textContent = isStorageAvailable() ? SETTINGS_NOTE : SETTINGS_NOTE_NO_STORAGE;
  settingsScreenEl.hidden = false;
  document.body.classList.add("settings-open");
  settingsSpeedEl.focus();
}

function closeSettings() {
  settingsScreenEl.hidden = true;
  document.body.classList.remove("settings-open");
  settingsReturnFocusEl?.focus?.();
}

function showSettingsError(message) {
  settingsErrorEl.textContent = message;
  settingsErrorEl.hidden = false;
}

function saveSettings() {
  const speed = parseFloat(String(settingsSpeedEl.value).replace(",", "."));
  if (!Number.isFinite(speed) || speed <= 0) {
    showSettingsError("Vitesse invalide : saisissez un nombre positif (ex. 20).");
    return;
  }
  const paceSeconds = paceToSeconds(settingsPaceEl.value);
  if (!paceSeconds) {
    showSettingsError("Allure invalide : saisissez par exemple 5:30.");
    return;
  }

  const pace = formatPace(paceSeconds);
  const theme = themeSelectEl.value;
  const saved = writeStoredSettings({ speedKmh: speed, pace, theme });

  appConfig.defaultSpeedKmh = speed;
  appConfig.defaultPaceMinKm = pace;
  applyMetricDefaults();
  applyTheme(theme);
  closeSettings();

  if (!saved) setStatus(SETTINGS_NOTE_NO_STORAGE, true);
}

function resetSettings() {
  try {
    localStorage.removeItem(SETTINGS_STORAGE_KEY);
  } catch {
    // Stockage indisponible : rien à effacer
  }
  Object.assign(appConfig, configDefaults);
  applyMetricDefaults();
  applyTheme(appConfig.uiTheme);
  fillSettingsFields();
}
