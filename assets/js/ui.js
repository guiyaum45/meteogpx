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
    tbody.innerHTML = '<tr><td colspan="10">Aucune donnée disponible.</td></tr>';
    return;
  }

  tbody.innerHTML = rows
    .map((r) => `<tr>${getRowCells(r).map((v, i) => `<td data-label="${TABLE_LABELS[i]}">${v}</td>`).join("")}</tr>`)
    .join("");
}
const TABLE_LABELS = ["Distance", "Secteur", "Heure", "Altitude", "Météo", "Température", "Ressenti", "Vent", "Rafale", "Pluie"];

function setStatus(message, isError = false) {
  statusMsgEl.textContent = message;
  statusMsgEl.className = isError ? "status error" : "status";
}

function updateSummary(totalDist, speedKmh, maxWindText, risks = {}) {
  document.getElementById("sumDistance").textContent = `${totalDist.toFixed(1)} km`;
  document.getElementById("sumElevation").textContent = `${Math.round(routePoints._dPlus || 0)} m`;
  document.getElementById("sumDuration").textContent = formatDuration(totalDist / speedKmh);
  document.getElementById("sumMaxWind").textContent = maxWindText;
  document.getElementById("sumUv").textContent = risks.uv ?? "—";
  document.getElementById("sumStorm").textContent = risks.storm ?? "—";
  document.getElementById("sumVisibility").textContent = risks.visibility ?? "—";
}

const levelOf = (levels, value) => levels.find(([max]) => value < max)[1];
const formatUv = (v) => (v === null ? "—" : `${v.toFixed(1)} (${levelOf(UV_LEVELS, v)})`);
const formatStorm = (v) => (v === null ? "—" : levelOf(STORM_LEVELS, v));

const formatVisibility = (m) =>
  m === null ? "—" : `min. ${m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`}`;
