/* Configuration (config.properties) et lecture des valeurs */

const appConfig = {
  // Liste de pas par mode (null : champ texte libre) et valeur par défaut
  stepKmOptions: { speed: null, pace: null },
  stepKmDefault: { speed: 5, pace: 5 },
  defaultSpeedKmh: 20,
  defaultPaceMinKm: "5:30",
  speedStepKmh: 0.5,
  paceStepSec: 5, // pas de l'allure, lu depuis "pace.step.minkm" (ex. 0:05)
  routeTraceColor: "#f97316",
  checkpointColor: "#8b5cf6",
  uiTheme: "auto",
  recentMaxEntries: 20, // nombre maximal d'entrées de l'écran « Récents »
  directionArrowStepKm: 50, // un chevron environ tous les 50 km
  windArrowStepKm: 7, // une flèche de vent environ tous les 7 km
  // Clé CARTO (carte sombre) : ici ou via "carto.api.key" dans config.properties
  cartoApiKey: ""
};

function parsePropertiesText(text) {
  const result = {};
  const lines = String(text || "").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("!")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const value = line.slice(eqIdx + 1).trim();
    if (key) result[key] = value;
  }
  return result;
}

function parseStepOptionsList(rawStr) {
  if (!rawStr) return null;
  const items = String(rawStr)
    .split(",")
    .map((s) => parseFloat(s.trim().replace(",", ".")))
    .filter((n) => Number.isFinite(n) && n > 0);
  return items.length > 0 ? Array.from(new Set(items)) : null;
}

async function loadExternalProperties() {
  try {
    const res = await fetch(CONFIG_URL, { cache: "no-store" });
    if (!res.ok) return;
    const props = parsePropertiesText(await res.text());

    ["speed", "pace"].forEach((mode) => {
      const options = parseStepOptionsList(props[`${mode}.step.km.options`]);
      appConfig.stepKmOptions[mode] = options;

      const configured = parsePositiveNumber(props[`${mode}.step.km.default`]);
      if (configured) {
        appConfig.stepKmDefault[mode] = configured;
      } else if (options) {
        appConfig.stepKmDefault[mode] = options[0];
      }
    });

    [
      ["default.speed.kmh", "defaultSpeedKmh"],
      ["speed.step.kmh", "speedStepKmh"],
      ["direction.arrow.step.km", "directionArrowStepKm"],
      ["wind.arrow.step.km", "windArrowStepKm"]
    ].forEach(([key, field]) => {
      appConfig[field] = parsePositiveNumber(props[key]) ?? appConfig[field];
    });
	
	const recentMax = Math.floor(parsePositiveNumber(props["recent.max.entries"]));
    if (recentMax >= 1) appConfig.recentMaxEntries = recentMax;

    // Les valeurs sont déjà nettoyées (trim) par parsePropertiesText
    [
      ["default.pace.minkm", "defaultPaceMinKm"],
      ["route.trace.color", "routeTraceColor"],
      ["checkpoint.color", "checkpointColor"]
    ].forEach(([key, field]) => {
      if (props[key]) appConfig[field] = props[key];
    });

    if (props["carto.api.key"]) {
      appConfig.cartoApiKey = props["carto.api.key"];
    }

    const paceStepSec = paceToSeconds(props["pace.step.minkm"]);
    if (paceStepSec) {
      appConfig.paceStepSec = paceStepSec;
    }

    const themeVal = props["ui.theme"]?.toLowerCase().replace("system", "auto");
    if (THEME_MODES.includes(themeVal)) {
      appConfig.uiTheme = themeVal;
    }

  } catch {
    // Repli sur les valeurs par défaut en l'absence du fichier ou hors contexte HTTP
  } finally {
    applyStoredSettings();
    applyConfigToUi();
  }
}

function applyConfigToUi() {
  applyStepKmField();
  applyMetricDefaults();

  applyTheme(appConfig.uiTheme);
}
