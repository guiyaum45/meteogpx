/* Carte Leaflet : fonds de carte, trace, flèches de vent, points de départ et d'arrivée */

// Écran tactile : un doigt fait défiler la page, deux doigts déplacent et zooment la carte
const isTouchScreen = window.matchMedia("(pointer: coarse)").matches;

const map = L.map("map", { preferCanvas: true, dragging: !isTouchScreen }).setView([46.6, 2.4], 6);

if (isTouchScreen) {
  const hint = document.createElement("div");
  hint.className = "map-hint";
  hint.textContent = "Utilisez deux doigts pour déplacer la carte";
  map.getContainer().appendChild(hint);

  let hintTimer = null;
  map.getContainer().addEventListener(
    "touchmove",
    (e) => {
      hint.classList.toggle("visible", e.touches.length === 1);
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => hint.classList.remove("visible"), 1200);
    },
    { passive: true }
  );
  map.getContainer().addEventListener("touchend", () => hint.classList.remove("visible"), { passive: true });
}

const OSM_TILE_SPEC = {
  url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  options: { maxZoom: 19, crossOrigin: true, attribution: "&copy; OpenStreetMap" }
};

const osmTileLayer = L.tileLayer(OSM_TILE_SPEC.url, OSM_TILE_SPEC.options).addTo(map);

let cartoTileLayer = null;

const routeLayerGroup = L.layerGroup().addTo(map);
const windLayerGroup = L.layerGroup().addTo(map);

// Taille des flèches : [vent en km/h, longueur en px, épaisseur en px].
// Interpolation linéaire entre les paliers : peu d'écart de 7 à 9, net de 9 à 15.
const WIND_ARROW_SCALE = [
  [0, 13.5, 1.8],
  [7, 16.5, 2.0],
  [9, 18, 2.2],
  [15, 30, 3.2],
  [25, 36, 3.7],
  [40, 43.5, 4.3]
];

function getWindArrowSize(windSpeed, zoomScale = 1) {
  const speed = Math.max(0, Number(windSpeed) || 0);
  const next = WIND_ARROW_SCALE.findIndex(([v]) => v > speed);
  let length;
  let width;
  if (next === -1) {
    [, length, width] = WIND_ARROW_SCALE[WIND_ARROW_SCALE.length - 1];
  } else {
    const [v0, l0, w0] = WIND_ARROW_SCALE[next - 1];
    const [v1, l1, w1] = WIND_ARROW_SCALE[next];
    const t = (speed - v0) / (v1 - v0);
    length = l0 + (l1 - l0) * t;
    width = w0 + (w1 - w0) * t;
  }
  return { length: length * zoomScale, width: width * zoomScale };
}

// Tracé d'une flèche vers le haut à pointe ouverte, centré en (0, 0), à dessiner en trait
// arrondi d'épaisseur `width` : commun à la carte et à l'export
function getWindArrowPath({ length, width }) {
  const top = -length / 2 + width / 2;
  const bottom = length / 2 - width / 2;
  const barb = (length - width) * 0.38;
  return `M0 ${bottom}L0 ${top}M${-barb} ${top + barb}L0 ${top}L${barb} ${top + barb}`;
}

// Même orientation que le caractère affiché dans le tableau
function getWindArrowAngle(arrow) {
  return (WIND_SECTORS.findIndex((s) => s.arrow === arrow) * 45 + 180) % 360;
}

function shouldUseCarto() {
  return Boolean(appConfig.cartoApiKey) && getResolvedTheme(appConfig.uiTheme) === "dark";
}

function getCartoTileSpec() {
  return {
    url: `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(appConfig.cartoApiKey)}`,
    options: {
      maxZoom: 19,
      crossOrigin: true,
      attribution: "&copy; OpenStreetMap contributors, &copy; CARTO"
    }
  };
}

function getActiveTileSpec() {
  return shouldUseCarto() ? getCartoTileSpec() : OSM_TILE_SPEC;
}

// Carte CARTO sombre si le thème est sombre et la clé renseignée, sinon OpenStreetMap
function updateBaseLayer() {
  const useCarto = shouldUseCarto();

  if (useCarto && !cartoTileLayer) {
    const spec = getCartoTileSpec();
    cartoTileLayer = L.tileLayer(spec.url, spec.options);
  }

  const wanted = useCarto ? cartoTileLayer : osmTileLayer;
  [osmTileLayer, cartoTileLayer].forEach((layer) => {
    if (layer && layer !== wanted && map.hasLayer(layer)) map.removeLayer(layer);
  });
  if (!map.hasLayer(wanted)) wanted.addTo(map);

  // Désactive l'assombrissement CSS sur les tuiles déjà sombres
  document.body.classList.toggle("carto-tiles", useCarto);
}

function createInlineDirectionArrowIcon(bearing) {
  const color = appConfig.checkpointColor;
  const svg = `
    <svg width="16" height="16" viewBox="0 0 16 16" style="transform: rotate(${bearing.toFixed(1)}deg); display:block;">
      <polygon points="8,1 14,14 8,10.5 2,14" fill="${color}" stroke="${OUTLINE_BLACK}" stroke-width="1.4" stroke-linejoin="round"/>
    </svg>
  `;
  return L.divIcon({
    html: svg,
    iconSize: [16, 16],
    iconAnchor: [8, 8]
  });
}

// Cadre la carte avec un zoom fractionnaire : Leaflet arrondit sinon le zoom à l'entier
function setFittedView(m, center, zoom) {
  const previousSnap = m.options.zoomSnap;
  m.options.zoomSnap = 0.1;
  m.setView(center, zoom, { animate: false });
  m.options.zoomSnap = previousSnap;
}

function getOptimalRouteZoomAndCenter(bounds, padPx = [12, 12], m = map) {
  const containerSize = m.getSize();
  const availW = Math.max(120, containerSize.x - padPx[0] * 2);
  const availH = Math.max(120, containerSize.y - padPx[1] * 2);
  const ne = bounds.getNorthEast();
  const sw = bounds.getSouthWest();

  // Zoom au dixième près (et non entier) pour que la trace remplisse au mieux la carte
  let chosenZoom = m.getBoundsZoom(bounds, false, L.point(padPx[0], padPx[1]));
  for (let tenth = Math.round(m.getMaxZoom() * 10); tenth >= 10; tenth--) {
    const z = tenth / 10;
    const pNe = m.project(ne, z);
    const pSw = m.project(sw, z);
    const spanW = Math.abs(pNe.x - pSw.x);
    const spanH = Math.abs(pNe.y - pSw.y);
    if (spanW <= availW && spanH <= availH) {
      chosenZoom = z;
      break;
    }
  }
  return { zoom: chosenZoom, center: bounds.getCenter() };
}

// Flèches de vent affichées (hors départ), communes à la carte et à l'export
function forEachWindArrow(windAlongRoute, callback, m = map) {
  const zoomScale = 1 + Math.min(0.35, Math.max(0, (m.getZoom() - 12) * 0.05));
  windAlongRoute
    .filter((w) => Number(w.distKm) > 0.01)
    .forEach((w) => {
      const size = getWindArrowSize(w.windSpeed, zoomScale);
      callback(w, getWindArrowPath(size), getWindArrowAngle(w.arrow), size.width);
    });
}

function renderWindArrowsOnly(windAlongRoute) {
  windLayerGroup.clearLayers();
  forEachWindArrow(windAlongRoute, (w, path, angle, width) => {
    L.marker([w.lat, w.lon], {
      interactive: false,
      icon: L.divIcon({
        html: `<svg class="wind-arrow-badge" width="84" height="84" viewBox="-42 -42 84 84"><path d="${path}" transform="rotate(${angle})" fill="none" stroke="${WIND_ARROW_COLOR}" stroke-width="${width.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
        iconSize: [84, 84],
        iconAnchor: [42, 42]
      })
    }).addTo(windLayerGroup);
  });
}

const START_POINT_COLOR = "#00a745";
const END_POINT_COLOR = "#e0062a";
const SAME_POINT_MAX_KM = 0.03; // départ et arrivée considérés comme un seul point en dessous

// Départ, puis arrivée sauf si elle se confond avec le départ
function getEndpoints(pts) {
  const first = pts[0];
  const last = pts[pts.length - 1];
  const endpoints = [{ pt: first, color: START_POINT_COLOR }];
  if (haversineKm(first.lat, first.lon, last.lat, last.lon) >= SAME_POINT_MAX_KM) {
    endpoints.push({ pt: last, color: END_POINT_COLOR });
  }
  return endpoints;
}

function addEndpointMarkers(pts) {
  getEndpoints(pts).forEach(({ pt, color }) => {
    L.circleMarker([pt.lat, pt.lon], {
      radius: 6,
      color: OUTLINE_BLACK,
      weight: 2,
      fillColor: color,
      fillOpacity: 1
    }).addTo(routeLayerGroup);
  });
}

function renderMap(pts, checkpoints, windAlongRoute) {
  lastWindAlongRoute = windAlongRoute;
  routeLayerGroup.clearLayers();
  map.invalidateSize();

  const latLngs = pts.map((p) => [p.lat, p.lon]);
  splitRouteByLight(pts, smooth5KmRows).forEach((part) => {
    L.polyline(part.points.map((p) => [p.lat, p.lon]), {
      color: appConfig.routeTraceColor,
      weight: 6,
      opacity: part.night ? ROUTE_OPACITY_NIGHT : ROUTE_OPACITY_DAY
    }).addTo(routeLayerGroup);
  });

  const totalDist = pts[pts.length - 1].distKm;
  getDirectionArrowDistances(pts, checkpoints.map((cp) => cp.distKm)).forEach((d) => {
    const p1 = interpolateAtDistance(pts, d);
    const p2 = interpolateAtDistance(pts, Math.min(totalDist, d + 0.08));
    const brng = bearingDeg(p1.lat, p1.lon, p2.lat, p2.lon);
    L.marker([p1.lat, p1.lon], {
      interactive: false,
      icon: createInlineDirectionArrowIcon(brng)
    }).addTo(routeLayerGroup);
  });

  intermediateCheckpoints(checkpoints, totalDist).forEach((cp) => {
    L.circleMarker([cp.lat, cp.lon], {
      radius: 6,
      color: OUTLINE_BLACK,
      weight: 2,
      fillColor: appConfig.checkpointColor,
      fillOpacity: 1
    })
      .bindPopup(
        `<strong>${cp.distKm.toFixed(1)} km — ${cp.sector}</strong><br/>` +
          `Heure : ${formatTimeHM(cp.eta)}<br/>` +
          `Météo : ${cp.weatherText}<br/>` +
          `T° : ${formatTemp(cp.temp)} / ${formatTemp(cp.feelsLike)}<br/>` +
          `Vent relatif : ${formatRelativeWind(cp)}<br/>` +
          `Pluie : ${formatRain(cp)}`
      )
      .addTo(routeLayerGroup);
  });

  addEndpointMarkers(pts);

  const optimal = getOptimalRouteZoomAndCenter(L.latLngBounds(latLngs), [12, 12]);
  setFittedView(map, optimal.center, optimal.zoom);
  renderWindArrowsOnly(windAlongRoute);
  setTimeout(() => map.invalidateSize(), 120);
}

// Tronçons de jour / de nuit de la trace (état du point météo le plus proche)
function splitRouteByLight(pts, lightRows) {
  const parts = [];
  let r = 0;
  pts.forEach((p, idx) => {
    while (
      r < lightRows.length - 1 &&
      Math.abs(lightRows[r + 1].distKm - p.distKm) <= Math.abs(lightRows[r].distKm - p.distKm)
    ) r++;
    const night = lightRows.length > 0 && lightRows[r].night;
    let part = parts[parts.length - 1];
    if (!part || part.night !== night) {
      part = { night, points: idx > 0 ? [pts[idx - 1]] : [] }; // recouvre le point précédent : trace continue
      parts.push(part);
    }
    part.points.push(p);
  });
  return parts;
}
