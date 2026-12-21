/* Qualité de l'air (Open-Meteo / CAMS) : AQI européen, polluant principal, pollens */

// Échelle de l'indice européen (EAQI) : [seuil exclusif, libellé, couleur, couleur du texte]
const AIR_LEVELS = [
  [20, "Bon", "#50f0e6", "#111"],
  [40, "Correct", "#50ccaa", "#111"],
  [60, "Moyen", "#f0e641", "#111"],
  [80, "Médiocre", "#ff5050", "#111"],
  [100, "Très mauvais", "#960032", "#fff"],
  [Infinity, "Extrêmement mauvais", "#7d2181", "#fff"]
];

// Sous-indices par polluant (le plus élevé donne le « polluant principal »)
const AIR_POLLUTANTS = [
  ["european_aqi_pm2_5", "PM2,5", "Particules fines"],
  ["european_aqi_pm10", "PM10", "Particules en suspension"],
  ["european_aqi_ozone", "O₃", "Ozone"],
  ["european_aqi_nitrogen_dioxide", "NO₂", "Dioxyde d'azote"],
  ["european_aqi_sulphur_dioxide", "SO₂", "Dioxyde de soufre"]
];

// Pollens (grains/m³) : [variable, nom, seuils modéré / élevé / très élevé] (repères usuels, approximatifs)
const POLLEN_TYPES = [
  ["alder_pollen", "Aulne", [15, 90, 1500]],
  ["birch_pollen", "Bouleau", [15, 90, 1500]],
  ["grass_pollen", "Graminées", [5, 20, 200]],
  ["mugwort_pollen", "Armoise", [10, 50, 500]],
  ["olive_pollen", "Olivier", [15, 90, 500]],
  ["ragweed_pollen", "Ambroisie", [10, 50, 500]]
];
const POLLEN_LEVELS = [
  ["faible", "#50ccaa", "#111"],
  ["modéré", "#f0e641", "#111"],
  ["élevé", "#ff5050", "#111"],
  ["très élevé", "#960032", "#fff"]
];

const AIR_CACHE_TTL_MS = 45 * 60 * 1000;
const AIR_MAX_GAP_MS = 2 * 3600 * 1000; // au-delà, l'heure de passage est hors prévision
const airCache = new Map();

const airLevelOf = (aqi) => AIR_LEVELS.find(([max]) => aqi < max);
const finiteOrNull = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

// Résolution de CAMS : environ 0,1° (11 km), inutile d'interroger plus finement
const getAirCacheKey = (pt) => `${Number(pt.lat).toFixed(1)},${Number(pt.lon).toFixed(1)}`;

async function fetchAirForPoint(pt) {
  const key = getAirCacheKey(pt);
  const cached = airCache.get(key);
  if (cached && Date.now() - cached.ts < AIR_CACHE_TTL_MS) return cached.data;

  const vars = ["european_aqi", ...AIR_POLLUTANTS.map((p) => p[0]), ...POLLEN_TYPES.map((p) => p[0])].join(",");
  const url =
    `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${pt.lat.toFixed(5)}&longitude=${pt.lon.toFixed(5)}` +
    `&hourly=${vars}&forecast_days=7&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Erreur Open-Meteo air (${res.status})`);
  const data = await res.json();
  airCache.set(key, { ts: Date.now(), data });
  return data;
}

// La qualité de l'air est facultative : en cas d'échec, les prévisions météo restent affichées
async function fetchAirForPoints(points) {
  const keys = points.map(getAirCacheKey);
  const uniquePts = [];
  const keyToIndex = new Map();
  keys.forEach((key, i) => {
    if (!keyToIndex.has(key)) {
      keyToIndex.set(key, uniquePts.length);
      uniquePts.push(points[i]);
    }
  });

  const results = await runWithConcurrency(uniquePts, MAX_CONCURRENT_FORECAST_REQUESTS, FORECAST_REQUEST_GAP_MS, (pt) =>
    fetchAirForPoint(pt).catch(() => null)
  );
  return keys.map((key) => results[keyToIndex.get(key)]);
}

// Valeurs à l'heure de passage, ou null si la prévision ne couvre pas cette heure
function airAt(data, eta) {
  const hourly = data?.hourly;
  if (!hourly?.time?.length) return null;
  const i = closestHourIndex(hourly.time, eta);
  if (Math.abs(new Date(hourly.time[i]).getTime() - eta.getTime()) > AIR_MAX_GAP_MS) return null;

  const aqi = finiteOrNull(hourly.european_aqi?.[i]);
  if (aqi === null) return null;

  let main = null;
  for (const [key, symbol, name] of AIR_POLLUTANTS) {
    const sub = finiteOrNull(hourly[key]?.[i]);
    if (sub !== null && (!main || sub > main.sub)) main = { symbol, name, sub };
  }
  const pollen = {};
  for (const [key] of POLLEN_TYPES) pollen[key] = finiteOrNull(hourly[key]?.[i]) ?? 0;
  return { aqi, main, pollen, eta };
}

// Cellule « Air (AQI) » du tableau
function formatAirCell(air) {
  if (!air) return "—";
  const [, name, bg, fg] = airLevelOf(air.aqi);
  return `<span class="aqi-badge" style="background:${bg};color:${fg}">${Math.round(air.aqi)}</span> ${name}`;
}

// Pollen le plus fort le long du parcours : { name, level } ou null
function worstPollen(samples) {
  let best = null;
  for (const s of samples) {
    if (!s) continue;
    for (const [key, name, thresholds] of POLLEN_TYPES) {
      const value = s.pollen[key];
      if (!(value >= 1)) continue;
      const level = thresholds.filter((t) => value >= t).length;
      const score = level + Math.min(value / (thresholds[2] * 10), 0.99);
      if (!best || score > best.score) best = { name, level, score };
    }
  }
  return best;
}

const pad2 = (n) => String(n).padStart(2, "0");
const airTimeHM = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

// Données du bloc affiché, relues par l'export image (null : rien à exporter)
let lastAirPanel = null;

function renderAirPanel(samples, pts) {
  lastAirPanel = null;
  const panel = document.getElementById("airPanel");
  const body = document.getElementById("airBody");
  const valid = samples.map((s, i) => (s ? { ...s, distKm: pts[i].distKm } : null));
  const ok = valid.filter(Boolean);
  panel.hidden = false;

  if (!ok.length) {
    body.innerHTML = '<p class="sub-note">Prévision de qualité de l\'air indisponible pour ces dates (4 à 7 jours maximum).</p>';
    return;
  }

  const max = ok.reduce((a, b) => (b.aqi > a.aqi ? b : a));
  const mean = ok.reduce((sum, s) => sum + s.aqi, 0) / ok.length;
  const [, maxName, maxBg, maxFg] = airLevelOf(max.aqi);
  const [, meanName, meanBg, meanFg] = airLevelOf(mean);
  const maxIdx = valid.indexOf(max);
  const partial = ok.length < valid.length;

  const cells = valid.map((s) => `<i style="background:${s ? airLevelOf(s.aqi)[2] : "var(--border)"}"></i>`).join("");
  const first = valid[0]?.eta ?? ok[0].eta;
  const lastEta = ok[ok.length - 1].eta;

  lastAirPanel = {
    max: { value: Math.round(max.aqi), level: maxName, bg: maxBg, fg: maxFg, time: airTimeHM(max.eta), km: Math.round(max.distKm) },
    mean: { value: Math.round(mean), level: meanName, bg: meanBg, fg: meanFg },
    main: max.main,
    cells: valid.map((s) => (s ? airLevelOf(s.aqi)[2] : null)),
    maxIdx,
    first: airTimeHM(first),
    last: airTimeHM(lastEta)
  };

  body.innerHTML = `
    <div class="air-stats">
      <div class="air-stat">
        <span class="air-lbl">AQI maximal</span>
        <div class="air-val">
          <span class="air-num" style="background:${maxBg};color:${maxFg}">${Math.round(max.aqi)}</span>
          <span><div class="air-main">${maxName}</div><div class="air-sub">à ${airTimeHM(max.eta)} · km ${Math.round(max.distKm)}</div></span>
        </div>
      </div>
      <div class="air-stat">
        <span class="air-lbl">AQI moyen</span>
        <div class="air-val">
          <span class="air-num" style="background:${meanBg};color:${meanFg}">${Math.round(mean)}</span>
          <span class="air-main">${meanName}</span>
        </div>
      </div>
      <div class="air-stat">
        <span class="air-lbl">Polluant principal</span>
        <div class="air-main">${max.main?.symbol ?? "—"}</div>
        <div class="air-sub">${max.main?.name ?? ""}</div>
      </div>
    </div>
    <div class="air-bar-wrap">
      <div class="air-bar-title">Évolution de l'AQI pendant la sortie${partial ? " (prévision partielle)" : ""}</div>
      <div class="air-track">
        <div class="air-max" style="left:${((maxIdx + 0.5) / valid.length) * 100}%">${Math.round(max.aqi)}</div>
        <div class="air-bar">${cells}</div>
        <div class="air-tip" id="airTip" hidden></div>
      </div>
      <div class="air-times"><span>${airTimeHM(first)}</span><span>${airTimeHM(lastEta)}</span></div>
    </div>`;

  setupAirTooltip(valid);
}

// Infobulle de la barre d'évolution, dans le style de celles des graphiques :
// heure en gras, puis pastille colorée avec la valeur et le niveau
function setupAirTooltip(valid) {
  const track = document.querySelector("#airBody .air-track");
  const bar = track.querySelector(".air-bar");
  const tip = document.getElementById("airTip");

  const show = (clientX) => {
    const rect = bar.getBoundingClientRect();
    const i = Math.min(valid.length - 1, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * valid.length)));
    const s = valid[i];
    if (s) {
      const [, name, bg, fg] = airLevelOf(s.aqi);
      tip.innerHTML = `<div class="air-tip-title">${airTimeHM(s.eta)}</div>
        <div><span class="aqi-badge" style="background:${bg};color:${fg}">${Math.round(s.aqi)}</span> ${name}</div>`;
    } else {
      tip.innerHTML = '<div class="air-tip-title">Hors prévision</div>';
    }
    tip.hidden = false;
    const cellCenter = ((i + 0.5) / valid.length) * rect.width;
    const half = tip.offsetWidth / 2;
    const x = Math.min(Math.max(cellCenter, half), rect.width - half);
    tip.style.left = `${x}px`;
    tip.style.setProperty("--caret", `${cellCenter - x}px`);
  };
  const hide = () => (tip.hidden = true);

  bar.addEventListener("pointermove", (e) => show(e.clientX));
  bar.addEventListener("pointerdown", (e) => show(e.clientX));
  bar.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && hide());
  // Écran tactile : l'infobulle reste affichée jusqu'à un appui ailleurs
  document.addEventListener("pointerdown", (e) => !track.contains(e.target) && hide());
}

function renderPollenCard(samples) {
  const worst = worstPollen(samples);
  if (!worst) return resetPollenCard();
  const [label, bg] = POLLEN_LEVELS[worst.level];
  document.getElementById("sumPollen").textContent = `${worst.name} : ${label}`;
  setSummaryDot("sumPollenDot", bg);
}

// Pas de donnée (hors saison, hors zone ou hors prévision) : « — »
function resetPollenCard() {
  document.getElementById("sumPollen").textContent = "—";
  setSummaryDot("sumPollenDot", null);
}

function hideAirResults() {
  lastAirPanel = null;
  document.getElementById("airPanel").hidden = true;
  resetPollenCard();
}
