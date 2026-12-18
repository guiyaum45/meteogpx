/* Constantes de l'application (URLs, délais, libellés, palettes de couleurs) */

const CONFIG_URL = "./assets/data/config.properties";
const COPYRIGHT_URL = "./assets/content/copyright.md";
const WIND_ARROW_COLOR = "#ffffff";
const OUTLINE_BLACK = "#000000";
const FORECAST_CACHE_TTL_MS = 45 * 60 * 1000;
const MAX_CONCURRENT_FORECAST_REQUESTS = 3;
const FORECAST_REQUEST_GAP_MS = 140;
const THEME_MODES = ["auto", "light", "dark"];

const WMO_LABELS = {
  0: "Ciel dégagé ☀️",
  1: "Plutôt clair 🌤️",
  2: "Partiellement nuageux ⛅",
  3: "Couvert ☁️",
  45: "Brouillard 🌫️",
  48: "Brouillard givrant 🌫️",
  51: "Bruine légère 🌦️",
  53: "Bruine modérée 🌦️",
  55: "Bruine dense 🌧️",
  56: "Bruine verglaçante 🌧️",
  57: "Bruine verglaçante forte 🌧️",
  61: "Pluie faible 🌧️",
  63: "Pluie modérée 🌧️",
  65: "Pluie forte 🌧️",
  66: "Pluie verglaçante 🌧️",
  67: "Pluie verglaçante forte 🌧️",
  71: "Neige faible 🌨️",
  73: "Neige modérée 🌨️",
  75: "Neige forte ❄️",
  77: "Grains de neige 🌨️",
  80: "Averses faibles 🌦️",
  81: "Averses modérées 🌧️",
  82: "Averses violentes ⛈️",
  85: "Averses de neige faibles 🌨️",
  86: "Averses de neige fortes ❄️",
  95: "Orage ⛈️",
  96: "Orage avec grêle faible ⛈️",
  99: "Orage avec grêle forte ⛈️"
};

const WIND_SECTORS = [
  { label: "N", arrow: "↓" },
  { label: "NE", arrow: "↙" },
  { label: "E", arrow: "←" },
  { label: "SE", arrow: "↖" },
  { label: "S", arrow: "↑" },
  { label: "SO", arrow: "↗" },
  { label: "O", arrow: "→" },
  { label: "NO", arrow: "↘" }
];

const COLORS_ORANGE = ["#f97316", "rgba(249, 115, 22, 0.55)", "rgba(253, 186, 116, 0.14)"];
const COLORS_VIOLET = ["#8b5cf6", "rgba(139, 92, 246, 0.62)", "rgba(196, 181, 253, 0.18)"];
const COLORS_CYAN = ["#06b6d4", "rgba(6, 182, 212, 0.55)", "rgba(103, 232, 249, 0.14)"];
const COLORS_GRAY = ["#94a3b8", "rgba(148, 163, 184, 0.52)", "rgba(203, 213, 225, 0.14)"];

// Vent relatif, jour / nuit, indices de risque
const ROUTE_OPACITY_DAY = 0.95;

const ROUTE_OPACITY_NIGHT = 0.4;

// Niveau d'instabilité d'après la CAPE (J/kg) ; seuils indicatifs
const STORM_LEVELS = [[300, "Faible"], [1000, "Modéré"], [2500, "Fort"], [Infinity, "Extrême"]];

const UV_LEVELS = [[3, "Faible"], [6, "Modéré"], [8, "Élevé"], [11, "Très élevé"], [Infinity, "Extrême"]];

// Nombre de jours de prévision demandés à Open-Meteo (16 maximum), aujourd'hui compris
const FORECAST_DAYS = 16;