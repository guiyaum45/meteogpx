/* Formulaire : date de départ, vitesse / allure, pas des prévisions (curseur) */

const metricModeEl = document.getElementById("metricMode");
const metricValueLabelEl = document.getElementById("metricValueLabel");
const metricValueEl = document.getElementById("metricValue");
const stepKmSliderWrapEl = document.getElementById("stepKmSliderWrap");
const stepKmSliderEl = document.getElementById("stepKmSlider");
const stepKmTicksEl = document.getElementById("stepKmTicks");
const modeToggleBtns = document.querySelectorAll("#metricToggle .toggle-btn");
const stepKmInputEl = document.getElementById("stepKmText");

const startDateEl = document.getElementById("startDate");
// Dernier jour couvert par les prévisions, jusqu'à 23:59
function maxForecastDate() {
  const d = new Date();
  d.setDate(d.getDate() + FORECAST_DAYS - 1);
  d.setHours(23, 59, 0, 0);
  return d;
}
// Calendrier français avec jour de la semaine ; startDateEl garde la valeur « AAAA-MM-JJTHH:mm »
const startDatePicker = flatpickr(startDateEl, {
  locale: { ...flatpickr.l10ns.fr, firstDayOfWeek: 1 },
  enableTime: true,
  time_24hr: true,
  minuteIncrement: 5,
  dateFormat: "Y-m-d\\TH:i",
  altInput: true,
  altFormat: "l d/m/Y H:i",
  disableMobile: true,
  allowInput: false,   // texte de la date non modifiable au clavier
  clickOpens: false,   // ouverture uniquement via l'icône calendrier
  onReady: (_dates, _str, fp) => addTimeSteppers(fp),
  minDate: "today",
  maxDate: maxForecastDate(),
  // Recalcule les bornes à chaque ouverture (l'appli peut rester ouverte plusieurs jours)
  onOpen: (_dates, _str, fp) => {
    fp.set("minDate", "today");
    fp.set("maxDate", maxForecastDate());
  },
});

// Heures et minutes : boutons − (à gauche) et + (à droite) à la place des petites flèches
function addTimeSteppers(fp) {
  fp.timeContainer.querySelectorAll(".numInputWrapper").forEach((wrap) => {
    const make = (label, sign) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "time-step";
      btn.textContent = label;
      btn.setAttribute("aria-label", sign > 0 ? "Augmenter" : "Diminuer");
      btn.addEventListener("click", () => {
        const current = fp.selectedDates[0];
        if (wrap.contains(fp.minuteElement) && current) {
          // Minutes : premier pas jusqu'au multiple de 5 suivant / précédent (19:08 → 19:10 ou 19:05)
          const d = new Date(current);
          const m = d.getMinutes();
          d.setMinutes(sign > 0 ? (Math.floor(m / 5) + 1) * 5 : (Math.ceil(m / 5) - 1) * 5, 0, 0);
          fp.setDate(d, true);
        } else {
          wrap.querySelector(sign > 0 ? ".arrowUp" : ".arrowDown").click();
        }
      });
      return btn;
    };
    wrap.before(make("−", -1));
    wrap.after(make("+", 1));
  });
}

function applyMetricDefaults() {
  const isPace = metricModeEl.value === "pace";
  metricValueLabelEl.textContent = isPace ? "min/km" : "km/h";
  metricValueEl.value = isPace ? appConfig.defaultPaceMinKm : String(appConfig.defaultSpeedKmh);
}

function getStepKmMode() {
  return metricModeEl.value === "pace" ? "pace" : "speed";
}

// Curseur à valeurs imposées si la configuration fournit des pas pour le mode, sinon champ texte libre
let stepKmValues = [];

let stepKmCurrent = null;

const formatStepKmLabel = (v) => `${v} ${v > 1 ? "kms" : "km"}`;

// Échelle linéaire : l'écart entre deux marques est proportionnel à la différence de leurs valeurs
function stepKmFraction(value) {
  const min = stepKmValues[0];
  const max = stepKmValues[stepKmValues.length - 1];
  return max > min ? (value - min) / (max - min) : 0;
}

function selectStepKm(value) {
  stepKmCurrent = value;
  stepKmSliderEl.value = value;
  stepKmSliderEl.style.setProperty("--pct", `${stepKmFraction(value) * 100}%`);
  stepKmSliderEl.setAttribute("aria-valuetext", formatStepKmLabel(value));
  [...stepKmTicksEl.children].forEach((tick, i) => tick.classList.toggle("is-active", stepKmValues[i] === value));
}

// Libellés trop proches : le suivant passe au-dessus du curseur
function layoutStepKmTicks() {
  const width = stepKmTicksEl.clientWidth;
  let lastEnd = -Infinity;
  let crowded = false;
  [...stepKmTicksEl.children].forEach((tick, i) => {
    tick.classList.remove("above");
    const x = stepKmFraction(stepKmValues[i]) * width;
    const half = tick.offsetWidth / 2;
    if (x - half >= lastEnd + 6) {
      lastEnd = x + half;
    } else {
      tick.classList.add("above");
      crowded = true;
    }
  });
  stepKmSliderWrapEl.classList.toggle("has-above", crowded);
}

function applyStepKmField() {
  const mode = getStepKmMode();
  const defaultStep = appConfig.stepKmDefault[mode];
  const options = appConfig.stepKmOptions[mode];
  const useSlider = Array.isArray(options) && options.length > 0;

  stepKmSliderWrapEl.hidden = !useSlider;
  stepKmInputEl.hidden = useSlider;
  document.getElementById("stepKmLabel").htmlFor = useSlider ? "stepKmSlider" : "stepKmText";

  if (!useSlider) {
    stepKmInputEl.value = String(defaultStep);
    return;
  }

  stepKmValues = [...new Set(options.includes(defaultStep) ? options : [...options, defaultStep])].sort((a, b) => a - b);
  stepKmTicksEl.innerHTML = "";
  stepKmValues.forEach((value) => {
    const tick = document.createElement("button");
    tick.type = "button";
    tick.className = "slider-tick";
    tick.textContent = formatStepKmLabel(value);
    tick.style.left = `${stepKmFraction(value) * 100}%`;
    tick.addEventListener("click", () => selectStepKm(value));
    stepKmTicksEl.appendChild(tick);
  });
  stepKmSliderEl.min = stepKmValues[0];
  stepKmSliderEl.max = stepKmValues[stepKmValues.length - 1];
  selectStepKm(defaultStep);
  layoutStepKmTicks();
}

function getStepKm() {
  const value = stepKmInputEl.hidden ? stepKmCurrent : parseFloat(String(stepKmInputEl.value).replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : appConfig.stepKmDefault[getStepKmMode()];
}

function initDefaultDateTime() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  startDateEl.value = now.toISOString().slice(0, 16);
  startDatePicker.setDate(startDateEl.value, false);
}

// "5:30", "5,30" ou "5.5" (minutes décimales) -> secondes, ou null si invalide
function paceToSeconds(paceStr) {
  const cleaned = String(paceStr || "").trim().replace(",", ":");
  let totalSeconds = 0;
  if (cleaned.includes(":")) {
    const parts = cleaned.split(":");
    totalSeconds = (parseFloat(parts[0]) || 0) * 60 + (parseFloat(parts[1]) || 0);
  } else {
    const minsFloat = parseFloat(cleaned);
    if (!Number.isNaN(minsFloat) && minsFloat > 0) {
      totalSeconds = minsFloat * 60;
    }
  }
  return totalSeconds > 0 ? totalSeconds : null;
}

function parseSpeedFromPace(paceStr) {
  const totalSeconds = paceToSeconds(paceStr);
  return totalSeconds ? 3600 / totalSeconds : null;
}

function formatPace(totalSeconds) {
  const rounded = Math.round(totalSeconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}

// Boutons - / + : pas en km/h (vitesse) ou en secondes par km (allure)
// Valeur de vitesse ou d'allure décalée d'un pas (champ du formulaire et réglages)
function stepSpeedText(text, direction) {
  const step = appConfig.speedStepKmh;
  const parsed = parseFloat(String(text).replace(",", "."));
  const current = Number.isFinite(parsed) && parsed > 0 ? parsed : appConfig.defaultSpeedKmh;
  return String(Number(Math.max(step, current + direction * step).toFixed(2)));
}

function stepPaceText(text, direction) {
  const step = appConfig.paceStepSec;
  const current = paceToSeconds(text) ?? paceToSeconds(appConfig.defaultPaceMinKm) ?? 330;
  return formatPace(Math.max(step, current + direction * step));
}

function stepMetricValue(direction) {
  metricValueEl.value = (metricModeEl.value === "pace" ? stepPaceText : stepSpeedText)(
    metricValueEl.value,
    direction
  );
}

function getEffectiveSpeedKmh() {
  if (metricModeEl.value === "speed") {
    const val = parseFloat(String(metricValueEl.value).replace(",", "."));
    return Number.isFinite(val) && val > 0 ? val : appConfig.defaultSpeedKmh;
  }
  const parsed = parseSpeedFromPace(metricValueEl.value);
  return parsed && parsed > 0
    ? parsed
    : parseSpeedFromPace(appConfig.defaultPaceMinKm) || appConfig.defaultSpeedKmh;
}
