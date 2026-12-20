/* Affichage des résultats : formats, tableau, bandeau de synthèse, messages d'état */

const statusMsgEl = document.getElementById("statusMsg");
const formatTemp = (value) => `${value.toFixed(1)}° C`;
const formatWind = (r) => `${Math.round(r.windSpeed)} km/h ${r.windArrow}`;
const formatGust = (r) => `${Math.round(r.windGust)} km/h`;
const formatRelativeWind = (r) => `${Math.round(Math.abs(r.headwind))} km/h ${r.headwind >= 0 ? "de face" : "de dos"}`;

// Probabilité entre parenthèses dès qu'il pleut : "1.2 mm (15%)"
const formatRain = (r) => {
  const mm = r.precip.toFixed(1);
  return mm !== "0.0" && Number.isFinite(r.precipProb) ? `${mm} mm (${Math.round(r.precipProb)}%)` : `${mm} mm`;
};

// Les 10 colonnes d'un point de passage (tableau HTML et export image)
function getRowCells(r) {
  return [
    `${r.distKm.toFixed(1)} km`,
    r.sector,
    formatTimeHM(r.eta) + (r.night ? " 🌑" : ""),
    r.ele !== null ? `${Math.round(r.ele)} m` : "—",
    r.weatherText,
    formatTemp(r.temp),
    formatTemp(r.feelsLike),
    formatWind(r),
    formatGust(r),
    formatRain(r)
  ];
}

function renderTable(rows) {
  const tbody = document.getElementById("forecastTableBody");
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="11">Aucune donnée disponible.</td></tr>';
    return;
  }

  tbody.innerHTML = rows
    .map((r) => `<tr>${[...getRowCells(r), formatAirCell(r.air)].map((v, i) => `<td data-label="${TABLE_LABELS[i]}">${v}</td>`).join("")}</tr>`)
    .join("");
}
const TABLE_LABELS = ["Distance", "Secteur", "Heure", "Altitude", "Météo", "Température", "Ressenti", "Vent", "Rafale", "Pluie", "Air (AQI)"];

function setStatus(message, isError = false) {
  statusMsgEl.textContent = message;
  statusMsgEl.className = isError ? "status error" : "status";
}

function updateSummary(totalDist, speedKmh, maxWindText, risks = {}) {
  document.getElementById("sumDistance").textContent = `${totalDist.toFixed(1)} km`;
  document.getElementById("sumElevation").textContent = `${Math.round(routePoints._dPlus || 0)} m`;
  document.getElementById("sumDuration").textContent = formatDuration(totalDist / speedKmh);
  document.getElementById("sumMaxWind").textContent = maxWindText;
  document.getElementById("sumUv").innerHTML = risks.uv ?? "—";
  document.getElementById("sumStorm").textContent = risks.storm ?? "—";
  document.getElementById("sumVisibility").textContent = risks.visibility ?? "—";
  setSummaryDot("sumStormDot", risks.dots?.storm);
  setSummaryDot("sumVisibilityDot", risks.dots?.visibility);
}

// Pastille de couleur selon le niveau de risque (vert, jaune, orange, rouge, violet)
const RISK_COLORS = ["#50ccaa", "#f0e641", "#fb923c", "#ff5050", "#7d2181"];
const RISK_TEXT = ["#111", "#111", "#111", "#111", "#fff"];

function setSummaryDot(id, color) {
  const dot = document.getElementById(id);
  dot.hidden = !color;
  dot.style.background = color || "";
}

const riskColor = (levels, value) => (value === null ? null : RISK_COLORS[levels.findIndex(([max]) => value < max)]);

// Visibilité en mètres : plus elle est faible, plus le risque est élevé
const visibilityColor = (m) => (m === null ? null : m >= 10000 ? RISK_COLORS[0] : m >= 4000 ? RISK_COLORS[1] : m >= 1000 ? RISK_COLORS[2] : RISK_COLORS[3]);

const levelOf = (levels, value) => levels.find(([max]) => value < max)[1];
// Indice UV : pastille de la couleur du niveau avec la valeur dedans, puis le niveau
const formatUv = (v) => {
  if (v === null) return "—";
  const i = UV_LEVELS.findIndex(([max]) => v < max);
  return `<span class="aqi-badge" style="background:${RISK_COLORS[i]};color:${RISK_TEXT[i]}">${v.toFixed(1)}</span> ${UV_LEVELS[i][1]}`;
};
const formatStorm = (v) => (v === null ? "—" : levelOf(STORM_LEVELS, v));

const formatVisibility = (m) =>
  m === null ? "—" : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
